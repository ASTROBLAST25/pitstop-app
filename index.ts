/**
 * Punto d'ingresso dell'app: Expo Router e, dalla v1.1, il widget Android "Prossime scadenze"
 * (SPEC.md §9.7). Per aggiornare il widget ad app chiusa Android avvia solo questo codice,
 * senza aprire nessuna schermata.
 */
import 'expo-router/entry';

import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { widgetTaskHandler } from './src/widget/task-handler';

registerWidgetTaskHandler(widgetTaskHandler);
