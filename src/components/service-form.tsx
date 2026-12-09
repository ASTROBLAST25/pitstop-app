/**
 * Modulo dell'intervento, per crearne uno nuovo o modificarlo (SPEC.md §6.2, S3).
 *
 * - Data (oggi) e km (km attuali) già proposti.
 * - Officina con suggerimenti dalle officine già usate.
 * - Fino a 10 foto, dalla fotocamera o dalla galleria, compresse subito in file temporanei;
 *   finiscono in allegati/ solo quando si salva. Se si esce senza salvare vengono cancellate.
 * - I km vengono controllati rispetto alle altre letture (§7.1): bloccati se incoerenti,
 *   conferma se il salto è sospetto.
 * - "Piani eseguiti": i piani attivi del veicolo (più quelli già collegati, anche se disattivati).
 *   In un nuovo intervento sono spuntati quelli della stessa categoria, finché l'utente non tocca le caselle.
 * - Tagliando (v1.1): con la categoria "Tagliando" e piani legati al tagliando, i piani si vedono
 *   come in components/tagliando-plans.tsx. Già spuntati il tagliando, i piani "a ogni tagliando"
 *   e quelli "quando tocca" che toccano questa volta, in un elenco unico diviso per parte.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { listPlans, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import {
  checkServiceKm,
  listWorkshops,
  saveServiceRecord,
  type Attachment,
} from '@/db/services';
import { MAX_CUSTOM_CATEGORIES } from '@/domain/categories';
import { today } from '@/domain/clock';
import { formatDate, formatKm, groupThousands, parseIntegerInput } from '@/domain/format';
import {
  filterWorkshopSuggestions,
  MAX_PHOTOS,
  validateServiceDraft,
  visibleCategories,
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
import { newCategoryRequest, onCategoryCreated } from '@/state/category-events';
import { pickFromGallery, takePhoto } from '@/storage/pick-photos';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { confirm, notify } from './confirm';
import { DateField } from './date-field';
import { PhotoThumb } from './photo-thumb';
import { dueThisTime, TagliandoPlans, type TagliandoContext } from './tagliando-plans';
import { AppText, Button, Card, CheckRow, ChoiceField, TextField } from './ui';

type Props =
  | { mode: 'create'; vehicleId: string; defaultKm: number | null; onSaved: (id: string) => void }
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
  // si propongono, tranne quella che l'intervento ha già.
  const categoryOptions = visibleCategories(categories, props.mode === 'edit' ? props.record.category : null, fuel).map((c) => ({
    value: c.key,
    label: c.label,
  }));
  const canAddCategory = categories.filter((c) => c.custom).length < MAX_CUSTOM_CATEGORIES;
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
  const [plans, setPlans] = useState<PlanWithLastService[]>([]);
  const [initialLinked] = useState<string[]>(() => (props.mode === 'edit' ? props.linkedPlanIds : []));
  // null = l'utente non ha ancora toccato le caselle: valgono quelle proposte dalla categoria.
  const [chosenPlans, setChosenPlans] = useState<string[] | null>(() => (props.mode === 'edit' ? props.linkedPlanIds : null));

  // Foto temporanee da cancellare se si esce senza salvare.
  const pendingRef = useRef<PendingPhoto[]>([]);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  useEffect(() => () => discardPendingPhotos(pendingRef.current), []);

  useEffect(() => {
    listWorkshops(db).then(setWorkshops, () => setWorkshops([]));
  }, [db]);

  useEffect(() => {
    listPlans(db, vehicleId).then(setPlans, () => setPlans([]));
  }, [db, vehicleId]);

  const visiblePlans = plans.filter((p) => p.active || initialLinked.includes(p.id));
  const tagliandoMode = draft.category === 'tagliando' && visiblePlans.some((p) => p.serviceSlot !== 'parte');
  const serviceKm = parseIntegerInput(draft.kmText);
  const tagliandoCtx: TagliandoContext = {
    tagliando: findTagliandoPlan(visiblePlans.filter((p) => p.active)),
    service: draft.date !== null && serviceKm !== null ? { date: draft.date, km: serviceKm } : null,
  };
  const proposedPlans = tagliandoMode
    ? visiblePlans.filter(
        (p) =>
          p.active &&
          (p.serviceSlot === 'tagliando' || p.serviceSlot === 'ogni' || (p.serviceSlot === 'alterno' && dueThisTime(p, tagliandoCtx))),
      )
    : visiblePlans.filter((p) => p.active && p.category === draft.category);
  const selectedPlans = chosenPlans ?? proposedPlans.map((p) => p.id);
  const togglePlan = (id: string) => {
    setChosenPlans(selectedPlans.includes(id) ? selectedPlans.filter((x) => x !== id) : [...selectedPlans, id]);
  };

  const update = <K extends ServiceField>(field: K, value: ServiceDraft[K]) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  // "+ Nuova" categoria: tornando qui, quella appena creata è già scelta (P38).
  const [categoryRequest] = useState(newCategoryRequest);
  useEffect(
    () =>
      onCategoryCreated(categoryRequest, (key) => {
        setDraft((prev) => ({ ...prev, category: key as ServiceCategory }));
        setErrors((prev) => ({ ...prev, category: undefined }));
      }),
    [categoryRequest],
  );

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
      setPending((prev) => [...prev, ...prepared]);
    } catch (error) {
      notify('Foto non aggiunta', `Non sono riuscito a salvare la foto. Se la memoria del telefono è piena, libera spazio e riprova.\n\n(${errorMessage(error)})`);
    } finally {
      setProcessing(false);
    }
  };

  const removeKept = (attachment: Attachment) => {
    setKept((prev) => prev.filter((a) => a.id !== attachment.id));
    setRemovedIds((prev) => [...prev, attachment.id]);
  };

  const removePending = (photo: PendingPhoto) => {
    setPending((prev) => prev.filter((p) => p.key !== photo.key));
    discardPendingPhotos([photo]);
  };

  const save = async () => {
    if (saving || processing) return;
    const result = validateServiceDraft(draft, { today: today() });
    if (!result.ok) {
      setErrors(result.errors);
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
          planIds: selectedPlans,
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
      props.onSaved(saved.id);
    } catch (error) {
      notify('Salvataggio non riuscito', errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const suggestions = workshopFocused ? filterWorkshopSuggestions(workshops, draft.workshop) : [];

  return (
    <View style={{ gap: SPACING.lg }}>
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
        <ChoiceField<ServiceCategory>
          label="Categoria"
          required
          options={categoryOptions}
          value={draft.category}
          onChange={(v) => update('category', v)}
          error={errors.category}
          extra={
            canAddCategory
              ? {
                  label: 'Nuova',
                  icon: 'add',
                  accessibilityLabel: 'Nuova categoria',
                  onPress: () => router.push({ pathname: '/impostazioni/categoria', params: { modulo: categoryRequest } }),
                }
              : undefined
          }
        />
        <TextField
          label="Descrizione"
          value={draft.title}
          onChangeText={(t) => update('title', t)}
          error={errors.title}
          placeholder="Es. Tagliando con cambio olio"
          maxLength={80}
          hint="Facoltativa: se la lasci vuota uso il nome della categoria."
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
          label="Costo (€)"
          value={draft.costText}
          onChangeText={(t) => update('costText', t)}
          error={errors.costText}
          keyboardType="decimal-pad"
          placeholder="Es. 280,00"
          hint="Facoltativo."
        />
        <TextField
          label="Note"
          value={draft.notes}
          onChangeText={(t) => update('notes', t)}
          error={errors.notes}
          multiline
          maxLength={1000}
        />
      </Card>

      {tagliandoMode ? (
        <TagliandoPlans plans={visiblePlans} selected={selectedPlans} onToggle={togglePlan} ctx={tagliandoCtx} />
      ) : visiblePlans.length > 0 ? (
        <Card style={{ gap: SPACING.xs }}>
          <AppText variant="subtitle">Piani eseguiti</AppText>
          <AppText variant="caption">
            Spunta i lavori fatti con questo intervento: le loro scadenze ripartono da questa data e da questi km.
          </AppText>
          {visiblePlans.map((plan) => (
            <CheckRow
              key={plan.id}
              label={plan.name}
              subtitle={plan.active ? undefined : 'Piano disattivato'}
              checked={selectedPlans.includes(plan.id)}
              onToggle={() => togglePlan(plan.id)}
            />
          ))}
        </Card>
      ) : null}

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
