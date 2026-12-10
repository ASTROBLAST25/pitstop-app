/** «Scegli l'icona» (v1.1, P52): l'icona scelta va solo al modulo del lavoro da cui si è partiti. */
import { announceIconChosen, newIconRequest, onIconChosen } from '../icon-events';

describe('icona scelta da un modulo', () => {
  test('la riceve solo il modulo che l\'ha chiesta, e non più dopo averlo chiuso', () => {
    const first = newIconRequest();
    const second = newIconRequest();
    expect(first).not.toBe(second);
    const got: string[] = [];
    const stopFirst = onIconChosen(first, (icon) => got.push(`primo:${icon}`));
    const stopSecond = onIconChosen(second, (icon) => got.push(`secondo:${icon}`));
    announceIconChosen(first, 'filter_alt');
    expect(got).toEqual(['primo:filter_alt']);
    stopFirst();
    announceIconChosen(first, 'air');
    announceIconChosen('sconosciuta', 'air');
    expect(got).toEqual(['primo:filter_alt']);
    stopSecond();
  });
});
