/**
 * Modifica di una manutenzione (v1.1, scelta dell'utente del 09/12/2026, REVISIONE-09-12-2026 punto 7):
 * prima il modulo stava in fondo alla pagina della manutenzione, che diventava lunghissima. Ora, come
 * per gli interventi, si apre da «Modifica» con solo il modulo e «Salva».
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { PlanForm } from '@/components/plan-form';
import { AppText, Screen } from '@/components/ui';
import { allowExit } from '@/components/unsaved';
import { getPlan, type PlanWithLastService } from '@/db/plans';
import { useDb } from '@/db/provider';
import { useAppState } from '@/state/app-state';

export default function EditPlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [plan, setPlan] = useState<PlanWithLastService | null>(null);
  const [missing, setMissing] = useState(false);

  // Si legge una volta sola: tornando da «+ Nuova» (categoria) il modulo resta com'era.
  useEffect(() => {
    let active = true;
    getPlan(db, id).then((found) => {
      if (!active) return;
      if (found) setPlan(found);
      else setMissing(true);
    });
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questo lavoro non esiste più.</AppText>
      </Screen>
    );
  }
  if (!plan) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: `Modifica ${plan.name}` }} />
      <PlanForm
        mode="edit"
        plan={plan}
        lastService={plan.lastService}
        onSaved={async () => {
          await refresh();
          allowExit();
          router.back();
        }}
      />
    </Screen>
  );
}
