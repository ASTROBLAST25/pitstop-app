/** Report PDF di un veicolo (v1.1, SPEC.md §9.5): la pagina HTML. */
import { yearCosts, type CostEntry } from '../costs';
import type { ConsumptionEntry } from '../fuel';
import {
  buildReportHtml,
  escapeHtml,
  REPORT_PAGE,
  reportFileName,
  reportFuelTotals,
  type ReportData,
} from '../report';
import { computeAdminSchedule, computePlanSchedule } from '../schedule';

const TODAY = '2026-12-08';

function fuel(
  id: string,
  date: string,
  km: number,
  kind: 'gpl' | 'benzina',
  litersCl: number,
  totalCents: number,
  isFull = true,
): ConsumptionEntry & { totalCents: number; station: string | null } {
  return { id, date, km, fuel: kind, litersCl, totalCents, isFull, missedPrevious: false, createdAt: `${date}T10:00:00Z`, station: null };
}

const FUEL = [
  fuel('f1', '2026-10-01', 190_000, 'gpl', 3000, 2400),
  fuel('f2', '2026-10-20', 190_500, 'gpl', 4000, 3200),
  fuel('f3', '2026-11-05', 190_600, 'benzina', 1000, 1850, false),
  fuel('f4', '2026-11-10', 191_000, 'gpl', 3500, 2800),
];

function data(overrides: Partial<ReportData> = {}): ReportData {
  const km = { kmNow: 191_000, last: { id: 'r', date: '2026-11-10', km: 191_000 }, kmPerDay: null };
  const oilBase = { date: '2026-06-20', km: 180_000, source: 'intervento' as const };
  const costs: CostEntry[] = [
    { source: 'intervento', id: 's1', vehicleId: 'v', date: '2026-06-20', category: 'olio_filtri', cents: 12_345, label: 'Tagliando' },
    { source: 'scadenza', id: 'd1', vehicleId: 'v', date: '2026-11-28', category: 'assicurazione', cents: 41_000, label: 'Assicurazione' },
    { source: 'intervento', id: 's0', vehicleId: 'v', date: '2024-03-01', category: 'gomme', cents: 30_000, label: 'Gomme' },
  ];
  return {
    today: TODAY,
    vehicle: {
      name: 'Punto <di papà>',
      make: 'Fiat',
      model: 'Grande Punto',
      year: 2011,
      fuelType: 'benzina_gpl',
      plate: 'AB123CD',
      registrationDate: '2011-03-15',
      archived: false,
    },
    currentKm: { km: 191_000, date: '2026-11-10' },
    services: [
      {
        date: '2026-06-20',
        km: 180_000,
        category: 'olio_filtri',
        title: 'Tagliando "completo" & filtri',
        workshop: 'Officina Rossi',
        costCents: 12_345,
        notes: 'Riga 1\nRiga 2',
      },
      { date: '2024-03-01', km: 150_000, category: 'gomme', title: 'Gomme <script>', workshop: null, costCents: null, notes: null },
    ],
    plans: [
      {
        name: 'Olio motore',
        intervalKm: 15_000,
        intervalMonths: 12,
        active: true,
        base: oilBase,
        schedule: computePlanSchedule({ intervalKm: 15_000, intervalMonths: 12 }, oilBase, km, TODAY),
      },
      { name: 'Cinghia', intervalKm: 120_000, intervalMonths: null, active: false, base: null, schedule: null },
    ],
    deadlines: [
      {
        type: 'bollo',
        title: null,
        dueDate: '2026-11-30',
        isEstimated: false,
        recurrenceMonths: 12,
        schedule: computeAdminSchedule('2026-11-30', TODAY, 12),
      },
      {
        type: 'revisione',
        title: null,
        dueDate: '2027-03-31',
        isEstimated: true,
        recurrenceMonths: 24,
        schedule: computeAdminSchedule('2027-03-31', TODAY, 24),
      },
    ],
    payments: [
      { type: 'assicurazione', title: null, doneDate: '2026-11-28', amountCents: 41_000 },
      { type: 'revisione', title: null, doneDate: '2025-03-20', amountCents: null },
    ],
    fuel: {
      enabled: true,
      firstDate: '2026-10-01',
      lastDate: '2026-11-10',
      totals: reportFuelTotals(FUEL, 'benzina_gpl'),
      entries: [...FUEL].reverse(),
    },
    costs: [yearCosts(costs, 2026), yearCosts(costs, 2024)],
    ...overrides,
  };
}

/** Testo visibile senza i tag, con gli spazi compattati. */
const visible = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

test('pagina A4 per expo-print', () => {
  expect(REPORT_PAGE).toEqual({ width: 595, height: 842 });
  expect(buildReportHtml(data(), { includeFuelList: false })).toContain('@page { size: A4;');
});

test('i testi scritti dall\'utente non diventano HTML', () => {
  expect(escapeHtml(`<b>"Rossi" & figli</b> l'officina`)).toBe(
    '&lt;b&gt;&quot;Rossi&quot; &amp; figli&lt;/b&gt; l&#39;officina',
  );
  const html = buildReportHtml(data(), { includeFuelList: false });
  expect(html).toContain('<h1>Punto &lt;di papà&gt;</h1>');
  expect(html).toContain('Gomme &lt;script&gt;');
  expect(html).not.toContain('<script>');
  expect(html).toContain('Tagliando &quot;completo&quot; &amp; filtri');
  // Le note tengono gli a capo.
  expect(html).toContain('<div class="notes">Riga 1\nRiga 2</div>');
});

test('nome del file: dal nome del veicolo, senza accenti né simboli, mai la targa', () => {
  expect(reportFileName('Punto <di papà>', TODAY)).toBe('pitstop-report-punto-di-papa-20261208.pdf');
  expect(reportFileName('  ', TODAY)).toBe('pitstop-report-veicolo-20261208.pdf');
  expect(reportFileName('Ö/ü', TODAY)).toBe('pitstop-report-o-u-20261208.pdf');
  expect(reportFileName('a'.repeat(60), TODAY)).toBe(`pitstop-report-${'a'.repeat(40)}-20261208.pdf`);
});

test('sezioni nell\'ordine giusto, con il piè di pagina', () => {
  const html = buildReportHtml(data(), { includeFuelList: false });
  const titles = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  expect(titles).toEqual(['Auto', 'Interventi', 'Lavori programmati', 'Scadenze', 'Rifornimenti', 'Costi']);
  expect(html.trimEnd().endsWith('<footer>Creato con PitStop l&#39;08/12/2026</footer></body></html>')).toBe(true);
});

test('veicolo: dati, targa se c\'è, km attuali', () => {
  const text = visible(buildReportHtml(data(), { includeFuelList: false }));
  expect(text).toContain('Marca e modello Fiat Grande Punto');
  expect(text).toContain('Anno 2011');
  expect(text).toContain('Alimentazione Benzina + GPL');
  expect(text).toContain('Targa AB123CD');
  expect(text).toContain('Immatricolazione 15/03/2011');
  expect(text).toContain('Km attuali 191.000 km (al 10/11/2026)');
  expect(text).not.toContain('Archiviato');

  const other = data();
  other.vehicle = { ...other.vehicle, plate: null, registrationDate: null, year: null, archived: true };
  const otherText = visible(buildReportHtml({ ...other, currentKm: null }, { includeFuelList: false }));
  expect(otherText).not.toContain('Targa');
  expect(otherText).not.toContain('Immatricolazione');
  expect(otherText).toContain('Km attuali Non inseriti');
  expect(otherText).toContain('Stato Archiviata');
});

test('interventi: dal più recente, costo mancante come trattino, totale', () => {
  const text = visible(buildReportHtml(data(), { includeFuelList: false }));
  expect(text).toContain('20/06/2026 180.000 Motore Tagliando');
  expect(text).toContain('Officina Rossi 123,45 €');
  expect(text).toContain('01/03/2024 150.000 Gomme Gomme &lt;script&gt; — —');
  expect(text).toContain('Totale (2 interventi) 123,45 €');
  expect(text.indexOf('20/06/2026 180.000')).toBeLessThan(text.indexOf('01/03/2024 150.000'));
});

test('piani: intervallo, ultima volta, prossima scadenza, stato; i disattivati in fondo', () => {
  const text = visible(buildReportHtml(data(), { includeFuelList: false }));
  expect(text).toContain('Olio motore 15.000 km o 12 mesi 20/06/2026 180.000 km 20/06/2027 o 195.000 km OK');
  expect(text).toContain('Cinghia 120.000 km — — In pausa');
});

test('scadenze aperte con stato, storico dei pagamenti con totale', () => {
  const html = buildReportHtml(data(), { includeFuelList: false });
  const text = visible(html);
  expect(text).toContain('Bollo 30/11/2026 ogni anno Scaduto');
  expect(html).toContain('<td class="status bad">Scaduto</td>');
  expect(text).toContain('Revisione 31/03/2027 (stimata) ogni 24 mesi OK');
  expect(text).toContain('28/11/2026 Assicurazione Pagata 410,00 €');
  expect(text).toContain('20/03/2025 Revisione Fatta —');
  expect(text).toContain('Pagamenti e scadenze fatte');
  expect(text).toContain('Fatta — Totale 410,00 €');

  // Nessun importo: niente riga del totale.
  const onlyRevision = visible(
    buildReportHtml(data({ payments: [{ type: 'revisione', title: null, doneDate: '2025-03-20', amountCents: null }] }), {
      includeFuelList: false,
    }),
  );
  expect(onlyRevision).toContain('20/03/2025 Revisione Fatta —');
  expect(onlyRevision).not.toMatch(/Fatta — Totale/);
});

test('rifornimenti: riepilogo per carburante, GPL prima; elenco solo se richiesto', () => {
  const totals = reportFuelTotals(FUEL, 'benzina_gpl');
  expect(totals.map((t) => [t.fuel, t.count, t.litersCl, t.spentCents])).toEqual([
    ['gpl', 3, 10_500, 8400],
    ['benzina', 1, 1000, 1850],
  ]);
  // GPL: 1.000 km con 75 l (pieno-a-pieno); benzina: un solo parziale, nessun consumo.
  expect(totals[0].consumption).toEqual({ distanceKm: 1000, litersCl: 7500 });
  expect(totals[1].consumption).toBeNull();
  expect(totals[0].note).toMatch(/^Indicativo/);

  const without = visible(buildReportHtml(data(), { includeFuelList: false }));
  expect(without).toContain('Dal 01/10/2026 al 10/11/2026.');
  expect(without).toContain('GPL 3 105,00 l 84,00 € 13,3 km/l · 7,5 l/100 km');
  expect(without).toContain('Benzina 1 10,00 l 18,50 € Con il GPL è normale che manchi, servono due pieni di benzina di fila');
  expect(without).toContain('Totale 4 102,50 €');
  expect(without).not.toContain('Elenco dei rifornimenti');

  const withList = visible(buildReportHtml(data(), { includeFuelList: true }));
  expect(withList).toContain('Elenco dei rifornimenti');
  expect(withList).toContain('10/11/2026 191.000 GPL 35,00 l 28,00 € 0,800 €/l Sì —');
  expect(withList).toContain('05/11/2026 190.600 Benzina 10,00 l 18,50 € 1,850 €/l No —');
});

test('rifornimenti assenti: messaggio diverso se il registro non si usa', () => {
  const none = { enabled: true, firstDate: null, lastDate: null, totals: [], entries: [] };
  expect(visible(buildReportHtml(data({ fuel: none }), { includeFuelList: true }))).toContain('Nessun rifornimento registrato.');
  expect(visible(buildReportHtml(data({ fuel: { ...none, enabled: false } }), { includeFuelList: true }))).toContain(
    'Il registro dei rifornimenti non si usa con questa alimentazione.',
  );
});

test('costi: anni dal più recente, categorie con la quota', () => {
  const text = visible(buildReportHtml(data(), { includeFuelList: false }));
  expect(text).toContain('2026 2 533,45 €');
  expect(text).toContain('2024 1 300,00 €');
  expect(text).toContain('Totale 3 833,45 €');
  expect(text).toContain('2026 per gruppo Gruppo Importo Quota Assicurazione 410,00 € 76,9 % Motore 123,45 € 23,1 %');
});

test('veicolo senza dati: ogni sezione lo dice', () => {
  const text = visible(
    buildReportHtml(
      data({
        services: [],
        plans: [],
        deadlines: [],
        payments: [],
        fuel: { enabled: true, firstDate: null, lastDate: null, totals: [], entries: [] },
        costs: [],
      }),
      { includeFuelList: false },
    ),
  );
  for (const message of [
    'Nessun intervento registrato.',
    'Nessun lavoro.',
    'Nessuna scadenza aperta.',
    'Nessun pagamento registrato.',
    'Nessun rifornimento registrato.',
    'Nessuna spesa registrata.',
  ]) {
    expect(text).toContain(message);
  }
});

test("foto dell'auto (P62): solo un'immagine incorporata, in cima", () => {
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  expect(buildReportHtml(data(), { includeFuelList: false, vehiclePhoto: photo })).toContain(`<img class="car" src="${photo}"`);
  expect(buildReportHtml(data(), { includeFuelList: false })).not.toContain('<img');
  expect(buildReportHtml(data(), { includeFuelList: false, vehiclePhoto: 'https://example.com/a.jpg' })).not.toContain('<img');
  expect(buildReportHtml(data(), { includeFuelList: false, vehiclePhoto: 'data:image/jpeg;base64,x" onerror="y' })).not.toContain('<img');
});
