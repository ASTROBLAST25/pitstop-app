/**
 * Tema centralizzato: TUTTI i colori dell'app passano da qui (SPEC.md §4.1 e §10).
 * Il tema chiaro o scuro segue quello del telefono.
 * Colori degli stati: rosso = scaduto, arancio = in arrivo, grigio = da completare, verde = OK.
 * Colori degli ambiti (accents): distinguono a colpo d'occhio di cosa si tratta (olio e filtri,
 * impianto GPL, assicurazione…). Sono scelti lontani da rosso, arancio e verde per non
 * confondersi con gli stati.
 */
export type AccentName = 'blue' | 'indigo' | 'purple' | 'pink' | 'teal' | 'sky' | 'brown' | 'slate' | 'olive';

/**
 * I 9 colori degli ambiti con il loro nome, nell'ordine in cui si scelgono per una categoria
 * (v1.1, SPEC.md §6.2 "Categorie"); il nome serve a TalkBack.
 */
export const ACCENT_CHOICES: readonly { name: AccentName; label: string }[] = [
  { name: 'blue', label: 'Blu' },
  { name: 'sky', label: 'Azzurro' },
  { name: 'teal', label: 'Verde acqua' },
  { name: 'olive', label: 'Verde oliva' },
  { name: 'brown', label: 'Marrone' },
  { name: 'pink', label: 'Rosa' },
  { name: 'purple', label: 'Viola' },
  { name: 'indigo', label: 'Indaco' },
  { name: 'slate', label: 'Ardesia' },
];

export function isAccentName(value: unknown): value is AccentName {
  return typeof value === 'string' && ACCENT_CHOICES.some((c) => c.name === value);
}

export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  /** Bordo dei campi da compilare: più scuro di `border`, contrasto almeno 3 a 1 (22/12/2026). */
  fieldBorder: string;
  text: string;
  textSecondary: string;
  primary: string;
  onPrimary: string;
  danger: string;
  onDanger: string;
  warning: string;
  success: string;
  muted: string;
  accents: Record<AccentName, string>;
}

export const LIGHT: Palette = {
  background: '#F3F5F8',
  surface: '#FFFFFF',
  surfaceAlt: '#E7ECF3',
  border: '#D3DAE4',
  fieldBorder: '#7F8A9A',
  text: '#111827',
  textSecondary: '#4B5563',
  primary: '#1F5FAF',
  onPrimary: '#FFFFFF',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  warning: '#B54708',
  success: '#067647',
  muted: '#6B7280',
  accents: {
    blue: '#1F5FAF',
    indigo: '#4338CA',
    purple: '#7E3AA8',
    pink: '#B4236B',
    teal: '#0F766E',
    sky: '#0369A1',
    brown: '#8B5A2B',
    slate: '#475467',
    olive: '#5B6B0F',
  },
};

export const DARK: Palette = {
  background: '#0E1116',
  surface: '#1A1F27',
  surfaceAlt: '#252C36',
  border: '#343D4A',
  fieldBorder: '#6B7686',
  text: '#F3F4F6',
  textSecondary: '#AEB6C2',
  primary: '#7FB2F0',
  onPrimary: '#0B1F3A',
  danger: '#F97066',
  onDanger: '#2A0603',
  warning: '#FDB022',
  success: '#47CD89',
  muted: '#9CA3AF',
  accents: {
    blue: '#7FB2F0',
    indigo: '#A5B4FC',
    purple: '#D0A6F5',
    pink: '#F58DBE',
    teal: '#5EEAD4',
    sky: '#7DD3FC',
    brown: '#E0AF7E',
    slate: '#B0BAC9',
    olive: '#C5D86D',
  },
};

export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
