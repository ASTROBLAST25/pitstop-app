/**
 * Le cose che il tutorial illumina (v1.6, SPEC.md P85). <TourTarget> avvolge un pulsante o un
 * riquadro di una scheda: nel tutorial serve a misurare dov'è, nel resto dell'app non aggiunge niente.
 */
import { createContext, useContext, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';

import type { TourTargetName } from '@/domain/tutorial';

export type NativeView = ComponentRef<typeof View>;
export type RegisterTarget = (name: TourTargetName, view: NativeView | null) => void;

export const TourTargetContext = createContext<RegisterTarget | null>(null);

export function TourTarget({ name, children }: { name: TourTargetName; children: ReactNode }) {
  const register = useContext(TourTargetContext);
  if (!register) return children;
  return (
    <View collapsable={false} ref={(view) => register(name, view)}>
      {children}
    </View>
  );
}
