/**
 * Dettaglio di un intervento (SPEC.md §6.2, S4): tutti i dati e le foto.
 * Toccando una foto si apre a schermo intero, con lo zoom.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { confirm, notify } from '@/components/confirm';
import { PhotoThumb } from '@/components/photo-thumb';
import { AppText, Button, Card, Screen } from '@/components/ui';
import { CategoryBubble } from '@/components/visuals';
import { listServicePlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import { deleteServiceRecord, getServiceRecord, listAttachments, type Attachment } from '@/db/services';
import { formatDate, formatEuro, formatKm } from '@/domain/format';
import type { ServiceRecord } from '@/domain/service';
import { useAppState, useCategoryInfo } from '@/state/app-state';
import { deletePhotoFiles, photoExists, photoUri } from '@/storage/photos';
import { SPACING } from '@/theme/colors';

export default function ServiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh, dataVersion } = useAppState();
  const categoryOf = useCategoryInfo();
  const [record, setRecord] = useState<ServiceRecord | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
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
        const plans = await listServicePlans(db, id);
        if (!active) return;
        setRecord(found);
        setAttachments(photos);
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
    const photosText = attachments.length > 0 ? ` e ${attachments.length} foto` : '';
    const ok = await confirm(
      "Eliminare l'intervento?",
      `Verranno cancellati "${record.title}"${photosText}. I km registrati con questo intervento verranno tolti. L'operazione non si può annullare.`,
      { confirmLabel: 'Elimina', destructive: true },
    );
    if (!ok) return;
    try {
      const files = await deleteServiceRecord(db, record.id);
      deletePhotoFiles(files);
      await refresh();
      router.back();
    } catch (error) {
      notify('Eliminazione non riuscita', error instanceof Error ? error.message : String(error));
    }
  };

  const rows: [string, string][] = [
    ['Data', formatDate(record.date)],
    ['Km', formatKm(record.km)],
    ['Categoria', categoryOf(record.category).label],
    ['Officina', record.workshop ?? '—'],
    ['Costo', record.costCents !== null ? formatEuro(record.costCents) : 'Non indicato'],
  ];

  return (
    <Screen>
      <Card>
        <View style={styles.titleRow}>
          <CategoryBubble category={record.category} size={48} />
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
            <AppText variant="label">Scadenze aggiornate</AppText>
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
          <AppText variant="caption">Nessuna foto. Puoi aggiungerle con «Modifica».</AppText>
        )}
      </Card>

      <View style={{ gap: SPACING.sm }}>
        <Button
          label="Modifica"
          icon="edit"
          variant="secondary"
          onPress={() => router.push({ pathname: '/intervento/modifica/[id]', params: { id: record.id } })}
        />
        <Button label="Elimina intervento" icon="delete" variant="danger" onPress={remove} />
      </View>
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
});
