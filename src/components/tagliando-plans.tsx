/**
 * Piani del tagliando nel modulo dell'intervento (v1.1, SPEC.md §6.2 S3), quando la categoria è
 * "Tagliando" e l'auto ha piani legati al tagliando.
 *
 * - "Piani del tagliando": sezione che si apre e si chiude (aperta all'inizio, scelta
 *   dell'utente). Dentro il tagliando stesso e i piani "a ogni tagliando", già spuntati, più i
 *   piani "un tagliando sì e uno no" aggiunti. Chiusa mostra "N piani spuntati".
 * - Pulsante "+": apre la pagina dei piani "un tagliando sì e uno no". Quelli che toccano questa
 *   volta sono già spuntati; accanto agli altri c'è l'ultima volta che sono stati fatti.
 * - "Altri piani": i lavori a parte, senza spunta, come prima.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { planBase } from '@/db/dues';
import type { PlanWithLastService } from '@/db/plans';
import type { IsoDate } from '@/domain/clock';
import { formatDate, formatKm } from '@/domain/format';
import { alternateDueNow } from '@/domain/standard-plans';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Button, Card, CheckRow, Icon } from './ui';

export interface TagliandoContext {
  /** Il piano "È il tagliando" dell'auto, per la regola "tocca questa volta". */
  tagliando: Pick<PlanWithLastService, 'intervalKm' | 'intervalMonths'> | null;
  /** Data e km dell'intervento che si sta registrando (null se non ancora validi). */
  service: { date: IsoDate; km: number } | null;
}

/** true se un piano "un tagliando sì e uno no" tocca a questo tagliando. */
export function dueThisTime(plan: PlanWithLastService, ctx: TagliandoContext): boolean {
  if (!ctx.tagliando || !ctx.service) return false;
  const base = planBase(plan);
  return alternateDueNow(
    { intervalKm: plan.intervalKm, intervalMonths: plan.intervalMonths, base: base ? { date: base.date, km: base.km } : null },
    ctx.tagliando,
    ctx.service,
  );
}

function lastTimeText(plan: PlanWithLastService): string {
  const base = planBase(plan);
  if (!base) return "Non so quando è stato fatto l'ultima volta";
  return base.km !== null
    ? `Fatto l'ultima volta il ${formatDate(base.date)} a ${formatKm(base.km)}`
    : `Fatto l'ultima volta il ${formatDate(base.date)}`;
}

export function TagliandoPlans({
  plans,
  selected,
  onToggle,
  ctx,
}: {
  /** I piani da mostrare (attivi, più quelli già collegati). */
  plans: readonly PlanWithLastService[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  ctx: TagliandoContext;
}) {
  const palette = usePalette();
  const [open, setOpen] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Piani "uno sì e uno no" aggiunti con il "+": restano visibili anche togliendo la spunta.
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());

  const core = plans.filter((p) => p.serviceSlot === 'tagliando' || p.serviceSlot === 'ogni');
  const alternates = plans.filter((p) => p.serviceSlot === 'alterno');
  const others = plans.filter((p) => p.serviceSlot === 'parte');
  const addedAlternates = alternates.filter((p) => shown.has(p.id) || selected.includes(p.id));
  const inSection = [...core, ...addedAlternates];
  const tickedInSection = inSection.filter((p) => selected.includes(p.id)).length;

  const closePicker = () => {
    setPickerOpen(false);
    setShown((prev) => new Set([...prev, ...alternates.filter((p) => selected.includes(p.id)).map((p) => p.id)]));
  };

  return (
    <>
      <Card style={{ gap: SPACING.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Piani del tagliando, ${tickedInSection} spuntati`}
          onPress={() => setOpen((v) => !v)}
          style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="subtitle">Piani del tagliando</AppText>
            <AppText variant="caption">{tickedInSection === 1 ? '1 piano spuntato' : `${tickedInSection} piani spuntati`}</AppText>
          </View>
          <Icon name={open ? 'expand_less' : 'expand_more'} color={palette.textSecondary} />
        </Pressable>
        {open ? (
          <>
            <AppText variant="caption">
              Già spuntati quelli che si fanno a ogni tagliando: togli la spunta a quelli non fatti. Le loro scadenze ripartono
              da questa data e da questi km.
            </AppText>
            {inSection.map((plan) => (
              <CheckRow
                key={plan.id}
                label={plan.name}
                subtitle={
                  !plan.active
                    ? 'Piano disattivato'
                    : plan.serviceSlot === 'alterno'
                      ? dueThisTime(plan, ctx)
                        ? 'Un tagliando sì e uno no · tocca questa volta'
                        : 'Un tagliando sì e uno no'
                      : undefined
                }
                checked={selected.includes(plan.id)}
                onToggle={() => onToggle(plan.id)}
              />
            ))}
          </>
        ) : null}
        {alternates.length > 0 ? (
          <Button
            label={`Un tagliando sì e uno no (${alternates.length})`}
            icon="add"
            variant="secondary"
            onPress={() => setPickerOpen(true)}
          />
        ) : null}
      </Card>

      {others.length > 0 ? (
        <Card style={{ gap: SPACING.xs }}>
          <AppText variant="subtitle">Altri piani</AppText>
          <AppText variant="caption">Lavori a parte: spuntali se li hai fatti nello stesso giorno.</AppText>
          {others.map((plan) => (
            <CheckRow
              key={plan.id}
              label={plan.name}
              subtitle={plan.active ? undefined : 'Piano disattivato'}
              checked={selected.includes(plan.id)}
              onToggle={() => onToggle(plan.id)}
            />
          ))}
        </Card>
      ) : null}

      <Modal visible={pickerOpen} animationType="slide" onRequestClose={closePicker}>
        <SafeAreaView style={[styles.flex, { backgroundColor: palette.background }]}>
          <View style={[styles.modalHeader, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={closePicker} hitSlop={12}>
              <Icon name="arrow_back" />
            </Pressable>
            <AppText variant="subtitle">Un tagliando sì e uno no</AppText>
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <AppText color={palette.textSecondary}>
              Spunta quelli fatti con questo tagliando. Quelli che toccano questa volta sono già spuntati.
            </AppText>
            <Card style={{ gap: SPACING.xs }}>
              {alternates.map((plan) => (
                <CheckRow
                  key={plan.id}
                  label={plan.name}
                  subtitle={dueThisTime(plan, ctx) ? `Tocca questa volta · ${lastTimeText(plan)}` : lastTimeText(plan)}
                  checked={selected.includes(plan.id)}
                  onToggle={() => onToggle(plan.id)}
                />
              ))}
            </Card>
          </ScrollView>
          <View style={[styles.footer, { borderTopColor: palette.border, backgroundColor: palette.surface }]}>
            <Button label="Fatto" icon="check" onPress={closePicker} />
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalContent: { padding: SPACING.lg, gap: SPACING.lg },
  footer: { padding: SPACING.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
