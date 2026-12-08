/**
 * Test: coda delle finestre di PitStop (v1.1, SPEC.md §6.3).
 */
import { answerDialog, confirm, dismissToast, getDialogState, notify, toast } from '../confirm';

const top = () => getDialogState().dialogs[0];

describe('finestre di PitStop', () => {
  it('conferma: true con il pulsante, false con Annulla; una seconda risposta non conta', async () => {
    const yes = confirm('Eliminare?', 'Testo', { confirmLabel: 'Elimina', destructive: true });
    expect(top()).toMatchObject({ title: 'Eliminare?', confirmLabel: 'Elimina', tone: 'danger', icon: 'delete' });
    const id = top().id;
    answerDialog(id, true);
    answerDialog(id, false);
    await expect(yes).resolves.toBe(true);

    const no = confirm('Disattivare?', 'Testo', { confirmLabel: 'Disattiva' });
    expect(top()).toMatchObject({ tone: 'question', icon: 'help', destructive: false });
    answerDialog(top().id, false);
    await expect(no).resolves.toBe(false);
    expect(getDialogState().dialogs).toEqual([]);
  });

  it('i messaggi vanno in coda, uno dopo l’altro, con l’icona del loro tono', () => {
    notify('Salvataggio non riuscito', 'x');
    notify('Controlla i dati', 'y', 'warning');
    notify('Backup salvato', 'z', 'success');
    expect(getDialogState().dialogs.map((d) => [d.title, d.icon, d.confirmLabel])).toEqual([
      ['Salvataggio non riuscito', 'error', null],
      ['Controlla i dati', 'warning', null],
      ['Backup salvato', 'check_circle', null],
    ]);
    while (top()) answerDialog(top().id, true);
  });

  it('avviso piccolo: uno alla volta, il nuovo sostituisce il vecchio', () => {
    toast('Primo');
    const first = getDialogState().toast!;
    toast('Secondo');
    const second = getDialogState().toast!;
    expect(second.message).toBe('Secondo');
    dismissToast(first.id);
    expect(getDialogState().toast).toEqual(second);
    dismissToast(second.id);
    expect(getDialogState().toast).toBeNull();
  });
});
