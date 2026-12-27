/**
 * Aggiornamento del widget "Prossime scadenze" (v1.1, SPEC.md §9.7).
 *
 * - Ad app chiusa Android avvia solo questo codice (widget aggiunto, ridimensionato, ogni 3 ore):
 *   il database si apre su una connessione sua, in sola lettura, senza migrazioni né backup.
 * - Ad app aperta, dopo ogni modifica ai dati, `updateScadenzeWidget` ridisegna il widget con il
 *   database già aperto dall'app.
 */
import { File, Paths } from 'expo-file-system';
import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';
import { requestWidgetUpdate, type WidgetTaskHandler } from 'react-native-android-widget';

import { DATABASE_NAME, WAIT_IF_BUSY, wrapExpoDatabase, type Db } from '@/db/database';
import { today } from '@/domain/clock';
import { ensureWidgetPhoto, widgetPhotoDataUri } from '@/storage/vehicle-photo';

import { loadWidgetModel, MESSAGES, WIDGET_NAME, type WidgetModel } from './model';
import { renderScadenzeWidget } from './widget';

/** Foto piccola dell'auto per il widget (v1.4, P62), se già pronta. */
function photoOf(model: WidgetModel): `data:image${string}` | null {
  return model.kind === 'vehicle' ? widgetPhotoDataUri(model.photoFile) : null;
}

async function readOnlyModel(): Promise<WidgetModel> {
  try {
    // App mai aperta: niente database, e non se ne crea uno vuoto.
    if (!new File(Paths.document, 'SQLite', DATABASE_NAME).exists) return { kind: 'message', text: MESSAGES.start };
    // Connessione nuova: se l'app è aperta, la sua resta com'è (query_only vale solo per questa).
    const database = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: true });
    try {
      await database.execAsync(`${WAIT_IF_BUSY} PRAGMA query_only = ON;`);
      return await loadWidgetModel(wrapExpoDatabase(database), today());
    } finally {
      await database.closeAsync();
    }
  } catch {
    return { kind: 'message', text: MESSAGES.error };
  }
}

export const widgetTaskHandler: WidgetTaskHandler = async ({ widgetAction, widgetInfo, renderWidget }) => {
  if (widgetInfo.widgetName !== WIDGET_NAME) return;
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  const model = await readOnlyModel();
  renderWidget(renderScadenzeWidget(model, widgetInfo.height, photoOf(model)));
};

/** Ridisegna i widget sulla schermata Home, se ce ne sono. Non fa mai fallire chi la chiama. */
export async function updateScadenzeWidget(db: Db): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    let model: WidgetModel | null = null;
    await requestWidgetUpdate({
      widgetName: WIDGET_NAME,
      renderWidget: async (info) => {
        if (!model) {
          model = await loadWidgetModel(db, today()).catch((): WidgetModel => ({ kind: 'message', text: MESSAGES.error }));
          // Ad app aperta si prepara la copia piccola della foto dell'auto (v1.4, P62).
          await ensureWidgetPhoto(model.kind === 'vehicle' ? (model.photoFile ?? null) : null);
        }
        return renderScadenzeWidget(model, info.height, photoOf(model));
      },
    });
  } catch {
    // Il widget è un di più: un errore qui non deve fermare l'app.
  }
}
