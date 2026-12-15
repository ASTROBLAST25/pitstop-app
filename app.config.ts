/**
 * Configurazione dell'app (sostituisce app.json).
 *
 * La variabile d'ambiente APP_VARIANT sceglie quale variante costruire (SPEC.md §3.4):
 *  - "development" → "PitStop (dev)", identificativo it.miogarage.app.dev (prove, dati finti)
 *  - non impostata → "PitStop", identificativo it.miogarage.app (uso reale)
 *
 * Il nome visibile ("PitStop") si può cambiare quando si vuole; l'identificativo no.
 * Le due varianti possono stare insieme sul telefono, ognuna con i suoi dati.
 *
 * L'identificativo it.miogarage.app è stato scelto dall'utente (SPEC.md §12, P1) e dopo la prima
 * installazione dell'app vera NON va più cambiato: Android la tratterebbe come un'altra app.
 */
import type { ExpoConfig } from 'expo/config';

const IS_DEV = process.env.APP_VARIANT === 'development';

const config: ExpoConfig = {
  name: IS_DEV ? 'PitStop (dev)' : 'PitStop',
  slug: 'app-garage',
  version: '1.4.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: IS_DEV ? 'appgarage-dev' : 'appgarage',
  userInterfaceStyle: 'automatic',
  android: {
    package: IS_DEV ? 'it.miogarage.app.dev' : 'it.miogarage.app',
    // +1 a ogni aggiornamento installato sul telefono (SPEC.md §14.8).
    versionCode: 12,
    // Backup automatico di Android disattivato: valgono solo i backup espliciti dell'app (SPEC.md §5.1).
    allowBackup: false,
    // Icona "auto con campanella": disegni in assets/icon-source, immagini create da scripts/render-icons.js.
    adaptiveIcon: {
      backgroundColor: '#1F5FAF',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Aggiornamento da GitHub (v1.2, SPEC.md P59): PitStop scarica la versione nuova e apre l'installazione
    // di Android, che chiede sempre la conferma. Android installa solo un file firmato con la stessa chiave.
    permissions: ['android.permission.REQUEST_INSTALL_PACKAGES'],
    // App vera: si tolgono i permessi aggiunti dalle librerie ma non usati (SPEC.md §8).
    // Restano: internet, stato della rete (Drive, fase 5), fotocamera, notifiche, avvio con il telefono,
    // vibrazione, wake lock e, dalla v1.2, "installa app sconosciute" (aggiornamento da GitHub). La variante di prova li tiene tutti (servono agli strumenti di sviluppo),
    // tranne il calendario.
    blockedPermissions: [
      // "Aggiungi al calendario" (v1.1, SPEC.md §9.6) apre il calendario del telefono: nessun permesso.
      // Expo aggiunge da solo i permessi della libreria expo-calendar; qui si tolgono in entrambe le varianti.
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
      ...(IS_DEV
        ? []
        : [
            'android.permission.SYSTEM_ALERT_WINDOW',
            'android.permission.READ_EXTERNAL_STORAGE',
            'android.permission.WRITE_EXTERNAL_STORAGE',
            // Notifiche push di Firebase: l'app usa solo notifiche locali.
            'com.google.android.c2dm.permission.RECEIVE',
            'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
            // Contatori sull'icona dei launcher di vari produttori: non usati.
            'android.permission.READ_APP_BADGE',
            'com.sec.android.provider.badge.permission.READ',
            'com.sec.android.provider.badge.permission.WRITE',
            'com.htc.launcher.permission.READ_SETTINGS',
            'com.htc.launcher.permission.UPDATE_SHORTCUT',
            'com.sonyericsson.home.permission.BROADCAST_BADGE',
            'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
            'com.anddoes.launcher.permission.UPDATE_COUNT',
            'com.majeur.launcher.permission.UPDATE_BADGE',
            'com.huawei.android.launcher.permission.CHANGE_BADGE',
            'com.huawei.android.launcher.permission.READ_SETTINGS',
            'com.huawei.android.launcher.permission.WRITE_SETTINGS',
            'com.oppo.launcher.permission.READ_SETTINGS',
            'com.oppo.launcher.permission.WRITE_SETTINGS',
            'me.everything.badger.permission.BADGE_COUNT_READ',
            'me.everything.badger.permission.BADGE_COUNT_WRITE',
        ]),
    ],
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#1F5FAF',
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
      },
    ],
    'expo-sqlite',
    '@react-native-community/datetimepicker',
    // Fotocamera sì, microfono no: l'app non registra video (SPEC.md §8).
    ['expo-image-picker', { microphonePermission: false }],
    // Notifiche locali delle scadenze (SPEC.md §7.5): icona monocromatica, canale "Scadenze".
    [
      'expo-notifications',
      {
        icon: './assets/images/android-icon-monochrome.png',
        color: '#1F5FAF',
        defaultChannel: 'scadenze',
      },
    ],
    // Windows: CMake recente per i percorsi più lunghi di 260 caratteri (vedi il file del plugin).
    './plugins/with-cmake-version',
    // Lavoro ad app chiusa (v1.5, SPEC.md P75): notifica di nuova versione e backup automatico su Drive.
    'expo-background-task',
    // Widget "Prossime scadenze" dell'auto selezionata (v1.1, SPEC.md §9.7, P37). Solo sulla schermata
    // Home del telefono, non su quella di blocco. Si aggiorna ogni 3 ore e a ogni modifica fatta nell'app.
    [
      'react-native-android-widget',
      {
        widgets: [
          {
            name: 'Scadenze',
            label: 'Prossime scadenze',
            description: "Le prossime scadenze dell'auto selezionata",
            minWidth: '250dp',
            minHeight: '110dp',
            targetCellWidth: 4,
            targetCellHeight: 2,
            resizeMode: 'horizontal|vertical',
            widgetCategory: 'home_screen',
            updatePeriodMillis: 3 * 60 * 60 * 1000,
          },
        ],
        // Le icone dell'app (Material Symbols, circa 1 MB): ad app chiusa il widget le disegna da qui.
        fonts: ['./node_modules/@expo-google-fonts/material-symbols/400Regular/MaterialSymbols_400Regular.ttf'],
      },
    ],
    // Il tocco sul widget apre Scadenze anche se Android ha chiuso l'app (vedi il file del plugin).
    './plugins/with-new-intent',
    // Scorciatoie dall'icona dell'app (v1.4, SPEC.md P66): + Rifornimento, + Intervento, Aggiorna km, Scadenze.
    './plugins/with-shortcuts',
    // App vera firmata con la chiave personale; le password restano fuori dal progetto (SPEC.md §14.5).
    './plugins/with-release-signing',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    // ID client "Applicazione web" del progetto Google Cloud "PitStop" (SPEC.md §14.6): non è un segreto.
    // Vuoto = Google Drive "Non configurato" (il resto dell'app funziona comunque).
    googleWebClientId: '824917985242-6sl581hfdmioj4dgkrsl96qb2m872p4v.apps.googleusercontent.com',
    // Variante: decide la cartella su Drive ("PitStop Backup" o "PitStop Backup (dev)").
    appVariant: IS_DEV ? 'development' : 'production',
  },
};

export default config;
