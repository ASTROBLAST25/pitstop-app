/**
 * Procedura guidata "ultime esecuzioni e scadenze" (SPEC.md §6.2, S0):
 * un passo per ogni piano da completare ("Quando è stato fatto l'ultima volta?"),
 * poi assicurazione, bollo, revisione e (con il GPL) serbatoio GPL. Ogni passo ha "Non lo so".
 *
 * - Si salva a ogni "Avanti": se l'app viene chiusa a metà, quanto inserito resta.
 * - Si usa al primo avvio (dopo il primo veicolo col modello) e dalla scheda Scadenze
 *   ("Completa ora"). Alla fine si torna alla Home.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, ChoiceField, Icon, Screen, TextField } from '@/components/ui';
import { AdminBubble, CategoryBubble } from '@/components/visuals';
import { recordPastDone, setDeadlineDueDate, updateDeadline } from '@/db/deadlines';
import { loadVehicleDues } from '@/db/dues';
import { listReadings, type StoredReading } from '@/db/odometer';
import { setPlanBaseline, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { getVehicle } from '@/db/vehicles';
import { today, type IsoDate } from '@/domain/clock';
import type { AdminDeadline } from '@/domain/deadline';
import { formatDate } from '@/domain/format';
import { describeInterval, validatePlanDraft } from '@/domain/plan';
import {
  ADMIN_LABELS,
  gplTankDue,
  insuranceRecurrenceOptions,
  nextRevisionAfter,
  SHORT_DAYS_WARNING,
  SHORT_RECURRENCE_MAX_MONTHS,
  type AdminType,
} from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Step = { kind: 'piano'; plan: PlanWithLastService } | { kind: 'scadenza'; deadline: AdminDeadline };

const TYPE_ORDER: AdminType[] = ['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl', 'gomme_invernali', 'gomme_estive', 'altro'];

interface Loaded {
  vehicleName: string;
  steps: Step[];
  readings: StoredReading[];
}

export default function SetupWizardScreen() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  // -1 = introduzione; steps.length = fine
  const [index, setIndex] = useState(-1);
  // Passi in cui l'utente ha salvato una risposta (anche se poi è tornato indietro).
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const vehicle = await getVehicle(db, vehicleId);
      if (!vehicle) {
        if (active) setMissing(true);
        return;
      }
      const [dues, readings] = await Promise.all([loadVehicleDues(db, vehicleId, today()), listReadings(db, vehicleId)]);
      // I piani nell'ordine del modello; le scadenze nell'ordine assicurazione, bollo, revisione, GPL.
      const plans = dues.plans
        .filter((p) => p.status === 'da_completare')
        .sort((a, b) => a.plan.position - b.plan.position)
        .map((p): Step => ({ kind: 'piano', plan: p.plan }));
      const deadlines = dues.deadlines
        .filter((d) => d.deadline.dueDate === null || d.deadline.isEstimated)
        .sort((a, b) => TYPE_ORDER.indexOf(a.deadline.type) - TYPE_ORDER.indexOf(b.deadline.type))
        .map((d): Step => ({ kind: 'scadenza', deadline: d.deadline }));
      if (active) setLoaded({ vehicleName: vehicle.name, steps: [...plans, ...deadlines], readings });
    })();
    return () => {
      active = false;
    };
  }, [db, vehicleId]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questo veicolo non esiste più.</AppText>
        <Button label="Vai alla Home" onPress={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const { steps } = loaded;
  const finish = async () => {
    await refresh();
    router.dismissTo('/');
  };
  const stepId = (step: Step) => (step.kind === 'piano' ? step.plan.id : step.deadline.id);
  const next = (saved: boolean) => {
    const current = steps[index];
    if (saved && current && !savedIds.includes(stepId(current))) setSavedIds((ids) => [...ids, stepId(current)]);
    setIndex((i) => i + 1);
  };
  const back = () => setIndex((i) => Math.max(-1, i - 1));

  if (index === -1) {
    return (
      <Screen>
        <Card>
          <Icon name="checklist" size={40} color={palette.primary} />
          <AppText variant="title">{`Configura ${loaded.vehicleName}`}</AppText>
          {steps.length === 0 ? (
            <AppText>Non c&apos;è niente da completare: manutenzioni e scadenze hanno già le loro date.</AppText>
          ) : (
            <>
              <AppText>
                {`Ti faccio ${steps.length} ${steps.length === 1 ? 'domanda' : 'domande'}: ${introTopics(steps)}.`}
              </AppText>
              <AppText color={palette.textSecondary}>
                Se non sai una risposta tocca «Non lo so»: potrai completarla dopo dalla scheda Scadenze. Quello che inserisci
                viene salvato subito.
              </AppText>
            </>
          )}
        </Card>
        {steps.length === 0 ? (
          <Button label="Vai alla Home" icon="home" onPress={finish} />
        ) : (
          <>
            <Button label="Inizia" icon="arrow_forward" onPress={() => setIndex(0)} />
            <Button label="Lo faccio dopo" variant="ghost" onPress={finish} />
          </>
        )}
      </Screen>
    );
  }

  if (index >= steps.length) {
    const left = steps.length - savedIds.length;
    return (
      <Screen>
        <Card>
          <Icon name="task_alt" size={40} color={palette.success} />
          <AppText variant="title">Fatto!</AppText>
          <AppText>
            {left === 0
              ? 'Tutte le date sono inserite: nella scheda Scadenze vedi quando tocca a ciascun lavoro.'
              : `${left} ${left === 1 ? 'voce resta' : 'voci restano'} «da completare». Le trovi nella scheda Scadenze, con il pulsante «Completa ora».`}
          </AppText>
        </Card>
        <Button label="Vai alla Home" icon="home" onPress={finish} />
      </Screen>
    );
  }

  const step = steps[index];
  const progress = `Domanda ${index + 1} di ${steps.length}`;
  return (
    <Screen>
      <AppText variant="caption">{progress}</AppText>
      {step.kind === 'piano' ? (
        <PlanStep key={step.plan.id} plan={step.plan} readings={loaded.readings} onNext={next} onBack={back} />
      ) : (
        <DeadlineStep key={step.deadline.id} deadline={step.deadline} onNext={next} onBack={back} />
      )}
    </Screen>
  );
}

/* ---------- Passo: ultima esecuzione di un piano ---------- */

function PlanStep({
  plan,
  readings,
  onNext,
  onBack,
}: {
  plan: PlanWithLastService;
  readings: StoredReading[];
  onNext: (saved: boolean) => void;
  onBack: () => void;
}) {
  const db = useDb();
  const palette = usePalette();
  const [date, setDate] = useState<IsoDate | null>(plan.baselineDate);
  const [kmText, setKmText] = useState(plan.baselineKm !== null ? String(plan.baselineKm) : '');
  const [errors, setErrors] = useState<{ date?: string; km?: string }>({});
  const [saving, setSaving] = useState(false);
  const needsKm = plan.intervalKm !== null;

  const save = async () => {
    if (saving) return;
    if (!date) {
      setErrors({ date: 'Scegli la data, oppure tocca «Non lo so».' });
      return;
    }
    const result = validatePlanDraft(
      {
        name: plan.name,
        category: plan.category,
        intervalKmText: plan.intervalKm !== null ? String(plan.intervalKm) : '',
        intervalMonthsText: plan.intervalMonths !== null ? String(plan.intervalMonths) : '',
        baselineDate: date,
        baselineKmText: needsKm ? kmText : '',
        serviceSlot: plan.serviceSlot,
        notes: plan.notes ?? '',
      },
      { today: today(), readings },
    );
    if (!result.ok) {
      setErrors({ date: result.errors.baselineDate, km: result.errors.baselineKmText });
      return;
    }
    setSaving(true);
    try {
      await setPlanBaseline(db, plan.id, { date: result.value.baselineDate as IsoDate, km: result.value.baselineKm });
      onNext(true);
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.titleRow}>
          <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} size={48} />
          <AppText variant="subtitle" style={styles.flex}>
            {plan.name}
          </AppText>
        </View>
        <AppText color={palette.textSecondary}>{`Da fare ${describeInterval(plan)}.`}</AppText>
        {plan.notes ? <AppText variant="caption">{plan.notes}</AppText> : null}
        <AppText variant="label">Quando è stato fatto l&apos;ultima volta?</AppText>
        <DateField
          label="Data"
          value={date}
          onChange={(v) => {
            setDate(v);
            setErrors({});
          }}
          maximumDate={today()}
          error={errors.date}
          hint="Va bene anche una data indicativa, ad esempio dalla fattura o dal libretto."
        />
        {needsKm ? (
          <TextField
            label="Km di quel giorno"
            value={kmText}
            onChangeText={(t) => {
              setKmText(t);
              setErrors({});
            }}
            error={errors.km}
            keyboardType="number-pad"
            placeholder="Es. 182000"
            hint="Li trovi sulla fattura o sul talloncino dell'officina."
          />
        ) : null}
      </Card>
      <Button label={saving ? 'Salvataggio…' : 'Avanti'} icon="arrow_forward" onPress={save} disabled={saving} />
      <Button label="Non lo so" variant="secondary" onPress={() => onNext(false)} />
      <Button label="Indietro" variant="ghost" onPress={onBack} />
    </>
  );
}

/** "quando sono stati fatti … e quando scadono assicurazione, bollo e revisione": solo ciò che c'è. */
function introTopics(steps: readonly Step[]): string {
  const NAMES: Partial<Record<AdminType, string>> = {
    assicurazione: 'assicurazione',
    bollo: 'bollo',
    revisione: 'revisione',
    serbatoio_gpl: 'serbatoio GPL',
  };
  const names = steps.flatMap((s) => (s.kind === 'scadenza' ? [NAMES[s.deadline.type] ?? s.deadline.title ?? 'altre scadenze'] : []));
  const unique = [...new Set(names)];
  const parts: string[] = [];
  if (steps.some((s) => s.kind === 'piano')) parts.push("quando sono stati fatti l'ultima volta i lavori di manutenzione");
  if (unique.length > 0) {
    const list = unique.length === 1 ? unique[0] : `${unique.slice(0, -1).join(', ')} e ${unique[unique.length - 1]}`;
    parts.push(`quando ${unique.length === 1 ? 'scade' : 'scadono'} ${list}`);
  }
  return parts.join(' e ');
}

/* ---------- Passo: scadenza amministrativa ---------- */

const QUESTIONS: Record<AdminType, string> = {
  assicurazione: "Quando scade l'assicurazione?",
  bollo: 'Entro quando va pagato il prossimo bollo?',
  revisione: 'Revisione',
  serbatoio_gpl: 'Quando è stato installato o collaudato il serbatoio GPL?',
  gomme_invernali: 'Entro quando vanno montate le gomme invernali?',
  gomme_estive: 'Entro quando vanno montate le gomme estive?',
  altro: 'Quando scade?',
};

function DeadlineStep({
  deadline,
  onNext,
  onBack,
}: {
  deadline: AdminDeadline;
  onNext: (saved: boolean) => void;
  onBack: () => void;
}) {
  const db = useDb();
  const type = deadline.type;
  const isRevision = type === 'revisione';
  const isGpl = type === 'serbatoio_gpl';
  // Per il serbatoio GPL si chiede la data di collaudo, non la scadenza.
  const [date, setDate] = useState<IsoDate | null>(isGpl ? null : deadline.dueDate);
  const [lastRevision, setLastRevision] = useState<IsoDate | null>(null);
  const [months, setMonths] = useState<string>(String(deadline.recurrenceMonths ?? 12));
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (isRevision && lastRevision) {
        await recordPastDone(db, deadline, lastRevision, nextRevisionAfter(lastRevision));
      } else if (!date) {
        setError('Scegli la data, oppure tocca «Non lo so».');
        return;
      } else if (isGpl) {
        await setDeadlineDueDate(db, deadline.id, gplTankDue(date));
      } else if (type === 'assicurazione') {
        await updateDeadline(db, deadline.id, {
          type,
          title: deadline.title,
          dueDate: date,
          recurrenceMonths: Number(months),
          isEstimated: false,
          notes: deadline.notes,
        });
      } else {
        await setDeadlineDueDate(db, deadline.id, date);
      }
      onNext(true);
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.titleRow}>
          <AdminBubble type={type} size={48} />
          <AppText variant="subtitle" style={styles.flex}>
            {type === 'altro' ? (deadline.title ?? ADMIN_LABELS.altro) : ADMIN_LABELS[type]}
          </AppText>
        </View>

        {isRevision ? (
          <>
            {deadline.isEstimated && deadline.dueDate ? (
              <AppText>
                {`Dalla data di immatricolazione, la prossima revisione dovrebbe essere entro il ${formatDate(deadline.dueDate)}. Controlla sul libretto: se è giusta, tocca «Avanti».`}
              </AppText>
            ) : (
              <AppText>Inserisci la data dell&apos;ultima revisione fatta oppure quella della prossima.</AppText>
            )}
            <DateField
              label="Ultima revisione fatta il"
              value={lastRevision}
              onChange={(v) => {
                setLastRevision(v);
                setError(undefined);
              }}
              maximumDate={today()}
              hint={
                lastRevision
                  ? `La prossima sarà entro il ${formatDate(nextRevisionAfter(lastRevision))}.`
                  : 'La trovi sul libretto di circolazione (timbro o etichetta).'
              }
            />
            {!lastRevision ? (
              <DateField
                label="Oppure: prossima revisione entro il"
                value={date}
                onChange={(v) => {
                  setDate(v);
                  setError(undefined);
                }}
                error={error}
              />
            ) : null}
          </>
        ) : (
          <>
            <AppText variant="label">{QUESTIONS[type]}</AppText>
            <DateField
              label={isGpl ? 'Data di installazione o collaudo' : 'Data'}
              value={date}
              onChange={(v) => {
                setDate(v);
                setError(undefined);
              }}
              maximumDate={isGpl ? today() : undefined}
              error={error}
              hint={
                isGpl
                  ? date
                    ? `Il serbatoio scade il ${formatDate(gplTankDue(date))} (vale 10 anni).`
                    : 'La trovi sul libretto o sulla targhetta del serbatoio. Il serbatoio vale 10 anni.'
                  : type === 'bollo'
                    ? 'La data «entro il» indicata dalla tua Regione.'
                    : undefined
              }
            />
            {type === 'assicurazione' ? (
              <ChoiceField<string>
                label="Si paga"
                options={insuranceRecurrenceOptions(months)}
                value={months}
                onChange={setMonths}
                hint={
                  Number(months) <= SHORT_RECURRENCE_MAX_MONTHS
                    ? `A rate: indica sopra la data della prossima rata. L'avviso arriva ${SHORT_DAYS_WARNING} giorni prima.`
                    : undefined
                }
              />
            ) : null}
          </>
        )}
      </Card>
      <Button label={saving ? 'Salvataggio…' : 'Avanti'} icon="arrow_forward" onPress={save} disabled={saving} />
      <Button label="Non lo so" variant="secondary" onPress={() => onNext(false)} />
      <Button label="Indietro" variant="ghost" onPress={onBack} />
    </>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
});
