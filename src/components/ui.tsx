/**
 * Componenti di base dell'interfaccia, tutti con i colori del tema centralizzato:
 * testo, schermata, riquadro, pulsante, campo di testo, scelta a "chip", riga di elenco,
 * icona e avviso "disponibile dalla fase N".
 */
import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ColorValue,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { ErrorScrollProvider, useErrorScroller, useScrollToError } from './scroll-to-error';

/* ---------- Icona (Material Symbols di Android) ---------- */

export type IconName = NonNullable<Extract<ComponentProps<typeof SymbolView>['name'], { android?: unknown }>['android']>;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const palette = usePalette();
  // Su Android il simbolo è un carattere: cresce con la dimensione del testo scelta nel telefono
  // (es. 110%), mentre il riquadro di SymbolView resta di `size`. Il carattere sbordava a destra e
  // in basso e l'icona non era centrata (nei cerchi si vedeva). Il riquadro cresce allo stesso modo.
  const { fontScale } = useWindowDimensions();
  const box = size * fontScale;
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
}: {
  children: ReactNode;
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const palette = usePalette();
  const defaultColor = variant === 'caption' || variant === 'label' ? palette.textSecondary : palette.text;
  return (
    <Text numberOfLines={numberOfLines} style={[textStyles[variant], { color: color ?? defaultColor }, style]}>
      {children}
    </Text>
  );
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
 */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const palette = usePalette();
  const { scroller, scrollRef, contentRef, onScroll, onLayout } = useErrorScroller();
  if (!scroll) {
    return <View style={[styles.screenFill, { backgroundColor: palette.background }, styles.screenPadding]}>{children}</View>;
  }
  return (
    <KeyboardAvoidingView style={[styles.screenFill, { backgroundColor: palette.background }]} behavior="padding">
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={100}
        onLayout={onLayout}>
        {/* Il contenuto in una View propria: serve da riferimento per misurare dove sono i campi. */}
        <View ref={contentRef} style={styles.screenPadding}>
          <ErrorScrollProvider value={scroller}>{children}</ErrorScrollProvider>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
}) {
  const palette = usePalette();
  const colors: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: palette.primary, fg: palette.onPrimary, border: palette.primary },
    secondary: { bg: palette.surface, fg: palette.primary, border: palette.border },
    danger: { bg: palette.danger, fg: palette.onDanger, border: palette.danger },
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
      {icon ? <Icon name={icon} size={20} color={c.fg} /> : null}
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
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  maxLength?: number;
  multiline?: boolean;
  required?: boolean;
}) {
  const palette = usePalette();
  const ref = useScrollToError(error);
  return (
    <View ref={ref} style={styles.field}>
      <AppText variant="label">{required ? `${label} *` : label}</AppText>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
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
            borderColor: error ? palette.danger : palette.border,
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
  options: readonly { value: T; label: string }[];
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
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? palette.primary : palette.surface,
                  borderColor: selected ? palette.primary : error ? palette.danger : palette.border,
                },
              ]}>
              {selected ? <Icon name="check" size={16} color={palette.onPrimary} /> : null}
              <Text style={{ color: selected ? palette.onPrimary : palette.text, fontSize: 15 }}>{option.label}</Text>
            </Pressable>
          );
        })}
        {extra ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={extra.accessibilityLabel ?? extra.label}
            onPress={extra.onPress}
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
}: {
  title: string;
  subtitle?: string;
  right?: string;
  icon?: IconName;
  /** Al posto dell'icona (es. la foto dell'auto, v1.4). */
  leading?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={disabled || !onPress}
      onPress={onPress}
      android_ripple={onPress ? { color: palette.surfaceAlt } : undefined}
      style={[styles.row, { borderBottomColor: palette.border, opacity: disabled ? 0.5 : 1 }]}>
      {leading ?? (icon ? <Icon name={icon} color={palette.textSecondary} /> : null)}
      <View style={styles.rowText}>
        <AppText variant="body" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ? <AppText variant="label">{right}</AppText> : null}
      {selected ? <Icon name="check" color={palette.primary} /> : null}
      {onPress && !selected ? <Icon name="chevron_right" color={palette.muted} /> : null}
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
  field: { gap: SPACING.xs },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    fontSize: 16,
  },
  inputMultiline: { minHeight: 96, paddingTop: SPACING.md, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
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
