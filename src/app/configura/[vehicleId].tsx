/**
 * Procedura guidata "ultime esecuzioni e scadenze" (SPEC.md §6.2, S0):
 * un passo per ogni piano da completare ("Quando è stato fatto l'ultima volta?"),
 * poi assicurazione, bollo, revisione e (con il GPL) serbatoio GPL. Ogni passo ha "Non lo so".
 *
 * - Si salva a ogni "Avanti": se l'app viene chiusa a metà, quanto inserito resta.
 * - Si usa al primo avvio (dopo il primo veicolo col modello) e dalla scheda Scadenze
 *   ("Completa ora"). Alla fine si torna alla Home.
 * - I piani "A ogni tagliando" non si chiedono se si chiede il tagliando: prendono la sua data e i suoi
 *   km (v1.1, P45). Con «Non lo so» al tagliando restano da completare.
 * - Prima configurazione di un'auto (parametro `prima`, v1.1, P46 e P48): solo tagliando, cinghia,
 *   assicurazione, bollo, revisione e serbatoio GPL. Il resto resta da completare, per «Completa ora».
 * - «Stessa data e km di prima» (v1.1): dalla seconda manutenzione, compila data e km dell'ultima
 *   manutenzione salvata prima di questa domanda; poi si controlla e si tocca «Avanti».
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, ChoiceField, Icon, Screen, TextField } from '@/components/ui';
import { AdminBubble, CategoryBubble } from '@/components/visuals';
import { recordPastDone, setDeadlineDueDate, updateDeadline } from '@/db/deadlines';
import { loadVehicleDues } from '@/db/dues';
import { listReadings, type StoredReading } from '@/db/odometer';
import { setPlanBaseline, setTagliandoBaseline, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { getVehicle } from '@/db/vehicles';
import { today, type IsoDate } from '@/domain/clock';
import type { AdminDeadline } from '@/domain/deadline';
import { withArticle } from '@/domain/format';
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
import { setupPlanQuestions } from '@/domain/tagliando';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

type Step = { kind: 'piano'; plan: PlanWithLastService } | { kind: 'scadenza'; deadline: AdminDeadline };
/** Data e km salvati per una manutenzione, per «Stessa data e km di prima». */
type Baseline = { date: IsoDate; km: number | null };
/** Quello che si è scritto in una domanda di scadenza già salvata (per ritrovarlo tornando indietro). */
type DeadlineAnswer = { date: IsoDate | null; lastRevision: IsoDate | null; months: string };

const TYPE_ORDER: AdminType[] = ['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl', 'gomme_invernali', 'gomme_estive', 'altro'];
/** Le scadenze chieste alla prima configurazione (P46). */
const FIRST_SETUP_TYPES: readonly AdminType[] = ['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl'];

interface Loaded {
  vehicleName: string;
  steps: Step[];
  readings: StoredReading[];
  /** Il tagliando da chiedere e i piani "A ogni tagliando" che prendono la sua risposta. */
  tagliandoId: string | null;
  followers: PlanWithLastService[];
  /**
   * Le voci senza data all'apertura, anche quelle non chieste, contate come nelle Scadenze (P49): il
   * tagliando una volta, con i lavori che si fanno ogni volta. Per il "Fatto!".
   */
  undatedIds: string[];
}

export default function SetupWizardScreen() {
  const { vehicleId, prima, da } = useLocalSearchParams<{ vehicleId: string; prima?: string; da?: string }>();
  const firstSetup = prima === '1';
  // Aperta dalle Scadenze, alla fine si torna lì (prima sempre alla Home, 21/12/2026).
  const fromScadenze = da === 'scadenze';
  const endLabel = fromScadenze ? 'Vai alle Scadenze' : 'Vai alla Home';
  const endIcon = fromScadenze ? 'event' : 'home';
  const db = useDb();
  const palette = usePalette();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  // -1 = introduzione; steps.length = fine
  const [index, setIndex] = useState(-1);
  // Passi in cui l'utente ha salvato una risposta (anche se poi è tornato indietro).
  const [savedIds, setSavedIds] = useState<string[]>([]);
  // Data e km salvati in questa procedura, per manutenzione.
  const [baselines, setBaselines] = useState<Record<string, Baseline>>({});
  // Risposte già salvate delle scadenze: tornando indietro la domanda le mostra (prima appariva vuota).
  const [deadlineAnswers, setDeadlineAnswers] = useState<Record<string, DeadlineAnswer>>({});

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
      const pending = dues.plans
        .filter((p) => p.status === 'da_completare')
        .map((p) => p.plan)
        .sort((a, b) => a.position - b.position);
      const { asked, tagliando, followers } = setupPlanQuestions(
        dues.plans.map((p) => p.plan),
        pending,
        firstSetup,
      );
      const plans = asked.map((p): Step => ({ kind: 'piano', plan: p }));
      const pendingDeadlines = dues.deadlines.filter((d) => d.deadline.dueDate === null || d.deadline.isEstimated);
      const deadlines = pendingDeadlines
        .filter((d) => !firstSetup || FIRST_SETUP_TYPES.includes(d.deadline.type))
        .sort((a, b) => TYPE_ORDER.indexOf(a.deadline.type) - TYPE_ORDER.indexOf(b.deadline.type))
        .map((d): Step => ({ kind: 'scadenza', deadline: d.deadline }));
      if (active) setLoaded({
          vehicleName: vehicle.name,
          steps: [...plans, ...deadlines],
          readings,
          tagliandoId: tagliando?.id ?? null,
          followers,
          undatedIds: [
            ...pending.filter((p) => !followers.includes(p)).map((p) => p.id),
            ...dues.deadlines.filter((d) => d.status === 'da_completare').map((d) => d.id),
          ],
        });
    })();
    return () => {
      active = false;
    };
  }, [db, vehicleId, firstSetup]);

  if (missing) {
    return (
      <Screen>
        <AppText>Quest&apos;auto non esiste più.</AppText>
        <Button label="Vai alla Home" onPress={() => router.dismissTo('/')} />
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const { steps } = loaded;
  const finish = async () => {
    await refresh();
    router.dismissTo(fromScadenze ? '/scadenze' : '/');
  };
  const stepId = (step: Step) => (step.kind === 'piano' ? step.plan.id : step.deadline.id);
  const next = (saved: boolean, baseline?: Baseline, answer?: DeadlineAnswer) => {
    const current = steps[index];
    if (answer && current) setDeadlineAnswers((all) => ({ ...all, [stepId(current)]: answer }));
    if (saved && current && !savedIds.includes(stepId(current))) setSavedIds((ids) => [...ids, stepId(current)]);
    if (baseline && current) setBaselines((all) => ({ ...all, [stepId(current)]: baseline }));
    setIndex((i) => i + 1);
  };
  /** L'ultima manutenzione salvata prima della domanda `at` (tornando indietro, conta solo quelle prima). */
  const previousBaseline = (at: number): Baseline | null => {
    for (let i = at - 1; i >= 0; i--) {
      const s = steps[i];
      if (s.kind === 'piano' && baselines[s.plan.id]) return baselines[s.plan.id];
    }
    return null;
  };
  const back = () => setIndex((i) => Math.max(-1, i - 1));

  if (index === -1) {
    return (
      <Screen>
        <Card>
          <Icon name="checklist" size={40} color={palette.primary} />
          <AppText variant="title">{`Configura ${loaded.vehicleName}`}</AppText>
          {steps.length === 0 ? (
            <AppText>Non c&apos;è niente da completare: tutte le scadenze hanno già le loro date.</AppText>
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
          <Button label={endLabel} icon={endIcon} onPress={finish} />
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
    // Restano senza data le voci non chieste e quelle con «Non lo so» (i lavori a ogni tagliando
    // contano con il tagliando, la revisione stimata non conta: ha già una data).
    const left = loaded.undatedIds.filter((id) => !savedIds.includes(id)).length;
    return (
      <Screen>
        <Card>
          <Icon name="task_alt" size={40} color={palette.success} />
          <AppText variant="title">Fatto!</AppText>
          <AppText>
            {left === 0
              ? 'Tutte le date sono inserite: nella scheda Scadenze vedi quando tocca a ciascuna scadenza.'
              : `${left === 1 ? '1 voce resta senza data. La trovi' : `${left} voci restano senza data. Le trovi`} in fondo alla scheda Scadenze: tocca «Completa».`}
          </AppText>
        </Card>
        <Button label={endLabel} icon={endIcon} onPress={finish} />
      </Screen>
    );
  }

  const step = steps[index];
  const progress = `Domanda ${index + 1} di ${steps.length}`;
  return (
    <Screen>
      <AppText variant="caption">{progress}</AppText>
      {step.kind === 'piano' ? (
        <PlanStep
          key={step.plan.id}
          plan={step.plan}
          followers={step.plan.id === loaded.tagliandoId ? loaded.followers : []}
          readings={loaded.readings}
          previous={previousBaseline(index)}
          saved={baselines[step.plan.id] ?? null}
          onNext={next}
          onBack={back}
        />
      ) : (
        <DeadlineStep
          key={step.deadline.id}
          deadline={step.deadline}
          saved={deadlineAnswers[step.deadline.id] ?? null}
          onNext={(saved, answer) => next(saved, undefined, answer)}
          onBack={back}
        />
      )}
    </Screen>
  );
}

/* ---------- Passo: ultima esecuzione di un piano ---------- */

function PlanStep({
  plan,
  followers,
  readings,
  previous,
  saved,
  onNext,
  onBack,
}: {
  plan: PlanWithLastService;
  /** Piani "A ogni tagliando" che prendono la stessa data (solo per il tagliando). */
  followers: readonly PlanWithLastService[];
  readings: StoredReading[];
  /** Data e km dell'ultima manutenzione salvata prima di questa, se c'è. */
  previous: Baseline | null;
  /** Data e km già salvati per questa domanda (tornando indietro), se ci sono. */
  saved: Baseline | null;
  onNext: (saved: boolean, baseline?: Baseline) => void;
  onBack: () => void;
}) {
  const db = useDb();
  const palette = usePalette();
  // Tornando indietro si ritrova la risposta già salvata, non la domanda vuota.
  const [date, setDate] = useState<IsoDate | null>(saved?.date ?? plan.baselineDate);
  const initialKm = saved ? saved.km : plan.baselineKm;
  const [kmText, setKmText] = useState(initialKm !== null ? String(initialKm) : '');
  const [errors, setErrors] = useState<{ date?: string; km?: string }>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const needsKm = plan.intervalKm !== null;

  const save = async () => {
    if (locked.current) return;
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
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const baseline = { date: result.value.baselineDate as IsoDate, km: result.value.baselineKm };
      if (followers.length > 0) await setTagliandoBaseline(db, plan.id, followers, baseline);
      else await setPlanBaseline(db, plan.id, baseline);
      written = true;
      onNext(true, baseline);
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      // Scritto: resta spento finché non cambia domanda, o un altro tocco salverebbe due volte.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <>
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.titleRow}>
          <CategoryBubble category={plan.category} templateItemKey={plan.templateItemKey} icon={plan.icon} size={48} />
          <AppText variant="subtitle" style={styles.flex}>
            {plan.name}
          </AppText>
        </View>
        <AppText color={palette.textSecondary}>{`Da fare ${describeInterval(plan)}.`}</AppText>
        {plan.notes ? <AppText variant="caption">{plan.notes}</AppText> : null}
        <AppText variant="label">Quando è stato fatto l&apos;ultima volta?</AppText>
        {previous ? (
          <Button
            label={needsKm && previous.km !== null ? 'Stessa data e km di prima' : 'Stessa data di prima'}
            icon="content_copy"
            variant="secondary"
            onPress={() => {
              setDate(previous.date);
              if (needsKm && previous.km !== null) setKmText(String(previous.km));
              setErrors({});
            }}
          />
        ) : null}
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
            hint="Li trovi sulla fattura o sul talloncino dell'officina. Va bene anche un numero indicativo."
          />
        ) : null}
        {followers.length > 0 ? (
          <AppText variant="caption" color={palette.textSecondary}>
            {`Vale anche per: ${joinNames(followers.map((f) => lowerFirst(f.name)))}.`}
          </AppText>
        ) : null}
      </Card>
      <Button label={saving ? 'Salvataggio…' : 'Avanti'} icon="arrow_forward" onPress={save} disabled={saving} />
      <Button label="Non lo so" variant="secondary" onPress={() => onNext(false)} disabled={saving} />
      <Button label="Indietro" variant="ghost" onPress={onBack} disabled={saving} />
    </>
  );
}

/** "olio, filtro aria e controllo freni" */
function joinNames(names: readonly string[]): string {
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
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
  const plans = steps.filter((s) => s.kind === 'piano');
  // Prima configurazione: solo tagliando e cinghia, detti per nome.
  const named = plans.map((s) =>
    s.plan.serviceSlot === 'tagliando' ? "fatto l'ultimo tagliando" : s.plan.templateItemKey === 'distribuzione' ? 'cambiato la cinghia' : null,
  );
  if (plans.length > 0 && named.every((n) => n !== null)) parts.push(`quando hai ${named.join(' e ')}`);
  else if (plans.length > 0) parts.push("quando hai fatto l'ultima volta i lavori a km o a tempo");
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
  saved,
  onNext,
  onBack,
}: {
  deadline: AdminDeadline;
  /** Risposta già salvata per questa domanda (tornando indietro), se c'è. */
  saved: DeadlineAnswer | null;
  onNext: (saved: boolean, answer?: DeadlineAnswer) => void;
  onBack: () => void;
}) {
  const db = useDb();
  const type = deadline.type;
  const isRevision = type === 'revisione';
  const isGpl = type === 'serbatoio_gpl';
  // Per il serbatoio GPL si chiede la data di collaudo, non la scadenza.
  const [date, setDate] = useState<IsoDate | null>(saved ? saved.date : isGpl ? null : deadline.dueDate);
  const [lastRevision, setLastRevision] = useState<IsoDate | null>(saved?.lastRevision ?? null);
  const [months, setMonths] = useState<string>(saved?.months ?? String(deadline.recurrenceMonths ?? 12));
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);

  const save = async () => {
    if (locked.current) return;
    const answer: DeadlineAnswer = { date, lastRevision, months };
    // Tornati indietro senza cambiare niente: già salvata, non si salva di nuovo (per la revisione
    // si aggiungerebbe un'altra revisione fatta allo storico).
    if (saved && saved.date === date && saved.lastRevision === lastRevision && saved.months === months) {
      // Anche qui: due tocchi passerebbero due domande.
      locked.current = true;
      onNext(true, answer);
      return;
    }
    let written = false;
    locked.current = true;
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
      written = true;
      onNext(true, answer);
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      // Scritto: resta spento finché non cambia domanda, o un altro tocco salverebbe due volte.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <>
      <Card style={{ gap: SPACING.md }}>
        <View style={styles.titleRow}>
          <AdminBubble type={type} icon={deadline.icon} size={48} />
          <AppText variant="subtitle" style={styles.flex}>
            {type === 'altro' ? (deadline.title ?? ADMIN_LABELS.altro) : ADMIN_LABELS[type]}
          </AppText>
        </View>

        {isRevision ? (
          <>
            {deadline.isEstimated && deadline.dueDate ? (
              <AppText>
                {`Dalla data di immatricolazione, la prossima revisione dovrebbe essere entro ${withArticle('il', deadline.dueDate)}. Controlla sul libretto: se è giusta, tocca «Avanti».`}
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
                  ? `La prossima sarà entro ${withArticle('il', nextRevisionAfter(lastRevision))}.`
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
                    ? `Il serbatoio scade ${withArticle('il', gplTankDue(date))} (vale 10 anni).`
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
      <Button label="Non lo so" variant="secondary" onPress={() => onNext(false)} disabled={saving} />
      <Button label="Indietro" variant="ghost" onPress={onBack} disabled={saving} />
    </>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  flex: { flex: 1 },
});
