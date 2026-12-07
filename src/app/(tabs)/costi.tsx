/** Scheda Costi: arriva con la fase 7. */
import { PhasePlaceholder } from '@/components/ui';

export default function CostsScreen() {
  return (
    <PhasePlaceholder
      icon="bar_chart"
      title="Costi"
      phase={7}
      description="Spese per anno e per categoria, con un grafico a barre."
    />
  );
}
