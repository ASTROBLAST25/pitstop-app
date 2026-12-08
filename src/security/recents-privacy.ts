/**
 * Anteprima nelle app recenti (SPEC.md §10, P29): quando il blocco è attivo, Android non mostra
 * il contenuto di PitStop nell'elenco delle app aperte.
 * Il pezzo nativo sta in modules/recents-privacy; dove manca (web, test) non fa niente.
 */
import { requireOptionalNativeModule } from 'expo';

interface RecentsPrivacyNative {
  setHidden(hidden: boolean): void;
}

const native = requireOptionalNativeModule<RecentsPrivacyNative>('RecentsPrivacy');

export function setRecentsPreviewHidden(hidden: boolean): void {
  try {
    native?.setHidden(hidden);
  } catch {
    // Non è essenziale: se non riesce, l'app continua normalmente.
  }
}
