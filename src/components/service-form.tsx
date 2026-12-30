/**
 * Modulo dell'intervento, per crearne uno nuovo o modificarlo (SPEC.md §6.2, S3).
 *
 * - Data (oggi) e km (km attuali) già proposti.
 * - Officina con suggerimenti dalle officine già usate.
 * - Fino a 10 foto, dalla fotocamera o dalla galleria, compresse subito in file temporanei;
 *   finiscono in allegati/ solo quando si salva. Se si esce senza salvare vengono cancellate.
 * - I km vengono controllati rispetto alle altre letture (§7.1): bloccati se incoerenti,
 *   conferma se il salto è sospetto.
 *   Se si salva senza toccare i km proposti e l'ultimo dato non è di oggi, si chiede conferma (P102).
 * - "Cosa hai fatto?" (v1.1, P43): i lavori da spuntare, al posto di categoria, descrizione e
 *   "piani eseguiti" (components/job-picker.tsx, domain/jobs.ts). Categoria e titolo li scrive l'app.
 *   Un nuovo intervento può partire con un lavoro già spuntato ("Ho fatto questo lavoro").
 * - Con «Altro lavoro» spuntato, l'icona accanto al testo si cambia toccandola (P122): l'icona dell'intervento al posto di quella del gruppo.
 * - v1.5 (P74): fino a 10 file allegati (PDF e immagini, fino a 10 MB) scelti dalla finestra dei
 *   file di Android; come le foto restano temporanei finché non si salva.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { getCurrentKm } from '@/db/odometer';
import { listPlans, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { listOpenDeadlines } from '@/db/deadlines';
import {
  checkServiceKm,
  listWorkshops,
  saveServiceRecord,
  type Attachment,
  type ServiceDocument,
} from '@/db/services';
import { today } from '@/domain/clock';
import { DOCUMENT_MIME, MAX_DOCUMENTS, storedDocumentKind } from '@/domain/documents';
import { formatKm, parseIntegerInput, withArticle } from '@/domain/format';
import {
  buildJobList,
  selectionForPlan,
  defaultTyreChoice,
  EMPTY_SELECTION,
  keptCategory,
  NO_TYRE_CHANGE,
  selectionFromRecord,
  serviceIcon,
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
import { CHECK_KM, suspiciousKmText } from '@/domain/odometer';
import { EMPTY_REMINDER, reminderTargets, validateReminders, type ReminderDraft } from '@/domain/reminder';
import { isTyreType } from '@/domain/schedule';
import {
  categoryFitsFuel,
  filterWorkshopSuggestions,
  isDeadlineJobCategory,
  MAX_PHOTOS,
  motorJobsFor,
  validateServiceDraft,
  type DeadlineJobCategory,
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
import { useAppState, useCategoryInfo } from '@/state/app-state';
import {
  commitDocuments,
  discardPendingDocuments,
  documentExists,
  openDocument,
  pickDocument,
  type PendingDocument,
} from '@/storage/documents';
import { pickFromGallery, takePhoto } from '@/storage/pick-photos';
import { accentColor } from '@/theme/accents';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify, notifyCheckData } from './confirm';
import { DateField } from './date-field';
import { DocumentRow } from './document-row';
import { useIconChoice } from './icon-choice';
import { PhotoThumb } from './photo-thumb';
import { JobPicker } from './job-picker';
import { RepeatReminder } from './repeat-reminder';
import { useKmConflict } from './km-conflict';
import { useRevealWhile } from './scroll-to-error';
import { dueThisTime, type TagliandoContext } from './tagliando-plans';
import { AppText, Button, Card, ChoiceField, SaveButton, TextField } from './ui';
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
      documents: ServiceDocument[];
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
  const { fontScale } = useWindowDimensions();
  const { categories, vehicles } = useAppState();
  const vehicleId = props.mode === 'create' ? props.vehicleId : props.record.vehicleId;
  const showKmConflict = useKmConflict(vehicleId);
  const vehicle = vehicles.find((v) => v.id === vehicleId);
  const fuel = vehicle?.fuelType ?? null;
  // «Candele» e «Cinghia di distribuzione», se servono all'auto e non hanno già la loro scadenza.
  const motorJobs = motorJobsFor(fuel, vehicle?.timingDrive ?? null);
  // Le categorie nascoste (P38) e quelle che non servono all'alimentazione dell'auto (v1.1) non
  // diventano lavori da spuntare, tranne quella che l'intervento ha già.
  const currentCategory = props.mode === 'edit' ? props.record.category : null;
  const jobCategories: JobCategory[] = categories.map((c) => ({
    key: c.key,
    label: c.label,
    hidden: c.key !== currentCategory && (c.hidden || !categoryFitsFuel(c.key, fuel)),
  }));
  const recordId = props.mode === 'edit' ? props.record.id : null;
  // «Revisione» per tutte le auto, «Collaudo serbatoio GPL» per quelle a GPL (P82).
  const deadlineJobs: DeadlineJobCategory[] =
    fuel === 'benzina_gpl' || (currentCategory as string | null) === 'serbatoio_gpl' ? ['revisione', 'serbatoio_gpl'] : ['revisione'];

  const [draft, setDraft] = useState<ServiceDraft>(() => initialDraft(props));
  const [errors, setErrors] = useState<Partial<Record<ServiceField, string>>>({});
  const [kept, setKept] = useState<Attachment[]>(() => (props.mode === 'edit' ? props.attachments : []));
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  // File allegati (v1.5, P74): quelli già salvati, quelli tolti e quelli nuovi (temporanei).
  const [keptDocs, setKeptDocs] = useState<ServiceDocument[]>(() => (props.mode === 'edit' ? props.documents : []));
  const [removedDocIds, setRemovedDocIds] = useState<string[]>([]);
  const [pendingDocs, setPendingDocs] = useState<PendingDocument[]>([]);
  const [picking, setPicking] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [workshops, setWorkshops] = useState<string[]>([]);
  const [workshopFocused, setWorkshopFocused] = useState(false);
  // In un nuovo intervento i km proposti sono quelli attuali: valgono solo se la data è oggi.
  const defaultKmText = props.mode === 'create' && props.defaultKm !== null ? String(props.defaultKm) : '';
  const [kmTouched, setKmTouched] = useState(props.mode === 'edit');
  const [lastKm, setLastKm] = useState<{ km: number; date: string } | null>(null);
  const [plans, setPlans] = useState<PlanWithLastService[] | null>(null);
  const [initialLinked] = useState<string[]>(() => (props.mode === 'edit' ? props.linkedPlanIds : []));
  // null finché non sono caricate le manutenzioni: poi le spunte di partenza.
  const [selection, setSelection] = useState<JobSelection | null>(null);
  // Le spunte con cui si è aperto l'intervento da modificare.
  const [startSelection, setStartSelection] = useState<JobSelection | null>(null);
  const [altroError, setAltroError] = useState<string | undefined>(undefined);
  // «Ricordamelo di nuovo» (17/12/2026), solo in un nuovo intervento: per voce ('altro' o il gruppo).
  const [reminders, setReminders] = useState<Record<string, ReminderDraft>>({});
  const [reminderErrors, setReminderErrors] = useState<Record<string, string>>({});
  // Gomme montate (v1.1): le scadenze delle gomme aperte e la scelta "Hai cambiato le gomme?".
  // Solo in un nuovo intervento: modificandolo, la scadenza è già stata chiusa.
  const [openTyres, setOpenTyres] = useState<OpenTyreDeadline[]>([]);
  // Revisione e serbatoio GPL con una scadenza aperta, che l'intervento può chiudere (P82).
  const [openDeadlineJobs, setOpenDeadlineJobs] = useState<DeadlineJobCategory[]>([]);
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
  const pendingDocsRef = useRef<PendingDocument[]>([]);
  useEffect(() => {
    pendingDocsRef.current = pendingDocs;
  }, [pendingDocs]);
  useEffect(() => () => discardPendingDocuments(pendingDocsRef.current), []);

  useEffect(() => {
    listWorkshops(db).then(setWorkshops, () => setWorkshops([]));
  }, [db]);

  const isCreate = props.mode === 'create';
  useEffect(() => {
    if (!isCreate) return;
    getCurrentKm(db, vehicleId).then(setLastKm, () => setLastKm(null));
    listOpenDeadlines(db, vehicleId).then(
      (open) => {
        setOpenTyres(
          open.flatMap((d) => (isTyreType(d.type) ? [{ id: d.id, type: d.type, dueDate: d.dueDate }] : [])),
        );
        setOpenDeadlineJobs(open.flatMap((d) => (isDeadlineJobCategory(d.type) ? [d.type] : [])));
      },
      () => {
        setOpenTyres([]);
        setOpenDeadlineJobs([]);
      },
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
  const jobList = buildJobList(visiblePlans, jobCategories, current.categories.includes('tagliando'), deadlineJobs, motorJobs);

  // Il gruppo che avrà l'intervento: dà il colore e l'icona di partenza (P122).
  const summary = summarizeJobs(jobList, current, visiblePlans);
  const keptGroup = props.mode === 'edit' && startSelection ? keptCategory(props.record, startSelection, current) : null;
  const jobGroup = keptGroup ?? summary.category;
  const groupInfo = useCategoryInfo()(jobGroup ?? 'altro');
  const iconChoice = useIconChoice({
    saved: props.mode === 'edit' ? props.record.icon : null,
    start: groupInfo.icon,
    color: accentColor(groupInfo.accent, palette),
    owner: 'intervento',
    onPicked: () => setDirty(true),
  });

  /** Le spunte di partenza, appena caricate le manutenzioni. */
  const initialSelection = (loaded: PlanWithLastService[]): JobSelection => {
    const shown = loaded.filter((p) => p.active || initialLinked.includes(p.id));
    if (props.mode === 'edit') return selectionFromRecord(props.record, props.linkedPlanIds, shown, jobCategories, deadlineJobs, motorJobs);
    const initial = props.initialJob;
    if (initial && 'tyreDeadlineId' in initial) {
      // "Ho montato le gomme": Gomme già spuntato.
      const tyres = buildJobList(shown, jobCategories, false, deadlineJobs).common.find(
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
    // "Ho fatto il tagliando" spunta il Tagliando con i suoi pezzi; un pezzo del tagliando solo sé
    // stesso; un pezzo dei Freni apre i Freni.
    return selectionForPlan(buildJobList(shown, jobCategories, false, deadlineJobs), shown, start.id, due);
  };

  useEffect(() => {
    listPlans(db, vehicleId).then(
      (loaded) => {
        setPlans(loaded);
        const start = initialSelection(loaded);
        setStartSelection((prev) => prev ?? start);
        setSelection((prev) => prev ?? start);
      },
      () => {
        setPlans([]);
        setSelection((prev) => prev ?? EMPTY_SELECTION);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- le spunte di partenza solo al primo caricamento
  }, [db, vehicleId]);

  // Le voci spuntate che possono avere «Ricordamelo di nuovo» (solo in un nuovo intervento).
  const reminderKeys = new Set(isCreate && selection ? reminderTargets(jobList, selection).map((t) => t.key) : []);
  const reminderFor = (key: string) =>
    reminderKeys.has(key) ? (
      <RepeatReminder
        value={reminders[key] ?? EMPTY_REMINDER}
        error={reminderErrors[key]}
        onChange={(next) => {
          setDirty(true);
          setReminders((prev) => ({ ...prev, [key]: next }));
          setReminderErrors((prev) => ({ ...prev, [key]: '' }));
        }}
      />
    ) : null;

  const changeSelection = (next: JobSelection) => {
    setDirty(true);
    setSelection(next);
    setErrors((prev) => ({ ...prev, category: undefined }));
    setAltroError(undefined);
  };

  const childSubtitle = (parent: CategoryJob, plan: JobPlan): string | undefined => {
    if (!plan.active) return 'In pausa';
    if (parent.category !== 'tagliando' || plan.serviceSlot !== 'alterno') return undefined;
    return isDueThisTime(plan) ? 'Serve questa volta' : 'Non serve questa volta';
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

  const docCount = keptDocs.length + pendingDocs.length;

  const addDocument = async () => {
    if (picking || docCount >= MAX_DOCUMENTS) return;
    setPicking(true);
    try {
      const result = await pickDocument();
      if (result.status === 'rejected') {
        notify(result.title, result.message, 'warning');
      } else if (result.status === 'picked') {
        setDirty(true);
        setPendingDocs((prev) => [...prev, result.document]);
      }
    } catch (error) {
      notify('File non aggiunto', `Non sono riuscito a leggere il file. Se la memoria del telefono è piena, libera spazio e riprova.\n\n(${errorMessage(error)})`);
    } finally {
      setPicking(false);
    }
  };

  const removeKeptDoc = (doc: ServiceDocument) => {
    setDirty(true);
    setKeptDocs((prev) => prev.filter((d) => d.id !== doc.id));
    setRemovedDocIds((prev) => [...prev, doc.id]);
  };

  const removePendingDoc = (doc: PendingDocument) => {
    setPendingDocs((prev) => prev.filter((d) => d.key !== doc.key));
    discardPendingDocuments([doc]);
  };

  const open = async (source: Parameters<typeof openDocument>[0]) => {
    try {
      await openDocument(source);
    } catch (error) {
      notify('File non aperto', `Non c'è un'app per aprire questo file, oppure il file non è più sul telefono.\n\n(${errorMessage(error)})`);
    }
  };

  const save = async () => {
    if (locked.current) return;
    if (saving || processing || picking || selection === null) return;
    const result = validateServiceDraft(
      { ...draft, category: jobGroup as ServiceCategory | null, title: summary.title },
      { today: today() },
    );
    const missingAltro = selection.categories.includes('altro') && !selection.altroText.trim();
    // La scadenza di «Ricordamelo di nuovo» prende l'icona scelta per «Altro lavoro».
    const chosenIcon = iconChoice.toStore;
    const targets = reminderTargets(jobList, selection).map((t) => (t.key === 'altro' && chosenIcon !== null ? { ...t, icon: chosenIcon } : t));
    const reminderCheck = isCreate
      ? validateReminders(targets, reminders, today())
      : ({ ok: true, plans: [] } as const);
    if (!result.ok || missingAltro || !reminderCheck.ok) {
      const errs = result.ok ? {} : result.errors;
      if (errs.category) errs.category = 'Spunta almeno un lavoro.';
      setErrors(errs);
      setAltroError(missingAltro ? 'Scrivi cosa è stato fatto.' : undefined);
      setReminderErrors(reminderCheck.ok ? {} : reminderCheck.errors);
      notifyCheckData(...Object.values(errs), missingAltro ? 'Scrivi cosa è stato fatto.' : undefined, ...Object.values(reminderCheck.ok ? {} : reminderCheck.errors));
      return;
    }
    setReminderErrors({});
    const input = { ...result.value, icon: serviceIcon(chosenIcon, startSelection, selection) };
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const check = await checkServiceKm(db, vehicleId, { date: input.date, km: input.km }, recordId, today());
      if (!check.ok) {
        // Il campo è stretto: qui il motivo, dove correggere lo dice la finestra.
        setErrors({ kmText: check.message });
        void showKmConflict(check);
        return;
      }
      if (check.suspicious) {
        const proceed = await confirm(
          'Sei sicuro dei km?',
          suspiciousKmText(input.km, check.suspicious),
          { confirmLabel: 'Sì, sono giusti', cancelLabel: 'Correggi', tone: 'warning', preferCancel: true },
        );
        if (!proceed) {
          setErrors({ kmText: CHECK_KM });
          return;
        }
      }
      if (isCreate && !kmTouched && input.date === today()) {
        const last = await getCurrentKm(db, vehicleId);
        if (last && last.date !== today()) {
          const proceed = await confirm(
            'I km sono ancora questi?',
            `${formatKm(input.km)} è l'ultimo dato, ${withArticle('del', last.date)}. Se da allora hai usato l'auto, scrivi i km di oggi.`,
            { confirmLabel: 'Sì, sono giusti', cancelLabel: 'Correggi' },
          );
          if (!proceed) {
            setErrors({ kmText: CHECK_KM });
            return;
          }
        }
      }

      const added = await commitPhotos(pending);
      let addedDocs: Awaited<ReturnType<typeof commitDocuments>> = [];
      let saved: { id: string; removedFileNames: string[] };
      try {
        addedDocs = await commitDocuments(pendingDocs);
        saved = await saveServiceRecord(db, {
          id: recordId,
          vehicleId,
          input,
          kmConfirmed: check.suspicious !== null,
          addPhotos: added,
          removeAttachmentIds: removedIds,
          addDocuments: addedDocs,
          removeDocumentIds: removedDocIds,
          planIds: summary.planIds,
          tyreDeadlineId:
            isCreate && selection.categories.includes('gomme') && tyreValue !== NO_TYRE_CHANGE ? tyreValue : null,
          closeDeadlineTypes: isCreate ? selection.categories.filter(isDeadlineJobCategory) : [],
          newPlans: reminderCheck.plans,
        });
        written = true;
      } catch (error) {
        deletePhotoFiles([...added, ...addedDocs].map((a) => a.fileName));
        throw error;
      }
      // Le foto e i file ora sono in allegati/: i file temporanei non servono più.
      discardPendingPhotos(pending);
      pendingRef.current = [];
      setPending([]);
      discardPendingDocuments(pendingDocs);
      pendingDocsRef.current = [];
      setPendingDocs([]);
      deletePhotoFiles(saved.removedFileNames);
      allowExit();
      setDirty(false);
      props.onSaved(saved.id);
    } catch (error) {
      notify('Salvataggio non riuscito', errorMessage(error));
    } finally {
      // Scritto: resta spento finché la pagina non si chiude, o un altro tocco farebbe un doppione.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  const suggestions = workshopFocused ? filterWorkshopSuggestions(workshops, draft.workshop) : [];
  const workshopRef = useRevealWhile(suggestions.length > 0);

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
        altroIcon={iconChoice}
        altroExtra={reminderFor('altro')}
        extra={(job) =>
          reminderFor(job.category) ??
          (isCreate && isDeadlineJobCategory(job.category) && openDeadlineJobs.includes(job.category) ? (
            <AppText variant="caption">
              {job.category === 'revisione'
                ? 'Salvando, segno fatta la revisione nelle Scadenze e preparo la prossima.'
                : 'Salvando, segno fatto il collaudo nelle Scadenze e preparo il prossimo.'}
            </AppText>
          ) : null) ??
          (job.category === 'gomme' && tyreOptions.length > 0 ? (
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
          ) : null)
        }
      />

      <Card style={{ gap: SPACING.lg }}>
        {/* Data e km affiancati, costo subito sotto (scelta dell'utente del 22/12/2026): insieme si
            vedono senza scorrere. Con i caratteri molto grandi vanno uno sotto l'altro. */}
        <View style={{ gap: SPACING.xs }}>
          <View style={styles.pair}>
            <View style={[styles.half, { flexBasis: HALF_MIN_WIDTH * fontScale }]}>
              <DateField
                label="Data"
                required
                clearable={false}
                value={draft.date}
                onChange={changeDate}
                maximumDate={today()}
                error={errors.date}
              />
            </View>
            <View style={[styles.half, { flexBasis: HALF_MIN_WIDTH * fontScale }]}>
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
              />
            </View>
          </View>
          <AppText variant="caption">
            {(isPastDate
              ? `Scrivi i km che segnava il contachilometri ${withArticle('il', draft.date as string)}.`
              : "I km segnati sul contachilometri il giorno dell'intervento.") +
              (isCreate && lastKm ? ` Ultimo dato: ${formatKm(lastKm.km)} ${withArticle('il', lastKm.date)}.` : '')}
          </AppText>
        </View>
        <TextField
          label="Costo (€)"
          value={draft.costText}
          onChangeText={(t) => update('costText', t)}
          error={errors.costText}
          keyboardType="decimal-pad"
          placeholder="Es. 280,00"
          hint="Facoltativo."
        />
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <View ref={workshopRef} collapsable={false} style={{ gap: SPACING.sm }}>
          <TextField
            label="Officina"
            value={draft.workshop}
            onChangeText={(t) => {
              setWorkshopFocused(true);
              update('workshop', t);
            }}
            // I suggerimenti compaiono appena si entra nella casella.
            onFocus={() => setWorkshopFocused(true)}
            onBlur={() => setWorkshopFocused(false)}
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
        <AppText variant="subtitle">{`Foto (${photoCount}/${MAX_PHOTOS})`}</AppText>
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

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">{`File allegati (${docCount}/${MAX_DOCUMENTS})`}</AppText>
        {docCount > 0 ? (
          <View style={styles.documents}>
            {keptDocs.map((d) => (
              <DocumentRow
                key={d.id}
                name={d.displayName}
                kind={storedDocumentKind(d.mimeType)}
                sizeBytes={d.sizeBytes}
                missing={!documentExists(d.fileName)}
                onPress={() => open({ fileName: d.fileName, mimeType: d.mimeType })}
                onRemove={() => removeKeptDoc(d)}
              />
            ))}
            {pendingDocs.map((d) => (
              <DocumentRow
                key={d.key}
                name={d.displayName}
                kind={d.kind}
                sizeBytes={d.sizeBytes}
                onPress={() => open({ uri: d.uri, mimeType: DOCUMENT_MIME[d.kind] })}
                onRemove={() => removePendingDoc(d)}
              />
            ))}
          </View>
        ) : (
          <AppText variant="caption">Facoltativi: fattura o preventivo in PDF o come immagine, fino a 10 MB.</AppText>
        )}
        {docCount < MAX_DOCUMENTS ? (
          <Button label="Allega un file" icon="attach_file" variant="secondary" onPress={addDocument} disabled={picking} />
        ) : (
          <AppText variant="caption">Hai raggiunto il massimo di {MAX_DOCUMENTS} file.</AppText>
        )}
      </Card>

      <SaveButton
        label={saving ? 'Salvataggio…' : processing ? 'Attendi la foto…' : 'Salva'}
        onPress={save}
        disabled={saving || processing || picking}
      />
    </View>
  );
}

/** Larghezza minima di data e km affiancati: sotto questa vanno uno sotto l'altro. */
const HALF_MIN_WIDTH = 125;

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  half: { flexGrow: 1, flexShrink: 1 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  suggestion: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    // Alti abbastanza da toccarli con il dito.
    minHeight: 44,
    justifyContent: 'center',
  },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md, paddingTop: SPACING.sm },
  photoButtons: { flexDirection: 'row', gap: SPACING.sm },
  documents: { gap: SPACING.sm },
  flex: { flex: 1 },
});
