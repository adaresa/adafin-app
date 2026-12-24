import { useTranslation } from "react-i18next";
import { tide } from "../colors";
import type { SectionHeaderProps } from "./SectionHeader";
import css from "./SectionHeader.module.css";
import { TideIcon } from "./TideIcon";

/** A section's heading in a browser. Its "See all" is one target with the title, any other action a button of its own. */
export function SectionHeader({
  title,
  count,
  caption,
  onSeeAll,
  actionLabel,
  actionIcon = actionLabel ? "chevronDown" : "chevronRight",
  first,
}: SectionHeaderProps) {
  const { t } = useTranslation();
  const name = (
    <>
      {title}
      {count ? <span className={css.count}>{count}</span> : null}
    </>
  );
  const action = (
    <>
      {actionLabel ?? t("adafin.design.see_all")}
      {actionIcon ? (
        <TideIcon name={actionIcon} size={16} color={tide.accentText} />
      ) : null}
    </>
  );
  return (
    <div className={`${css.header} ${first ? css.first : ""}`}>
      <div className={css.titles}>
        <h2>
          {onSeeAll && !actionLabel ? (
            <button type='button' className={css.all} onClick={onSeeAll}>
              <span>{name}</span>
              <span className={css.see}>{action}</span>
            </button>
          ) : (
            name
          )}
        </h2>
        {caption ? <p className={css.caption}>{caption}</p> : null}
      </div>
      {onSeeAll && actionLabel ? (
        <button type='button' className={css.action} onClick={onSeeAll}>
          {action}
        </button>
      ) : null}
    </div>
  );
}
