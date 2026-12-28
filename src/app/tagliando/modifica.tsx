/**
 * «Modifica il tagliando» (v1.1, SPEC P50; scelte dell'utente del 09/12/2026): al posto di
 * "Impostazioni del tagliando" e "Sistema il tagliando".
 * - Ogni quanti km e mesi e l'ultima volta (con «Non lo so»: conta da oggi).
 * - "Si fa a ogni tagliando": tutti i lavori attivi dell'auto con la casella. Spuntato = a ogni
 *   tagliando (prende l'intervallo del tagliando); togliendo la spunta diventa "Quando tocca".
 * - Niente categoria né "Al tagliando". Salvando si torna alla pagina del tagliando (db/plans.ts, saveTagliando).
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { notify, notifyCheckData } from '@/components/confirm';
import { DateField } from '@/components/date-field';
import { AppText, Button, Card, CheckRow, SaveButton, Screen, SectionTitle, TextField } from '@/components/ui';
import { allowExit, useUnsavedGuard } from '@/components/unsaved';
import { getCurrentKm, listReadings } from '@/db/odometer';
import { listPlans, saveTagliando, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { today } from '@/domain/clock';
import { formatKm, parseIntegerInput, withArticle } from '@/domain/format';
import { describeInterval, validatePlanDraft, type PlanDraft, type PlanField } from '@/domain/plan';
import { chooseBase } from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';

interface Loaded {
  tagliando: PlanWithLastService;
  others: PlanWithLastService[];
}

export default function EditTagliandoScreen() {
  const db = useDb();
  const { refresh } = useAppState();
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const [loaded, setLoaded] = useState<Loaded | null | 'none'>(null);
  const [draft, setDraft] = useState<Pick<PlanDraft, 'intervalKmText' | 'intervalMonthsText' | 'baselineDate' | 'baselineKmText'>>({
    intervalKmText: '',
    intervalMonthsText: '',
    baselineDate: null,
    baselineKmText: '',
  });
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Partial<Record<PlanField, string>>>({});
  const [saving, setSaving] = useState(false);
  // `saving` cambia solo al prossimo disegno: due tocchi ravvicinati passerebbero entrambi.
  const locked = useRef(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);

  useEffect(() => {
    let active = true;
    listPlans(db, vehicleId)
      .then((plans) => {
        if (!active) return;
        const live = plans.filter((p) => p.active);
        const tagliando = live.filter((p) => p.serviceSlot === 'tagliando').sort((a, b) => a.position - b.position)[0];
        if (!tagliando) {
          setLoaded('none');
          return;
        }
        const others = live.filter((p) => p.serviceSlot !== 'tagliando');
        setLoaded({ tagliando, others });
        setDraft({
          intervalKmText: tagliando.intervalKm !== null ? String(tagliando.intervalKm) : '',
          intervalMonthsText: tagliando.intervalMonths !== null ? String(tagliando.intervalMonths) : '',
          baselineDate: tagliando.baselineDate,
          baselineKmText: tagliando.baselineKm !== null ? String(tagliando.baselineKm) : '',
        });
        setTicked(new Set(others.filter((p) => p.serviceSlot === 'ogni').map((p) => p.id)));
      })
      .catch((e) => notify('Operazione non riuscita', e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [db, vehicleId]);

  if (loaded === null) return <Screen>{null}</Screen>;
  if (loaded === 'none') {
    return (
      <Screen>
        <AppText>Questa auto non ha un tagliando attivo.</AppText>
      </Screen>
    );
  }
  const { tagliando, others } = loaded;
  // Da dove si conta: il tagliando registrato o la data scritta qui, il più recente (P102).
  const registered = tagliando.lastService;
  const registeredWins =
    registered !== null &&
    chooseBase(
      draft.baselineDate ? { date: draft.baselineDate, km: parseIntegerInput(draft.baselineKmText), source: 'manuale' } : null,
      { date: registered.date, km: registered.km, source: 'intervento' },
    )?.source === 'intervento';

  const update = <K extends keyof typeof draft>(field: K, value: (typeof draft)[K]) => {
    setDirty(true);
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const toggle = (id: string) => {
    setDirty(true);
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const countFromToday = async () => {
    const km = await getCurrentKm(db, vehicleId);
    setDirty(true);
    setDraft((prev) => ({ ...prev, baselineDate: today(), baselineKmText: km ? String(km.km) : prev.baselineKmText }));
    setErrors((prev) => ({ ...prev, baselineDate: undefined, baselineKmText: undefined }));
  };

  const save = async () => {
    if (locked.current) return;
    let written = false;
    locked.current = true;
    setSaving(true);
    try {
      const readings = await listReadings(db, vehicleId);
      const result = validatePlanDraft(
        { ...draft, name: tagliando.name, category: tagliando.category, serviceSlot: 'tagliando', notes: tagliando.notes ?? '' },
        { today: today(), readings },
      );
      if (!result.ok) {
        setErrors(result.errors);
        notifyCheckData(...Object.values(result.errors));
        return;
      }
      await saveTagliando(db, vehicleId, tagliando.id, result.value, [...ticked]);
      written = true;
      await refresh();
      allowExit();
      setDirty(false);
      router.back();
    } catch (e) {
      notify('Salvataggio non riuscito', e instanceof Error ? e.message : String(e));
    } finally {
      // Scritto: resta spento finché la pagina non si chiude, o un altro tocco farebbe un doppione.
      if (!written) {
        locked.current = false;
        setSaving(false);
      }
    }
  };

  return (
    <Screen>
      <Card style={{ gap: SPACING.lg }}>
        <TextField
          label="Ogni quanti km"
          value={draft.intervalKmText}
          onChangeText={(t) => update('intervalKmText', t)}
          error={errors.intervalKmText}
          keyboardType="number-pad"
          placeholder="Es. 15000"
        />
        <TextField
          label="Ogni quanti mesi"
          value={draft.intervalMonthsText}
          onChangeText={(t) => update('intervalMonthsText', t)}
          error={errors.intervalMonthsText}
          keyboardType="number-pad"
          placeholder="Es. 12"
          hint="Vale quello che arriva prima. I lavori spuntati qui sotto seguono lo stesso intervallo."
        />
      </Card>

      <Card style={{ gap: SPACING.lg }}>
        <AppText variant="subtitle">Ultima volta</AppText>
        {registered ? (
          <AppText variant="caption">
            {registeredWins
              ? `Conta il tagliando ${withArticle('del', registered.date)} a ${formatKm(registered.km)}, tra gli interventi. La data qui sotto vale solo se è più recente.`
              : `Conta la data qui sotto: è più recente del tagliando registrato ${withArticle('il', registered.date)}.`}
          </AppText>
        ) : null}
        <DateField
          label="Data"
          value={draft.baselineDate}
          onChange={(v) => update('baselineDate', v)}
          maximumDate={today()}
          error={errors.baselineDate}
        />
        <TextField
          label="Km di quel giorno"
          value={draft.baselineKmText}
          onChangeText={(t) => update('baselineKmText', t)}
          error={errors.baselineKmText}
          keyboardType="number-pad"
          placeholder="Es. 182000"
        />
        {registered ? null : (
          <View style={{ gap: SPACING.xs }}>
            <Button label="Non lo so" icon="today" variant="secondary" onPress={countFromToday} />
            <AppText variant="caption">Conta da oggi, con i km di oggi.</AppText>
          </View>
        )}
      </Card>

      {others.length > 0 ? (
        <View>
          <SectionTitle>Si fa a ogni tagliando</SectionTitle>
          <AppText variant="caption">Togliendo la spunta, il lavoro resta nel tagliando come «Al tagliando, se serve».</AppText>
          {others.map((p) => (
            <CheckRow
              key={p.id}
              label={p.name}
              subtitle={
                ticked.has(p.id)
                  ? 'a ogni tagliando'
                  : `${describeInterval(p)} · ${p.serviceSlot === 'parte' ? 'a parte' : 'se serve'}`
              }
              checked={ticked.has(p.id)}
              onToggle={() => toggle(p.id)}
            />
          ))}
        </View>
      ) : null}

      <SaveButton label={saving ? 'Salvataggio…' : 'Salva'} onPress={save} disabled={saving} />
    </Screen>
  );
}
