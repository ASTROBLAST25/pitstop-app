/**
 * Nuovo intervento per il veicolo selezionato (SPEC.md §6.2, S3).
 * Con `?lavoro=<id della manutenzione>` ("Ho fatto questo lavoro", P43) quel lavoro è già spuntato;
 * con `?gomme=<id della scadenza delle gomme>` ("Ho montato le gomme", v1.1) è spuntato Gomme, con quelle gomme.
 */
import { router, useLocalSearchParams } from 'expo-router';

import { toast } from '@/components/confirm';
import { ServiceForm } from '@/components/service-form';
import { AppText, Screen } from '@/components/ui';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function NewServiceScreen() {
  const { selectedVehicle, refresh } = useAppState();
  const { lavoro, gomme } = useLocalSearchParams<{ lavoro?: string; gomme?: string }>();

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="caption">{`Auto: ${selectedVehicle.name}. I campi con * sono obbligatori.`}</AppText>
      <ServiceForm
        mode="create"
        vehicleId={selectedVehicle.id}
        defaultKm={selectedVehicle.currentKm}
        initialJob={
          typeof lavoro === 'string' && lavoro
            ? { planId: lavoro }
            : typeof gomme === 'string' && gomme
              ? { tyreDeadlineId: gomme }
              : null
        }
        onSaved={async () => {
          await refresh();
          allowExit();
          router.back();
          toast('Intervento salvato');
        }}
      />
    </Screen>
  );
}
