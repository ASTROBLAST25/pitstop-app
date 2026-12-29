/**
 * Nuova manutenzione per il veicolo selezionato (SPEC.md §6.2, S6). Dalla v1.1 (P48) ci si arriva
 * da «+ Manutenzione» (piano/aggiungi): con `consigliata` il modulo è già compilato con quella voce.
 * Salvando si torna alle Scadenze.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';

import { toast } from '@/components/confirm';
import { PlanForm } from '@/components/plan-form';
import { AppText, Screen } from '@/components/ui';
import { allowExit } from '@/components/unsaved';
import { noteForFuel, STANDARD_PLANS } from '@/domain/standard-plans';
import { useAppState } from '@/state/app-state';

export default function NewPlanScreen() {
  const { selectedVehicle, refresh } = useAppState();
  const { consigliata } = useLocalSearchParams<{ consigliata?: string }>();
  const standard = STANDARD_PLANS.find((p) => p.key === consigliata) ?? null;

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: standard?.name ?? 'Nuova scadenza' }} />
      <AppText variant="caption">{`Auto: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <PlanForm
        mode="create"
        vehicleId={selectedVehicle.id}
        standard={standard && { ...standard, note: noteForFuel(standard.note, selectedVehicle.fuelType) }}
        onSaved={async (_id, inTagliando) => {
          await refresh();
          allowExit();
          router.dismissTo('/scadenze');
          toast(inTagliando ? 'Aggiunta: la trovi nel Tagliando' : 'Scadenza aggiunta');
        }}
      />
    </Screen>
  );
}
