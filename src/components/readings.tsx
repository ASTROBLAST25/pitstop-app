/**
 * Riga di una lettura dei km, in comune tra «Aggiorna km» e «Storico dei km» (SPEC.md §6.2 S8,
 * §4.2 «Storico dei km»). Solo le letture manuali si possono eliminare: le altre appartengono a un
 * intervento, a un rifornimento o al veicolo (quella iniziale). Le letture «Da controllare» hanno
 * il triangolino giallo e il motivo.
 */
import { confirm, notify } from '@/components/confirm';
import { offerUndo } from '@/components/undo';
import { Icon, ListRow, type IconName } from '@/components/ui';
import type { Db } from '@/db/database';
import { deleteManualReading, type StoredReading } from '@/db/odometer';
import { takeSnapshot } from '@/db/undo';
import { formatDate, formatKm, withArticle } from '@/domain/format';
import type { ReadingSource } from '@/domain/odometer';
import { usePalette } from '@/theme/use-palette';

export const SOURCE_LABELS: Record<ReadingSource, string> = {
  iniziale: "Km iniziali dell'auto",
  manuale: 'Aggiornamento manuale',
  intervento: 'Da un intervento',
  rifornimento: 'Da un rifornimento',
};

const SOURCE_ICONS: Record<ReadingSource, IconName> = {
  iniziale: 'flag',
  manuale: 'speed',
  intervento: 'build',
  rifornimento: 'local_gas_station',
};

/** Come si corregge una lettura «Da controllare», secondo da dove viene. */
const FIX_HINTS: Record<ReadingSource, string> = {
  iniziale: "Sono i km iniziali dell'auto.",
  manuale: 'Tocca per eliminarla.',
  intervento: "Correggila dall'intervento.",
  rifornimento: 'Correggila dal rifornimento.',
};

/** Chiede conferma ed elimina una lettura manuale. */
export async function removeReading(db: Db, reading: StoredReading, refresh: () => Promise<void>): Promise<void> {
  const ok = await confirm(
    'Eliminare la lettura?',
    `La lettura ${withArticle('del', reading.date)} (${formatKm(reading.km)}) verrà eliminata.`,
    { confirmLabel: 'Elimina', destructive: true },
  );
  if (!ok) return;
  try {
    const snapshot = await takeSnapshot(db, 'lettura', reading.id);
    await deleteManualReading(db, reading.id);
    offerUndo(db, 'Lettura eliminata', snapshot, refresh);
    await refresh();
  } catch (e) {
    notify('Eliminazione non riuscita', e instanceof Error ? e.message : String(e));
  }
}

export function ReadingRow({
  reading,
  toCheck,
  onRemove,
}: {
  reading: StoredReading;
  /** Motivo «Da controllare», se la lettura è strana. */
  toCheck?: string;
  onRemove: (reading: StoredReading) => void;
}) {
  const palette = usePalette();
  const manual = reading.source === 'manuale';
  const source = manual ? `${SOURCE_LABELS.manuale} · tocca per eliminarla` : SOURCE_LABELS[reading.source];
  // Per le letture strane, al posto dell'origine (non ci starebbe su due righe) si dice come correggerle.
  const checkText = toCheck ? `Da controllare: ${toCheck}. ${FIX_HINTS[reading.source]}` : null;
  return (
    <ListRow
      leading={toCheck ? <Icon name="warning" color={palette.warning} /> : undefined}
      icon={SOURCE_ICONS[reading.source]}
      title={`${formatKm(reading.km)} · ${formatDate(reading.date)}`}
      subtitle={checkText ?? source}
      onPress={manual ? () => onRemove(reading) : undefined}
      trailing="delete"
    />
  );
}
