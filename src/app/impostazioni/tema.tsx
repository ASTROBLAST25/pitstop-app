/**
 * Tema (v1.1, SPEC.md §10, P33): come il telefono, chiaro o scuro. Si applica subito.
 */
import { notify } from '@/components/confirm';
import { AppText, Card, ChoiceField, Screen, type IconName } from '@/components/ui';
import { THEME_OPTIONS, type ThemePreference } from '@/domain/theme';
import { SPACING } from '@/theme/colors';
import { useThemePreference } from '@/theme/preference';
import { usePalette } from '@/theme/use-palette';

const THEME_ICONS: Record<ThemePreference, IconName> = {
  sistema: 'contrast',
  chiaro: 'light_mode',
  scuro: 'dark_mode',
};

const OPTIONS = THEME_OPTIONS.map((option) => ({ ...option, icon: THEME_ICONS[option.value] }));

export default function ThemeScreen() {
  const theme = useThemePreference();
  const palette = usePalette();

  const choose = (preference: ThemePreference) => {
    theme.setPreference(preference).catch((error) => {
      notify('Scelta non salvata', error instanceof Error ? error.message : String(error));
    });
  };

  return (
    <Screen>
      <Card style={{ gap: SPACING.md }}>
        <ChoiceField<ThemePreference> label="Tema" options={OPTIONS} value={theme.preference} onChange={choose} />
        <AppText color={palette.textSecondary}>
          {theme.preference === 'sistema'
            ? 'PitStop usa il tema chiaro o scuro del telefono, anche quando cambia da solo (per esempio la sera).'
            : "PitStop resta così anche se il telefono cambia tema. Vale solo su questo telefono: non va nel backup."}
        </AppText>
      </Card>
    </Screen>
  );
}
