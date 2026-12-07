/**
 * Plugin di configurazione: firma l'app vera ("PitStop", variante definitiva) con la chiave
 * personale dell'utente (SPEC.md §14.5).
 *
 * Le password NON sono nel progetto: Gradle le legge da %USERPROFILE%\.gradle\gradle.properties,
 * che scrive solo l'utente, con queste voci:
 *   APP_GARAGE_STORE_FILE, APP_GARAGE_STORE_PASSWORD, APP_GARAGE_KEY_ALIAS, APP_GARAGE_KEY_PASSWORD
 *
 * Se le voci mancano, l'APK definitivo resta SENZA firma (non si può installare). Non si usa mai
 * la chiave di debug al suo posto: un'app "PitStop" firmata con la chiave sbagliata andrebbe
 * in conflitto con quella vera, e risolverlo vorrebbe dire disinstallarla e perdere i dati.
 * La variante di sviluppo ("PitStop (dev)") continua a usare la chiave di debug.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// app-garage: firma con la chiave personale';

const RELEASE_CONFIG = `
        ${MARKER} (voci in %USERPROFILE%\\.gradle\\gradle.properties)
        release {
            if (project.hasProperty('APP_GARAGE_STORE_FILE')) {
                storeFile file(project.property('APP_GARAGE_STORE_FILE'))
                storePassword project.property('APP_GARAGE_STORE_PASSWORD')
                keyAlias project.property('APP_GARAGE_KEY_ALIAS')
                keyPassword project.property('APP_GARAGE_KEY_PASSWORD')
            }
        }`;

const DEBUG_RELEASE_LINE = /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) return cfg;

    if (!/signingConfigs\s*\{/.test(contents) || !DEBUG_RELEASE_LINE.test(contents)) {
      throw new Error('with-release-signing: struttura di app/build.gradle non riconosciuta');
    }
    contents = contents.replace(/signingConfigs\s*\{/, (match) => `${match}${RELEASE_CONFIG}`);
    contents = contents.replace(
      DEBUG_RELEASE_LINE,
      (_match, before) =>
        `${before}// Senza le voci della chiave: APK senza firma, mai firmato con la chiave di debug.\n            signingConfig project.hasProperty('APP_GARAGE_STORE_FILE') ? signingConfigs.release : null`,
    );
    cfg.modResults.contents = contents;
    return cfg;
  });
};
