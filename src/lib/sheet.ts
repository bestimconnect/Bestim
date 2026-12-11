import { router, useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useRef, useState } from 'react';
import { create } from 'zustand';

import i18n from './i18n';

export type SheetAction = { text: string; onPress?: () => void; style?: 'cancel' | 'destructive' };
type Content = { title: string; body?: string; actions: SheetAction[] };

// The callbacks can't travel as route params, so the open sheet reads its content from here.
export const useSheet = create<Content>(() => ({ title: '', actions: [] }));

/** Our bottom sheet instead of the system pop-up (founder, decisions Q55). Same arguments as `Alert.alert`. */
export function sheet(title: string, body?: string, actions: SheetAction[] = []) {
  useSheet.setState({ title, body, actions });
  router.push('/sheet');
}

/**
 * Q167: while `dirty`, leaving the screen (back arrow, X, swipe-down, Android back) first asks "تتجاهل التغييرات؟" (تجاهل / كمّل).
 * Call the returned `pass()` right before leaving after a save, so the save itself doesn't ask.
 */
export function useAskBeforeLeaving(dirty: boolean) {
  const navigation = useNavigation();
  const passed = useRef(false);
  usePreventRemove(dirty, ({ data }) => {
    if (passed.current) return navigation.dispatch(data.action);
    sheet(i18n.t('leave.title'), undefined, [
      // BUG-002: the re-sent action fires beforeRemove again, so let it through or the same sheet opens again.
      { text: i18n.t('leave.discard'), style: 'destructive', onPress: () => { passed.current = true; navigation.dispatch(data.action); } },
      { text: i18n.t('leave.keep'), style: 'cancel' },
    ]);
  });
  return () => {
    passed.current = true;
  };
}

/** True once `state` differs from what it was when `ready` first became true (a form opened with saved values isn't "changed"). */
export function useEdited(state: unknown, ready = true) {
  const now = JSON.stringify(state);
  const [start, setStart] = useState<string | null>(null);
  if (ready && start === null) setStart(now);
  return start !== null && now !== start;
}

export type AllCarsChoice = { active: boolean; onPick: () => void };
export const useVehiclePick = create<{ currentId: string | null; onPick: (id: string) => void; all?: AllCarsChoice }>(() => ({ currentId: null, onPick: () => {} }));

/** The switch-vehicle sheet (decisions Q56): pictures, a tick on the current one, a dot on overdue ones. */
/** `all` adds an "All cars" row on top (Expenses only). */
export function pickVehicle(currentId: string | null, onPick: (id: string) => void, all?: AllCarsChoice) {
  useVehiclePick.setState({ currentId, onPick, all });
  router.push('/switch-vehicle');
}

/** One row of the search picker: `label` in the app language, `hint` the line under it. Both are searched, and so is `also` (e.g. the other language's names). */
export type PickOption = { id: string; label: string; hint?: string; also?: string; depth?: number; searchOnly?: boolean }; // depth indents a tree row (Car log filter); searchOnly rows show only while searching
type PickRequest = {
  title: string;
  options: PickOption[];
  allowCustom: boolean; // adds a last row that uses the typed text as-is: onPick gets id null
  onPick: (choice: { id: string | null; label: string }) => void;
};

export const usePick = create<PickRequest>(() => ({ title: '', options: [], allowCustom: false, onPick: () => {} }));

/** The search picker (brand, model, year). A full-height modal: a long list can't live in a fit-to-content sheet (Q56). */
export function pickOption(request: PickRequest) {
  usePick.setState(request);
  router.push('/pick');
}
