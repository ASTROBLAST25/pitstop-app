/**
 * Campo data: mostra gg/mm/aaaa e, al tocco, apre il calendario di Android.
 * Il valore è una data senza orario 'AAAA-MM-GG' (vedi src/domain/clock.ts).
 */
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Pressable, StyleSheet, View } from 'react-native';

import { fromIsoDate, toIsoDate, today, type IsoDate } from '@/domain/clock';
import { formatDate } from '@/domain/format';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { useScrollToError } from './scroll-to-error';
import { AppText, Button, Icon } from './ui';

export function DateField({
  label,
  value,
  onChange,
  maximumDate,
  error,
  hint,
  required = false,
  clearable = true,
}: {
  label: string;
  value: IsoDate | null;
  onChange: (value: IsoDate | null) => void;
  maximumDate?: IsoDate;
  error?: string;
  hint?: string;
  required?: boolean;
  clearable?: boolean;
}) {
  const palette = usePalette();
  const ref = useScrollToError(error);

  const open = () => {
    DateTimePickerAndroid.open({
      mode: 'date',
      value: fromIsoDate(value ?? maximumDate ?? today()),
      maximumDate: maximumDate ? fromIsoDate(maximumDate) : undefined,
      onValueChange: (_event, date) => onChange(toIsoDate(date)),
    });
  };

  return (
    <View ref={ref} style={styles.field}>
      <AppText variant="label">{required ? `${label} *` : label}</AppText>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value ? formatDate(value) : 'non impostata'}`}
          onPress={open}
          style={[
            styles.input,
            { backgroundColor: palette.surface, borderColor: error ? palette.danger : palette.fieldBorder },
          ]}>
          <AppText color={value ? palette.text : palette.muted}>{value ? formatDate(value) : 'Scegli la data'}</AppText>
          <Icon name="calendar_today" size={20} color={palette.textSecondary} />
        </Pressable>
        {clearable && value ? <Button label="Togli" variant="ghost" onPress={() => onChange(null)} /> : null}
      </View>
      {error ? (
        <AppText variant="caption" color={palette.danger}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption">{hint}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
