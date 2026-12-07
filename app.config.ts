/**
 * Configurazione dell'app (sostituisce app.json).
 *
 * La variabile d'ambiente APP_VARIANT sceglie quale variante costruire (SPEC.md §3.4):
 *  - "development" → "App Garage (dev)", identificativo it.appgarage.app.dev (prove, dati finti)
 *  - non impostata → "App Garage", identificativo it.appgarage.app (uso reale)
 * Le due varianti possono stare insieme sul telefono, ognuna con i suoi dati.
 *
 * L'identificativo definitivo va confermato prima della prima installazione (SPEC.md §12, P1).
 * Con Expo Go (fasi 1–3) l'identificativo non conta.
 */
import type { ExpoConfig } from 'expo/config';

const IS_DEV = process.env.APP_VARIANT === 'development';

const config: ExpoConfig = {
  name: IS_DEV ? 'App Garage (dev)' : 'App Garage',
  slug: 'app-garage',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: IS_DEV ? 'appgarage-dev' : 'appgarage',
  userInterfaceStyle: 'automatic',
  android: {
    package: IS_DEV ? 'it.appgarage.app.dev' : 'it.appgarage.app',
    versionCode: 1,
    // Backup automatico di Android disattivato: valgono solo i backup espliciti dell'app (SPEC.md §5.1).
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#1F5FAF',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    'expo-sqlite',
    '@react-native-community/datetimepicker',
    // Fotocamera sì, microfono no: l'app non registra video (SPEC.md §8).
    ['expo-image-picker', { microphonePermission: false }],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
