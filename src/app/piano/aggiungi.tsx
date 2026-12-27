/**
 * «+ Nuova scadenza» (scelte dell'utente del 17/12/2026): «Cosa vuoi ricordare?» e una sola lista
 * con i nomi veri (domain/new-deadline.ts). Solo quelle che l'auto non ha ancora (quelle già presenti
 * non si mostrano, scelta del 17/12/2026); toccandone una si apre subito il suo modulo. In fondo
 * «Altro…» (nome + quando) e, se ci sono altre auto, «Copia da un'altra auto».
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Icon, Screen } from '@/components/ui';
import { AdminBubble, CategoryBubble } from '@/components/visuals';
import { listOpenDeadlines } from '@/db/deadlines';
import { listPlans } from '@/db/plans';
import { useDb } from '@/db/provider';
import { newDeadlineCatalog, type CatalogItem } from '@/domain/new-deadline';
import { useAppState } from '@/state/app-state';
import { SPACING } from '@/theme/colors';
import { usePalette } from '@/theme/use-palette';

function openItem(item: CatalogItem) {
  if (item.add?.kind === 'deadline') router.push({ pathname: '/scadenza/nuova', params: { tipo: item.add.tipo } });
  else if (item.add?.kind === 'plan') router.push({ pathname: '/piano/nuovo', params: { consigliata: item.add.consigliata } });
}

export default function NewDeadlineChoiceScreen() {
  const db = useDb();
  const palette = usePalette();
  const { selectedVehicle, vehicles } = useAppState();
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  // Se qualcosa è nascosto perché l'auto l'ha già, si dice.
  const [hidden, setHidden] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!selectedVehicle) return;
      let active = true;
      Promise.all([listPlans(db, selectedVehicle.id), listOpenDeadlines(db, selectedVehicle.id)])
        .then(([plans, openDeadlines]) => {
          if (!active) return;
          const all = newDeadlineCatalog({ fuel: selectedVehicle.fuelType, parts: selectedVehicle, openDeadlines, plans });
          const missing = all.filter((i) => i.existing === null);
          setItems(missing);
          setHidden(missing.length < all.length);
        })
        .catch(() => active && setItems([]));
      return () => {
        active = false;
      };
    }, [db, selectedVehicle]),
  );

  if (!selectedVehicle) {
    return (
      <Screen>
        <AppText>Nessuna auto attiva: aggiungine una dalla Home.</AppText>
      </Screen>
    );
  }
  if (!items) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <View>
        <AppText variant="subtitle">Cosa vuoi ricordare?</AppText>
        {items.length === 0 ? (
          <AppText color={palette.textSecondary} style={styles.empty}>
            Questa auto ha già tutte quelle in lista. Per una cosa diversa usa «Altro…».
          </AppText>
        ) : null}
        {items.length > 0 && hidden ? <AppText variant="caption">Quelle che questa auto ha già non compaiono.</AppText> : null}
        {items.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.caption ? `${item.label}, ${item.caption}` : item.label}
            onPress={() => openItem(item)}
            android_ripple={{ color: palette.surfaceAlt }}
            style={[styles.row, { borderBottomColor: palette.border }]}>
            {item.icon.kind === 'admin' ? (
              <AdminBubble type={item.icon.type} />
            ) : (
              <CategoryBubble category={item.icon.category} templateItemKey={item.icon.templateItemKey} icon={item.icon.icon} />
            )}
            <View style={styles.text}>
              <AppText style={styles.title}>{item.label}</AppText>
              {item.caption ? <AppText variant="caption">{item.caption}</AppText> : null}
            </View>
            <Icon name="chevron_right" color={palette.textSecondary} />
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Altro: una cosa che non è in lista"
          onPress={() => router.push('/scadenza/altro')}
          android_ripple={{ color: palette.surfaceAlt }}
          style={[styles.row, { borderBottomColor: palette.border }]}>
          <AdminBubble type="altro" />
          <View style={styles.text}>
            <AppText style={styles.title}>Altro…</AppText>
            <AppText variant="caption">Una cosa che non è in lista</AppText>
          </View>
          <Icon name="chevron_right" color={palette.textSecondary} />
        </Pressable>
      </View>
      {vehicles.some((v) => v.id !== selectedVehicle.id) ? (
        <Button label="Copia da un'altra auto" icon="content_copy" variant="ghost" onPress={() => router.push('/piano/copia')} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  empty: { marginTop: SPACING.sm },
  text: { flex: 1, gap: 2 },
  title: { fontWeight: '600' },
});
