/**
 * Componenti di base dell'interfaccia, tutti con i colori del tema centralizzato:
 * testo, schermata, riquadro, pulsante, campo di testo, scelta a "chip", riga di elenco,
 * icona e avviso "disponibile dalla fase N".
 */
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ColorValue,
  type KeyboardTypeOptions,
  type ScrollViewProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { keepUnits } from '@/domain/format';
import { RADIUS, SPACING } from '@/theme/colors';
import { DRAWN_ICON_URIS, isDrawnIcon, type DrawnIconName } from '@/theme/drawn-icons';
import { usePalette } from '@/theme/use-palette';

import { ErrorScrollProvider, useErrorScroller, useScrollToError } from './scroll-to-error';

/* ---------- Icona (Material Symbols di Android, più quelle disegnate dall'app) ---------- */

type SymbolName = NonNullable<Extract<ComponentProps<typeof SymbolView>['name'], { android?: unknown }>['android']>;

export type IconName = SymbolName | DrawnIconName;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const palette = usePalette();
  // Su Android il simbolo è un carattere: cresce con la dimensione del testo scelta nel telefono
  // (es. 110%), mentre il riquadro di SymbolView resta di `size`. Il carattere sbordava a destra e
  // in basso e l'icona non era centrata (nei cerchi si vedeva). Il riquadro cresce allo stesso modo.
  const { fontScale } = useWindowDimensions();
  const box = size * fontScale;
  if (isDrawnIcon(name)) {
    return <Image source={{ uri: DRAWN_ICON_URIS[name] }} tintColor={(color ?? palette.text) as string} style={{ width: box, height: box }} />;
  }
  return (
    <SymbolView
      name={{ android: name }}
      size={size}
      tintColor={color ?? palette.text}
      style={{ width: box, height: box }}
    />
  );
}

/* ---------- Testo ---------- */

type TextVariant = 'title' | 'subtitle' | 'body' | 'label' | 'caption' | 'big';

export function AppText({
  children,
  variant = 'body',
  color,
  style,
  numberOfLines,
  fit = false,
}: {
  children: ReactNode;
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** Su una riga sola: se non ci sta (scritte molto grandi) si rimpicciolisce. */
  fit?: boolean;
}) {
  const palette = usePalette();
  const defaultColor = variant === 'caption' || variant === 'label' ? palette.textSecondary : palette.text;
  return (
    <Text
      numberOfLines={fit ? 1 : numberOfLines}
      adjustsFontSizeToFit={fit}
      style={[textStyles[variant], { color: color ?? defaultColor }, style]}>
      {unbrokenUnits(children)}
    </Text>
  );
}

/** Numero e unità restano sulla stessa riga; i pezzi di testo semplice si uniscono prima. */
function unbrokenUnits(children: ReactNode): ReactNode {
  if (typeof children === 'string') return keepUnits(children);
  if (!Array.isArray(children)) return children;
  const plain = children.every((c) => c === null || typeof c !== 'object');
  if (!plain) return children.map((c) => (typeof c === 'string' ? keepUnits(c) : c));
  return keepUnits(children.filter((c) => typeof c === 'string' || typeof c === 'number').join(''));
}

const textStyles = StyleSheet.create({
  big: { fontSize: 32, fontWeight: '700', lineHeight: 38 },
  title: { fontSize: 22, fontWeight: '700', lineHeight: 28 },
  subtitle: { fontSize: 17, fontWeight: '600', lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 22 },
  label: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  caption: { fontSize: 13, lineHeight: 18 },
});

/* ---------- Schermata ---------- */

/**
 * Contenitore di una schermata: sfondo del tema, scorrimento e spazio per la tastiera.
 * Quando un campo diventa rosso, scorre fino al primo (scroll-to-error.tsx).
 * Se dentro c'è un <SaveButton>, «Salva» resta fermo in basso, fuori dallo scorrimento.
 * `listProps` e `bottomSpace` servono al pulsante «+» (add-button.tsx).
 */
export function Screen({
  children,
  scroll = true,
  listProps,
  bottomSpace,
  topKey,
}: {
  children: ReactNode;
  scroll?: boolean;
  /** Quando cambia, la pagina torna in cima. */
  topKey?: string;
  listProps?: Pick<
    ScrollViewProps,
    'onScroll' | 'onScrollEndDrag' | 'onMomentumScrollEnd' | 'onContentSizeChange' | 'scrollEventThrottle'
  >;
  bottomSpace?: number;
}) {
  const palette = usePalette();
  const { scroller, scrollRef, contentRef, onScroll, onLayout } = useErrorScroller();
  const [save, setSave] = useState<SaveAction | null>(null);
  useEffect(() => {
    if (topKey !== undefined) scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [topKey, scrollRef]);
  // La pagina comincia sotto l'intestazione: senza contarla, la tastiera coprirebbe «Salva».
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  if (!scroll) {
    return <View style={[styles.screenFill, { backgroundColor: palette.background }, styles.screenPadding]}>{children}</View>;
  }
  return (
    <KeyboardAvoidingView style={[styles.screenFill, { backgroundColor: palette.background }]} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <ScrollView
        {...listProps}
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => {
          onScroll(e);
          listProps?.onScroll?.(e);
        }}
        scrollEventThrottle={listProps?.scrollEventThrottle ?? 100}
        onLayout={onLayout}>
        {/* Il contenuto in una View propria: serve da riferimento per misurare dove sono i campi. */}
        <View ref={contentRef} style={[styles.screenPadding, bottomSpace ? { paddingBottom: bottomSpace } : null]}>
          <SaveContext.Provider value={setSave}>
            <ErrorScrollProvider value={scroller}>{children}</ErrorScrollProvider>
          </SaveContext.Provider>
        </View>
      </ScrollView>
      {save ? <SaveBar action={save} /> : null}
    </KeyboardAvoidingView>
  );
}

/* ---------- «Salva» fermo in basso ---------- */

interface SaveAction {
  label: string;
  onPress: () => void;
  disabled: boolean;
}

/** Dove il modulo consegna il suo «Salva»: la `Screen` che lo contiene. */
const SaveContext = createContext<((action: SaveAction | null) => void) | null>(null);

/**
 * Il pulsante «Salva» di un modulo (scelta dell'utente del 22/12/2026): non si disegna qui ma nella
 * barra in basso della `Screen`, sempre visibile, anche sopra la tastiera. Uno solo per schermata.
 */
export function SaveButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const setSave = useContext(SaveContext);
  useLayoutEffect(() => {
    setSave?.({ label, onPress, disabled });
  }, [setSave, label, onPress, disabled]);
  // Anche la pulizia prima del disegno: se un modulo ne sostituisce un altro (es. «Cambio gomme» →
  // «Altro»), il «Salva» che se ne va non deve cancellare quello appena arrivato.
  useLayoutEffect(() => () => setSave?.(null), [setSave]);
  return setSave ? null : <Button label={label} icon="check" onPress={onPress} disabled={disabled} />;
}

function SaveBar({ action }: { action: SaveAction }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return (
    <View
      style={[
        styles.saveBar,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
          // Con la tastiera aperta la barra di navigazione è già sotto la tastiera.
          paddingBottom: SPACING.sm + (keyboardOpen ? 0 : insets.bottom),
        },
      ]}>
      <Button label={action.label} icon="check" onPress={action.onPress} disabled={action.disabled} />
    </View>
  );
}

/* ---------- Riquadro ---------- */

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }, style]}>{children}</View>
  );
}

/* ---------- Pulsante ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

/**
 * Spazio a destra del logo per il «+», diverso perché il «+» risulti alla stessa distanza dal disegno:
 * la chiave inglese in alto a destra è vuota, la pompa no (misurato sullo schermo).
 */
const PLUS_ROOM: Partial<Record<IconName, number>> = { build: 4, local_gas_station: 7.5 };

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  plus = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  /** Un piccolo «+» in alto a destra del logo: il logo dice cosa, il «+» che lo si aggiunge (30/12/2026). */
  plus?: boolean;
  disabled?: boolean;
}) {
  const palette = usePalette();
  const { fontScale } = useWindowDimensions();
  const colors: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: palette.primary, fg: palette.onPrimary, border: palette.primary },
    secondary: { bg: palette.surface, fg: palette.primary, border: palette.border },
    // Solo una scritta rossa: «Elimina» non deve essere il pulsante più acceso della pagina (22/12/2026).
    danger: { bg: 'transparent', fg: palette.danger, border: 'transparent' },
    ghost: { bg: 'transparent', fg: palette.primary, border: 'transparent' },
  };
  const c = colors[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.bg, borderColor: c.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}>
      {icon ? (
        <View style={plus ? { paddingRight: (PLUS_ROOM[icon] ?? 7) * fontScale } : null}>
          <Icon name={icon} size={20} color={c.fg} />
          {plus ? (
            // Due barrette e non il simbolo «add»: così piccolo il suo tratto si vedrebbe appena.
            <View style={[styles.plus, { width: 10 * fontScale, height: 10 * fontScale }]}>
              <View style={[styles.plusBar, { width: '100%', height: 2 * fontScale, backgroundColor: c.fg }]} />
              <View style={[styles.plusBar, { width: 2 * fontScale, height: '100%', backgroundColor: c.fg }]} />
            </View>
          ) : null}
        </View>
      ) : null}
      <Text style={[styles.buttonLabel, { color: c.fg }]}>{label}</Text>
    </Pressable>
  );
}

/* ---------- Campo di testo ---------- */

export function TextField({
  label,
  value,
  onChangeText,
  error,
  hint,
  placeholder,
  keyboardType,
  autoCapitalize = 'sentences',
  maxLength,
  multiline = false,
  required = false,
  onFocus,
  onBlur,
  inputRef,
  onNext,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  maxLength?: number;
  multiline?: boolean;
  required?: boolean;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  /** Il tasto della tastiera diventa «Avanti» e passa alla casella dopo, senza chiuderla. */
  onNext?: () => void;
}) {
  const palette = usePalette();
  const ref = useScrollToError(error);
  return (
    <View ref={ref} style={styles.field}>
      <AppText variant="label">{required ? `${label} *` : label}</AppText>
      <TextInput
        ref={inputRef}
        returnKeyType={onNext ? 'next' : undefined}
        onSubmitEditing={onNext}
        submitBehavior={onNext ? 'submit' : undefined}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        maxLength={maxLength}
        multiline={multiline}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          {
            color: palette.text,
            backgroundColor: palette.surface,
            borderColor: error ? palette.danger : palette.fieldBorder,
          },
        ]}
      />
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

/* ---------- Scelta a chip ---------- */

/** Il chip è alto 40: con questo si tocca su 48. */
const CHIP_SLOP = { top: 4, bottom: 4 };

export function ChoiceField<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
  hint,
  required = false,
  extra,
}: {
  label: string;
  /** Con `icon` la scelta mostra sempre la sua icona, anche da selezionata, al posto della spunta. */
  options: readonly { value: T; label: string; icon?: IconName }[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  /** Un pulsante in più dopo l'ultima scelta, con lo stesso aspetto (es. "+ Nuova"). */
  extra?: { label: string; icon: IconName; onPress: () => void; accessibilityLabel?: string };
}) {
  const palette = usePalette();
  const ref = useScrollToError(error);
  return (
    <View ref={ref} style={styles.field}>
      <AppText variant="label">{required ? `${label} *` : label}</AppText>
      <View style={styles.chips}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              hitSlop={CHIP_SLOP}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? palette.primary : palette.surface,
                  borderColor: selected ? palette.primary : error ? palette.danger : palette.border,
                },
              ]}>
              {option.icon ? (
                <Icon name={option.icon} size={18} color={selected ? palette.onPrimary : palette.text} />
              ) : selected ? (
                <Icon name="check" size={16} color={palette.onPrimary} />
              ) : null}
              <Text style={{ color: selected ? palette.onPrimary : palette.text, fontSize: 15 }}>{option.label}</Text>
            </Pressable>
          );
        })}
        {extra ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={extra.accessibilityLabel ?? extra.label}
            onPress={extra.onPress}
            hitSlop={CHIP_SLOP}
            style={[styles.chip, { backgroundColor: palette.surface, borderColor: palette.primary }]}>
            <Icon name={extra.icon} size={16} color={palette.primary} />
            <Text style={{ color: palette.primary, fontSize: 15 }}>{extra.label}</Text>
          </Pressable>
        ) : null}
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

/* ---------- Riga di elenco ---------- */

export function ListRow({
  title,
  subtitle,
  right,
  icon,
  leading,
  onPress,
  disabled = false,
  selected = false,
  trailing = 'chevron_right',
  titleLines = 1,
  subtitleLines = 2,
}: {
  title: string;
  /** Righe concesse al titolo: 2 dove è un nome scelto dall'utente (es. l'auto). */
  titleLines?: number;
  subtitle?: string;
  subtitleLines?: number;
  right?: string;
  icon?: IconName;
  /** Al posto dell'icona (es. la foto dell'auto, v1.4). */
  leading?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  /** L'icona in fondo alle righe che si toccano: la freccia, il cestino se il tocco elimina, o nessuna. */
  trailing?: IconName | null;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={selected ? { selected: true } : undefined}
      disabled={disabled || !onPress}
      onPress={onPress}
      android_ripple={onPress ? { color: palette.surfaceAlt } : undefined}
      style={[styles.row, { borderBottomColor: palette.border, opacity: disabled ? 0.5 : 1 }]}>
      {leading ?? (icon ? <Icon name={icon} color={palette.textSecondary} /> : null)}
      <View style={styles.rowText}>
        <AppText variant="body" numberOfLines={titleLines}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" numberOfLines={subtitleLines}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ? <AppText variant="label">{right}</AppText> : null}
      {selected ? <Icon name="check" color={palette.primary} /> : null}
      {onPress && !selected && trailing ? <Icon name={trailing} color={palette.muted} /> : null}
    </Pressable>
  );
}

/* ---------- Azioni meno usate di una pagina ---------- */

/** Un riquadro con le azioni in fila, una per riga (es. «Metti in pausa»): pesano meno dei pulsanti. */
export function ActionList({ actions }: { actions: readonly { label: string; icon: IconName; onPress: () => void }[] }) {
  const palette = usePalette();
  if (actions.length === 0) return null;
  return (
    <Card style={styles.actions}>
      {actions.map((action, i) => (
        <Pressable
          key={action.label}
          accessibilityRole="button"
          onPress={action.onPress}
          android_ripple={{ color: palette.surfaceAlt }}
          style={[styles.action, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border } : null]}>
          <Icon name={action.icon} color={palette.primary} />
          <AppText style={styles.rowText}>{action.label}</AppText>
        </Pressable>
      ))}
    </Card>
  );
}

/* ---------- Interruttore ---------- */

/** Un'opzione delle Impostazioni che vale subito (22/12/2026). Nei moduli resta la casella di spunta. */
export function SwitchRow({
  label,
  subtitle,
  checked,
  onToggle,
}: {
  label: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      android_ripple={{ color: palette.surfaceAlt }}
      style={styles.checkRow}>
      <View style={styles.rowText}>
        <AppText>{label}</AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
      {/* Il tocco lo prende la riga intera: qui l'interruttore mostra solo lo stato. */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch
          value={checked}
          trackColor={{ false: palette.fieldBorder, true: `${palette.primary}80` }}
          thumbColor={checked ? palette.primary : palette.textSecondary}
        />
      </View>
    </Pressable>
  );
}

/* ---------- Casella di spunta ---------- */

export function CheckRow({
  label,
  subtitle,
  checked,
  onToggle,
}: {
  label: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      android_ripple={{ color: palette.surfaceAlt }}
      style={styles.checkRow}>
      <View
        style={[
          styles.checkBox,
          { borderColor: checked ? palette.primary : palette.muted, backgroundColor: checked ? palette.primary : 'transparent' },
        ]}>
        {checked ? <Icon name="check" size={18} color={palette.onPrimary} /> : null}
      </View>
      <View style={styles.rowText}>
        <AppText>{label}</AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
    </Pressable>
  );
}

/* ---------- Titolo di sezione ---------- */

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <AppText variant="label" style={[styles.sectionTitle, style]}>
      {children}
    </AppText>
  );
}

const styles = StyleSheet.create({
  screenFill: { flex: 1 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 48, paddingVertical: SPACING.xs },
  checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  screenPadding: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  saveBar: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth },
  actions: { gap: 0, paddingVertical: SPACING.xs },
  action: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 52 },
  card: { borderRadius: RADIUS.md, borderWidth: StyleSheet.hairlineWidth, padding: SPACING.lg, gap: SPACING.sm },
  button: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    overflow: 'hidden',
  },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
  plus: { position: 'absolute', right: 0, top: -3, alignItems: 'center', justifyContent: 'center' },
  plusBar: { position: 'absolute', borderRadius: 2 },
  field: { gap: SPACING.xs },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    fontSize: 16,
  },
  inputMultiline: { minHeight: 96, paddingTop: SPACING.md, textAlignVertical: 'top' },
  // Il margine negativo lascia l'aspetto com'è e dà spazio all'area da toccare (CHIP_SLOP).
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, paddingVertical: 4, marginVertical: -4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    minHeight: 40,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    minHeight: 56,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
  sectionTitle: { textTransform: 'uppercase', letterSpacing: 0.5, marginTop: SPACING.sm },
});
