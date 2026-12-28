/**
 * «Annulla» (P110): le foto e i file si cancellano dal disco solo quando non si può più annullare.
 */
import { dismissToast, getDialogState, toast, undoFromToast } from '@/components/confirm';
import { offerUndo } from '@/components/undo';
import { prepareDatabase, type Db } from '@/db/database';
import { takeSnapshot } from '@/db/undo';
import { deleteServiceRecord, listAttachments, listDocuments, saveServiceRecord } from '@/db/services';
import { createVehicle } from '@/db/vehicles';
import { deletePhotoFiles } from '@/storage/photos';
import { createTestDb } from '@/test-utils/node-db';

jest.mock('@/storage/photos', () => ({ deletePhotoFiles: jest.fn() }));
jest.mock('@/db/ids', () => {
  let counter = 0;
  return { newId: () => `id-${++counter}` };
});

const deleted = jest.mocked(deletePhotoFiles);
/** Lascia finire le promesse partite dall'avviso. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function deleteWithUndo(): Promise<{ db: Db; id: string; refresh: jest.Mock }> {
  const db = createTestDb();
  await prepareDatabase(db);
  const vehicleId = await createVehicle(
    db,
    { name: 'Prova', make: 'Fiat', model: 'Panda', year: 2020, fuelType: 'benzina', timingDrive: null, hasAdblue: false, plate: null, registrationDate: null, notes: null },
    { initialKm: 1000, today: '2026-01-01', planKeys: null },
  );
  const { id } = await saveServiceRecord(db, {
    id: null,
    vehicleId,
    input: { date: '2026-02-01', km: 2000, category: 'tagliando', title: 'Tagliando', workshop: null, costCents: null, notes: null },
    planIds: [],
    removeAttachmentIds: [],
    addPhotos: [{ fileName: 'foto.jpg', width: 10, height: 10, sizeBytes: 10 }],
    addDocuments: [{ fileName: 'doc.pdf', displayName: 'Fattura.pdf', mimeType: 'application/pdf', sizeBytes: 10 }],
  });
  const snapshot = await takeSnapshot(db, 'intervento', id);
  await deleteServiceRecord(db, id);
  const refresh = jest.fn().mockResolvedValue(undefined);
  offerUndo(db, 'Intervento eliminato', snapshot, refresh);
  return { db, id, refresh };
}

beforeEach(() => deleted.mockClear());

describe('file di un intervento eliminato', () => {
  it('con «Annulla» tornano le righe e nessun file viene cancellato', async () => {
    const { db, id, refresh } = await deleteWithUndo();
    expect(deleted).not.toHaveBeenCalled();
    undoFromToast(getDialogState().toast!.id);
    await settle();
    expect(deleted).not.toHaveBeenCalled();
    expect(await listAttachments(db, id)).toHaveLength(1);
    expect(await listDocuments(db, id)).toHaveLength(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a tempo scaduto si cancellano foto e documento', async () => {
    await deleteWithUndo();
    dismissToast(getDialogState().toast!.id);
    await settle();
    expect(deleted).toHaveBeenCalledWith(['foto.jpg', 'doc.pdf']);
  });

  it('se un altro avviso prende il suo posto, si cancellano', async () => {
    await deleteWithUndo();
    toast('Intervento salvato');
    await settle();
    expect(deleted).toHaveBeenCalledWith(['foto.jpg', 'doc.pdf']);
  });
});
