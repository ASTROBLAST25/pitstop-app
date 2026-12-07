/** Scheda Scadenze: arriva con la fase 3. */
import { PhasePlaceholder } from '@/components/ui';

export default function DeadlinesScreen() {
  return (
    <PhasePlaceholder
      icon="event"
      title="Scadenze"
      phase={3}
      description="Piani di manutenzione a km o a tempo, revisione, bollo, assicurazione e serbatoio GPL."
    />
  );
}
