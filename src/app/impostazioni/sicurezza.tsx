/**
 * Sicurezza (SPEC.md §6.2 S16, §10): blocco con impronta o PIN e tempo prima del blocco.
 * Per attivarlo il telefono deve avere un blocco schermo e serve uno sblocco di prova.
 */
import { useState } from 'react';

import { notify } from '@/components/confirm';
import { AppText, Card, ChoiceField, Screen, SwitchRow } from '@/components/ui';
import { lockDelayLabel, LOCK_DELAYS } from '@/domain/lock';
import { useLock } from '@/security/lock';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

const DELAY_OPTIONS = LOCK_DELAYS.map((seconds) => ({ value: String(seconds), label: lockDelayLabel(seconds) }));

export default function SecurityScreen() {
  const lock = useLock();
  const palette = usePalette();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (lock.enabled) {
        await lock.disable();
        return;
      }
      const result = await lock.enable();
      if (result === 'no_screen_lock') {
        notify(
          'Imposta prima un blocco schermo',
          'Per usare il blocco di PitStop il telefono deve avere un PIN, una sequenza o una password. Si imposta dalle Impostazioni di Android, alla voce Schermata di blocco.',
          'warning',
        );
      } else if (result === 'not_confirmed') {
        notify('Blocco non attivato', 'Lo sblocco di prova non è andato a buon fine. Riprova quando vuoi.', 'warning');
      }
    } catch (error) {
      notify('Operazione non riuscita', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card style={{ gap: SPACING.md }}>
        <SwitchRow
          label="Blocco con impronta o PIN"
          subtitle={lock.enabled ? 'Attivo' : 'Disattivo'}
          checked={lock.enabled}
          onToggle={toggle}
        />
        <AppText color={palette.textSecondary}>
          {`Quando è attivo, PitStop chiede l'impronta o il volto, oppure il PIN, la sequenza o la password del telefono: all'apertura e quando ci torni dopo almeno ${lockDelayLabel(lock.delaySeconds)} passato in un'altra app. Inoltre, nell'elenco delle app aperte non si vede il contenuto di PitStop.`}
        </AppText>
      </Card>

      {lock.enabled ? (
        <Card>
          <ChoiceField
            label="Si blocca dopo"
            options={DELAY_OPTIONS}
            value={String(lock.delaySeconds)}
            onChange={(value) => lock.setDelay(Number(value))}
            hint="Tempo passato fuori dall'app prima che si blocchi di nuovo."
          />
        </Card>
      ) : null}

      <AppText variant="caption">
        Le notifiche restano visibili anche con il blocco: non contengono importi né targhe. Il blocco vale solo su questo
        telefono e non finisce nei backup.
      </AppText>
    </Screen>
  );
}
