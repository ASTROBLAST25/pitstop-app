/**
 * Scelta dell'icona e del colore (v1.1). L'icona serve ai lavori e ai gruppi creati dall'utente, il
 * colore ai gruppi (PROGETTO-LAVORI-10-12-2026: il colore lo dà il gruppo, l'icona è di ogni lavoro).
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { CATEGORY_ICON_GROUPS, iconLabel, isCustomCategoryIcon, isOfferedCategoryIcon } from '@/domain/categories';
import { isPlanIcon } from '@/theme/accents';
import { ACCENT_CHOICES, RADIUS, SPACING, type AccentName } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Icon, type IconName } from './ui';
import { IconBubble } from './visuals';

/**
 * Le icone a gruppi, con un titolo. `start`: l'icona di partenza; se non è tra quelle proposte
 * (es. il sole delle gomme estive) compare per prima in un gruppo a parte, per poterla riscegliere.
 * Lo stesso per l'icona scelta adesso, se non è tra quelle proposte (RETIRED_CATEGORY_ICONS, o il disegno di un lavoro).
 */
export function IconPicker({
  value,
  onChange,
  color,
  start = null,
}: {
  value: string;
  onChange: (icon: IconName) => void;
  /** Il colore dell'icona scelta. */
  color: string;
  start?: IconName | null;
}) {
  const palette = usePalette();
  const extra: { title: string; icons: { icon: IconName; label: string }[] }[] = [];
  if (start && !isOfferedCategoryIcon(start)) extra.push({ title: 'Di partenza', icons: [{ icon: start, label: 'di partenza' }] });
  if (value !== start && isPlanIcon(value) && !isOfferedCategoryIcon(value)) {
    extra.push({ title: 'Scelta prima', icons: [{ icon: value, label: isCustomCategoryIcon(value) ? iconLabel(value) : 'scelta prima' }] });
  }
  const groups = [...extra, ...CATEGORY_ICON_GROUPS];
  return (
    <View style={{ gap: SPACING.sm }}>
      {groups.map((group) => (
        <View key={group.title} style={{ gap: SPACING.xs }}>
          <AppText variant="caption">{group.title}</AppText>
          <View style={styles.icons}>
            {group.icons.map(({ icon, label }) => {
              const selected = icon === value;
              return (
                <Pressable
                  key={icon}
                  accessibilityRole="radio"
                  accessibilityLabel={`Icona ${label}`}
                  accessibilityState={{ selected }}
                  onPress={() => onChange(icon)}
                  style={[
                    styles.iconChoice,
                    { borderColor: selected ? color : 'transparent', backgroundColor: selected ? palette.surfaceAlt : undefined },
                  ]}>
                  <IconBubble icon={icon} color={selected ? color : palette.textSecondary} size={40} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

/** I 9 colori dell'app, come cerchi pieni; quello scelto ha il segno di spunta e un anello. */
export function ColorPicker({ value, onChange }: { value: AccentName | null; onChange: (color: AccentName) => void }) {
  return (
    <View style={styles.colors}>
      {ACCENT_CHOICES.map((choice) => (
        <ColorChoice
          key={choice.name}
          name={choice.name}
          label={choice.label}
          selected={value === choice.name}
          onPress={() => onChange(choice.name)}
        />
      ))}
    </View>
  );
}

function ColorChoice({ name, label, selected, onPress }: { name: AccentName; label: string; selected: boolean; onPress: () => void }) {
  const palette = usePalette();
  const color = palette.accents[name];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`Colore ${label}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.colorRing, { borderColor: selected ? color : 'transparent' }]}>
      <View style={[styles.colorDot, { backgroundColor: color }]}>
        {selected ? <Icon name="check" size={20} color={palette.surface} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  colorRing: { borderWidth: 2, borderRadius: 24, padding: 3 },
  colorDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  iconChoice: { borderWidth: 2, borderRadius: RADIUS.lg, padding: 4 },
});
