/**
 * Plugin di configurazione: quando arriva un link nuovo (es. il tocco sul widget "Prossime
 * scadenze", SPEC.md §9.7) lo salva come link iniziale dell'app, con setIntent.
 *
 * Perché: se l'app è ancora tra le recenti ma Android ne ha chiuso il processo, al tocco Android
 * ricrea la schermata con il collegamento VECCHIO e consegna quello nuovo subito dopo
 * (onNewIntent), prima che React Native sia pronto; React Native in quel caso lo scarta e l'app
 * si apre sulla Home invece che su Scadenze. Con setIntent il link resta, e expo-router lo legge
 * come link iniziale. Ad app aperta non cambia nulla: React Native lo riceve come sempre.
 * Il plugin lo scrive in MainActivity.kt a ogni prebuild e si ferma se non trova dove scriverlo.
 */
const { withMainActivity } = require('expo/config-plugins');

const MARKER = '// app-garage: link nuovo salvato come link iniziale';
const ANCHOR = 'override fun getMainComponentName(): String = "main"';

module.exports = function withNewIntent(config) {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') {
      throw new Error('with-new-intent: MainActivity non è in Kotlin');
    }
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) return cfg;
    if (!contents.includes(ANCHOR)) {
      throw new Error('with-new-intent: getMainComponentName non trovato in MainActivity.kt');
    }
    if (!contents.includes('import android.content.Intent')) {
      if (!contents.includes('import android.os.Bundle')) {
        throw new Error('with-new-intent: import android.os.Bundle non trovato in MainActivity.kt');
      }
      contents = contents.replace('import android.os.Bundle', 'import android.content.Intent\nimport android.os.Bundle');
    }
    contents = contents.replace(
      ANCHOR,
      `${ANCHOR}\n\n  ${MARKER} (widget ad app chiusa, SPEC.md §9.7)\n` +
        '  override fun onNewIntent(intent: Intent) {\n' +
        '    setIntent(intent)\n' +
        '    super.onNewIntent(intent)\n' +
        '  }',
    );
    cfg.modResults.contents = contents;
    return cfg;
  });
};
