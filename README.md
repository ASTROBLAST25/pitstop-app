# PitStop

La manutenzione dell'auto, senza dimenticare niente.

[![Scarica l'app (APK)](https://img.shields.io/badge/Scarica_l'app-APK_per_Android-1F5FAF?style=for-the-badge&logo=android&logoColor=white)](https://github.com/ASTROBLAST25/pitstop-app/releases/latest)
[![Sito di PitStop](https://img.shields.io/badge/Sito_di-PitStop-555555?style=for-the-badge)](https://astroblast25.github.io/pitstop/)

PitStop è un'app Android gratuita, senza pubblicità, per tenere sotto controllo la manutenzione dei propri veicoli. È un progetto personale: non è sul Play Store e si installa da un file APK.

- Sito: https://astroblast25.github.io/pitstop/
- Norme sulla privacy: https://astroblast25.github.io/pitstop/privacy.html

## Cosa fa

- Interventi fatti (tagliandi, gomme, riparazioni), con foto e costi.
- Piani di manutenzione a km o a tempo, con la prossima scadenza calcolata.
- Scadenze come bollo, assicurazione e revisione, con promemoria sul telefono.
- Rifornimenti e consumi, riepilogo dei costi per anno.
- Backup su file o, se lo vuoi, sul tuo Google Drive. Esportazione in CSV e PDF.

Tutti i dati restano sul telefono: niente server, niente account, niente statistiche o tracciamento. Il backup su Google Drive è facoltativo e usa solo l'accesso `drive.file` (l'app vede soltanto i file che crea lei).

## Per chi vuole compilarla

Fatta con [Expo](https://expo.dev) (React Native + TypeScript). Serve Node.js e, per l'APK, Android Studio con l'SDK Android.

```bash
npm install
npm test            # test automatici
npm run typecheck   # controllo dei tipi
npm run lint        # controllo dello stile
npx expo prebuild --platform android
npx expo run:android
```

- La cartella `android/` viene generata da `prebuild` e non è nel repository.
- Con la variabile d'ambiente `APP_VARIANT=development` si costruisce la variante di prova "PitStop (dev)", che può stare sul telefono insieme a quella vera.
- La chiave di firma e le sue password non sono nel repository. Per firmare la versione release, chi compila mette nel proprio `gradle.properties` le voci `APP_GARAGE_STORE_FILE`, `APP_GARAGE_STORE_PASSWORD`, `APP_GARAGE_KEY_ALIAS` e `APP_GARAGE_KEY_PASSWORD` della sua chiave. Senza, l'APK release resta senza firma.

Il ramo di lavoro è `sviluppo`.

## Licenza

[MIT](LICENSE)
