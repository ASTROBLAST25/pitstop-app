/**
 * Modifica veicolo, con Archivia / Ripristina ed Elimina (SPEC.md §4.1 fase 1).
 * L'eliminazione chiede conferma mostrando quanti dati verranno cancellati.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { VehicleForm } from '@/components/vehicle-form';
import { VehiclePhotoCard } from '@/components/vehicle-photo';
import { getCurrentKm } from '@/db/odometer';
import { useDb } from '@/db/provider';
import {
  deleteVehicle,
  getDeletionSummary,
  getEditableInitialReading,
  getVehicle,
  setVehicleArchived,
} from '@/db/vehicles';
import type { IsoDate } from '@/domain/clock';
import type { Vehicle } from '@/domain/vehicle';
import { useAppState } from '@/state/app-state';
import { deletePhotoFiles } from '@/storage/photos';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';
import { allowExit } from '@/components/unsaved';

interface Loaded {
  vehicle: Vehicle;
  editableKm: number | null;
  currentKm: { km: number; date: IsoDate } | null;
}

export default function EditVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const palette = usePalette();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const vehicle = await getVehicle(db, id);
      if (!active) return;
      if (!vehicle) {
        setMissing(true);
        return;
      }
      const [initial, currentKm] = await Promise.all([getEditableInitialReading(db, id), getCurrentKm(db, id)]);
      if (active) setLoaded({ vehicle, editableKm: initial?.km ?? null, currentKm });
    })();
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questo veicolo non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  const { vehicle } = loaded;

  const toggleArchived = async () => {
    const archiving = !vehicle.archived;
    const ok = await confirm(
      archiving ? 'Archiviare il veicolo?' : 'Ripristinare il veicolo?',
      archiving
        ? `"${vehicle.name}" sparirà dal selettore e non darà più avvisi. Lo storico resta e puoi ripristinarlo quando vuoi.`
        : `"${vehicle.name}" tornerà nel selettore.`,
      { confirmLabel: archiving ? 'Archivia' : 'Ripristina' },
    );
    if (!ok) return;
    try {
      await setVehicleArchived(db, vehicle.id, archiving);
      await refresh();
      allowExit();
      router.back();
    } catch (error) {
      notify('Operazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  const remove = async () => {
    try {
      const summary = await getDeletionSummary(db, vehicle.id);
      const parts = [
        `${summary.services} ${summary.services === 1 ? 'intervento' : 'interventi'}`,
        `${summary.photos} foto`,
        `${summary.fuel} ${summary.fuel === 1 ? 'rifornimento' : 'rifornimenti'}`,
        `${summary.readings} ${summary.readings === 1 ? 'lettura dei km' : 'letture dei km'}`,
        `${summary.plans} ${summary.plans === 1 ? 'lavoro' : 'lavori'}`,
        `${summary.deadlines} ${summary.deadlines === 1 ? 'scadenza' : 'scadenze'}`,
      ];
      const ok = await confirm(
        'Eliminare il veicolo?',
        `Verranno cancellati "${vehicle.name}" e tutti i suoi dati: ${parts.join(', ')}. L'operazione non si può annullare.\n\nSe l'hai venduto, puoi invece archiviarlo e conservare lo storico.`,
        { confirmLabel: 'Elimina', destructive: true },
      );
      if (!ok) return;
      const files = await deleteVehicle(db, vehicle.id);
      deletePhotoFiles(files);
      await refresh();
      allowExit();
      router.back();
    } catch (error) {
      notify('Eliminazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Screen>
      {vehicle.archived ? (
        <Card style={{ borderColor: palette.warning }}>
          <AppText variant="label">Veicolo archiviato</AppText>
          <AppText variant="caption">Non compare nel selettore e non dà avvisi.</AppText>
        </Card>
      ) : null}
      <VehiclePhotoCard vehicleId={vehicle.id} photoFile={vehicle.photoFile} />
      <VehicleForm
        mode="edit"
        vehicle={vehicle}
        editableKm={loaded.editableKm}
        currentKm={loaded.currentKm}
        onSaved={async () => {
          await refresh();
          allowExit();
          router.back();
        }}
      />
      <View style={{ gap: SPACING.sm, marginTop: SPACING.lg }}>
        <Button
          label={vehicle.archived ? 'Ripristina veicolo' : 'Archivia veicolo (es. venduto)'}
          icon={vehicle.archived ? 'unarchive' : 'archive'}
          variant="secondary"
          onPress={toggleArchived}
        />
        <Button label="Elimina veicolo" icon="delete" variant="danger" onPress={remove} />
      </View>
    </Screen>
  );
}
