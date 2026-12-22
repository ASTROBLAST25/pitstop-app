import { nextAddButtonHidden } from '../add-button';

describe('pulsante «+» che si nasconde scorrendo', () => {
  const end = 1000;

  it('si nasconde in giù e torna in su', () => {
    expect(nextAddButtonHidden({ previous: 200, offset: 260, end })).toBe(true);
    expect(nextAddButtonHidden({ previous: 260, offset: 200, end })).toBe(false);
  });

  it('ignora gli spostamenti piccoli', () => {
    expect(nextAddButtonHidden({ previous: 200, offset: 205, end })).toBeNull();
    expect(nextAddButtonHidden({ previous: 205, offset: 200, end })).toBeNull();
  });

  it('si vede sempre in cima, in fondo e quando non c’è niente da scorrere', () => {
    expect(nextAddButtonHidden({ previous: 100, offset: 0, end })).toBe(false);
    expect(nextAddButtonHidden({ previous: 900, offset: 1000, end })).toBe(false);
    expect(nextAddButtonHidden({ previous: 0, offset: 0, end: -300 })).toBe(false);
  });
});
