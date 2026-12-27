/**
 * Grafica del widget "Prossime scadenze" (v1.1, SPEC.md §9.7): come la lista delle scadenze
 * dell'app (due-row.tsx), cioè cerchio con l'icona e il colore dell'ambito, nome e testo sotto,
 * righe separate da una linea sottile; in più, scelte dell'utente: etichetta dello stato piena
 * e a metà riga, righe su tutta l'altezza. Versione chiara e scura con i colori dell'app; il
 * carattere è quello del telefono, come nell'app.
 * Le icone sono le stesse dell'app (Material Symbols): il file del carattere è copiato nell'app
 * dalla configurazione del widget (app.config.ts), perché ad app chiusa si disegna senza React Native.
 * Toccandolo si apre la scheda Scadenze; se il blocco è attivo, prima si sblocca.
 *
 * "use no memo": la libreria chiama questi componenti come semplici funzioni, fuori da React.
 * Il React Compiler ci aggiungerebbe una cache basata sugli hook e il widget non si disegnerebbe.
 */
'use no memo';

import Constants from 'expo-constants';
import type { WidgetRepresentation } from 'react-native-android-widget';
import { FlexWidget, IconWidget, ImageWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import type { IconName } from '@/components/ui';
import type { DueStatus } from '@/domain/schedule';
import { DARK, LIGHT, type Palette } from '@/theme/colors';
import { drawnSvg, isDrawnIcon } from '@/theme/drawn-icons';

import { glyph } from './glyphs';
import { widgetTargetPath } from './link';
import { LAYOUT, rowsThatFit, type WidgetModel, type WidgetRow } from './model';

type Hex = `#${string}`;

/** Nome del file del carattere delle icone (senza ".ttf"), come in app.config.ts. */
export const ICON_FONT = 'MaterialSymbols_400Regular';

function statusColor(status: DueStatus, palette: Palette): Hex {
  switch (status) {
    case 'scaduto':
      return palette.danger as Hex;
    case 'probabile':
    case 'in_arrivo':
      return palette.warning as Hex;
    case 'da_completare':
      return palette.muted as Hex;
    case 'ok':
      return palette.success as Hex;
  }
}

/**
 * Dove porta il tocco, con lo schema della variante (appgarage-dev per la prova, appgarage per
 * quella vera): il titolo e i bordi aprono la scheda Scadenze, una riga il dettaglio di quella
 * scadenza sopra la scheda Scadenze (link.ts). Se lo schema non si conosce si apre solo l'app:
 * mai indovinarlo, per non aprire l'altra variante.
 */
function clickProps(path = 'scadenze'): { clickAction: string; clickActionData?: { uri: string } } {
  const scheme = Constants.expoConfig?.scheme;
  const value = Array.isArray(scheme) ? scheme[0] : scheme;
  return typeof value === 'string' && value.length > 0
    ? { clickAction: 'OPEN_URI', clickActionData: { uri: `${value}://${path}` } }
    : { clickAction: 'OPEN_APP' };
}

function Glyph({ name, size, color }: { name: IconName; size: number; color: Hex }) {
  if (isDrawnIcon(name)) return <SvgWidget svg={drawnSvg(name, color)} style={{ width: size, height: size }} />;
  return <IconWidget icon={glyph(name)} font={ICON_FONT} size={size} style={{ color }} />;
}

/** Cerchio con l'icona dell'ambito, come IconBubble dell'app (colore con trasparenza ~15%). */
function Bubble({ icon, color }: { icon: IconName; color: Hex }) {
  const size = LAYOUT.bubble;
  return (
    <FlexWidget
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `${color}26`,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Glyph name={icon} size={Math.round(size * 0.55)} color={color} />
    </FlexWidget>
  );
}

/**
 * Etichetta dello stato piena, nel colore dello stato, per vedere a colpo d'occhio se è a posto
 * (scelta dell'utente; nell'app ha solo il bordo). La scritta ha il colore dello sfondo del
 * widget: bianca nel tema chiaro, scura nel tema scuro, dove i colori degli stati sono chiari.
 */
function Badge({ text, color, ink }: { text: string; color: Hex; ink: Hex }) {
  return (
    <FlexWidget style={{ backgroundColor: color, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 }}>
      <TextWidget text={text} maxLines={1} style={{ fontSize: 11, fontWeight: '700', color: ink }} />
    </FlexWidget>
  );
}

/**
 * Una scadenza: cerchio, nome e testo sotto, etichetta a destra a metà riga. Le righe si
 * dividono tutta l'altezza del widget (flex), così non resta spazio vuoto in fondo.
 */
function Row({ row, palette }: { row: WidgetRow; palette: Palette }) {
  const accent = (row.accent ? palette.accents[row.accent] : palette.muted) as Hex;
  return (
    <FlexWidget
      {...clickProps(widgetTargetPath(row))}
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', width: 'match_parent', paddingVertical: 5 }}>
      <Bubble icon={row.icon} color={accent} />
      <FlexWidget style={{ flex: 1, flexDirection: 'column', marginLeft: 12 }}>
        <TextWidget
          text={row.title}
          maxLines={1}
          truncate="END"
          style={{ fontSize: 14, fontWeight: '600', color: palette.text as Hex }}
        />
        <TextWidget text={row.summary} maxLines={1} truncate="END" style={{ fontSize: 12, color: palette.text as Hex }} />
      </FlexWidget>
      <Badge text={row.statusText} color={statusColor(row.status, palette)} ink={palette.surface as Hex} />
    </FlexWidget>
  );
}

function Message({ text, palette }: { text: string; palette: Palette }) {
  return <TextWidget text={text} maxLines={3} style={{ fontSize: 14, color: palette.textSecondary as Hex, marginTop: 6 }} />;
}

function ScadenzeWidget({
  model,
  heightDp,
  palette,
  photo,
}: {
  model: WidgetModel;
  heightDp: number;
  palette: Palette;
  /** Foto dell'auto, piccola, come "data:image/jpeg;base64,…" (v1.4, P62); se manca, l'icona. */
  photo: `data:image${string}` | null;
}) {
  const secondary = palette.textSecondary as Hex;
  return (
    <FlexWidget
      {...clickProps()}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: palette.surface as Hex,
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: LAYOUT.padding,
        flexDirection: 'column',
      }}>
      {/* Come il titolo della scheda "Prossime scadenze" della Home, con il veicolo a destra. */}
      <FlexWidget
        {...clickProps()}
        style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', height: LAYOUT.header }}>
        <Glyph name="event" size={18} color={secondary} />
        <FlexWidget style={{ flex: 1, marginLeft: 8 }}>
          <TextWidget
            text="Prossime scadenze"
            maxLines={1}
            truncate="END"
            style={{ fontSize: 15, fontWeight: '600', color: palette.text as Hex }}
          />
        </FlexWidget>
        {model.kind === 'vehicle' ? (
          <FlexWidget
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: palette.surfaceAlt as Hex,
              borderRadius: 12,
              paddingHorizontal: 8,
              paddingVertical: 2,
              marginLeft: 8,
            }}>
            {photo ? (
              <ImageWidget image={photo} imageWidth={16} imageHeight={16} radius={8} resizeMode="cover" />
            ) : (
              <Glyph name="directions_car" size={14} color={secondary} />
            )}
            <TextWidget
              text={model.vehicleName}
              maxLines={1}
              truncate="END"
              style={{ fontSize: 12, fontWeight: '600', color: secondary, marginLeft: 4 }}
            />
          </FlexWidget>
        ) : null}
      </FlexWidget>
      {model.kind === 'message' ? (
        <Message text={model.text} palette={palette} />
      ) : model.rows.length === 0 ? (
        <Message text="Nessuna scadenza con una data." palette={palette} />
      ) : (
        <FlexWidget
          style={{ flex: 1, flexDirection: 'column', width: 'match_parent', flexGap: 1, flexGapColor: palette.border as Hex }}>
          {model.rows.slice(0, rowsThatFit(heightDp)).map((row) => (
            <Row key={row.id} row={row} palette={palette} />
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

/** Le due versioni del widget: Android sceglie quella del tema del telefono. */
export function renderScadenzeWidget(
  model: WidgetModel,
  heightDp: number,
  photo: `data:image${string}` | null = null,
): WidgetRepresentation {
  return {
    light: <ScadenzeWidget model={model} heightDp={heightDp} palette={LIGHT} photo={photo} />,
    dark: <ScadenzeWidget model={model} heightDp={heightDp} palette={DARK} photo={photo} />,
  };
}
