/**
 * Elementi grafici delle scadenze: etichetta e pallino colorati dello stato, riga di elenco e
 * riquadro «Prossima», usati nella scheda Scadenze e nella Home (SPEC.md §6.2, S1 e S5).
 * Colori dello stato (etichetta e barra): rosso = scaduto, arancio = in arrivo / probabilmente raggiunto,
 * grigio = da completare, verde = OK. L'icona invece ha il colore dell'ambito (visuals.tsx).
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { isNear, nextDueSummary, type NextDue } from '@/db/dues';
import type { IsoDate } from '@/domain/clock';
import { afterStatusLabel } from '@/domain/due-text';
import { deadlineTitle, doneVerb } from '@/domain/deadline';
import { adminFeminine, isTyreType, planFeminine, statusLabel, type DueStatus } from '@/domain/schedule';
import type { Palette } from '@/theme/colors';
import { RADIUS, SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { AppText, Button, Card, Icon, type IconName } from './ui';
import { AdminBubble, CategoryBubble } from './visuals';

export function statusColor(status: DueStatus, palette: Palette): string {
  switch (status) {
    case 'scaduto':
      return palette.danger;
    case 'probabile':
    case 'in_arrivo':
      return palette.warning;
    case 'da_completare':
      return palette.muted;
    case 'ok':
      return palette.success;
  }
}

const STATUS_ICONS: Record<DueStatus, IconName> = {
  scaduto: 'error',
  probabile: 'schedule',
  in_arrivo: 'schedule',
  da_completare: 'help',
  ok: 'check_circle',
};

/** «Scaduta» o «Scaduto»: dipende da che cosa è la voce. */
export function dueFeminine(due: NextDue): boolean {
  if (due.kind === 'scadenza') return adminFeminine(due.deadline.type);
  return due.kind === 'piano' && planFeminine(due.plan.serviceSlot);
}

/** L'etichetta dello stato: icona e scritta su sfondo tenue (scelta dell'utente del 27/12/2026). */
export function StatusBadge({ status, feminine, dueToday }: { status: DueStatus; feminine?: boolean; dueToday?: boolean }) {
  const palette = usePalette();
  // Il grigio tenue su sfondo tenue si leggeva male nel tema chiaro.
  const color = status === 'da_completare' ? palette.textSecondary : statusColor(status, palette);
  return (
    <View style={[styles.badge, { backgroundColor: `${color}12` }]}>
      <Icon name={STATUS_ICONS[status]} size={14} color={color} />
      <AppText variant="caption" color={color} style={styles.badgeText}>
        {statusLabel(status, { feminine, dueToday })}
      </AppText>
    </View>
  );
}

/** In cima alla pagina di una voce: il nome e a destra l'etichetta (in `children`), sotto solo se non ci sta (P115). */
export function TitleWithStatus({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.content}>
      <AppText variant="title" style={styles.text}>
        {title}
      </AppText>
      {children}
    </View>
  );
}

/** Il pallino dello stato (v1.1, P43): rosso, arancio, grigio o verde, come l'etichetta. */
export function StatusDot({ status }: { status: DueStatus }) {
  const palette = usePalette();
  return <View style={[styles.dot, { backgroundColor: statusColor(status, palette) }]} />;
}

/** Dove porta il tocco su una voce: il tagliando alla sua pagina, il resto al dettaglio. */
export function openDue(due: NextDue, vehicleId: string): void {
  if (due.kind === 'tagliando') router.push({ pathname: '/tagliando/[vehicleId]', params: { vehicleId } });
  else if (due.kind === 'piano') router.push({ pathname: '/piano/[id]', params: { id: due.id } });
  else router.push({ pathname: '/scadenza/[id]', params: { id: due.id } });
}

/**
 * Riga compatta della scheda Scadenze (v1.1, SPEC.md P43): icona piccola, nome, sotto quanto manca
 * e la data ("tra 23 giorni · 01/01/2027 o tra 8.000 km"). Lo stato: pallino verde se è a posto,
 * altrimenti scritto (prima era solo il colore del pallino, 22/12/2026). La freccia: si apre.
 */
export function DueLine({
  due,
  today,
  onPress,
  subtitle,
}: {
  due: NextDue;
  today: IsoDate;
  onPress: () => void;
  /** Testo sotto il nome al posto di quello calcolato (pagina del tagliando: "con il tagliando"). */
  subtitle?: string;
}) {
  const palette = usePalette();
  const title = due.kind === 'tagliando' ? 'Tagliando' : due.kind === 'piano' ? due.plan.name : deadlineTitle(due.deadline);
  const summary = subtitle ?? afterStatusLabel(nextDueSummary(due, today));
  const dueToday = due.kind === 'tagliando' ? due.group.lead.schedule.dueToday : due.schedule.dueToday;
  const feminine = dueFeminine(due);
  const status = statusLabel(due.status, { feminine, dueToday });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${status}, ${summary}`}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.line, { borderBottomColor: palette.border }]}>
      {due.kind === 'scadenza' ? (
        <AdminBubble type={due.deadline.type} icon={due.deadline.icon} size={36} />
      ) : (
        <CategoryBubble
          category={due.kind === 'tagliando' ? due.group.tagliando.plan.category : due.plan.category}
          templateItemKey={due.kind === 'tagliando' ? due.group.tagliando.plan.templateItemKey : due.plan.templateItemKey}
          icon={due.kind === 'tagliando' ? due.group.tagliando.plan.icon : due.plan.icon}
          size={36}
        />
      )}
      <View style={styles.content}>
        <View style={styles.text}>
          <AppText style={styles.title} numberOfLines={2}>
            {title}
          </AppText>
          <AppText variant="caption">{summary}</AppText>
        </View>
        {due.status === 'ok' ? null : <StatusBadge status={due.status} feminine={feminine} dueToday={dueToday} />}
      </View>
      {due.status === 'ok' ? <StatusDot status={due.status} /> : null}
      <Icon name="chevron_right" color={palette.textSecondary} />
    </Pressable>
  );
}

/** Il pulsante del riquadro «Prossima»: quello che chiude la voce (come nella sua pagina). */
function nextAction(due: NextDue, vehicleId: string): { label: string; onPress: () => void } {
  if (due.kind === 'tagliando') {
    return {
      label: 'Ho fatto il tagliando',
      onPress: () => router.push({ pathname: '/intervento/nuovo', params: { lavoro: due.id } }),
    };
  }
  if (due.kind === 'piano') {
    return {
      label: 'Segna come fatta',
      onPress: () => router.push({ pathname: '/intervento/nuovo', params: { lavoro: due.id } }),
    };
  }
  const d = due.deadline;
  // Revisione stimata dall'immatricolazione: prima si conferma la data, nella sua pagina.
  if (d.isEstimated) return { label: 'Controlla la data', onPress: () => openDue(due, vehicleId) };
  if (isTyreType(d.type)) {
    return { label: 'Ho montato le gomme', onPress: () => router.push({ pathname: '/intervento/nuovo', params: { gomme: d.id } }) };
  }
  return { label: doneVerb(d.type).action, onPress: () => router.push({ pathname: '/scadenza/fatta/[id]', params: { id: d.id } }) };
}

/**
 * Il riquadro «Prossima» in cima alle Scadenze (v1.1, SPEC.md P49): la voce più urgente, con quanto
 * manca e la data. Se è vicina c'è il pulsante giusto ("Segna come pagata", "Ho fatto il tagliando"…);
 * se è lontana, "Prima di questa non c'è niente da fare" (scelte dell'utente del 09/12 e del 13/12/2026). Toccando la parte
 * in alto si apre la sua pagina. `children`: sotto, le altre scadute. Con voci senza data la frase non si
 * mostra: forse da fare c'è (P102).
 */
export function NextDueCard({
  due,
  today,
  vehicleId,
  hasUndated,
  children,
}: {
  due: NextDue;
  today: IsoDate;
  vehicleId: string;
  hasUndated: boolean;
  children?: ReactNode;
}) {
  const palette = usePalette();
  const title = due.kind === 'tagliando' ? 'Tagliando' : due.kind === 'piano' ? due.plan.name : deadlineTitle(due.deadline);
  const summary = afterStatusLabel(nextDueSummary(due, today));
  const dueToday = due.kind === 'tagliando' ? due.group.lead.schedule.dueToday : due.schedule.dueToday;
  const feminine = dueFeminine(due);
  const near = isNear(due);
  const action = near ? nextAction(due, vehicleId) : null;
  return (
    // Colorato, il bordo è spesso 1,5: a un pixel sugli angoli arrotondati sembrava più sottile.
    <Card style={[{ gap: SPACING.md }, near ? { borderColor: statusColor(due.status, palette), borderWidth: 1.5 } : null]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${statusLabel(due.status, { feminine, dueToday })}, ${summary}. Apri`}
        onPress={() => openDue(due, vehicleId)}
        style={styles.nextHead}>
        {due.kind === 'scadenza' ? (
          <AdminBubble type={due.deadline.type} icon={due.deadline.icon} size={48} />
        ) : (
          <CategoryBubble
            category={due.kind === 'tagliando' ? due.group.tagliando.plan.category : due.plan.category}
            templateItemKey={due.kind === 'tagliando' ? due.group.tagliando.plan.templateItemKey : due.plan.templateItemKey}
            icon={due.kind === 'tagliando' ? due.group.tagliando.plan.icon : due.plan.icon}
            size={48}
          />
        )}
        <View style={styles.content}>
          <View style={styles.text}>
            <AppText variant="subtitle" numberOfLines={2}>
              {title}
            </AppText>
            <AppText color={palette.text}>{summary}</AppText>
          </View>
          <StatusBadge status={due.status} feminine={feminine} dueToday={dueToday} />
        </View>
        <Icon name="chevron_right" color={palette.textSecondary} />
      </Pressable>
      {action ? (
        <Button label={action.label} icon="check" onPress={action.onPress} />
      ) : hasUndated ? null : (
        <AppText variant="caption">Prima di questa non c&apos;è niente da fare.</AppText>
      )}
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  nextHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  badgeText: { fontWeight: '600' },
  // L'etichetta va a destra se nome e data restano interi su una riga, altrimenti sotto
  // (scelta dell'utente del 27/12/2026): di fianco per forza, i testi andavano a capo.
  content: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: SPACING.sm, rowGap: SPACING.xs + 2 },
  // Niente flexShrink: con flexGrow, Yoga darebbe al testo base zero e l'etichetta non scenderebbe mai.
  text: { flexGrow: 1, gap: 2 },
  title: { fontWeight: '600' },
  dot: { width: 12, height: 12, borderRadius: 6 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
