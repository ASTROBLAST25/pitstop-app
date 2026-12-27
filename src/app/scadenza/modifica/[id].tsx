/**
 * Modifica di una scadenza aperta (v1.1, scelta dell'utente del 09/12/2026): come per gli interventi
 * e le manutenzioni, il modulo si apre a parte con «Modifica» invece di stare in fondo alla pagina.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { DeadlineForm } from '@/components/deadline-form';
import { AppText, Screen } from '@/components/ui';
import { allowExit } from '@/components/unsaved';
import { getDeadline } from '@/db/deadlines';
import { useDb } from '@/db/provider';
import { deadlineTitle, type AdminDeadline } from '@/domain/deadline';
import { useAppState } from '@/state/app-state';

export default function EditDeadlineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [deadline, setDeadline] = useState<AdminDeadline | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    getDeadline(db, id).then((found) => {
      if (!active) return;
      // Solo le scadenze aperte si modificano; quelle pagate fanno parte dello storico.
      if (found && found.status === 'aperta') setDeadline(found);
      else setMissing(true);
    });
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questa scadenza non è più aperta.</AppText>
      </Screen>
    );
  }
  if (!deadline) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: `Modifica ${deadlineTitle(deadline)}` }} />
      <DeadlineForm
        mode="edit"
        deadline={deadline}
        onSaved={async () => {
          await refresh();
          allowExit();
          router.back();
        }}
      />
    </Screen>
  );
}
