import type { NativeStackHeaderProps } from "expo-router";
import { barTitleOptions } from "@/components/common/BarTitle";
import css from "./stackHeader.module.css";
import { usePageTitle } from "./usePageTitle";

/**
 * A pushed page's heading in a browser: below the bar across the top, where a
 * phone has its own bar. Back is the browser's. A page that draws its own
 * title gets only the room for the bar.
 */
function StackHeader({ options }: NativeStackHeaderProps) {
  const { headerTitle, headerRight, title } = options;
  const heading =
    typeof headerTitle === "string"
      ? headerTitle
      : !headerTitle || headerTitle === barTitleOptions.headerTitle
        ? title
        : undefined;
  usePageTitle(heading ?? title);
  const actions = headerRight?.({ canGoBack: false });
  return (
    <header className={css.header}>
      {heading || actions ? (
        <div className={css.line}>
          {heading ? <h1>{heading}</h1> : null}
          <div className={css.actions}>{actions}</div>
        </div>
      ) : null}
    </header>
  );
}

export const stackHeaderOptions = {
  header: (props: NativeStackHeaderProps) => <StackHeader {...props} />,
};
