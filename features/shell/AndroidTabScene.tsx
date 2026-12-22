import { BlurTargetView } from "expo-blur";
// expo-router's bundled copies, never "@react-navigation/*" (see useAppRouter).
import { useNavigation, useRoute } from "expo-router";
import {
  CommonActions,
  type NavigationState,
  type PartialState,
  StackActions,
  useNavigationState,
} from "expo-router/react-navigation";
import { type ComponentRef, type ReactNode, useCallback, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { eventBus } from "@/utils/eventBus";
import { type FloatingTab, FloatingTabBar } from "./FloatingTabBar";
import { reselectAction, showsSheet } from "./floatingTabBarLayout";

type TabsState = NavigationState | PartialState<NavigationState> | undefined;

export interface AndroidTabSceneProps {
  /** The native tabs, with their own bar hidden. */
  children: ReactNode;
  tabs: FloatingTab[];
  search: FloatingTab;
  /** Drawn over the page and under the bar. */
  underBar?: ReactNode;
}

/**
 * The phone tabs on Android: the native tabs in a blur target, and the
 * floating bar beside them (never inside: the blur can't sample its own
 * parent). The bar reads the tabs navigator's state from this layout's route
 * and dispatches to it, as the native bar's own taps do.
 */
export function AndroidTabScene({
  children,
  tabs,
  search,
  underBar,
}: AndroidTabSceneProps) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const navigation = useNavigation();
  const route = useRoute();
  const tabsState = useNavigationState(
    (state) => state.routes.find((r) => r.key === route.key)?.state,
  ) as TabsState;

  const selectedRoute = tabsState?.routes?.[tabsState.index ?? 0];
  const selected = selectedRoute?.name ?? tabs[0]?.name;
  // A sheet covers the bar on iOS; here it would sit over the sheet's form.
  const sheet = showsSheet(selectedRoute?.state);

  const onPress = useCallback(
    (name: string) => {
      // The events the native bar's tabPress listeners send.
      if (name === "(home)") eventBus.emit("scrollToTop");
      if (name === "(search)") eventBus.emit("searchTabPressed");
      const key = tabsState?.key;
      if (!key) return;
      if (name !== selected) {
        navigation.dispatch({ ...CommonActions.navigate(name), target: key });
        return;
      }
      // Again on the selected tab: back to its root, as iOS does.
      const stack = tabsState?.routes?.find((r) => r.name === name)?.state;
      if (
        stack?.key &&
        reselectAction(stack.routes?.length ?? 1) === "popToRoot"
      ) {
        navigation.dispatch({ ...StackActions.popToTop(), target: stack.key });
      }
    },
    [navigation, selected, tabsState],
  );

  return (
    <View style={styles.scene}>
      <BlurTargetView ref={target} style={styles.scene}>
        {children}
      </BlurTargetView>
      {underBar}
      <FloatingTabBar
        tabs={tabs}
        search={search}
        selected={selected}
        onPress={onPress}
        blurTarget={target}
        hidden={sheet}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
});
