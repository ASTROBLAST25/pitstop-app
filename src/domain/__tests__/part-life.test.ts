import { elapsedText, partLifeTexts } from '../part-life';

const pads = { name: 'Pastiglie freni', serviceSlot: 'parte' as const };
const now = { date: '2026-12-28', km: 62_300 };
const service = (date: string, km: number) => ({ date, km });

describe('tempo passato tra due date', () => {
  it('scrive giorni, mesi e anni', () => {
    expect(elapsedText('2026-12-27', '2026-12-28')).toBe('1 giorno');
    expect(elapsedText('2026-12-01', '2026-12-28')).toBe('27 giorni');
    expect(elapsedText('2026-11-28', '2026-12-28')).toBe('1 mese');
    expect(elapsedText('2026-01-28', '2026-12-28')).toBe('11 mesi');
    expect(elapsedText('2025-12-28', '2026-12-28')).toBe('1 anno');
    expect(elapsedText('2024-01-10', '2026-02-14')).toBe('2 anni e 1 mese');
    expect(elapsedText('2023-10-28', '2026-12-28')).toBe('3 anni e 2 mesi');
  });

  it('non scrive niente per lo stesso giorno o per date al contrario', () => {
    expect(elapsedText('2026-12-28', '2026-12-28')).toBeNull();
    expect(elapsedText('2026-12-29', '2026-12-28')).toBeNull();
  });
});

describe('durata dei pezzi (P109)', () => {
  it('il più recente è in uso, gli altri sono durati fino a quello dopo', () => {
    const history = [service('2026-02-14', 51_800), service('2024-01-10', 20_800), service('2022-01-05', 1_800)];
    expect(partLifeTexts(pads, history, { ...history[0], source: 'intervento' }, now)).toEqual([
      'In uso da 10.500 km · 10 mesi',
      'Durata: 31.000 km · 2 anni e 1 mese',
      'Durata: 19.000 km · 2 anni',
    ]);
  });

  it('senza interventi non c\'è niente', () => {
    expect(partLifeTexts(pads, [], null, now)).toEqual([]);
  });

  it('appena montato: nessuna scritta', () => {
    expect(partLifeTexts(pads, [service('2026-12-28', 62_300)], null, now)).toEqual([null]);
  });

  it('due interventi lo stesso giorno con gli stessi km: nessuna scritta sul primo', () => {
    const same = [service('2026-02-14', 51_800), service('2026-02-14', 51_800)];
    expect(partLifeTexts(pads, same, null, now)[1]).toBeNull();
  });

  it('se i km non tornano o non si sanno resta solo il tempo', () => {
    const history = [service('2026-02-14', 20_000), service('2024-01-10', 20_800)];
    expect(partLifeTexts(pads, history, null, { ...now, km: null })).toEqual(['In uso da 10 mesi', 'Durata: 2 anni e 1 mese']);
  });

  it('con «Ultima volta» scritta a mano dopo l\'ultimo intervento, il pezzo è durato fino a lì', () => {
    const history = [service('2024-01-10', 20_800)];
    expect(partLifeTexts(pads, history, { date: '2026-02-14', km: 51_800, source: 'manuale' }, now)).toEqual([
      'Durata: 31.000 km · 2 anni e 1 mese',
    ]);
  });

  it('«Ultima volta» scritta a mano lo stesso giorno non chiude il pezzo in uso', () => {
    const history = [service('2026-02-14', 51_800)];
    expect(partLifeTexts(pads, history, { date: '2026-02-14', km: 51_805, source: 'manuale' }, now)).toEqual([
      'In uso da 10.500 km · 10 mesi',
    ]);
  });

  it('tagliando e controlli non sono pezzi', () => {
    const history = [service('2026-02-14', 51_800), service('2025-02-14', 36_800)];
    const expected = ['Fatto 10.500 km · 10 mesi fa', 'Rifatto dopo 15.000 km · 1 anno'];
    expect(partLifeTexts({ name: 'Il mio tagliando', serviceSlot: 'tagliando' }, history, null, now)).toEqual(expected);
    expect(partLifeTexts({ name: 'Controllo freni', serviceSlot: 'ogni' }, history, null, now)).toEqual(expected);
  });
});
