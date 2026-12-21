/**
 * Nuova scadenza amministrativa per il veicolo selezionato (SPEC.md §6.2, S7). Ci si arriva da
 * «+ Nuova scadenza» (piano/aggiungi) con `tipo` già scelto: assicurazione, bollo… o cambio_gomme.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { DeadlineForm } from '@/components/deadline-form';
import { AppText, Screen } from '@/components/ui';
import { listOpenTypes } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { ADMIN_LABELS, ADMIN_TYPES, type AdminType } from '@/domain/schedule';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function NewDeadlineScreen() {
  const db = useDb();
  const { selectedVehicle, refresh } = useAppState();
  const { tipo } = useLocalSearchParams<{ tipo?: string }>();
  const initialType =
    tipo === 'cambio_gomme' ? 'cambio_gomme' : (ADMIN_TYPES as readonly string[]).includes(tipo ?? '') ? (tipo as AdminType) : null;
  const [openTypes, setOpenTypes] = useState<AdminType[] | null>(null);

  const vehicleId = selectedVehicle?.id ?? null;
  useEffect(() => {
    if (!vehicleId) return;
    listOpenTypes(db, vehicleId).then(setOpenTypes, () => setOpenTypes([]));
  }, [db, vehicleId]);

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessun veicolo attivo: aggiungine uno dalla Home.</AppText>
      </Screen>
    );
  }
  if (openTypes === null) return <Screen>{null}</Screen>;

  const title = initialType === 'cambio_gomme' ? 'Cambio gomme' : initialType ? ADMIN_LABELS[initialType] : 'Nuova scadenza';
  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <AppText variant="caption">{`Veicolo: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <DeadlineForm
        mode="create"
        vehicleId={selectedVehicle.id}
        openTypes={openTypes}
        fuelType={selectedVehicle.fuelType}
        registrationDate={selectedVehicle.registrationDate}
        initialType={initialType}
        onSaved={async () => {
          await refresh();
          allowExit();
          // Alle Scadenze, come «Altro…» e le manutenzioni (prima si tornava a «Nuova scadenza», 21/12/2026).
          router.dismissTo('/scadenze');
        }}
      />
    </Screen>
  );
}
