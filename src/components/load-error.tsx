/** Al posto dei dati quando la lettura non riesce: senza, la pagina resta vuota. */
import { AppText, Button, Card, Screen } from '@/components/ui';

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Screen>
      <Card>
        <AppText variant="subtitle">{`Non riesco a leggere ${what}`}</AppText>
        <AppText>I dati salvati non sono stati toccati. Riprova; se succede ancora, chiudi e riapri PitStop.</AppText>
        <Button label="Riprova" icon="refresh" variant="secondary" onPress={onRetry} />
      </Card>
    </Screen>
  );
}
