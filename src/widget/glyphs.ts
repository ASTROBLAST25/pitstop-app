/**
 * Caratteri delle icone (Material Symbols) che il widget può mostrare: quelle delle categorie
 * (già pronte e dell'utente), dei tipi di scadenza, dei piani dei modelli e dell'intestazione.
 * Sono gli stessi codici che usa l'app (expo-symbols), che però non li rende importabili:
 * un test controlla che siano uguali e che non ne manchi nessuno.
 */
import type { IconName } from '@/components/ui';

export const GLYPHS: Partial<Record<IconName, number>> = {
  ac_unit: 0xeb3b,
  air: 0xefd8,
  battery_charging_full: 0xe1a3,
  bolt: 0xea0b,
  build: 0xe869,
  car_repair: 0xea56,
  cleaning_services: 0xf0ff,
  directions_car: 0xe531,
  electrical_services: 0xf102,
  engineering: 0xea3d,
  event: 0xe878,
  fact_check: 0xf0c5,
  filter_alt: 0xef4f,
  handyman: 0xf10b,
  key: 0xe73c,
  label: 0xe892,
  lightbulb: 0xe0f0,
  local_car_wash: 0xe542,
  local_parking: 0xe54f,
  mode_fan: 0xf168,
  more_horiz: 0xe5d3,
  music_note: 0xe405,
  oil_barrel: 0xec15,
  payments: 0xef63,
  propane_tank: 0xec13,
  receipt_long: 0xef6e,
  settings: 0xe8b8,
  shield: 0xe9e0,
  speed: 0xe9e4,
  star: 0xe838,
  stop_circle: 0xef71,
  sunny: 0xe81a,
  thermostat: 0xf076,
  tire_repair: 0xebc8,
  toll: 0xe8e0,
  tune: 0xe429,
  verified_user: 0xe8e8,
  water_drop: 0xe798,
};

/** Il carattere dell'icona; se mancasse, quello di "label" (l'icona di riserva delle categorie). */
export function glyph(name: IconName): string {
  return String.fromCharCode(GLYPHS[name] ?? GLYPHS.label ?? 0x20);
}
