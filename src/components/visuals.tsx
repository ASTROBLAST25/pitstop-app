/**
 * Cerchi con l'icona e il colore degli ambiti: ogni categoria di intervento/piano e ogni tipo
 * di scadenza ha un suo colore e una sua icona (le tabelle sono in theme/accents.ts).
 * Lo STATO (scaduto, in arrivo, OK) non si legge da qui ma dall'etichetta colorata.
 */
import { StyleSheet, View } from 'react-native';

import type { CostCategory } from '@/domain/costs';
import type { FuelKind } from '@/domain/fuel';
import type { AdminType } from '@/domain/schedule';
import { useCategoryInfo } from '@/state/app-state';
import { accentColor, adminColor, adminIcon, FUEL_ACCENTS, planIcon } from '@/theme/accents';
import { usePalette } from '@/theme/use-palette';

import { Icon, type IconName } from './ui';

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
  icon: planIconName = null,
  size,
}: {
  category: string;
  templateItemKey?: string | null;
  /** L'icona scelta per il lavoro o l'intervento (null = quella di partenza). Il colore resta del gruppo. */
  icon?: string | null;
  size?: number;
}) {
  const palette = usePalette();
  const categoryOf = useCategoryInfo();
  const icon = planIcon({ category, templateItemKey, icon: planIconName }, categoryOf);
  return <IconBubble icon={icon} color={accentColor(categoryOf(category).accent, palette)} size={size} />;
}

/** Cerchio con l'icona e il colore di un tipo di scadenza amministrativa. `icon`: quella scelta per «Altro» (P122). */
export function AdminBubble({ type, icon = null, size }: { type: AdminType; icon?: string | null; size?: number }) {
  const palette = usePalette();
  return <IconBubble icon={adminIcon(type, icon)} color={adminColor(type, palette)} size={size} />;
}

/** Cerchio con la pompa di benzina, del colore del carburante. */
export function FuelBubble({ fuel, size }: { fuel: FuelKind; size?: number }) {
  const palette = usePalette();
  return <IconBubble icon="local_gas_station" color={palette.accents[FUEL_ACCENTS[fuel]]} size={size} />;
}

/**
 * Cerchio di una categoria dei costi: quello della categoria di intervento o del tipo di
 * scadenza; il carburante ha la pompa di benzina, verde come la benzina nei Rifornimenti.
 */
export function CostBubble({ category, size }: { category: CostCategory; size?: number }) {
  const palette = usePalette();
  if (category === 'carburante') return <IconBubble icon="local_gas_station" color={palette.accents[FUEL_ACCENTS.benzina]} size={size} />;
  if (category === 'assicurazione' || category === 'bollo' || category === 'revisione') {
    return <AdminBubble type={category} size={size} />;
  }
  return <CategoryBubble category={category} size={size} />;
}

const styles = StyleSheet.create({
  bubble: { alignItems: 'center', justifyContent: 'center' },
});
