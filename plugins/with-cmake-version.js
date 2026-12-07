/**
 * Plugin di configurazione: fa usare all'app una versione recente di CMake (con ninja 1.12).
 *
 * Perché: su Windows la versione predefinita (CMake 3.22.1, ninja 1.10) non gestisce i percorsi
 * più lunghi di 260 caratteri, e la costruzione dell'app si ferma con
 * "Filename longer than 260 characters". ninja 1.12 li gestisce, se in Windows sono attivi i
 * percorsi lunghi (LongPathsEnabled = 1).
 *
 * La versione va installata nell'Android SDK (SDK Manager → SDK Tools → CMake, oppure
 * sdkmanager "cmake/3.31.6"). Il plugin la scrive in android/app/build.gradle a ogni prebuild.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const CMAKE_VERSION = '3.31.6';
const MARKER = '// app-garage: versione di CMake';

module.exports = function withCmakeVersion(config) {
  return withAppBuildGradle(config, (cfg) => {
    const contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) return cfg;
    if (!/^android\s*\{/m.test(contents)) {
      throw new Error('with-cmake-version: blocco "android {" non trovato in app/build.gradle');
    }
    cfg.modResults.contents = contents.replace(
      /^android\s*\{/m,
      (match) => `${match}\n    ${MARKER} (percorsi lunghi su Windows)\n    externalNativeBuild { cmake { version "${CMAKE_VERSION}" } }\n`,
    );
    return cfg;
  });
};
