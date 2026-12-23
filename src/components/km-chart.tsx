/**
 * Grafico dei km nel tempo (SPEC.md §4.2, «Storico dei km»), disegnato con semplici View
 * (nessuna libreria in più): un punto per lettura, posizionato secondo la data vera (le letture
 * non sono a distanza regolare), uniti da una linea; con tante letture solo la linea. Le letture
 * «Da controllare» hanno sempre un punto giallo più grande. L'asse dei km parte dal valore più
 * basso del periodo, non da 0, altrimenti a 200.000 km la linea sarebbe piatta. La scala segue
 * solo le letture buone: una cifra sbagliata (es. 99.000 invece di 59.000) non schiaccia la
 * linea, e il suo punto giallo resta sul bordo del grafico.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDate, formatKm, withArticle } from '@/domain/format';
import type { Reading } from '@/domain/odometer';
import { daysBetween } from '@/domain/schedule';
import { usePalette } from '@/theme/use-palette';
import { SPACING } from '@/theme/colors';

import { AppText } from './ui';

const HEIGHT = 160;
const DOT = 8;
const FLAG_DOT = 14;
const LINE = 2;
/** Oltre questo numero di letture i punti normali coprirebbero la linea: si disegna solo la linea. */
const MAX_DOTS = 24;
/** Spazio sopra e sotto, perché i punti agli estremi non escano dal riquadro. */
const PAD = FLAG_DOT / 2 + 2;

export function KmChart({ readings, toCheck }: { readings: readonly Reading[]; toCheck: ReadonlySet<string> }) {
  const palette = usePalette();
  const [width, setWidth] = useState(0);
  if (readings.length < 2) return null;

  const first = readings[0];
  const last = readings[readings.length - 1];
  const span = Math.max(1, daysBetween(first.date, last.date));
  const good = readings.filter((r) => !toCheck.has(r.id));
  const kms = (good.length >= 2 ? good : readings).map((r) => r.km);
  const minKm = Math.min(...kms);
  const maxKm = Math.max(...kms);
  const kmSpan = Math.max(1, maxKm - minKm);
  const innerW = Math.max(0, width - 2 * PAD);
  const innerH = HEIGHT - 2 * PAD;
  // Le letture fuori scala (quelle da controllare) restano sul bordo.
  const share = (km: number) => Math.min(1, Math.max(0, (km - minKm) / kmSpan));

  const points = readings.map((r) => ({
    id: r.id,
    x: PAD + (daysBetween(first.date, r.date) / span) * innerW,
    y: PAD + (1 - share(r.km)) * innerH,
    flagged: toCheck.has(r.id),
  }));

  const summary =
    `Grafico dei km ${withArticle('dal', first.date)} ${withArticle('al', last.date)}: ` +
    `da ${formatKm(first.km)} a ${formatKm(last.km)}` +
    (points.some((p) => p.flagged) ? ', con letture da controllare.' : '.');

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary}>
      <View style={styles.axis}>
        <AppText variant="caption">{formatKm(maxKm)}</AppText>
      </View>
      <View
        style={[styles.plot, { borderColor: palette.border }]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0
          ? points.slice(1).map((p, i) => {
              const a = points[i];
              const dx = p.x - a.x;
              const dy = p.y - a.y;
              const length = Math.sqrt(dx * dx + dy * dy);
              return (
                <View
                  key={`l${p.id}`}
                  style={{
                    position: 'absolute',
                    // + LINE: i tratti si sovrappongono un poco, così negli angoli non resta uno stacco.
                    left: (a.x + p.x) / 2 - (length + LINE) / 2,
                    top: (a.y + p.y) / 2 - LINE / 2,
                    width: length + LINE,
                    height: LINE,
                    backgroundColor: palette.primary,
                    transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                  }}
                />
              );
            })
          : null}
        {width > 0
          ? points.filter((p) => p.flagged || points.length <= MAX_DOTS).map((p) => {
              const size = p.flagged ? FLAG_DOT : DOT;
              return (
                <View
                  key={`p${p.id}`}
                  style={{
                    position: 'absolute',
                    left: p.x - size / 2,
                    top: p.y - size / 2,
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    backgroundColor: p.flagged ? palette.warning : palette.primary,
                    borderWidth: 2,
                    borderColor: palette.surface,
                  }}
                />
              );
            })
          : null}
      </View>
      <View style={styles.axis}>
        <AppText variant="caption">{formatKm(minKm)}</AppText>
      </View>
      <View style={styles.dates}>
        <AppText variant="caption">{formatDate(first.date)}</AppText>
        <AppText variant="caption">{formatDate(last.date)}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  plot: { height: HEIGHT, borderLeftWidth: 1, borderBottomWidth: 1, marginVertical: SPACING.xs },
  axis: { flexDirection: 'row' },
  dates: { flexDirection: 'row', justifyContent: 'space-between' },
});
