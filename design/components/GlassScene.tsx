import { BlurTargetView } from "expo-blur";
import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
} from "react";
import {
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";

type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

const GlassTargetContext = createContext<BlurTarget | null>(null);

/** The view Android's glass blurs, when a `GlassScene` gives one. */
export const useGlassTarget = () => useContext(GlassTargetContext);

const GlassSheenContext = createContext(false);

export const useGlassSheen = () => useContext(GlassSheenContext);

export interface GlassSceneProps {
  backdrop: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Top-lit sheen (`glass.sheen`), for a plain backdrop where the blur has nothing to show. */
  sheen?: boolean;
  onTouchStart?: ViewProps["onTouchStart"];
}

/**
 * Android's blur needs the view it blurs named, so the backdrop goes in a
 * `BlurTargetView` beside the glass, never around it; the glass inside
 * `children` finds it through context.
 */
export function GlassScene({
  backdrop,
  children,
  style,
  sheen = false,
  onTouchStart,
}: GlassSceneProps) {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <View style={[styles.scene, style]} onTouchStart={onTouchStart}>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        {backdrop}
      </BlurTargetView>
      <GlassTargetContext.Provider value={target}>
        <GlassSheenContext.Provider value={sheen}>
          {children}
        </GlassSheenContext.Provider>
      </GlassTargetContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
});
