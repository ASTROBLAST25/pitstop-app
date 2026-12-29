/**
 * "Cosa hai fatto?" nel modulo dell'intervento (v1.1, SPEC.md P43): i lavori da spuntare.
 * La logica (cosa si apre, cosa si spunta da solo) è in domain/jobs.ts.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { CategoryJob, Job, JobList, JobPlan, JobSelection } from '@/domain/jobs';
import { isJobTicked } from '@/domain/jobs';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

import { IconChoice, type IconChoiceState } from './icon-choice';
import { useScrollToError } from './scroll-to-error';
import { AppText, Card, Icon, TextField } from './ui';
import { CategoryBubble } from './visuals';

function CheckBox({ checked }: { checked: boolean }) {
  const palette = usePalette();
  return (
    <View
      style={[
        styles.checkBox,
        { borderColor: checked ? palette.primary : palette.muted, backgroundColor: checked ? palette.primary : 'transparent' },
      ]}>
      {checked ? <Icon name="check" size={18} color={palette.onPrimary} /> : null}
    </View>
  );
}

/** Riga di un lavoro: casella, icona dell'ambito, nome. */
function JobRow({
  label,
  subtitle,
  category,
  templateItemKey = null,
  icon = null,
  checked,
  onPress,
  indent = false,
}: {
  label: string;
  subtitle?: string;
  category: string | null;
  templateItemKey?: string | null;
  icon?: string | null;
  checked: boolean;
  onPress: () => void;
  indent?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: palette.surfaceAlt }}
      style={[styles.row, indent ? styles.indent : null]}>
      <CheckBox checked={checked} />
      {category !== null ? <CategoryBubble category={category} templateItemKey={templateItemKey} icon={icon} size={indent ? 28 : 32} /> : null}
      <View style={styles.text}>
        <AppText>{label}</AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
    </Pressable>
  );
}

export function JobPicker({
  list,
  selection,
  error,
  altroError,
  childSubtitle,
  onToggleCategory,
  onTogglePlan,
  onToggleAltro,
  onAltroText,
  extra,
  altroIcon,
  altroExtra,
}: {
  list: JobList;
  selection: JobSelection;
  /** "Spunta almeno un lavoro." */
  error?: string;
  /** "Scrivi cosa è stato fatto." */
  altroError?: string;
  /** Il testo piccolo sotto un pezzo (Tagliando: "Serve questa volta"…). */
  childSubtitle: (parent: CategoryJob, plan: JobPlan) => string | undefined;
  onToggleCategory: (job: CategoryJob) => void;
  onTogglePlan: (planId: string) => void;
  onToggleAltro: () => void;
  onAltroText: (text: string) => void;
  /** Una domanda in più sotto un lavoro spuntato (Gomme: "Hai cambiato le gomme?"). */
  extra?: (job: CategoryJob) => ReactNode;
  /** L'icona di «Altro lavoro», da cambiare toccandola (P122). */
  altroIcon: IconChoiceState;
  /** Sotto «Altro lavoro» spuntato: «Ricordamelo di nuovo». */
  altroExtra?: ReactNode;
}) {
  const palette = usePalette();
  const ref = useScrollToError(error);
  const moreTicked = list.more.some((j) => isJobTicked(selection, j));
  const [showMore, setShowMore] = useState(moreTicked);
  const moreOpen = showMore || moreTicked;

  const renderJob = (job: Job) => {
    const checked = isJobTicked(selection, job);
    if (job.kind === 'altro') {
      return (
        <View key="altro">
          <JobRow label="Altro lavoro" category="altro" checked={checked} onPress={onToggleAltro} />
          {checked ? (
            <View style={[styles.indent, styles.altro]}>
              <IconChoice choice={altroIcon}>
                <TextField
                  label="Cosa è stato fatto?"
                  required
                  value={selection.altroText}
                  onChangeText={onAltroText}
                  error={altroError}
                  placeholder="Es. Cambio lampadina"
                  maxLength={80}
                />
              </IconChoice>
              {altroExtra}
            </View>
          ) : null}
        </View>
      );
    }
    if (job.kind === 'plan') {
      return (
        <JobRow
          key={job.plan.id}
          label={job.plan.name}
          subtitle={job.plan.active ? undefined : 'In pausa'}
          category={job.plan.category}
          templateItemKey={job.plan.templateItemKey}
          icon={job.plan.icon}
          checked={checked}
          onPress={() => onTogglePlan(job.plan.id)}
        />
      );
    }
    const extraNode = checked && extra ? extra(job) : null;
    return (
      <View key={job.category}>
        <JobRow
          label={job.label}
          category={job.group ?? job.category}
          templateItemKey={job.group === undefined ? null : job.category}
          checked={checked}
          onPress={() => onToggleCategory(job)}
        />
        {checked && job.children.length > 0 ? (
          <View style={[styles.children, { borderLeftColor: palette.border }]}>
            {job.category === 'tagliando' ? (
              <AppText variant="caption" style={styles.childrenHint}>
                Togli la spunta a quello che non è stato fatto.
              </AppText>
            ) : null}
            {job.children.map((plan) => (
              <JobRow
                key={plan.id}
                indent
                label={plan.name}
                subtitle={childSubtitle(job, plan)}
                category={null}
                checked={selection.planIds.includes(plan.id)}
                onPress={() => onTogglePlan(plan.id)}
              />
            ))}
          </View>
        ) : null}
        {extraNode ? <View style={styles.extra}>{extraNode}</View> : null}
      </View>
    );
  };

  return (
    // La View serve solo a misurare dove si trova, per scorrere qui dopo «Controlla i dati».
    <View ref={ref}>
      <Card style={{ gap: SPACING.xs }}>
        <AppText variant="subtitle">Cosa hai fatto? *</AppText>
        <AppText variant="caption">Spunta i lavori fatti: le loro scadenze ripartono da questa data e da questi km.</AppText>
        {list.common.map(renderJob)}
        {list.more.length > 0 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: moreOpen }}
              onPress={() => setShowMore((v) => !v)}
              disabled={moreTicked}
              style={styles.more}>
              <AppText color={palette.primary} style={styles.moreText}>
                {moreOpen ? 'Altri lavori' : `Mostra altri lavori (${list.more.length})`}
              </AppText>
              {moreTicked ? null : <Icon name={moreOpen ? 'expand_less' : 'expand_more'} color={palette.primary} />}
            </Pressable>
            {moreOpen ? list.more.map(renderJob) : null}
          </>
        ) : null}
        {error ? (
          <AppText variant="caption" color={palette.danger}>
            {error}
          </AppText>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 48, paddingVertical: SPACING.xs },
  checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  indent: { paddingLeft: SPACING.md },
  altro: { gap: SPACING.sm },
  children: { marginLeft: 11, borderLeftWidth: 2, marginBottom: SPACING.xs },
  childrenHint: { paddingLeft: SPACING.md, paddingTop: SPACING.xs },
  extra: { paddingLeft: SPACING.md, paddingBottom: SPACING.sm },
  more: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 44 },
  moreText: { fontWeight: '600' },
});
