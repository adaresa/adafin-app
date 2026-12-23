import { type FC, type ReactNode, useCallback, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAPS } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";

export interface TVSettingsSection {
  key: string;
  icon: TideIconName;
  title: string;
  /** Drawn only while the section is the one chosen. */
  render: () => ReactNode;
}

/** Settings in two panes: the sections, and the one the remote is on or was on last. */
export function TVSettingsSections({
  title,
  sections,
}: {
  title: string;
  sections: TVSettingsSection[];
}) {
  const { padding } = useScaledTVSizes();
  const [chosen, setChosen] = useState(sections[0].key);
  const page = useRef<ViewInstance>(null);
  const section = sections.find(({ key }) => key === chosen) ?? sections[0];
  const enter = useCallback(() => requestTVFocus(page.current), []);

  const [chosenView, setChosenView] = useState<ViewInstance | null>(null);

  return (
    // From the tab bar the remote comes in on the section, not on whichever of
    // its rows happens to be nearer.
    <TVFocusGuideView
      destinations={chosenView ? [chosenView] : undefined}
      style={[styles.panes, { paddingHorizontal: padding.horizontal }]}
    >
      {/* Back from a section, the remote lands on that section's name. */}
      <TVFocusGuideView autoFocus style={styles.list}>
        <TVText variant='title' numberOfLines={1} style={styles.title}>
          {title}
        </TVText>
        {sections.map(({ key, icon, title: name }) => (
          <SectionName
            key={key}
            refSetter={key === section.key ? setChosenView : undefined}
            icon={icon}
            title={name}
            chosen={key === section.key}
            onFocus={() => setChosen(key)}
            onPress={enter}
          />
        ))}
      </TVFocusGuideView>
      <TVFocusGuideView autoFocus style={styles.page}>
        {/* Asked for the focus, it hands it to its first row. */}
        <View ref={page} collapsable={false} style={styles.page}>
          <ScrollView
            {...TV_SNAPS}
            // Every section starts at its top.
            key={section.key}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {section.render()}
          </ScrollView>
        </View>
      </TVFocusGuideView>
    </TVFocusGuideView>
  );
}

const SectionName: FC<{
  icon: TideIconName;
  title: string;
  chosen: boolean;
  onFocus: () => void;
  onPress: () => void;
  refSetter?: (view: ViewInstance | null) => void;
}> = ({ icon, title, chosen, onFocus, onPress, refSetter }) => {
  const { focused, handleFocus, handleBlur } = useTVFocusAnimation({ onFocus });
  const color = focused ? "bg" : chosen ? "text" : "text2";
  return (
    <Pressable
      ref={refSetter}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      accessibilityRole='button'
      accessibilityState={{ selected: chosen }}
      accessibilityLabel={title}
      style={[styles.name, chosen && styles.chosen, focused && styles.focused]}
    >
      <TideIcon name={icon} size={scaleSize(36)} color={tide[color]} />
      <TVText variant='label' color={color} numberOfLines={1}>
        {title}
      </TVText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  panes: { flex: 1, flexDirection: "row", gap: scaleSize(64) },
  list: {
    width: scaleSize(480),
    paddingTop: scaleSize(48),
    gap: scaleSize(8),
  },
  title: { marginBottom: scaleSize(24), marginLeft: scaleSize(28) },
  name: {
    minHeight: scaleSize(84),
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(20),
    paddingHorizontal: scaleSize(28),
    borderRadius: scaleSize(18),
  },
  chosen: { backgroundColor: withAlpha(tide.text, 0.1) },
  focused: { backgroundColor: tide.text },
  page: { flex: 1, maxWidth: scaleSize(1200) },
  content: { paddingTop: scaleSize(16), paddingBottom: scaleSize(120) },
});
