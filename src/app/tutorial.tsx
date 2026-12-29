/**
 * Tutorial (v1.6, SPEC.md P85): un giro nell'app in 9 passi (domain/tutorial.ts). Prima chiede
 * «Facciamo un giro?», poi mostra le schede vere con un'auto di esempio (components/tour-example.tsx):
 * tutto scurito tranne la cosa di cui parla il fumetto e, nella barra in basso, la sezione in cui ci
 * si trova (scelta dell'utente del 23/12/2026). Si toccano solo i pulsanti del fumetto.
 * - Si apre da solo una volta (dopo il primo avvio o dopo un aggiornamento, sotto le Novità) e da
 *   Impostazioni → Informazioni, "Rivedi il tutorial" (`subito`: senza la domanda).
 * - Aprendolo conta già come visto: se si esce con Indietro non ricompare.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import CostsScreen from '@/app/(tabs)/costi';
import HomeScreen from '@/app/(tabs)/index';
import InterventionsScreen from '@/app/(tabs)/interventi';
import FuelScreen from '@/app/(tabs)/rifornimenti';
import DeadlinesScreen from '@/app/(tabs)/scadenze';
import { SettingsButton, VehicleSelectorButton } from '@/components/header-buttons';
import { ExampleProvider, useExample } from '@/components/tour-example';
import { TourTarget, TourTargetContext, type NativeView } from '@/components/tour-target';
import { AppText, Button, Icon, type IconName } from '@/components/ui';
import { useDb } from '@/db/provider';
import { setSetting, SETTING_KEYS } from '@/db/settings';
import { bubbleSide, TOUR_STEPS, visibleSpot, type Rect, type TourTab, type TourTargetName } from '@/domain/tutorial';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const TABS: readonly { key: TourTab; title: string; icon: IconName; Screen: () => React.ReactNode }[] = [
  { key: 'home', title: 'Home', icon: 'home', Screen: HomeScreen },
  { key: 'interventi', title: 'Interventi', icon: 'build', Screen: InterventionsScreen },
  { key: 'scadenze', title: 'Scadenze', icon: 'event', Screen: DeadlinesScreen },
  { key: 'rifornimenti', title: 'Rifornimenti', icon: 'local_gas_station', Screen: FuelScreen },
  { key: 'costi', title: 'Costi', icon: 'bar_chart', Screen: CostsScreen },
];

/** Ogni quanto si guarda dov'è la cosa da illuminare, e dopo quante volte il fumetto sta da solo. */
const MEASURE_EVERY_MS = 120;
const MAX_TRIES = 15;
/** Spazio tra la cosa illuminata e il bordo della luce. */
const HALO = 8;
/** Il bordo della luce non esce dallo schermo (ingranaggio, in alto a destra). */
const EDGE_GAP = 4;

/** Dove sta la luce al passo `index`; `rect` null: il fumetto sta da solo, in mezzo. */
interface Spot {
  index: number;
  rect: Rect | null;
  /** Misure dello schermo del giro: servono a mettere il fumetto sopra o sotto e a non far uscire la luce. */
  width: number;
  height: number;
}

function measure(view: NativeView | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!view) resolve(null);
    else view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

function sameSpot(a: Spot | null, b: Spot): boolean {
  if (!a || a.index !== b.index || a.width !== b.width || a.height !== b.height) return false;
  if (!a.rect || !b.rect) return a.rect === b.rect;
  return a.rect.x === b.rect.x && a.rect.y === b.rect.y && a.rect.width === b.rect.width && a.rect.height === b.rect.height;
}

export default function TutorialScreen() {
  const db = useDb();
  const palette = usePalette();
  const { subito } = useLocalSearchParams<{ subito?: string }>();
  const example = useExample();
  /** -1: la domanda «Facciamo un giro?». */
  const [index, setIndex] = useState(subito ? 0 : -1);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [targets] = useState(() => new Map<TourTargetName, NativeView>());
  /** Altezza della barra in basso: il fumetto non la copre, così si vede in che sezione si è. */
  const [barHeight, setBarHeight] = useState(0);
  const root = useRef<NativeView>(null);
  const body = useRef<NativeView>(null);
  const ready = example !== null && example !== 'errore';

  useEffect(() => {
    setSetting(db, SETTING_KEYS.tourSeen, true).catch(() => undefined);
  }, [db]);

  // Le schede caricano i dati dopo essersi aperte e si spostano: si rimisura finché dura il passo.
  useEffect(() => {
    if (!ready || index < 0) return;
    let active = true;
    let tries = 0;
    let last: Spot | null = null;
    const target = TOUR_STEPS[index].target;
    const inHeader = target === 'auto' || target === 'impostazioni';
    const timer = setInterval(async () => {
      const [screen, area, found] = await Promise.all([measure(root.current), measure(body.current), measure(targets.get(target))]);
      if (!active || !screen || !area) return;
      tries += 1;
      const visible = found ? visibleSpot(found, inHeader ? screen : area) : null;
      const next: Spot = {
        index,
        rect: visible ? { ...visible, x: visible.x - screen.x, y: visible.y - screen.y } : null,
        width: screen.width,
        height: screen.height,
      };
      // Ferma da due misure, oppure cercata abbastanza.
      if (sameSpot(last, next) && (next.rect !== null || tries >= MAX_TRIES)) setSpot((prev) => (sameSpot(prev, next) ? prev : next));
      last = next;
    }, MEASURE_EVERY_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [ready, index, targets]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const next = () => (index === TOUR_STEPS.length - 1 ? close() : setIndex(index + 1));

  const tab = index < 0 ? 'home' : TOUR_STEPS[index].tab;
  const Screen = TABS.find((t) => t.key === tab)?.Screen ?? HomeScreen;
  const current = spot?.index === index ? spot : null;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: palette.surface }]} edges={['top', 'bottom']}>
      <View style={[styles.example, { backgroundColor: palette.surfaceAlt }]}>
        <AppText variant="caption" style={styles.bold}>
          ESEMPIO · questi non sono i tuoi dati
        </AppText>
      </View>
      <View ref={root} collapsable={false} style={styles.fill}>
        {/* Le schede sotto sono solo da guardare: né tocchi né TalkBack. */}
        <View style={styles.fill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
          {ready ? (
            <TourTargetContext.Provider value={(name, view) => (view ? targets.set(name, view) : targets.delete(name))}>
              <ExampleProvider example={example}>
                <View style={styles.header}>
                  <TourTarget name="auto">
                    <VehicleSelectorButton />
                  </TourTarget>
                  <TourTarget name="impostazioni">
                    <SettingsButton />
                  </TourTarget>
                </View>
                <View ref={body} collapsable={false} style={[styles.fill, { backgroundColor: palette.background }]}>
                  <Screen key={tab} />
                </View>
              </ExampleProvider>
            </TourTargetContext.Provider>
          ) : (
            <View style={[styles.fill, { backgroundColor: palette.background }]} />
          )}
          <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
            <TabBar tab={tab} />
          </View>
        </View>

        <Dark spot={current} round={index >= 0 && ['aggiungi', 'scheda'].includes(TOUR_STEPS[index].target)} />
        {/* La sezione in cui ci si trova, ridisegnata sopra il buio. */}
        {ready && index >= 0 ? (
          <View style={styles.litBar} pointerEvents="none" importantForAccessibility="no-hide-descendants">
            <TabBar tab={tab} lit />
          </View>
        ) : null}

        {example === 'errore' ? (
          <Bubble spot={null}>
            <AppText variant="subtitle">Il giro non si è aperto</AppText>
            <AppText>Riprova più tardi da Impostazioni → Informazioni, «Rivedi il tutorial».</AppText>
            <Button label="Chiudi" onPress={close} />
          </Bubble>
        ) : index < 0 ? (
          <Bubble spot={null}>
            <AppText variant="subtitle">Facciamo un giro?</AppText>
            <AppText>
              In un minuto ti mostro dove si trovano le cose, con un&apos;auto di esempio. Puoi rivederlo dalle Impostazioni.
            </AppText>
            <View style={styles.actions}>
              <Button label="No, grazie" variant="ghost" onPress={close} />
              <Button label="Inizia" onPress={() => setIndex(0)} />
            </View>
          </Bubble>
        ) : !current ? (
          <View style={[styles.cover, styles.center]}>
            <ActivityIndicator size="large" color={palette.primary} />
          </View>
        ) : (
          <Bubble spot={current} barHeight={barHeight}>
            <AppText>{TOUR_STEPS[index].text}</AppText>
            <View style={styles.actions}>
              <AppText variant="caption" style={styles.fill}>{`${index + 1} di ${TOUR_STEPS.length}`}</AppText>
              {index < TOUR_STEPS.length - 1 ? <Button label="Salta" variant="ghost" onPress={close} /> : null}
              <Button label={index === TOUR_STEPS.length - 1 ? 'Fine' : 'Avanti'} onPress={next} />
            </View>
          </Bubble>
        )}
      </View>
    </SafeAreaView>
  );
}

/** La barra in basso. `lit`: solo la sezione aperta, in chiaro e con il bordo della luce. */
function TabBar({ tab, lit = false }: { tab: TourTab; lit?: boolean }) {
  const palette = usePalette();
  return (
    <View style={[styles.tabs, { borderTopColor: lit ? 'transparent' : palette.border }]}>
      {TABS.map((t) => {
        const active = t.key === tab;
        const color = active ? palette.primary : palette.muted;
        return (
          <View key={t.key} style={[styles.tab, lit && (active ? { backgroundColor: palette.surface } : styles.hidden)]}>
            <Icon name={t.icon} color={color} />
            <AppText variant="caption" color={color} numberOfLines={1} style={styles.tabLabel}>
              {t.title}
            </AppText>
            {lit && active ? <View style={[styles.tabRing, { borderColor: palette.primary }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

/** Il buio sopra la scheda, con un buco arrotondato: un bordo larghissimo attorno alla cosa illuminata. */
function Dark({ spot, round }: { spot: Spot | null; round: boolean }) {
  const palette = usePalette();
  const rect = spot?.rect;
  if (!rect) return <View style={[styles.cover, styles.dark]} />;
  // Vicino al bordo dello schermo si stringe da tutte e due le parti, così resta centrata.
  const side = Math.min(HALO, rect.x - EDGE_GAP, spot.width - rect.x - rect.width - EDGE_GAP);
  const box = { left: rect.x - side, top: rect.y - HALO, width: rect.width + 2 * side, height: rect.height + 2 * HALO };
  const radius = round ? box.height / 2 : RADIUS.lg;
  return (
    <View style={[styles.cover, styles.clip]}>
      <View
        style={{
          position: 'absolute',
          left: box.left - EDGE,
          top: box.top - EDGE,
          width: box.width + 2 * EDGE,
          height: box.height + 2 * EDGE,
          borderWidth: EDGE,
          borderRadius: EDGE + radius,
          borderColor: DARK,
        }}
      />
      <View style={[styles.ring, box, { borderRadius: radius, borderColor: palette.primary }]} />
    </View>
  );
}

/** Il fumetto, accanto alla cosa illuminata (bubbleSide), o in mezzo se non c'è. */
function Bubble({ spot, barHeight = 0, children }: { spot: Spot | null; barHeight?: number; children: React.ReactNode }) {
  const palette = usePalette();
  const { fontScale } = useWindowDimensions();
  const rect = spot?.rect ?? null;
  const card = (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.bubble, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      {children}
    </View>
  );
  if (!spot || !rect) return <View style={[styles.cover, styles.center, styles.side]}>{card}</View>;
  const side = bubbleSide(rect, spot.height - barHeight, fontScale);
  if (side === 'fondo') return <View style={[styles.place, styles.side, { bottom: barHeight + SPACING.lg }]}>{card}</View>;
  const below = side === 'sotto';
  // La freccia sta sotto (o sopra) la cosa illuminata, ma mai sugli angoli tondi del fumetto.
  const corner = SPACING.lg + RADIUS.lg;
  const arrowLeft = Math.min(Math.max(rect.x + rect.width / 2 - ARROW / 2, corner), spot.width - corner - ARROW);
  const place = below ? { top: rect.y + rect.height + GAP } : { bottom: spot.height - rect.y + GAP };
  return (
    <View pointerEvents="box-none" style={[styles.place, styles.side, place]}>
      {card}
      <View
        style={[
          styles.arrow,
          { left: arrowLeft, backgroundColor: palette.surface, borderColor: palette.border },
          below ? styles.arrowUp : styles.arrowDown,
        ]}
      />
    </View>
  );
}

const DARK = 'rgba(0, 0, 0, 0.72)';
const EDGE = 3000;
const GAP = HALO + 14;
const ARROW = 16;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontWeight: '600' },
  example: { alignItems: 'center', paddingVertical: SPACING.xs, paddingHorizontal: SPACING.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingLeft: SPACING.lg },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, padding: SPACING.xs },
  tab: { flex: 1, alignItems: 'center', paddingVertical: SPACING.xs, borderRadius: RADIUS.sm },
  tabRing: { ...StyleSheet.absoluteFill, borderWidth: 2, borderRadius: RADIUS.sm },
  litBar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  hidden: { opacity: 0 },
  tabLabel: { fontSize: 11 },
  cover: { ...StyleSheet.absoluteFill },
  clip: { overflow: 'hidden' },
  dark: { backgroundColor: DARK },
  center: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2 },
  place: { position: 'absolute', left: 0, right: 0 },
  side: { paddingHorizontal: SPACING.lg },
  bubble: { alignSelf: 'stretch', borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACING.lg, gap: SPACING.md },
  arrow: { position: 'absolute', width: ARROW, height: ARROW, transform: [{ rotate: '45deg' }] },
  arrowUp: { top: -ARROW / 2, borderLeftWidth: 1, borderTopWidth: 1 },
  arrowDown: { bottom: -ARROW / 2, borderRightWidth: 1, borderBottomWidth: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: SPACING.sm },
});
