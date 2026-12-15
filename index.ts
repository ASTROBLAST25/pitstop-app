/**
 * Punto d'ingresso dell'app: Expo Router e, dalla v1.1, il widget Android "Prossime scadenze"
 * (SPEC.md §9.7). Per aggiornare il widget ad app chiusa Android avvia solo questo codice,
 * senza aprire nessuna schermata. Dalla v1.5 (P75) anche il lavoro ad app chiusa: notifica di nuova
 * versione e backup automatico su Drive.
 */
import 'expo-router/entry';

import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { defineBackgroundWork } from './src/background/task';
import { widgetTaskHandler } from './src/widget/task-handler';

registerWidgetTaskHandler(widgetTaskHandler);
defineBackgroundWork();
