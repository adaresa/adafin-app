import { usePathname } from "expo-router";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import "@/web/theme";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { WebLink } from "@/features/shell/WebLink";
import useRouter from "@/hooks/useAppRouter";
import { SETTINGS_SECTIONS, sectionOf } from "./pages";
import css from "./SettingsFrame.module.css";

/** The sections beside the page, or above it in a narrow window. */
export function SettingsFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const path = usePathname();
  const current = sectionOf(path);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In a narrow window the sections are a row that can end off the edge.
    scroller.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    scroller.current?.scrollTo(0, 0);
  }, [path]);

  return (
    <div ref={scroller} className={css.scroller}>
      <div className={css.frame}>
        <nav className={css.nav} aria-label={t("home.settings.settings_title")}>
          <h2 className={css.heading}>{t("home.settings.settings_title")}</h2>
          {SETTINGS_SECTIONS.map(({ href, title, icon }) => {
            const active = href === current?.href;
            return (
              <WebLink
                key={href}
                href={href}
                classes={css.section}
                aria-current={active ? "page" : undefined}
                onPress={() => {
                  // Not push: it waits for the focus to come back to this
                  // layout's screen, which never loses it.
                  if (href !== path) router.navigate(href);
                }}
              >
                <TideIcon
                  name={icon}
                  size={18}
                  color={active ? tide.accentText : tide.text2}
                />
                {t(title)}
              </WebLink>
            );
          })}
        </nav>
        <main className={css.page}>{children}</main>
      </div>
    </div>
  );
}
