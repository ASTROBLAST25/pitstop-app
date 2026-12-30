/**
 * Pezzi comuni di ricerca e filtri per gli elenchi Interventi e Rifornimenti (v1.1, SPEC.md §6.2
 * S2 e S9): casella "Cerca…", righe di chip, totale dei risultati con "Togli i filtri" e la
 * finestra del periodo "dal … al …" (nascosta mentre l'app è bloccata con l'impronta: riappare dopo lo sblocco).
 */
import { useState, type ComponentRef, type Ref } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';

import type { IsoDate } from '@/domain/clock';
import { normalizePeriod, type Period } from '@/domain/search';
import { useLock } from '@/security/lock';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { DateField } from './date-field';
import { AppText, Button, Card, Icon } from './ui';

export function SearchBox({
  value,
  onChange,
  onFocus,
  onBlur,
  inputRef,
  placeholder,
}: {
  value: string;
  onChange: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  placeholder: string;
}) {
  const palette = usePalette();
  return (
    <View style={[styles.search, { backgroundColor: palette.surface, borderColor: palette.fieldBorder }]}>
      <Icon name="search" size={22} color={palette.textSecondary} />
      <TextInput
        ref={inputRef}
        accessibilityLabel="Cerca"
        value={value}
        onChangeText={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.searchInput, { color: palette.text }]}
      />
      {value !== '' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Cancella la ricerca" hitSlop={12} onPress={() => onChange('')}>
          <Icon name="close" size={22} color={palette.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ChipOption {
  value: string;
  label: string;
}

/**
 * Una riga di chip a scelta singola, con "tutti" all'inizio. `extra` è un chip in fondo con una
 * sua azione (es. "Periodo…"), acceso quando `extra.selected`. Si nasconde se non c'è niente da
 * scegliere (meno di 2 opzioni e nessun chip in più).
 */
export function FilterChips({
  label,
  options,
  value,
  onChange,
  allLabel,
  extra,
}: {
  label: string;
  options: readonly ChipOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  allLabel: string;
  extra?: { label: string; selected: boolean; onPress: () => void };
}) {
  if (options.length < 2 && !extra) return null;
  const allSelected = value === null && !extra?.selected;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // Con la tastiera della ricerca aperta vale già il primo tocco.
      keyboardShouldPersistTaps="handled"
      // La fila arriva fino ai bordi dello schermo: si vede che continua.
      style={styles.bleed}
      contentContainerStyle={styles.chips}
      accessibilityLabel={label}>
      <Chip label={allLabel} selected={allSelected} onPress={() => onChange(null)} />
      {options.map((option) => (
        <Chip key={option.value} label={option.label} selected={option.value === value} onPress={() => onChange(option.value)} />
      ))}
      {extra ? <Chip label={extra.label} selected={extra.selected} onPress={extra.onPress} icon="date_range" /> : null}
    </ScrollView>
  );
}

function Chip({ label, selected, onPress, icon }: { label: string; selected: boolean; onPress: () => void; icon?: 'date_range' }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      // Il chip è alto 36: con questo si tocca su 48.
      hitSlop={{ top: 6, bottom: 6 }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? palette.primary : palette.surface,
          borderColor: selected ? palette.primary : palette.border,
        },
      ]}>
      {icon ? <Icon name={icon} size={16} color={selected ? palette.onPrimary : palette.textSecondary} /> : null}
      <AppText variant="caption" color={selected ? palette.onPrimary : palette.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** "3 interventi · 450,00 €" sopra i risultati, con "Togli i filtri". */
export function ResultsBar({ text, onClear }: { text: string; onClear: () => void }) {
  const palette = usePalette();
  // Con le scritte molto grandi il testo prende tutta la riga: accanto al pulsante le cifre si spezzavano.
  const large = useWindowDimensions().fontScale > 1.3;
  return (
    <View
      style={[styles.results, large && styles.resultsStacked, { backgroundColor: palette.surfaceAlt }]}
      accessibilityLiveRegion="polite">
      <AppText style={large ? undefined : styles.flex} variant="label" color={palette.text}>
        {text}
      </AppText>
      <Button label="Togli i filtri" icon="filter_alt_off" variant="ghost" onPress={onClear} />
    </View>
  );
}

/** Finestra "Periodo": data di inizio e di fine (una delle due può mancare). */
export function PeriodDialog({
  visible,
  initial,
  onApply,
  onClose,
}: {
  visible: boolean;
  initial: Period | null;
  onApply: (period: Period | null) => void;
  onClose: () => void;
}) {
  // Con l'app bloccata nessuna finestra sopra la schermata di blocco (test di sicurezza del 15/12/2026).
  const { locked } = useLock();
  // Il contenuto si rimonta a ogni apertura (key), così riparte dal periodo attuale.
  return (
    <Modal visible={visible && !locked} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Chiudi" style={styles.backdrop} onPress={onClose}>
        <Pressable onPress={() => undefined} style={styles.dialogWrap}>
          {visible ? <PeriodForm key={`${initial?.from}-${initial?.to}`} initial={initial} onApply={onApply} onClose={onClose} /> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function PeriodForm({
  initial,
  onApply,
  onClose,
}: {
  initial: Period | null;
  onApply: (period: Period | null) => void;
  onClose: () => void;
}) {
  const palette = usePalette();
  const [from, setFrom] = useState<IsoDate | null>(initial?.from ?? null);
  const [to, setTo] = useState<IsoDate | null>(initial?.to ?? null);
  const period = normalizePeriod({ from, to });
  return (
    <Card style={styles.dialog}>
      <AppText variant="subtitle">Periodo</AppText>
      <AppText color={palette.textSecondary}>Solo gli interventi tra queste date. Puoi lasciarne vuota una.</AppText>
      <DateField label="Dal" value={from} onChange={setFrom} />
      <DateField label="Al" value={to} onChange={setTo} />
      <View style={styles.dialogButtons}>
        {initial ? (
          <Button
            label="Togli il periodo"
            variant="ghost"
            onPress={() => {
              onApply(null);
              onClose();
            }}
          />
        ) : (
          <Button label="Annulla" variant="ghost" onPress={onClose} />
        )}
        <Button
          label="Applica"
          disabled={period === null}
          onPress={() => {
            onApply(period);
            onClose();
          }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    minHeight: 48,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: SPACING.sm },
  // Il margine negativo lascia l'aspetto com'è e dà spazio all'area da toccare dei chip.
  bleed: { marginHorizontal: -SPACING.lg, marginVertical: -6 },
  chips: { gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    minHeight: 36,
  },
  results: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADIUS.md,
    paddingLeft: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  resultsStacked: { flexDirection: 'column', alignItems: 'flex-start', paddingRight: SPACING.md },
  backdrop: { flex: 1, justifyContent: 'center', padding: SPACING.xl, backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  dialogWrap: { width: '100%' },
  dialog: { gap: SPACING.md },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm },
});
