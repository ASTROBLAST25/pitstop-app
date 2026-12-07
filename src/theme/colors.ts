/**
 * Tema centralizzato: TUTTI i colori dell'app passano da qui (SPEC.md §4.1 e §10).
 * Il tema chiaro o scuro segue quello del telefono.
 * Colori degli stati: rosso = scaduto, arancio = in arrivo, grigio = da completare, verde = OK.
 */
export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  primary: string;
  onPrimary: string;
  danger: string;
  onDanger: string;
  warning: string;
  success: string;
  muted: string;
}

export const LIGHT: Palette = {
  background: '#F3F5F8',
  surface: '#FFFFFF',
  surfaceAlt: '#E7ECF3',
  border: '#D3DAE4',
  text: '#111827',
  textSecondary: '#4B5563',
  primary: '#1F5FAF',
  onPrimary: '#FFFFFF',
  danger: '#B42318',
  onDanger: '#FFFFFF',
  warning: '#B54708',
  success: '#067647',
  muted: '#6B7280',
};

export const DARK: Palette = {
  background: '#0E1116',
  surface: '#1A1F27',
  surfaceAlt: '#252C36',
  border: '#343D4A',
  text: '#F3F4F6',
  textSecondary: '#AEB6C2',
  primary: '#7FB2F0',
  onPrimary: '#0B1F3A',
  danger: '#F97066',
  onDanger: '#2A0603',
  warning: '#FDB022',
  success: '#47CD89',
  muted: '#9CA3AF',
};

export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
