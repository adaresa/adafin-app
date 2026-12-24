import { usePathname } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { usePageTitle } from "@/features/shell/usePageTitle";
import useRouter from "@/hooks/useAppRouter";
import css from "./SettingsPage.module.css";
import { parentOf } from "./web/pages";

interface SettingsPageProps {
  title: string;
  /** What the page is for, when the title alone does not say it. */
  hint?: string;
  children: ReactNode;
}

/** A page of settings inside `SettingsFrame`, which scrolls it; under a section, with a way back up. */
export function SettingsPage({ title, hint, children }: SettingsPageProps) {
  const { t } = useTranslation();
  const router = useRouter();
  usePageTitle(title);
  const parent = parentOf(usePathname());
  return (
    <>
      <header className={css.header}>
        {parent ? (
          <button
            type='button'
            className={css.back}
            aria-label={t("common.back")}
            // The page above, also for a page a link opened.
            onClick={() => router.navigate(parent as "/settings")}
          >
            <TideIcon name='chevronLeft' size={18} color={tide.text2} />
          </button>
        ) : null}
        <h1>{title}</h1>
      </header>
      {hint ? <p className={css.hint}>{hint}</p> : null}
      <div className={css.groups}>{children}</div>
    </>
  );
}
