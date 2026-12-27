/** Le icone del widget (v1.1, SPEC.md §9.7) hanno gli stessi caratteri dell'app e non ne manca nessuna. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CUSTOM_CATEGORY_ICONS } from '@/domain/categories';
import { SERVICE_CATEGORIES } from '@/domain/service';
import { ADMIN_ICONS, PLAN_ITEM_ICONS } from '@/theme/accents';
import { DRAWN_ICON_NAMES, DRAWN_ICON_URIS, drawnSvg, isDrawnIcon } from '@/theme/drawn-icons';

import { glyph, GLYPHS } from '../glyphs';

const SYMBOLS: Record<string, number> = JSON.parse(
  readFileSync(join(process.cwd(), 'node_modules', 'expo-symbols', 'build', 'android', 'symbols.json'), 'utf8'),
);

describe('widget: caratteri delle icone', () => {
  test('sono gli stessi che usa l\'app (expo-symbols)', () => {
    for (const [name, code] of Object.entries(GLYPHS)) expect([name, code]).toEqual([name, SYMBOLS[name]]);
  });

  test('ci sono tutte le icone che il widget può mostrare', () => {
    const used = [
      ...Object.values(ADMIN_ICONS),
      ...Object.values(PLAN_ITEM_ICONS),
      ...SERVICE_CATEGORIES.map((c) => c.icon),
      ...CUSTOM_CATEGORY_ICONS,
      'label',
      'event',
      'directions_car',
    ];
    expect(used.filter((name) => !(name in GLYPHS) && !isDrawnIcon(name))).toEqual([]);
  });

  test('le icone disegnate dall\'app: nel colore chiesto per il widget, lo stesso disegno per l\'app', () => {
    for (const name of DRAWN_ICON_NAMES) {
      const svg = drawnSvg(name, '#123456');
      expect(svg).toContain('="#123456"');
      expect(svg).not.toMatch(/COLOR|currentColor|undefined|NaN/);
      // Un nome dei Material Symbols non deve finire coperto da un disegno.
      expect([name, name in SYMBOLS]).toEqual([name, false]);
      const app = Buffer.from(DRAWN_ICON_URIS[name].split(',')[1], 'base64').toString('utf8');
      expect(app).toBe(drawnSvg(name, '#000000'));
    }
    expect(isDrawnIcon('toString')).toBe(false);
  });

  test('un\'icona che non c\'è diventa quella di riserva', () => {
    expect(glyph('home')).toBe(glyph('label'));
    expect(glyph('payments')).toBe(String.fromCharCode(SYMBOLS.payments));
  });
});
