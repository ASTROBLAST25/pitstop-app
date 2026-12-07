/** Scheda Interventi: arriva con la fase 2. */
import { PhasePlaceholder } from '@/components/ui';

export default function InterventionsScreen() {
  return (
    <PhasePlaceholder
      icon="build"
      title="Interventi"
      phase={2}
      description="Registro degli interventi con data, km, officina, costo e foto della fattura."
    />
  );
}
