/** Al posto dei rifornimenti quando la lettura non riesce: prima la pagina restava vuota. */
import { AppText, Button, Card, Screen } from '@/components/ui';

export function FuelLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Screen>
      <Card>
        <AppText variant="subtitle">Non riesco a leggere i rifornimenti</AppText>
        <AppText>I dati salvati non sono stati toccati. Riprova; se succede ancora, chiudi e riapri PitStop.</AppText>
        <Button label="Riprova" icon="refresh" variant="secondary" onPress={onRetry} />
      </Card>
    </Screen>
  );
}
