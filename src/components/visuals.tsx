/**
 * Icone e colori degli ambiti: ogni categoria di intervento/piano e ogni tipo di scadenza
 * ha un suo colore (es. olio e filtri marrone, impianto GPL azzurro, freni rosa), e i piani
 * del modello hanno ciascuno la sua icona (olio, filtro aria, filtro abitacolo…).
 * Lo STATO (scaduto, in arrivo, OK) non si legge da qui ma dall'etichetta colorata.
 */
import { StyleSheet, View } from 'react-native';

import type { CostCategory } from '@/domain/costs';
import type { FuelKind } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';
import { categoryIcon } from '@/domain/service';
import { useCategoryInfo } from '@/state/app-state';
import type { AccentName, Palette } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { Icon, type IconName } from './ui';

const CATEGORY_ACCENTS: Record<string, AccentName | null> = {
  tagliando: 'blue',
  olio_filtri: 'brown',
  candele: 'purple',
  gomme: 'slate',
  freni: 'pink',
  distribuzione: 'indigo',
  batteria: 'olive',
  impianto_gpl: 'sky',
  carrozzeria: 'teal',
  altro: null,
};

const ADMIN_ACCENTS: Record<AdminType, AccentName | null> = {
  assicurazione: 'teal',
  bollo: 'olive',
  revisione: 'purple',
  serbatoio_gpl: 'sky',
  // Come la categoria Gomme degli interventi: il colore è dell'ambito.
  gomme_invernali: 'slate',
  gomme_estive: 'slate',
  altro: 'slate',
};

/** Carburanti: GPL azzurro come l'impianto GPL, benzina verde oliva, diesel grigio ardesia. */
const FUEL_ACCENTS: Record<FuelKind, AccentName> = {
  benzina: 'olive',
  diesel: 'slate',
  gpl: 'sky',
};

export const ADMIN_ICONS: Record<AdminType, IconName> = {
  assicurazione: 'verified_user',
  bollo: 'payments',
  revisione: 'fact_check',
  serbatoio_gpl: 'propane_tank',
  gomme_invernali: 'ac_unit',
  gomme_estive: 'sunny',
  altro: 'event',
};

/** Icone dei singoli piani dei modelli (template_item_key), per distinguerli tra loro. */
const PLAN_ITEM_ICONS: Record<string, IconName> = {
  tagliando: 'build',
  olio: 'oil_barrel',
  candele: 'bolt',
  'filtro-aria': 'air',
  'filtro-abitacolo': 'mode_fan',
  'filtro-gpl': 'filter_alt',
  punterie: 'tune',
  'liquido-freni': 'water_drop',
  distribuzione: 'settings',
  'cinghia-servizi': 'settings',
  'liquido-refrigerante': 'thermostat',
};

export function categoryColor(category: string, palette: Palette): string {
  const accent = CATEGORY_ACCENTS[category];
  return accent ? palette.accents[accent] : palette.muted;
}

export function adminColor(type: AdminType, palette: Palette): string {
  const accent = ADMIN_ACCENTS[type];
  return accent ? palette.accents[accent] : palette.muted;
}

/** Icona del piano: quella della sua voce del modello, altrimenti quella della categoria. */
export function planIcon(
  plan: { category: string; templateItemKey: string | null },
  iconOf: (category: string) => IconName = categoryIcon,
): IconName {
  return (plan.templateItemKey && PLAN_ITEM_ICONS[plan.templateItemKey]) || iconOf(plan.category);
}

/** Icona dentro un cerchio colorato tenue, dello stesso colore dell'icona. */
export function IconBubble({ icon, color, size = 40 }: { icon: IconName; color: string; size?: number }) {
  return (
    <View
      style={[
        styles.bubble,
        // Il colore dell'ambito con trasparenza (~15%): "#RRGGBB" + "26".
        { width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}26` },
      ]}>
      <Icon name={icon} size={Math.round(size * 0.55)} color={color} />
    </View>
  );
}

/** Cerchio con l'icona e il colore di una categoria di intervento o piano. */
export function CategoryBubble({
  category,
  templateItemKey = null,
  size,
}: {
  category: string;
  templateItemKey?: string | null;
  size?: number;
}) {
  const palette = usePalette();
  const categoryOf = useCategoryInfo();
  const icon = planIcon({ category, templateItemKey }, (key) => categoryOf(key).icon);
  return <IconBubble icon={icon} color={categoryColor(category, palette)} size={size} />;
}

/** Cerchio con l'icona e il colore di un tipo di scadenza amministrativa. */
export function AdminBubble({ type, size }: { type: AdminType; size?: number }) {
  const palette = usePalette();
  return <IconBubble icon={ADMIN_ICONS[type]} color={adminColor(type, palette)} size={size} />;
}

/** Cerchio con la pompa di benzina, del colore del carburante. */
export function FuelBubble({ fuel, size }: { fuel: FuelKind; size?: number }) {
  const palette = usePalette();
  return <IconBubble icon="local_gas_station" color={palette.accents[FUEL_ACCENTS[fuel]]} size={size} />;
}

/**
 * Cerchio di una categoria dei costi: quello della categoria di intervento o del tipo di
 * scadenza; il carburante ha la pompa di benzina.
 */
export function CostBubble({ category, size }: { category: CostCategory; size?: number }) {
  const palette = usePalette();
  if (category === 'carburante') return <IconBubble icon="local_gas_station" color={palette.accents.indigo} size={size} />;
  if (category === 'assicurazione' || category === 'bollo' || category === 'revisione') {
    return <AdminBubble type={category} size={size} />;
  }
  return <CategoryBubble category={category} size={size} />;
}

const styles = StyleSheet.create({
  bubble: { alignItems: 'center', justifyContent: 'center' },
});
