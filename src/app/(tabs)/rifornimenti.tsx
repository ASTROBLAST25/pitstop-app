/** Scheda Rifornimenti: arriva con la fase 6. */
import { PhasePlaceholder } from '@/components/ui';

export default function FuelScreen() {
  return (
    <PhasePlaceholder
      icon="local_gas_station"
      title="Rifornimenti"
      phase={6}
      description="Registro dei rifornimenti e consumi in km/l e l/100 km, separati per benzina e GPL."
    />
  );
}
