/**
 * Test: coda delle finestre di PitStop (v1.1, SPEC.md §6.3).
 */
import { answerDialog, cancelConfirmations, confirm, dismissToast, getDialogState, notify, notifyCheckData, toast, undoFromToast, undoToast } from '../confirm';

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

  it('conferma con attesa: i secondi arrivano alla finestra', () => {
    void confirm('Eliminare l’auto?', 'x', { destructive: true, waitSeconds: 3 });
    expect(top().waitSeconds).toBe(3);
    answerDialog(top().id, false);
  });

  it('«Resta» in evidenza: toccarlo vale come Annulla, «Esci» conferma', async () => {
    const leave = confirm('Uscire senza salvare?', 'x', { confirmLabel: 'Esci', cancelLabel: 'Resta', tone: 'warning', preferCancel: true });
    expect(top()).toMatchObject({ preferCancel: true, cancelLabel: 'Resta', confirmLabel: 'Esci' });
    answerDialog(top().id, false);
    await expect(leave).resolves.toBe(false);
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

  it('due tocchi ravvicinati: la stessa domanda si fa una volta, il secondo si ignora', async () => {
    const first = confirm('Eliminare il rifornimento?', 'x', { destructive: true });
    const second = confirm('Eliminare il rifornimento?', 'x', { destructive: true });
    expect(getDialogState().dialogs).toHaveLength(1);
    const answered = jest.fn();
    void second.then(answered);
    answerDialog(top().id, true);
    await expect(first).resolves.toBe(true);
    expect(answered).not.toHaveBeenCalled();

    // Chiusa la prima, la stessa domanda si può rifare.
    void confirm('Eliminare il rifornimento?', 'x', { destructive: true });
    expect(getDialogState().dialogs).toHaveLength(1);
    answerDialog(top().id, false);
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

describe('app bloccata (test di sicurezza del 15/12/2026)', () => {
  it('le domande aperte si chiudono come Annulla; i messaggi con il solo OK restano', async () => {
    const del = confirm('Eliminare l’auto?', 'Testo', { confirmLabel: 'Elimina', destructive: true });
    notify('Backup salvato', 'z', 'success');
    const restore = confirm('Ripristinare?', 'Testo', { confirmLabel: 'Ripristina' });
    cancelConfirmations();
    await expect(del).resolves.toBe(false);
    await expect(restore).resolves.toBe(false);
    expect(getDialogState().dialogs.map((d) => d.title)).toEqual(['Backup salvato']);
    answerDialog(top().id, true);
    cancelConfirmations(); // niente da chiudere: non succede niente
    expect(getDialogState().dialogs).toEqual([]);
  });
});

describe('notifyCheckData', () => {
  it('con un errore solo lo scrive, con più errori resta la frase generica', () => {
    cancelConfirmations();
    notifyCheckData(undefined, 'Spunta almeno un lavoro.');
    expect(getDialogState().dialogs.at(-1)?.message).toBe('Spunta almeno un lavoro.');
    cancelConfirmations();
    notifyCheckData('Scegli la data.', 'Inserisci i litri.');
    expect(getDialogState().dialogs.at(-1)?.message).toBe('Alcuni campi non sono validi: sono segnati in rosso.');
    cancelConfirmations();
  });
});

describe('avviso con «Annulla» (P110)', () => {
  it('«Annulla» annulla e basta', () => {
    const onUndo = jest.fn();
    const onExpire = jest.fn();
    undoToast('Eliminato', { onUndo, onExpire });
    const { id } = getDialogState().toast!;
    undoFromToast(id);
    undoFromToast(id);
    dismissToast(id);
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
    expect(getDialogState().toast).toBeNull();
  });

  it('a tempo scaduto, o sostituito da un altro avviso, non si annulla più', () => {
    const first = jest.fn();
    const second = jest.fn();
    undoToast('Uno', { onUndo: jest.fn(), onExpire: first });
    undoToast('Due', { onUndo: jest.fn(), onExpire: second });
    expect(first).toHaveBeenCalledTimes(1);
    dismissToast(getDialogState().toast!.id);
    expect(second).toHaveBeenCalledTimes(1);
  });
});
