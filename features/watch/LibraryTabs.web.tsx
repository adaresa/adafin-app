import { useTranslation } from "react-i18next";
import css from "./LibraryTabs.module.css";
import { LIBRARY_TAB_LABEL_KEYS, type LibraryTab } from "./library/libraryTabs";

/** A library's parts, named as the bar across the top names the app's. */
export function LibraryTabs({
  tabs,
  activeTab,
  onSelect,
}: {
  tabs: LibraryTab[];
  activeTab: LibraryTab;
  onSelect: (tab: LibraryTab) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={css.tabs}>
      {tabs.map((tab) => (
        <button
          key={tab}
          type='button'
          className={css.tab}
          aria-pressed={tab === activeTab}
          onClick={() => onSelect(tab)}
        >
          {t(LIBRARY_TAB_LABEL_KEYS[tab])}
        </button>
      ))}
    </div>
  );
}
