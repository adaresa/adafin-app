import { StyleSheet, TVFocusGuideView, View } from "react-native";
import { TVPill, type TVPillProps } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAP_TOP } from "@/constants/TVScroll";
import { scaleSize } from "@/utils/scaleSize";

export type TVLibraryToolbarAction = Pick<
  TVPillProps,
  "icon" | "label" | "look" | "disabled" | "onPress"
> & { key: string };

interface Props {
  title: string;
  tabs?: TVLibraryToolbarAction[];
  actions: TVLibraryToolbarAction[];
  /** Hidden, not unmounted: remounted, the first one's preferred focus would pull the focus off the tab just pressed. */
  actionsHidden?: boolean;
  summary?: string;
}

/** A library's name, its tabs and what can be done with it. */
export const TVLibraryToolbar: React.FC<Props> = ({
  title,
  tabs,
  actions,
  actionsHidden = false,
  summary,
}) => {
  // A button that waits for the grid cannot take the focus the page opens with.
  const first = actions.find((action) => !action.disabled)?.key;
  return (
    <View {...TV_SNAP_TOP} style={styles.head}>
      {/* As wide as the page: tvOS only moves the focus straight ahead, and the
          posters under it are narrower than this row. */}
      <TVFocusGuideView autoFocus style={styles.row}>
        <TVText variant='title' numberOfLines={1} style={styles.title}>
          {title}
        </TVText>
        {tabs ? (
          <View style={styles.pills}>
            {tabs.map(({ key, ...tab }) => (
              <TVPill key={key} {...tab} />
            ))}
          </View>
        ) : null}
        <View style={styles.space} />
        <View style={[styles.pills, actionsHidden && styles.hidden]}>
          {actions.map(({ key, ...action }) => (
            <TVPill key={key} {...action} hasTVPreferredFocus={key === first} />
          ))}
        </View>
      </TVFocusGuideView>
      {summary && !actionsHidden ? (
        <TVText variant='caption' color='text2' numberOfLines={1}>
          {summary}
        </TVText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  head: { gap: scaleSize(20) },
  row: { flexDirection: "row", alignItems: "center", gap: scaleSize(32) },
  title: { flexShrink: 1 },
  pills: { flexDirection: "row", gap: scaleSize(16) },
  space: { flex: 1 },
  hidden: { display: "none" },
});
