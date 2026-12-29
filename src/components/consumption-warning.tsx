/**
 * Avviso «Consumi più del solito» (P111): in Home (con «Ho capito»), in cima ai Rifornimenti e nella
 * pagina «Consumi», dove si spiega anche da cosa può dipendere.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Card, Icon } from '@/components/ui';
import { trendTexts, type ConsumptionTrend } from '@/domain/consumption-trend';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

/** Con le scritte grandi «km/l» si spezzava dopo la barra: il segno invisibile lo tiene unito. */
const whole = (text: string) => text.replace('km/l', 'km/\u2060l');

export function ConsumptionWarning({
  trend,
  explain = false,
  children,
}: {
  trend: ConsumptionTrend;
  /** Aggiunge le cause più comuni. */
  explain?: boolean;
  /** I pulsanti, se servono. */
  children?: ReactNode;
}) {
  const palette = usePalette();
  const texts = trendTexts(trend);
  return (
    <Card>
      <View style={styles.row}>
        <Icon name="warning" color={palette.warning} />
        <View style={styles.text}>
          <AppText variant="subtitle">
            Consumi più del solito
          </AppText>
          <AppText>{whole(texts.recent)}</AppText>
          <AppText color={palette.textSecondary}>{whole(texts.usual)}</AppText>
        </View>
      </View>
      {explain ? (
        <AppText color={palette.textSecondary}>
          {"Può dipendere dal freddo, da tragitti più brevi, dal traffico o dalle gomme sgonfie. Se continua, fai controllare l'auto. Controlla anche litri e km degli ultimi pieni."}
        </AppText>
      ) : null}
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  text: { flex: 1, gap: 2 },
});
