import type { ReactNode } from "react";
import { SectionHeader } from "@/design/components/SectionHeader";
import css from "./WebSection.module.css";

/** A part of Search in a browser: its heading, and what it holds. */
export function WebSection({
  title,
  count,
  caption,
  onSeeAll,
  children,
}: {
  title: string;
  count?: number;
  caption?: string;
  onSeeAll?: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <SectionHeader
        title={title}
        count={count ? String(count) : undefined}
        caption={caption}
        onSeeAll={onSeeAll}
      />
      {children}
    </section>
  );
}

/** More of a section that shows only its first rows. */
export function WebShowAll({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <button type='button' className={css.showAll} onClick={onPress}>
      {label}
    </button>
  );
}
