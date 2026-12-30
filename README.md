<div align="center">

<img src=".github/readme/icona.svg" width="96" height="96" alt="Icona di PitStop">

# PitStop

La manutenzione dell'auto, senza dimenticare niente.

<a href="https://github.com/ASTROBLAST25/pitstop-app/releases/latest"><img src=".github/readme/pulsante-scarica.svg" height="60" alt="Scarica l'app (APK per Android)"></a>&nbsp;&nbsp;<a href="https://astroblast25.github.io/"><img src=".github/readme/pulsante-sito.svg" height="60" alt="Visita il sito di PitStop"></a>

<table>
  <tr>
    <td align="center" width="33%"><img src="https://astroblast25.github.io/screenshot/home.png" width="230" alt="Home: chilometri dell'auto, pulsanti rapidi e prossime scadenze"><br>Home</td>
    <td align="center" width="33%"><img src="https://astroblast25.github.io/screenshot/scadenze.png" width="230" alt="Scadenze: assicurazione, bollo, revisione e tagliando con data e chilometri"><br>Scadenze</td>
    <td align="center" width="33%"><img src="https://astroblast25.github.io/screenshot/costi.png" width="230" alt="Costi dell'anno divisi per gruppo"><br>Costi</td>
  </tr>
</table>

<table>
  <tr>
    <td align="center"><img src="https://astroblast25.github.io/screenshot/interventi.png" width="230" alt="Interventi: i lavori fatti all'auto, con data, chilometri e costo"><br>Interventi</td>
    <td align="center"><img src="https://astroblast25.github.io/screenshot/rifornimenti.png" width="230" alt="Rifornimenti: litri, spesa e consumo"><br>Rifornimenti</td>
  </tr>
</table>

<sub>Auto e dati di esempio.</sub>

</div>

PitStop è un'app Android gratuita, senza pubblicità, per tenere sotto controllo la manutenzione della propria auto. È un progetto personale: non è sul Play Store e si installa da un file APK.

## Cosa fa

- **Più auto**, ognuna con il suo storico e la sua **scheda tecnica** (gomme, olio, batteria, lampadine) da mandare al gommista o al ricambista.
- **Interventi** (tagliandi, gomme, riparazioni) con costi, foto e file allegati, come la fattura o il preventivo. Per ogni pezzo vedi quanto è durato.
- **Scadenze** di tagliando e lavori, a km o a tempo, e di bollo, assicurazione e revisione, con promemoria sul telefono.
- **Rifornimenti e consumi** per benzina, diesel e GPL: grafico dei consumi, avviso se un'auto a benzina o diesel comincia a consumare di più, prezzo al litro nel tempo e storico dei km.
- **Costi** per anno, confronto con l'anno prima e **spesa prevista** nei prossimi 12 mesi.
- **Widget** «Prossime scadenze» per la schermata del telefono.
- **Blocco** con impronta o PIN, se lo vuoi.
- **Backup** su file o sul tuo Google Drive, anche automatico (ogni giorno, settimana o mese). Esportazione in CSV e PDF.
- **Avviso** quando esce una versione nuova.

## Come si installa

Serve un telefono a 64 bit con Android 7.0 o successivo.

1. Dal telefono, apri la [pagina dell'ultima versione](https://github.com/ASTROBLAST25/pitstop-app/releases/latest) e, sotto «Assets», tocca il file che finisce con `.apk`.
2. Apri il file scaricato. Android chiede di consentire l'installazione da questa fonte: è normale per le app che non arrivano dal Play Store.
3. Conferma l'installazione. Se avevi già PitStop, si aggiorna e i dati restano.

## I tuoi dati

Tutti i dati restano sul telefono: niente server, niente account, niente statistiche o tracciamento. Il backup su Google Drive è facoltativo e usa solo l'accesso `drive.file` (l'app vede soltanto i file che crea lei). Maggiori dettagli nelle [norme sulla privacy](https://astroblast25.github.io/privacy.html).

## Licenza

[MIT](LICENSE)

<details>
<summary><b>Per chi vuole compilarla</b></summary>

<br>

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

</details>
