/**
 * «Ricordamelo di nuovo» sotto una voce spuntata del nuovo intervento (domain/reminder.ts): una
 * casella e, se spuntata, tra quanti mesi e/o tra quanti km. Vale quello che arriva prima.
 */
import { StyleSheet, View } from 'react-native';

import type { ReminderDraft } from '@/domain/reminder';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { useScrollToError } from './scroll-to-error';
import { AppText, CheckRow, TextField } from './ui';

export function RepeatReminder({
  value,
  error,
  onChange,
}: {
  value: ReminderDraft;
  error?: string;
  onChange: (next: ReminderDraft) => void;
}) {
  const palette = usePalette();
  const ref = useScrollToError(error);
  return (
    <View ref={ref}>
      <CheckRow
        label="Ricordamelo di nuovo"
        subtitle={value.on ? undefined : 'Crea una scadenza che parte da questo intervento'}
        checked={value.on}
        onToggle={() => onChange({ ...value, on: !value.on })}
      />
      {value.on ? (
        <View style={styles.box}>
          <View style={styles.fields}>
            <View style={styles.flex}>
              <TextField
                label="Tra quanti mesi"
                value={value.monthsText}
                onChangeText={(t) => onChange({ ...value, monthsText: t })}
                keyboardType="number-pad"
                placeholder="Es. 12"
                maxLength={3}
              />
            </View>
            <View style={styles.flex}>
              <TextField
                label="Tra quanti km"
                value={value.kmText}
                onChangeText={(t) => onChange({ ...value, kmText: t })}
                keyboardType="number-pad"
                placeholder="Es. 15000"
                maxLength={7}
              />
            </View>
          </View>
          {error ? (
            <AppText variant="caption" color={palette.danger}>
              {error}
            </AppText>
          ) : (
            <AppText variant="caption">Basta uno dei due. Se li scrivi entrambi, vale quello che arriva prima. La trovi poi in Scadenze.</AppText>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACING.xs, paddingLeft: SPACING.md },
  fields: { flexDirection: 'row', gap: SPACING.md },
  flex: { flex: 1 },
});
