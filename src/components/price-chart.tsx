/**
 * Grafico dei rifornimenti, per il prezzo al litro (v1.1, SPEC.md P57) e per i consumi (P111): un
 * punto per rifornimento, uniti da una linea, con la data in orizzontale (in proporzione al tempo) e
 * il valore in verticale. Disegnato con
 * semplici View (niente librerie in più): i tratti della linea sono View sottili ruotate.
 * Toccando il grafico si sceglie il punto più vicino; con TalkBack si scorre con su e giù.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';

import { AppText } from '@/components/ui';
import type { IsoDate } from '@/domain/clock';
import { priceRange, type PricePoint } from '@/domain/fuel';
import { daysBetween } from '@/domain/schedule';
import { usePalette } from '@/theme/use-palette';

const PLOT_HEIGHT = 160;
/** Spazi per le scritte con la grandezza normale: crescono con quella scelta nel telefono. */
const LABEL_WIDTH = 44;
const AXIS_HEIGHT = 20;
const TICK_HEIGHT = 18;
const DOT = 8;
const DOT_SELECTED = 14;
/** Spazio ai lati, perché i punti alle estremità non escano. */
const INSET = DOT_SELECTED / 2 + 2;

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/** "2026-03-15" → "mar 2026". */
function monthLabel(date: string): string {
  return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

/** 789 → "0,789" (senza "€/l": le etichette dell'asse stanno strette). */
function shortPrice(milli: number): string {
  return `${Math.trunc(milli / 1000)},${String(milli % 1000).padStart(3, '0')}`;
}

interface ChartProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
  accessibilityLabel: string;
  /** Il punto scelto a parole: TalkBack lo legge dopo l'etichetta e a ogni passaggio. */
  selectedText: string;
}

export function PriceChart({ points, ...rest }: ChartProps & { points: readonly PricePoint[] }) {
  return (
    <ValueChart
      {...rest}
      points={points.map((p) => ({ id: p.id, date: p.date, value: p.milli }))}
      range={priceRange(points.map((p) => p.milli))}
      formatTick={shortPrice}
    />
  );
}

export function ValueChart({
  points,
  range,
  formatTick,
  selectedId,
  onSelect,
  accessibilityLabel,
  selectedText,
}: ChartProps & {
  points: readonly { id: string; date: IsoDate; value: number }[];
  range: { lo: number; hi: number };
  formatTick: (value: number) => string;
}) {
  const palette = usePalette();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const scale = Math.max(1, useWindowDimensions().fontScale);
  const labelWidth = LABEL_WIDTH * scale;
  const axisHeight = AXIS_HEIGHT * scale;
  const tickHeight = TICK_HEIGHT * scale;
  // Mezza scritta sopra e sotto: il primo e l'ultimo valore non escono dal grafico.
  const insetY = Math.max(INSET, tickHeight / 2);
  const plotWidth = Math.max(0, width - labelWidth);
  const plotHeight = PLOT_HEIGHT + 2 * (insetY - INSET);

  const { lo, hi } = range;
  const ticks = [hi, (hi + lo) / 2, lo].map((v) => Math.round(v));

  const first = points[0]?.date ?? '';
  const span = points.length > 0 ? daysBetween(first, points[points.length - 1].date) : 0;
  const xOf = (date: string) =>
    span === 0 ? plotWidth / 2 : INSET + (daysBetween(first, date) / span) * (plotWidth - 2 * INSET);
  const yOf = (value: number) => insetY + ((hi - value) / (hi - lo)) * (plotHeight - 2 * insetY);
  const xy = points.map((p) => ({ id: p.id, x: xOf(p.date), y: yOf(p.value) }));

  const selectedIndex = points.findIndex((p) => p.id === selectedId);
  // Il punto più vicino al dito (anche in verticale: due rifornimenti dello stesso giorno stanno uno sopra l'altro).
  const nearest = (locationX: number, locationY: number) => {
    const distance = (i: number) => Math.hypot(xy[i].x - locationX, xy[i].y - locationY);
    let best = 0;
    xy.forEach((_, i) => {
      if (distance(i) < distance(best)) best = i;
    });
    return best;
  };
  const move = (step: number) => {
    const from = selectedIndex < 0 ? points.length - 1 : selectedIndex;
    const to = Math.min(points.length - 1, Math.max(0, from + step));
    onSelect(points[to].id);
  };

  return (
    <View onLayout={onLayout} style={{ height: plotHeight + axisHeight }}>
      {width > 0 && points.length > 0 ? (
        <>
          {/* Righe orizzontali con il valore, poco visibili. */}
          {ticks.map((t) => (
            <View key={t} style={[styles.tick, { top: yOf(t) - tickHeight / 2, height: tickHeight }]}>
              <AppText variant="caption" style={[styles.tickLabel, { width: labelWidth }]}>
                {formatTick(t)}
              </AppText>
              <View style={[styles.grid, { backgroundColor: palette.border }]} />
            </View>
          ))}
          <View style={[styles.plot, { left: labelWidth, width: plotWidth, height: plotHeight }]}>
            {xy.slice(1).map((b, i) => {
              const a = xy[i];
              const length = Math.hypot(b.x - a.x, b.y - a.y);
              const angle = Math.atan2(b.y - a.y, b.x - a.x);
              return (
                <View
                  key={`l${b.id}`}
                  style={[
                    styles.line,
                    {
                      backgroundColor: palette.primary,
                      width: length,
                      left: (a.x + b.x) / 2 - length / 2,
                      top: (a.y + b.y) / 2 - 1,
                      transform: [{ rotate: `${angle}rad` }],
                    },
                  ]}
                />
              );
            })}
            {xy.map((p, i) => {
              const size = i === selectedIndex ? DOT_SELECTED : DOT;
              return (
                <View
                  key={p.id}
                  style={[
                    styles.dot,
                    {
                      width: size + 4,
                      height: size + 4,
                      borderRadius: (size + 4) / 2,
                      left: p.x - (size + 4) / 2,
                      top: p.y - (size + 4) / 2,
                      backgroundColor: palette.primary,
                      // Anello del colore dello sfondo: i punti vicini restano distinti.
                      borderColor: palette.surface,
                    },
                  ]}
                />
              );
            })}
            <Pressable
              accessibilityRole="adjustable"
              accessibilityLabel={accessibilityLabel}
              accessibilityValue={{ text: selectedText }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
              onPress={(e) => onSelect(points[nearest(e.nativeEvent.locationX, e.nativeEvent.locationY)].id)}
              style={StyleSheet.absoluteFill}
            />
          </View>
          <View style={[styles.axis, { left: labelWidth, top: plotHeight, height: axisHeight }]}>
            <AppText variant="caption">{monthLabel(first)}</AppText>
            {span > 0 ? <AppText variant="caption">{monthLabel(points[points.length - 1].date)}</AppText> : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tick: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center' },
  tickLabel: { fontSize: 11 },
  grid: { flex: 1, height: StyleSheet.hairlineWidth },
  plot: { position: 'absolute', top: 0 },
  line: { position: 'absolute', height: 2, borderRadius: 1 },
  dot: { position: 'absolute', borderWidth: 2 },
  axis: { position: 'absolute', right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
});
