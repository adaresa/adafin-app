import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { SEARCH_REQUESTS_HREF } from "@/features/search/routes";
import type { ComingUpTitle } from "@/features/search/useComingUp";
import { releaseLabel } from "@/features/seerr/release";
import { WebLink } from "@/features/shell/WebLink";
import css from "./ComingUpLine.module.css";

/** What the user asked for that comes out soon, in one line that is as long as its words. */
export function ComingUpLine({
  titles,
  onPress,
}: {
  titles: readonly ComingUpTitle[];
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [first] = titles;
  if (!first) return null;
  const more = titles.length - 1;
  return (
    <div className={css.place}>
      <WebLink
        href={SEARCH_REQUESTS_HREF}
        classes={css.line}
        title={t("adafin.coming_up.hint")}
        onPress={onPress}
      >
        <TideIcon name='calendar' size={17} color={tide.text2} />
        <span className={css.title}>{first.title}</span>
        <span className={css.when}>
          {releaseLabel(t, first.release, { locale: i18n?.language })}
        </span>
        {more > 0 ? (
          <span className={css.when}>
            {t("adafin.coming_up.more", { count: more })}
          </span>
        ) : null}
        <TideIcon name='chevronRight' size={16} color={tide.text3} />
      </WebLink>
    </div>
  );
}
