/**
 * Modulo dell'intervento, per crearne uno nuovo o modificarlo (SPEC.md §6.2, S3).
 *
 * - Data (oggi) e km (km attuali) già proposti.
 * - Officina con suggerimenti dalle officine già usate.
 * - Fino a 10 foto, dalla fotocamera o dalla galleria, compresse subito in file temporanei;
 *   finiscono in allegati/ solo quando si salva. Se si esce senza salvare vengono cancellate.
 * - I km vengono controllati rispetto alle altre letture (§7.1): bloccati se incoerenti,
 *   conferma se il salto è sospetto.
 * - "Cosa hai fatto?" (v1.1, P43): i lavori da spuntare, al posto di categoria, descrizione e
 *   "piani eseguiti" (components/job-picker.tsx, domain/jobs.ts). Categoria e titolo li scrive l'app.
 *   Un nuovo intervento può partire con un lavoro già spuntato ("Ho fatto questo lavoro").
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { listPlans, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { listOpenDeadlines } from '@/db/deadlines';
import {
  checkServiceKm,
  listWorkshops,
  saveServiceRecord,
  type Attachment,
} from '@/db/services';
import { today } from '@/domain/clock';
import { formatDate, formatKm, groupThousands, parseIntegerInput } from '@/domain/format';
import {
  buildJobList,
  defaultTyreChoice,
  EMPTY_SELECTION,
  NO_TYRE_CHANGE,
  selectionFromRecord,
  summarizeJobs,
  toggleAltro,
  toggleCategoryJob,
  togglePlanJob,
  tyreChoices,
  type CategoryJob,
  type JobCategory,
  type JobPlan,
  type JobSelection,
  type OpenTyreDeadline,
} from '@/domain/jobs';
import { isTyreType } from '@/domain/schedule';
import {
  categoryFitsFuel,
  filterWorkshopSuggestions,
  MAX_PHOTOS,
  validateServiceDraft,
  type ServiceCategory,
  type ServiceDraft,
  type ServiceField,
  type ServiceRecord,
} from '@/domain/service';
import {
  commitPhotos,
  deletePhotoFiles,
  discardPendingPhotos,
  photoExists,
  photoUri,
  preparePhoto,
  type PendingPhoto,
} from '@/storage/photos';
import { findTagliandoPlan } from '@/domain/standard-plans';
import { useAppState } from '@/state/app-state';
import { pickFromGallery, takePhoto } from '@/storage/pick-photos';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify } from './confirm';
import { DateField } from './date-field';
import { PhotoThumb } from './photo-thumb';
import { JobPicker } from './job-picker';
import { dueThisTime, type TagliandoContext } from './tagliando-plans';
import { AppText, Button, Card, ChoiceField, TextField } from './ui';
import { allowExit, useUnsavedGuard } from './unsaved';

/**
 * Il lavoro già spuntato in un nuovo intervento: una manutenzione o il tagliando ("Ho fatto questo
 * lavoro"), oppure le gomme da montare ("Ho montato le gomme" da una scadenza delle gomme).
 */
export type InitialJob = { planId: string } | { tyreDeadlineId: string } | null;

type Props =
  | { mode: 'create'; vehicleId: string; defaultKm: number | null; initialJob?: InitialJob; onSaved: (id: string) => void }
  | {
      mode: 'edit';
      record: ServiceRecord;
      attachments: Attachment[];
      linkedPlanIds: string[];
      onSaved: (id: string) => void;
    };

function initialDraft(props: Props): ServiceDraft {
  if (props.mode === 'create') {
    return {
      date: today(),
      kmText: props.defaultKm !== null ? String(props.defaultKm) : '',
      category: null,
      title: '',
      workshop: '',
      costText: '',
      notes: '',
    };
  }
  const r = props.record;
  return {
    date: r.date,
    kmText: String(r.km),
    category: r.category,
    title: r.title,
    workshop: r.workshop ?? '',
    costText: r.costCents !== null ? (r.costCents / 100).toFixed(2).replace('.', ',') : '',
    notes: r.notes ?? '',
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ServiceForm(props: Props) {
  const db = useDb();
  const palette = usePalette();
  const { categories, vehicles } = useAppState();
  const vehicleId = props.mode === 'create' ? props.vehicleId : props.record.vehicleId;
  const fuel = vehicles.find((v) => v.id === vehicleId)?.fuelType ?? null;
  // Le categorie nascoste (P38) e quelle che non servono all'alimentazione dell'auto (v1.1) non
  // diventano lavori da spuntare, tranne quella che l'intervento ha già.
  const currentCategory = props.mode === 'edit' ? props.record.category : null;
  const jobCategories: JobCategory[] = categories.map((c) => ({
    key: c.key,
    label: c.label,
    hidden: c.key !== currentCategory && (c.hidden || !categoryFitsFuel(c.key, fuel)),
  }));
  const recordId = props.mode === 'edit' ? props.record.id : null;

  const [draft, setDraft] = useState<ServiceDraft>(() => initialDraft(props));
  const [errors, setErrors] = useState<Partial<Record<ServiceField, string>>>({});
  const [kept, setKept] = useState<Attachment[]>(() => (props.mode === 'edit' ? props.attachments : []));
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [workshops, setWorkshops] = useState<string[]>([]);
  const [workshopFocused, setWorkshopFocused] = useState(false);
  // In un nuovo intervento i km proposti sono quelli attuali: valgono solo se la data è oggi.
  const defaultKmText = props.mode === 'create' && props.defaultKm !== null ? String(props.defaultKm) : '';
  const [kmTouched, setKmTouched] = useState(props.mode === 'edit');
  const [plans, setPlans] = useState<PlanWithLastService[] | null>(null);
  const [initialLinked] = useState<string[]>(() => (props.mode === 'edit' ? props.linkedPlanIds : []));
  // null finché non sono caricate le manutenzioni: poi le spunte di partenza.
  const [selection, setSelection] = useState<JobSelection | null>(null);
  const [altroError, setAltroError] = useState<string | undefined>(undefined);
  // Gomme montate (v1.1): le scadenze delle gomme aperte e la scelta "Hai cambiato le gomme?".
  // Solo in un nuovo intervento: modificandolo, la scadenza è già stata chiusa.
  const [openTyres, setOpenTyres] = useState<OpenTyreDeadline[]>([]);
  const [tyreChoice, setTyreChoice] = useState<string | null>(() =>
    props.mode === 'create' && props.initialJob && 'tyreDeadlineId' in props.initialJob ? props.initialJob.tyreDeadlineId : null,
  );
  // "Uscire senza salvare?" se l'utente ha scritto o spuntato qualcosa.
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  // Foto temporanee da cancellare se si esce senza salvare.
  const pendingRef = useRef<PendingPhoto[]>([]);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  useEffect(() => () => discardPendingPhotos(pendingRef.current), []);

  useEffect(() => {
    listWorkshops(db).then(setWorkshops, () => setWorkshops([]));
  }, [db]);

  const isCreate = props.mode === 'create';
  useEffect(() => {
    if (!isCreate) return;
    listOpenDeadlines(db, vehicleId).then(
      (open) =>
        setOpenTyres(
          open.flatMap((d) => (isTyreType(d.type) ? [{ id: d.id, type: d.type, dueDate: d.dueDate }] : [])),
        ),
      () => setOpenTyres([]),
    );
  }, [db, vehicleId, isCreate]);
  const tyreOptions = tyreChoices(openTyres);
  const tyreValue = tyreChoice !== null && tyreOptions.some((o) => o.value === tyreChoice) ? tyreChoice : defaultTyreChoice(openTyres);


  const visiblePlans = (plans ?? []).filter((p) => p.active || initialLinked.includes(p.id));
  const serviceKm = parseIntegerInput(draft.kmText);
  const tagliandoCtx: TagliandoContext = {
    tagliando: findTagliandoPlan(visiblePlans.filter((p) => p.active)),
    service: draft.date !== null && serviceKm !== null ? { date: draft.date, km: serviceKm } : null,
  };
  const planById = (id: string) => visiblePlans.find((p) => p.id === id);
  const isDueThisTime = (plan: JobPlan) => {
    const full = planById(plan.id);
    return full !== undefined && plan.serviceSlot === 'alterno' && dueThisTime(full, tagliandoCtx);
  };
  const current = selection ?? EMPTY_SELECTION;
  const jobList = buildJobList(visiblePlans, jobCategories, current.categories.includes('tagliando'));

  /** Le spunte di partenza, appena caricate le manutenzioni. */
  const initialSelection = (loaded: PlanWithLastService[]): JobSelection => {
    const shown = loaded.filter((p) => p.active || initialLinked.includes(p.id));
    if (props.mode === 'edit') return selectionFromRecord(props.record, props.linkedPlanIds, shown, jobCategories);
    const initial = props.initialJob;
    if (initial && 'tyreDeadlineId' in initial) {
      // "Ho montato le gomme": Gomme già spuntato.
      const tyres = buildJobList(shown, jobCategories, false).common.find(
        (j): j is CategoryJob => j.kind === 'category' && j.category === 'gomme',
      );
      return tyres ? toggleCategoryJob(EMPTY_SELECTION, tyres, shown, () => false) : EMPTY_SELECTION;
    }
    const start = initial ? shown.find((p) => p.id === initial.planId) : undefined;
    if (!start) return EMPTY_SELECTION;
    const ctx: TagliandoContext = { ...tagliandoCtx, tagliando: findTagliandoPlan(shown.filter((p) => p.active)) };
    const due = (plan: JobPlan) => {
      const full = shown.find((p) => p.id === plan.id);
      return full !== undefined && plan.serviceSlot === 'alterno' && dueThisTime(full, ctx);
    };
    // "Ho fatto il tagliando" spunta il Tagliando con i suoi pezzi; un pezzo dei Freni apre i Freni.
    const list = buildJobList(shown, jobCategories, false);
    const group = list.common.find(
      (j): j is CategoryJob => j.kind === 'category' && (j.headPlan?.id === start.id || j.children.some((c) => c.id === start.id)),
    );
    if (group && group.headPlan?.id === start.id) return toggleCategoryJob(EMPTY_SELECTION, group, shown, due);
    if (group) return togglePlanJob(toggleCategoryJob(EMPTY_SELECTION, group, shown, due), start.id);
    return togglePlanJob(EMPTY_SELECTION, start.id);
  };

  useEffect(() => {
    listPlans(db, vehicleId).then(
      (loaded) => {
        setPlans(loaded);
        setSelection((prev) => prev ?? initialSelection(loaded));
      },
      () => {
        setPlans([]);
        setSelection((prev) => prev ?? EMPTY_SELECTION);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- le spunte di partenza solo al primo caricamento
  }, [db, vehicleId]);

  const changeSelection = (next: JobSelection) => {
    setDirty(true);
    setSelection(next);
    setErrors((prev) => ({ ...prev, category: undefined }));
    setAltroError(undefined);
  };

  const childSubtitle = (parent: CategoryJob, plan: JobPlan): string | undefined => {
    if (!plan.active) return 'Manutenzione disattivata';
    if (parent.category !== 'tagliando' || plan.serviceSlot !== 'alterno') return undefined;
    return isDueThisTime(plan) ? 'Tocca questa volta' : 'Non tocca questa volta';
  };

  const update = <K extends ServiceField>(field: K, value: ServiceDraft[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  /**
   * Cambiando la data, i km proposti (quelli di oggi) non valgono più: si svuotano, così
   * non si salva per sbaglio una lettura passata con i km attuali. Tornando a oggi si ripropongono.
   * Se l'utente ha già scritto i km, restano i suoi.
   */
  const changeDate = (value: ServiceDraft['date']) => {
    update('date', value);
    if (!kmTouched) update('kmText', value === today() ? defaultKmText : '');
  };

  const isPastDate = draft.date !== null && draft.date !== today();

  const photoCount = kept.length + pending.length;
  const remaining = MAX_PHOTOS - photoCount;

  const addPhotos = async (source: 'camera' | 'gallery') => {
    if (processing || remaining <= 0) return;
    try {
      const uris = source === 'camera' ? [await takePhoto()].filter((u): u is string => u !== null) : await pickFromGallery(remaining);
      if (uris.length === 0) return;
      setProcessing(true);
      const prepared: PendingPhoto[] = [];
      for (const uri of uris.slice(0, remaining)) {
        prepared.push(await preparePhoto(uri));
      }
      setDirty(true);
      setPending((prev) => [...prev, ...prepared]);
    } catch (error) {
      notify('Foto non aggiunta', `Non sono riuscito a salvare la foto. Se la memoria del telefono è piena, libera spazio e riprova.\n\n(${errorMessage(error)})`);
    } finally {
      setProcessing(false);
    }
  };

  const removeKept = (attachment: Attachment) => {
    setDirty(true);
    setKept((prev) => prev.filter((a) => a.id !== attachment.id));
    setRemovedIds((prev) => [...prev, attachment.id]);
  };

  const removePending = (photo: PendingPhoto) => {
    setPending((prev) => prev.filter((p) => p.key !== photo.key));
    discardPendingPhotos([photo]);
  };

  const save = async () => {
    if (saving || processing || selection === null) return;
    const summary = summarizeJobs(jobList, selection, visiblePlans);
    const result = validateServiceDraft(
      { ...draft, category: summary.category as ServiceCategory | null, title: summary.title },
      { today: today() },
    );
    const missingAltro = selection.categories.includes('altro') && !selection.altroText.trim();
    if (!result.ok || missingAltro) {
      const errs = result.ok ? {} : result.errors;
      if (errs.category) errs.category = 'Spunta almeno un lavoro.';
      setErrors(errs);
      setAltroError(missingAltro ? 'Scrivi cosa è stato fatto.' : undefined);
      notify('Controlla i dati', 'Alcuni campi non sono validi: sono segnati in rosso.', 'warning');
      return;
    }
    const input = result.value;
    setSaving(true);
    try {
      const check = await checkServiceKm(db, vehicleId, { date: input.date, km: input.km }, recordId, today());
      if (!check.ok) {
        setErrors({ kmText: check.message });
        notify('Km non coerenti', check.message, 'warning');
        return;
      }
      if (check.suspicious) {
        const { previous, kmPerDay } = check.suspicious;
        const proceed = await confirm(
          'Sei sicuro dei km?',
          `Il ${formatDate(previous.date)} risultavano ${formatKm(previous.km)}: sarebbero ${groupThousands(Math.round(kmPerDay))} km al giorno. Controlla di non aver scritto una cifra in più.`,
          { confirmLabel: 'Sì, sono giusti', tone: 'warning' },
        );
        if (!proceed) return;
      }

      const added = await commitPhotos(pending);
      let saved: { id: string; removedFileNames: string[] };
      try {
        saved = await saveServiceRecord(db, {
          id: recordId,
          vehicleId,
          input,
          addPhotos: added,
          removeAttachmentIds: removedIds,
          planIds: summary.planIds,
          tyreDeadlineId:
            isCreate && selection.categories.includes('gomme') && tyreValue !== NO_TYRE_CHANGE ? tyreValue : null,
        });
      } catch (error) {
        deletePhotoFiles(added.map((a) => a.fileName));
        throw error;
      }
      // Le foto ora sono in allegati/: i file temporanei non servono più.
      discardPendingPhotos(pending);
      pendingRef.current = [];
      setPending([]);
      deletePhotoFiles(saved.removedFileNames);
      allowExit();
      setDirty(false);
      props.onSaved(saved.id);
    } catch (error) {
      notify('Salvataggio non riuscito', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const suggestions = workshopFocused ? filterWorkshopSuggestions(workshops, draft.workshop) : [];

  if (selection === null) {
    return <AppText variant="caption">Carico i lavori…</AppText>;
  }

  return (
    <View style={{ gap: SPACING.lg }}>
      <JobPicker
        list={jobList}
        selection={selection}
        error={errors.category}
        altroError={altroError}
        childSubtitle={childSubtitle}
        onToggleCategory={(job) => changeSelection(toggleCategoryJob(selection, job, visiblePlans, isDueThisTime))}
        onTogglePlan={(id) => changeSelection(togglePlanJob(selection, id))}
        onToggleAltro={() => changeSelection(toggleAltro(selection))}
        onAltroText={(text) => changeSelection({ ...selection, altroText: text })}
        extra={(job) =>
          job.category === 'gomme' && tyreOptions.length > 0 ? (
            <ChoiceField
              label="Hai cambiato le gomme?"
              options={tyreOptions}
              value={tyreValue}
              onChange={(v) => {
                setDirty(true);
                setTyreChoice(v);
              }}
              hint={
                tyreValue === NO_TYRE_CHANGE
                  ? 'Le scadenze delle gomme restano come sono.'
                  : "Salvando, la scadenza di queste gomme si chiude e si prepara quella dell'anno prossimo."
              }
            />
          ) : null
        }
      />

      <Card style={{ gap: SPACING.lg }}>
        <DateField
          label="Data"
          required
          clearable={false}
          value={draft.date}
          onChange={changeDate}
          maximumDate={today()}
          error={errors.date}
        />
        <TextField
          label="Km"
          required
          value={draft.kmText}
          onChangeText={(t) => {
            setKmTouched(true);
            update('kmText', t);
          }}
          error={errors.kmText}
          keyboardType="number-pad"
          placeholder="Es. 193000"
          hint={
            isPastDate
              ? `Scrivi i km che segnava il contachilometri il ${formatDate(draft.date as string)}.`
              : "I km segnati sul contachilometri il giorno dell'intervento."
          }
        />
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <TextField
          label="Costo (€)"
          value={draft.costText}
          onChangeText={(t) => update('costText', t)}
          error={errors.costText}
          keyboardType="decimal-pad"
          placeholder="Es. 280,00"
          hint="Facoltativo."
        />
        <View style={{ gap: SPACING.sm }}>
          <TextField
            label="Officina"
            value={draft.workshop}
            onChangeText={(t) => {
              setWorkshopFocused(true);
              update('workshop', t);
            }}
            error={errors.workshop}
            autoCapitalize="words"
            maxLength={60}
            placeholder="Facoltativa"
          />
          {suggestions.length > 0 ? (
            <View style={styles.suggestions}>
              {suggestions.map((name) => (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={`Usa l'officina ${name}`}
                  onPress={() => {
                    update('workshop', name);
                    setWorkshopFocused(false);
                  }}
                  style={[styles.suggestion, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}>
                  <AppText variant="caption" color={palette.text}>
                    {name}
                  </AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        <TextField
          label="Note"
          placeholder="Facoltative"
          value={draft.notes}
          onChangeText={(t) => update('notes', t)}
          error={errors.notes}
          multiline
          maxLength={1000}
        />
      </Card>

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">{`Foto della fattura (${photoCount}/${MAX_PHOTOS})`}</AppText>
        {photoCount > 0 ? (
          <View style={styles.photos}>
            {kept.map((a, i) => (
              <PhotoThumb
                key={a.id}
                uri={photoUri(a.fileName)}
                missing={!photoExists(a.fileName)}
                label={`Foto ${i + 1}`}
                onRemove={() => removeKept(a)}
              />
            ))}
            {pending.map((p, i) => (
              <PhotoThumb
                key={p.key}
                uri={p.uri}
                label={`Foto ${kept.length + i + 1}`}
                onRemove={() => removePending(p)}
              />
            ))}
          </View>
        ) : (
          <AppText variant="caption">Facoltative: scontrino, fattura, foto del lavoro.</AppText>
        )}
        {processing ? <AppText variant="caption">Preparo la foto…</AppText> : null}
        {remaining > 0 ? (
          <View style={styles.photoButtons}>
            <View style={styles.flex}>
              <Button label="Scatta foto" icon="photo_camera" variant="secondary" onPress={() => addPhotos('camera')} disabled={processing} />
            </View>
            <View style={styles.flex}>
              <Button label="Dalla galleria" icon="photo_library" variant="secondary" onPress={() => addPhotos('gallery')} disabled={processing} />
            </View>
          </View>
        ) : (
          <AppText variant="caption">Hai raggiunto il massimo di {MAX_PHOTOS} foto.</AppText>
        )}
      </Card>

      <Button
        label={saving ? 'Salvataggio…' : processing ? 'Attendi la foto…' : 'Salva'}
        icon="check"
        onPress={save}
        disabled={saving || processing}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  suggestion: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md, paddingTop: SPACING.sm },
  photoButtons: { flexDirection: 'row', gap: SPACING.sm },
  flex: { flex: 1 },
});
