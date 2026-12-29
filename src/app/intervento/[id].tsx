/**
 * Dettaglio di un intervento (SPEC.md §6.2, S4): tutti i dati e le foto.
 * Toccando una foto si apre a schermo intero, con lo zoom.
 * v1.5 (P74): i file allegati (PDF e immagini); toccandone uno si apre con l'app adatta.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { offerUndo } from '@/components/undo';
import { DocumentRow } from '@/components/document-row';
import { EditInHeader } from '@/components/header-buttons';
import { PhotoThumb } from '@/components/photo-thumb';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { listServicePlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import { takeSnapshot } from '@/db/undo';
import {
  deleteServiceRecord,
  getServiceRecord,
  listAttachments,
  listDocuments,
  type Attachment,
  type ServiceDocument,
} from '@/db/services';
import { storedDocumentKind } from '@/domain/documents';
import { formatDate, formatEuro, formatKm, withArticle } from '@/domain/format';
import type { ServiceRecord } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { documentExists, openDocument } from '@/storage/documents';
import { photoExists, photoUri } from '@/storage/photos';
import { SPACING } from '@/theme/colors';

export default function ServiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh, dataVersion } = useAppState();
  const categoryOf = useCategoryInfo();
  const [record, setRecord] = useState<ServiceRecord | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [documents, setDocuments] = useState<ServiceDocument[]>([]);
  const [planNames, setPlanNames] = useState<string[]>([]);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const found = await getServiceRecord(db, id);
        if (!active) return;
        if (!found) {
          setMissing(true);
          return;
        }
        const photos = await listAttachments(db, id);
        const docs = await listDocuments(db, id);
        const plans = await listServicePlans(db, id);
        if (!active) return;
        setRecord(found);
        setAttachments(photos);
        setDocuments(docs);
        setPlanNames(plans.map((p) => p.name));
      })();
      return () => {
        active = false;
      };
      // dataVersion: ricarica dopo ogni modifica ai dati
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, id, dataVersion]),
  );

  if (missing) {
    return (
      <Screen>
        <AppText>Questo intervento non esiste più.</AppText>
      </Screen>
    );
  }
  if (!record) return <Screen>{null}</Screen>;

  const remove = async () => {
    const extras = [
      attachments.length > 0 ? `${attachments.length} foto` : null,
      documents.length > 0 ? `${documents.length} ${documents.length === 1 ? 'file allegato' : 'file allegati'}` : null,
    ].filter(Boolean);
    const photosText = extras.length > 0 ? ` e ${extras.join(' e ')}` : '';
    // Solo i lavori collegati tornano indietro: revisione, GPL e gomme restano fatte (P82).
    const recalc = planNames.length > 0 ? ' Le scadenze collegate si ricalcolano.' : '';
    const ok = await confirm(
      "Eliminare l'intervento?",
      `${extras.length > 0 ? 'Verranno eliminati' : 'Verrà eliminato'} «${record.title}» ${withArticle('del', record.date)}${photosText}. I km registrati con questo intervento verranno tolti.${recalc}`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    try {
      const snapshot = await takeSnapshot(db, 'intervento', record.id);
      await deleteServiceRecord(db, record.id);
      offerUndo(db, 'Intervento eliminato', snapshot, refresh);
      await refresh();
      router.back();
    } catch (error) {
      notify('Eliminazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  const open = async (doc: ServiceDocument) => {
    try {
      await openDocument({ fileName: doc.fileName, mimeType: doc.mimeType });
    } catch (error) {
      notify(
        'File non aperto',
        `Non c'è un'app per aprire questo file, oppure il file non è più sul telefono.\n\n(${error instanceof Error ? error.message : String(error)})`,
      );
    }
  };

  const rows: [string, string][] = [
    ['Data', formatDate(record.date)],
    ['Km', formatKm(record.km)],
    ['Gruppo', categoryOf(record.category).label],
    ['Officina', record.workshop ?? '—'],
    ['Costo', record.costCents !== null ? formatEuro(record.costCents) : 'Non indicato'],
  ];

  return (
    <Screen>
      <EditInHeader href={{ pathname: '/intervento/modifica/[id]', params: { id: record.id } }} />
      <Card>
        <View style={styles.titleRow}>
          <CategoryBubble category={record.category} icon={record.icon} size={48} />
          <AppText variant="title" style={styles.flex}>
            {record.title}
          </AppText>
        </View>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.dataRow}>
            <AppText variant="label">{label}</AppText>
            <AppText style={styles.value}>{value}</AppText>
          </View>
        ))}
        {planNames.length > 0 ? (
          <View style={styles.notes}>
            <AppText variant="label">Comprende</AppText>
            {planNames.map((name) => (
              <AppText key={name}>{`• ${name}`}</AppText>
            ))}
          </View>
        ) : null}
        {record.notes ? (
          <View style={styles.notes}>
            <AppText variant="label">Note</AppText>
            <AppText>{record.notes}</AppText>
          </View>
        ) : null}
      </Card>

      <Card style={{ gap: SPACING.md }}>
        <AppText variant="subtitle">{`Foto (${attachments.length})`}</AppText>
        {attachments.length > 0 ? (
          <View style={styles.photos}>
            {attachments.map((a, index) => (
              <PhotoThumb
                key={a.id}
                uri={photoUri(a.fileName)}
                missing={!photoExists(a.fileName)}
                label={`Foto ${index + 1}`}
                onPress={() => router.push({ pathname: '/foto', params: { recordId: record.id, index: String(index) } })}
              />
            ))}
          </View>
        ) : (
          <AppText variant="caption">Nessuna foto. Puoi aggiungerle con la matita in alto.</AppText>
        )}
      </Card>

      {documents.length > 0 ? (
        <Card style={{ gap: SPACING.md }}>
          <AppText variant="subtitle">{`File allegati (${documents.length})`}</AppText>
          <View style={styles.documents}>
            {documents.map((d) => (
              <DocumentRow
                key={d.id}
                name={d.displayName}
                kind={storedDocumentKind(d.mimeType)}
                sizeBytes={d.sizeBytes}
                missing={!documentExists(d.fileName)}
                onPress={() => open(d)}
              />
            ))}
          </View>
        </Card>
      ) : null}

      <Button label="Elimina intervento" icon="delete" variant="danger" onPress={remove} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginBottom: SPACING.sm },
  flex: { flex: 1 },
  dataRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md, paddingVertical: 2 },
  value: { flex: 1, textAlign: 'right' },
  notes: { gap: SPACING.xs, marginTop: SPACING.sm },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  documents: { gap: SPACING.sm },
});
