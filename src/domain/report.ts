/**
 * Report PDF di un veicolo (v1.1, SPEC.md §9.5): la pagina HTML che expo-print trasforma in un
 * PDF A4 da salvare, stampare o inviare.
 *
 * - Funzioni pure: i dati arrivano già letti da src/db/report.ts; stampa e condivisione sono in
 *   src/export/pdf.ts. "Oggi" arriva da fuori.
 * - Ogni testo scritto dall'utente (nome, descrizioni, officine, note…) passa da escapeHtml.
 * - Colori fissi da carta (sfondo bianco, testo scuro): il PDF è uguale con il tema chiaro o scuro.
 * - Niente foto. La targa c'è se è stata inserita. L'elenco dei rifornimenti è facoltativo; il
 *   riepilogo dei consumi c'è sempre.
 */
import type { IsoDate } from './clock';
import { costCategoryLabel, formatPercent, type YearCosts } from './costs';
import { deadlineTitle, doneVerb } from './deadline';
import {
  consumptionNote,
  consumptionSegments,
  FUEL_KIND_LABELS,
  FUEL_KINDS,
  fuelKindsFor,
  formatConsumption,
  neededForConsumption,
  formatLiters,
  formatPricePerLiter,
  totalConsumption,
  type Consumption,
  type ConsumptionEntry,
  type FuelEntry,
  type FuelKind,
} from './fuel';
import { formatDate, formatEuro, formatKm, groupThousands, withArticle } from './format';
import { describeInterval } from './plan';
import {
  adminFeminine,
  capitalize,
  describeRecurrence,
  statusLabel,
  type AdminSchedule,
  type AdminType,
  type DueStatus,
  type PlanBase,
  type PlanSchedule,
} from './schedule';
import { categoryLabel } from './service';
import { FUEL_LABELS, type FuelType } from './vehicle';

/** Pagina A4 in punti (72 per pollice), come la vuole expo-print: 210 × 297 mm. */
export const REPORT_PAGE = { width: 595, height: 842 } as const;

export interface ReportVehicle {
  name: string;
  make: string;
  model: string;
  year: number | null;
  fuelType: FuelType;
  plate: string | null;
  registrationDate: IsoDate | null;
  archived: boolean;
  /** Foto dell'auto (v1.4, P62): nome del file; la foto vera arriva in ReportOptions.vehiclePhoto. */
  photoFile?: string | null;
}

export interface ReportService {
  date: IsoDate;
  km: number;
  category: string;
  title: string;
  workshop: string | null;
  costCents: number | null;
  notes: string | null;
}

export interface ReportPlan {
  name: string;
  /** «Scaduta» (i lavori) o «Scaduto» (il tagliando). */
  feminine?: boolean;
  intervalKm: number | null;
  intervalMonths: number | null;
  active: boolean;
  base: PlanBase | null;
  /** null per i piani disattivati. */
  schedule: PlanSchedule | null;
}

export interface ReportDeadline {
  type: AdminType;
  title: string | null;
  dueDate: IsoDate | null;
  isEstimated: boolean;
  recurrenceMonths: number | null;
  schedule: AdminSchedule;
}

/** Scadenza già pagata o fatta (storico). */
export interface ReportPayment {
  type: AdminType;
  title: string | null;
  doneDate: IsoDate | null;
  amountCents: number | null;
}

/** Riepilogo di un carburante su tutti i rifornimenti registrati. */
export interface ReportFuelTotal {
  fuel: FuelKind;
  count: number;
  litersCl: number;
  spentCents: number;
  /** null se non c'è un tratto tra due pieni che dica qualcosa (P113). */
  consumption: Consumption | null;
  note: string | null;
}

export type ReportFuelEntry = Pick<FuelEntry, 'date' | 'km' | 'fuel' | 'litersCl' | 'totalCents' | 'isFull' | 'station'>;

export interface ReportFuel {
  /** false per i veicoli "Altro" (metano, elettrico…): il registro dei rifornimenti non c'è. */
  enabled: boolean;
  firstDate: IsoDate | null;
  lastDate: IsoDate | null;
  totals: ReportFuelTotal[];
  /** Dal più recente. */
  entries: ReportFuelEntry[];
}

export interface ReportData {
  today: IsoDate;
  vehicle: ReportVehicle;
  currentKm: { km: number; date: IsoDate } | null;
  /** Dal più recente. */
  services: ReportService[];
  /** Attivi per urgenza, poi i disattivati. */
  plans: ReportPlan[];
  /** Scadenze aperte, per urgenza. */
  deadlines: ReportDeadline[];
  /** Pagate o fatte, dalla più recente. */
  payments: ReportPayment[];
  fuel: ReportFuel;
  /** Solo gli anni con almeno una spesa, dal più recente. */
  costs: YearCosts[];
}

export interface ReportOptions {
  /** Elenco completo dei rifornimenti (spento di solito). */
  includeFuelList: boolean;
  /** Foto dell'auto come "data:image/jpeg;base64,…" (v1.4, P62); se manca, niente foto. */
  vehiclePhoto?: string | null;
}

/* ---------- Testi ---------- */

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Testo sicuro dentro l'HTML: `<b>` resta scritto così e non diventa grassetto. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** "pitstop-report-punto-20261208.pdf": nome del veicolo senza accenti, spazi o simboli. Mai la targa. */
export function reportFileName(vehicleName: string, today: IsoDate): string {
  const slug = vehicleName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `pitstop-report-${slug || 'veicolo'}-${today.replace(/-/g, '')}.pdf`;
}

/**
 * Riepilogo per carburante di tutti i rifornimenti: quanti, litri, spesa e consumo medio
 * (pieno-a-pieno, §7.6). Prima i carburanti del veicolo (per le bifuel il GPL), poi quelli usati
 * in passato. Solo i carburanti con almeno un rifornimento.
 */
export function reportFuelTotals(
  entries: readonly (ConsumptionEntry & { totalCents: number })[],
  vehicleFuel: FuelType,
): ReportFuelTotal[] {
  const segments = consumptionSegments(entries);
  const kinds = fuelKindsFor(vehicleFuel);
  const rank = (f: FuelKind) => (kinds.includes(f) ? kinds.indexOf(f) : kinds.length + FUEL_KINDS.indexOf(f));
  return FUEL_KINDS.filter((fuel) => entries.some((e) => e.fuel === fuel))
    .sort((a, b) => rank(a) - rank(b))
    .map((fuel) => {
      const own = entries.filter((e) => e.fuel === fuel);
      const ownSegments = segments.filter((s) => s.fuel === fuel);
      return {
        fuel,
        count: own.length,
        litersCl: own.reduce((sum, e) => sum + e.litersCl, 0),
        spentCents: own.reduce((sum, e) => sum + e.totalCents, 0),
        consumption: totalConsumption(ownSegments),
        note: consumptionNote(vehicleFuel, entries, ownSegments),
      };
    });
}

/* ---------- Pezzi di HTML ---------- */

const DASH = '—';
const e = escapeHtml;

/** Cella: testo già pronto per l'HTML. */
type Cell = { html: string; className?: string };
const text = (value: string, className?: string): Cell => ({ html: e(value), className });
const num = (value: string): Cell => ({ html: e(value), className: 'num' });

function table(headers: readonly (string | Cell)[], rows: readonly (readonly Cell[])[], footer?: readonly Cell[]): string {
  const th = (h: string | Cell) =>
    typeof h === 'string' ? `<th>${e(h)}</th>` : `<th class="${h.className ?? ''}">${h.html}</th>`;
  const td = (c: Cell) => (c.className ? `<td class="${c.className}">${c.html}</td>` : `<td>${c.html}</td>`);
  const body = rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('');
  const foot = footer ? `<tr class="total">${footer.map(td).join('')}</tr>` : '';
  return `<table><thead><tr>${headers.map(th).join('')}</tr></thead><tbody>${body}${foot}</tbody></table>`;
}

const empty = (message: string) => `<p class="empty">${e(message)}</p>`;

/** Stato colorato (con la parola, mai solo il colore). */
function statusCell(status: DueStatus | 'off', label: string): Cell {
  const tone = status === 'scaduto' ? 'bad' : status === 'probabile' || status === 'in_arrivo' ? 'warn' : 'plain';
  return { html: e(label), className: `status ${tone}` };
}

function section(title: string, body: string): string {
  return `<section><h2>${e(title)}</h2>${body}</section>`;
}

/* ---------- Sezioni ---------- */

function vehicleSection(data: ReportData): string {
  const v = data.vehicle;
  const rows: [string, string][] = [];
  const makeModel = `${v.make} ${v.model}`.trim();
  if (makeModel) rows.push(['Marca e modello', makeModel]);
  if (v.year !== null) rows.push(['Anno', String(v.year)]);
  rows.push(['Alimentazione', FUEL_LABELS[v.fuelType]]);
  if (v.plate) rows.push(['Targa', v.plate]);
  if (v.registrationDate) rows.push(['Immatricolazione', formatDate(v.registrationDate)]);
  rows.push([
    'Km attuali',
    data.currentKm ? `${formatKm(data.currentKm.km)} (${withArticle('al', data.currentKm.date)})` : 'Non inseriti',
  ]);
  if (v.archived) rows.push(['Stato', 'Archiviata']);
  const body = rows.map(([k, val]) => `<tr><th>${e(k)}</th><td>${e(val)}</td></tr>`).join('');
  return section('Auto', `<table class="kv"><tbody>${body}</tbody></table>`);
}

function servicesSection(services: readonly ReportService[]): string {
  if (services.length === 0) return section('Interventi', empty('Nessun intervento registrato.'));
  const rows = services.map((s): Cell[] => [
    text(formatDate(s.date), 'nowrap'),
    num(groupThousands(s.km)),
    text(categoryLabel(s.category)),
    { html: e(s.title) + (s.notes ? `<div class="notes">${e(s.notes)}</div>` : '') },
    text(s.workshop ?? DASH),
    num(s.costCents !== null ? formatEuro(s.costCents) : DASH),
  ]);
  const total = services.reduce((sum, s) => sum + (s.costCents ?? 0), 0);
  const count = services.length === 1 ? '1 intervento' : `${services.length} interventi`;
  return section(
    'Interventi',
    table(
      ['Data', { html: 'Km', className: 'num' }, 'Tipo', 'Descrizione', 'Officina', { html: 'Costo', className: 'num' }],
      rows,
      [{ html: `Totale (${e(count)})` }, text(''), text(''), text(''), text(''), num(formatEuro(total))],
    ),
  );
}

/** Numero e unità sempre sulla stessa riga: "12 mesi", "195.000 km". */
const keepUnits = (value: string) => value.replace(/ (km|mesi|mese)\b/g, '\u00a0$1');

/** Data e km su due righe: "20/06/2027" e "o 195.000 km". */
function planNext(schedule: PlanSchedule): string {
  if (schedule.status === 'da_completare') return e(DASH);
  const lines: string[] = [];
  if (schedule.dueDate !== null) lines.push(formatDate(schedule.dueDate));
  if (schedule.dueKm !== null) lines.push(`${lines.length > 0 ? 'o ' : ''}${keepUnits(formatKm(schedule.dueKm))}`);
  let html = lines.map(e).join('<br>');
  if (schedule.estDueDate !== null) html += `<div class="sub">${e(`km stimati ${withArticle('il', schedule.estDueDate)}`)}</div>`;
  return html;
}

function plansSection(plans: readonly ReportPlan[]): string {
  if (plans.length === 0) return section('Lavori programmati', empty('Nessun lavoro.'));
  const rows = plans.map((p): Cell[] => {
    const last = p.base
      ? [formatDate(p.base.date), ...(p.base.km !== null ? [keepUnits(formatKm(p.base.km))] : [])].map(e).join('<br>')
      : e(DASH);
    const status = p.schedule
      ? statusCell(p.schedule.status, statusLabel(p.schedule.status, { feminine: p.feminine, dueToday: p.schedule.dueToday }))
      : statusCell('off', 'In pausa');
    return [
      text(p.name),
      text(keepUnits(describeInterval(p).replace(/^ogni /, ''))),
      { html: last, className: 'nowrap' },
      { html: p.schedule ? planNext(p.schedule) : e(DASH), className: 'nowrap' },
      status,
    ];
  });
  return section('Lavori programmati', table(['Lavoro', 'Ogni', 'Ultima volta', 'Prossima', 'Stato'], rows));
}

function deadlinesSection(deadlines: readonly ReportDeadline[], payments: readonly ReportPayment[]): string {
  const open =
    deadlines.length === 0
      ? empty('Nessuna scadenza aperta.')
      : table(
          ['Scadenza', 'Data', 'Si ripete', 'Stato'],
          deadlines.map((d): Cell[] => [
            text(deadlineTitle(d)),
            text(d.dueDate ? `${formatDate(d.dueDate)}${d.isEstimated ? ' (stimata)' : ''}` : DASH),
            text(describeRecurrence(d.recurrenceMonths)),
            statusCell(d.schedule.status, statusLabel(d.schedule.status, { feminine: adminFeminine(d.type), dueToday: d.schedule.dueToday })),
          ]),
        );

  let history: string;
  if (payments.length === 0) history = empty('Nessun pagamento registrato.');
  else {
    const total = payments.reduce((sum, p) => sum + (p.amountCents ?? 0), 0);
    history = table(
      ['Data', 'Voce', 'Esito', { html: 'Importo', className: 'num' }],
      payments.map((p): Cell[] => [
        text(p.doneDate ? formatDate(p.doneDate) : DASH, 'nowrap'),
        text(deadlineTitle(p)),
        text(doneVerb(p.type).past),
        num(p.amountCents !== null ? formatEuro(p.amountCents) : DASH),
      ]),
      // Il totale solo se almeno una voce ha l'importo (le revisioni dello storico spesso non ce l'hanno).
      payments.some((p) => p.amountCents !== null) ? [{ html: 'Totale' }, text(''), text(''), num(formatEuro(total))] : undefined,
    );
  }
  return section('Scadenze', `${open}<h3>Pagamenti e scadenze fatte</h3>${history}`);
}

function fuelSection(fuel: ReportFuel, includeList: boolean): string {
  if (fuel.totals.length === 0) {
    return section(
      'Rifornimenti',
      empty(fuel.enabled ? 'Nessun rifornimento registrato.' : 'Il registro dei rifornimenti non si usa con questa alimentazione.'),
    );
  }
  const period =
    fuel.firstDate && fuel.lastDate ? `<p class="muted">${e(withArticle('Dal', fuel.firstDate))} ${e(withArticle('al', fuel.lastDate))}.</p>` : '';
  const withGpl = fuel.totals.some((t) => t.fuel === 'gpl');
  const rows = fuel.totals.map((t): Cell[] => [
    text(FUEL_KIND_LABELS[t.fuel]),
    num(groupThousands(t.count)),
    num(formatLiters(t.litersCl)),
    num(formatEuro(t.spentCents)),
    text(t.consumption ? formatConsumption(t.consumption) : capitalize(neededForConsumption(t.fuel, withGpl)), t.consumption ? 'nowrap' : 'muted'),
  ]);
  const footer: Cell[] | undefined =
    fuel.totals.length > 1
      ? [
          { html: 'Totale' },
          num(groupThousands(fuel.totals.reduce((s, t) => s + t.count, 0))),
          text(''),
          num(formatEuro(fuel.totals.reduce((s, t) => s + t.spentCents, 0))),
          text(''),
        ]
      : undefined;
  const summary = table(
    [
      'Carburante',
      { html: 'Rifornimenti', className: 'num' },
      { html: 'Litri', className: 'num' },
      { html: 'Spesa', className: 'num' },
      'Consumo medio',
    ],
    rows,
    footer,
  );
  const notes = fuel.totals
    .filter((t) => t.note)
    .map((t) => `<p class="small muted">${e(`${FUEL_KIND_LABELS[t.fuel]}: ${t.note}`)}</p>`)
    .join('');

  let list = '';
  if (includeList) {
    list =
      '<h3>Elenco dei rifornimenti</h3>' +
      table(
        [
          'Data',
          { html: 'Km', className: 'num' },
          'Carburante',
          { html: 'Litri', className: 'num' },
          { html: 'Importo', className: 'num' },
          { html: 'Prezzo', className: 'num' },
          'Pieno',
          'Distributore',
        ],
        fuel.entries.map((f): Cell[] => [
          text(formatDate(f.date), 'nowrap'),
          num(groupThousands(f.km)),
          text(FUEL_KIND_LABELS[f.fuel]),
          num(formatLiters(f.litersCl)),
          num(formatEuro(f.totalCents)),
          num(formatPricePerLiter(f.totalCents, f.litersCl)),
          text(f.isFull ? 'Sì' : 'No'),
          text(f.station ?? DASH),
        ]),
      );
  }
  return section('Rifornimenti', period + summary + notes + list);
}

function costsSection(costs: readonly YearCosts[]): string {
  if (costs.length === 0) return section('Costi', empty('Nessuna spesa registrata.'));
  const intro = '<p class="muted">Interventi, rifornimenti e scadenze pagate, alla data della spesa.</p>';
  const total = costs.reduce((sum, y) => sum + y.totalCents, 0);
  const years = table(
    ['Anno', { html: 'Voci', className: 'num' }, { html: 'Totale', className: 'num' }],
    costs.map((y): Cell[] => [text(String(y.year)), num(groupThousands(y.count)), num(formatEuro(y.totalCents))]),
    costs.length > 1 ? [{ html: 'Totale' }, num(groupThousands(costs.reduce((s, y) => s + y.count, 0))), num(formatEuro(total))] : undefined,
  );
  const byCategory = costs
    .map(
      (y) =>
        `<div class="keep"><h3>${e(`${y.year} per gruppo`)}</h3>` +
        table(
          ['Gruppo', { html: 'Importo', className: 'num' }, { html: 'Quota', className: 'num' }],
          y.categories.map((c): Cell[] => [
            text(costCategoryLabel(c.category)),
            num(formatEuro(c.cents)),
            num(formatPercent(c.percentTenths)),
          ]),
        ) +
        '</div>',
    )
    .join('');
  return section('Costi', intro + years + byCategory);
}

/* ---------- Pagina ---------- */

const CSS = `
@page { size: A4; margin: 14mm 13mm 16mm 13mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #ffffff; color: #1b1b1b; }
body { font-family: sans-serif; font-size: 9.5pt; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
header { border-bottom: 2pt solid #1F5FAF; padding-bottom: 6pt; margin-bottom: 4pt; }
.head { display: flex; align-items: center; gap: 10pt; }
.car { width: 46pt; height: 46pt; border-radius: 50%; object-fit: cover; flex: none; }
.brand { color: #1F5FAF; font-weight: 700; font-size: 9pt; letter-spacing: 0.04em; text-transform: uppercase; }
h1 { font-size: 20pt; margin: 2pt 0 2pt; }
h2 { font-size: 13pt; color: #1F5FAF; margin: 16pt 0 6pt; padding-bottom: 2pt; border-bottom: 0.75pt solid #b9c9e2; break-after: avoid; page-break-after: avoid; }
h3 { font-size: 10.5pt; margin: 10pt 0 4pt; break-after: avoid; page-break-after: avoid; }
p { margin: 3pt 0; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
th { text-align: left; font-weight: 600; font-size: 8pt; color: #4a4a4a; border-bottom: 0.75pt solid #8a8a8a; padding: 3pt 4pt; }
td { padding: 3pt 4pt; border-bottom: 0.5pt solid #dcdcdc; vertical-align: top; }
.kv th { width: 32%; font-size: 9.5pt; font-weight: 400; color: #4a4a4a; border-bottom: 0.5pt solid #dcdcdc; }
.kv td { font-weight: 600; }
.num { text-align: right; white-space: nowrap; }
td.num + td:not(.num), th.num + th:not(.num) { padding-left: 12pt; }
.nowrap { white-space: nowrap; }
.muted { color: #5f5f5f; }
.small { font-size: 8pt; }
.sub { font-size: 8pt; color: #5f5f5f; }
.notes { white-space: pre-wrap; font-size: 8pt; color: #5f5f5f; margin-top: 2pt; }
.empty { color: #5f5f5f; font-style: italic; }
.total td { font-weight: 700; border-top: 0.75pt solid #8a8a8a; border-bottom: none; }
.total { break-before: avoid; page-break-before: avoid; }
.status { white-space: nowrap; font-weight: 600; }
.status.bad { color: #b3261e; }
.status.warn { color: #8a5300; }
.keep { break-inside: avoid; page-break-inside: avoid; }
footer { margin-top: 20pt; padding-top: 5pt; border-top: 0.5pt solid #c4c4c4; font-size: 8pt; color: #5f5f5f; }
`;

/** Foto dell'auto in cima (v1.4, P62): solo un JPEG o PNG incorporato, mai un indirizzo esterno. */
function carPhoto(photo: string | null | undefined): string {
  if (!photo || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(photo)) return '';
  return `<img class="car" src="${photo}" alt="">`;
}

/** La pagina completa del report, pronta per expo-print. */
export function buildReportHtml(data: ReportData, options: ReportOptions): string {
  const title = `Report ${data.vehicle.name}`;
  return [
    '<!DOCTYPE html><html lang="it"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${e(title)}</title><style>${CSS}</style></head><body>`,
    `<header><div class="head">${carPhoto(options.vehiclePhoto)}<div>`,
    `<div class="brand">PitStop · Report dell'auto</div><h1>${e(data.vehicle.name)}</h1>`,
    `<div class="muted">Situazione ${e(withArticle('al', data.today))}</div></div></div></header>`,
    vehicleSection(data),
    servicesSection(data.services),
    plansSection(data.plans),
    deadlinesSection(data.deadlines, data.payments),
    fuelSection(data.fuel, options.includeFuelList),
    costsSection(data.costs),
    `<footer>Creato con PitStop ${e(withArticle('il', data.today))}</footer>`,
    '</body></html>',
  ].join('');
}
