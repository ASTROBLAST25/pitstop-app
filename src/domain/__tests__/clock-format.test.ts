/**
 * Test: data di oggi locale e formati italiani (SPEC.md §5.2, §11).
 */
import {
  isValidIsoDate,
  setNowProviderForTests,
  setSimulatedToday,
  today,
  toIsoDate,
} from '../clock';
import { formatDate, formatKm, groupThousands, parseIntegerInput } from '../format';

afterEach(() => {
  setSimulatedToday(null);
  setNowProviderForTests(null);
});

describe('oggi', () => {
  it('usa la data LOCALE anche subito dopo mezzanotte', () => {
    // 7 dicembre 2026 alle 00:30 ora locale: deve restare il 7, non il 6.
    setNowProviderForTests(() => new Date(2026, 11, 7, 0, 30));
    expect(today()).toBe('2026-12-07');
  });

  it("converte un Date nella sua data locale", () => {
    expect(toIsoDate(new Date(2027, 1, 28, 23, 59))).toBe('2027-02-28');
  });

  it('rispetta la data simulata', () => {
    setSimulatedToday('2027-03-15');
    expect(today()).toBe('2027-03-15');
  });

  it('rifiuta una data simulata non valida', () => {
    expect(() => setSimulatedToday('2027-02-30')).toThrow();
  });
});

describe('isValidIsoDate', () => {
  it.each([
    ['2026-12-07', true],
    ['2028-02-29', true],
    ['2027-02-29', false],
    ['2026-02-30', false],
    ['07/12/2026', false],
    ['2026-1-7', false],
  ])('%s → %s', (value, expected) => {
    expect(isValidIsoDate(value)).toBe(expected);
  });
});

describe('formati', () => {
  it('km con il punto delle migliaia', () => {
    expect(formatKm(193000)).toBe('193.000 km');
    expect(formatKm(0)).toBe('0 km');
    expect(groupThousands(1234567)).toBe('1.234.567');
  });

  it('date gg/mm/aaaa', () => {
    expect(formatDate('2026-12-07')).toBe('07/12/2026');
  });

  it.each([
    ['193000', 193000],
    ['193.000', 193000],
    [' 1 500 ', 1500],
    ['0', 0],
    ['1,5', null],
    ['abc', null],
    ['', null],
    ['-5', null],
  ])('parseIntegerInput(%j) → %j', (text, expected) => {
    expect(parseIntegerInput(text)).toBe(expected);
  });
});
