/**
 * Plugin di configurazione: scorciatoie dall'icona dell'app (v1.4, SPEC.md P66).
 * Tenendo premuta l'icona di PitStop compaiono «+ Rifornimento», «+ Intervento», «Aggiorna km» e
 * «Scadenze». Sono scorciatoie fisse di Android (res/xml/shortcuts.xml): ognuna apre il link
 * <schema>://scorciatoia/<azione>, che la schermata scorciatoia/[azione] gira alla pagina giusta
 * dell'auto selezionata. Nessuna libreria in più.
 * Le icone (assets/shortcuts) vengono dal font Material Symbols (licenza Apache 2.0).
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, withStringsXml, AndroidConfig } = require('expo/config-plugins');

const SHORTCUTS = [
  { id: 'rifornimento', label: '+ Rifornimento' },
  { id: 'intervento', label: '+ Intervento' },
  { id: 'km', label: 'Aggiorna km' },
  { id: 'scadenze', label: 'Scadenze' },
];

function shortcutsXml(pkg, scheme) {
  const items = SHORTCUTS.map(
    (s) => `  <shortcut
    android:shortcutId="${s.id}"
    android:enabled="true"
    android:icon="@drawable/scorciatoia_${s.id}"
    android:shortcutShortLabel="@string/scorciatoia_${s.id}"
    android:shortcutLongLabel="@string/scorciatoia_${s.id}">
    <intent
      android:action="android.intent.action.VIEW"
      android:targetPackage="${pkg}"
      android:targetClass="${pkg}.MainActivity"
      android:data="${scheme}://scorciatoia/${s.id}" />
  </shortcut>`,
  );
  return `<?xml version="1.0" encoding="utf-8"?>\n<!-- Scritto da plugins/with-shortcuts.js a ogni prebuild. -->\n<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">\n${items.join('\n')}\n</shortcuts>\n`;
}

module.exports = function withShortcuts(config) {
  const pkg = config.android?.package;
  const scheme = Array.isArray(config.scheme) ? config.scheme[0] : config.scheme;
  if (!pkg || !scheme) throw new Error('with-shortcuts: mancano android.package o scheme');

  config = withStringsXml(config, (cfg) => {
    for (const s of SHORTCUTS) {
      cfg.modResults = AndroidConfig.Strings.setStringItem(
        [{ $: { name: `scorciatoia_${s.id}`, translatable: 'false' }, _: s.label }],
        cfg.modResults,
      );
    }
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity['meta-data'] = (activity['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts');
    activity['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } });
    return cfg;
  });

  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
      fs.writeFileSync(path.join(res, 'xml', 'shortcuts.xml'), shortcutsXml(pkg, scheme));
      const drawable = path.join(res, 'drawable-xxxhdpi');
      fs.mkdirSync(drawable, { recursive: true });
      for (const s of SHORTCUTS) {
        const file = `scorciatoia_${s.id}.png`;
        fs.copyFileSync(path.join(cfg.modRequest.projectRoot, 'assets', 'shortcuts', file), path.join(drawable, file));
      }
      return cfg;
    },
  ]);
};
