import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { TVTabButton } from "@/components/tv/TVTabButton";
import {
  LIBRARY_TAB_LABEL_KEYS,
  type LibraryTab,
} from "@/features/watch/library/libraryTabs";

interface Props {
  tabs: LibraryTab[];
  activeTab: LibraryTab;
  onSelect: (tab: LibraryTab) => void;
}

// Selected on press, not focus, so walking the row does not reload the grid. No initial
// focus: the row mounts once its counts answer, and would pull the focus away.
export const TVLibraryTabs: React.FC<Props> = ({
  tabs,
  activeTab,
  onSelect,
}) => {
  const { t } = useTranslation();

  return (
    <View
      style={{
        flexDirection: "row",
        gap: 8,
      }}
    >
      {tabs.map((tab) => (
        <TVTabButton
          key={tab}
          label={t(LIBRARY_TAB_LABEL_KEYS[tab])}
          active={tab === activeTab}
          onSelect={() => onSelect(tab)}
        />
      ))}
    </View>
  );
};
