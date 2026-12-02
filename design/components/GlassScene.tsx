import { BlurTargetView } from "expo-blur";
import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
} from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";

type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

const GlassTargetContext = createContext<BlurTarget | null>(null);

/** The view Android's glass blurs, when a `GlassScene` gives one. */
export const useGlassTarget = () => useContext(GlassTargetContext);

const GlassSheenContext = createContext(false);

/** Whether the scene asks its glass for the top-lit sheen (`glass.sheen`). */
export const useGlassSheen = () => useContext(GlassSheenContext);

export interface GlassSceneProps {
  /** What the glass blurs: ambient artwork, a hero. Drawn behind `children`. */
  backdrop: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * The glass inside catches light from above (`glass.sheen`): for a plain
   * backdrop, where the blur has nothing to show.
   */
  sheen?: boolean;
}

/**
 * A screen with glass over a backdrop. iOS blurs whatever is behind a glass
 * surface by itself; Android's blur (expo-blur's RenderEffect method) needs
 * the view to blur named, so the backdrop goes in a `BlurTargetView` and the
 * glass surfaces inside `children` find it through context. Glass must not
 * sit inside the view it blurs, hence the backdrop as a sibling.
 */
export function GlassScene({
  backdrop,
  children,
  style,
  sheen = false,
}: GlassSceneProps) {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <View style={[styles.scene, style]}>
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
