/** Modifica di un intervento (SPEC.md §6.2, S3). */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { toast } from '@/components/confirm';
import { ServiceForm } from '@/components/service-form';
import { AppText, Screen } from '@/components/ui';
import { listServicePlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import { getServiceRecord, listAttachments, listDocuments, type Attachment, type ServiceDocument } from '@/db/services';
import type { ServiceRecord } from '@/domain/service';
import { useAppState } from '@/state/app-state';
import { allowExit } from '@/components/unsaved';

export default function EditServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { refresh } = useAppState();
  const [loaded, setLoaded] = useState<{
    record: ServiceRecord;
    attachments: Attachment[];
    documents: ServiceDocument[];
    planIds: string[];
  } | null>(
    null,
  );
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const record = await getServiceRecord(db, id);
      if (!active) return;
      if (!record) {
        setMissing(true);
        return;
      }
      const attachments = await listAttachments(db, id);
      const documents = await listDocuments(db, id);
      const plans = await listServicePlans(db, id);
      if (active) setLoaded({ record, attachments, documents, planIds: plans.map((p) => p.id) });
    })();
    return () => {
      active = false;
    };
  }, [db, id]);

  if (missing) {
    return (
      <Screen>
        <AppText>Questo intervento non esiste più.</AppText>
      </Screen>
    );
  }
  if (!loaded) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <ServiceForm
        mode="edit"
        record={loaded.record}
        attachments={loaded.attachments}
        documents={loaded.documents}
        linkedPlanIds={loaded.planIds}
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
