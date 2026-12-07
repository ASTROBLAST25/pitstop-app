/**
 * Finestra di conferma (Annulla / Conferma) che restituisce true se l'utente conferma.
 */
import { Alert } from 'react-native';

export function confirm(
  title: string,
  message: string,
  options: { confirmLabel?: string; destructive?: boolean } = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
        {
          text: options.confirmLabel ?? 'Conferma',
          style: options.destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Messaggio semplice con un solo pulsante "OK". */
export function notify(title: string, message: string): void {
  Alert.alert(title, message);
}
