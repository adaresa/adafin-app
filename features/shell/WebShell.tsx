import { useRouter, useSegments } from "expo-router";
import { type ReactNode, type UIEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/web/theme";
import { tide } from "@/design/colors";
import { AdafinMark } from "@/design/components/AdafinMark";
import { TideIcon } from "@/design/components/TideIcon";
import { AccountAvatar } from "./AccountButton";
import { ACCOUNT_HREF, WATCH_HREF } from "./routes";
import css from "./WebShell.module.css";

const HOME_HREF = "/(auth)/(tabs)/(home)" as const;
const READ_HREF = "/(auth)/(tabs)/(manhwa)" as const;
const SEARCH_HREF = "/(auth)/(tabs)/(search)" as const;

/** The browser's frame: one bar across the top, clear over artwork and solid once the page scrolls. */
export function WebShell({
  read,
  children,
}: {
  read: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const segments: string[] = useSegments();
  const [solid, setSolid] = useState(false);
  const onScroll = (event: UIEvent<HTMLElement>) => {
    const { scrollTop, scrollHeight, clientHeight } =
      event.target as HTMLElement;
    // A row scrolling sideways says nothing about the page.
    if (scrollHeight > clientHeight + 40) setSolid(scrollTop > 24);
  };
  const tabs = [
    { group: "(home)", href: HOME_HREF, label: t("tabs.home") },
    { group: "(libraries)", href: WATCH_HREF, label: t("adafin.shell.watch") },
    ...(read
      ? [{ group: "(manhwa)", href: READ_HREF, label: t("adafin.shell.read") }]
      : []),
  ];

  return (
    <div className={css.shell} onScrollCapture={onScroll}>
      <nav className={`${css.nav} ${solid ? css.solid : ""}`}>
        <button
          type='button'
          className={css.brand}
          onClick={() => router.navigate(HOME_HREF)}
        >
          <AdafinMark size={28} />
          Adafin
        </button>
        <div className={css.tabs}>
          {tabs.map(({ group, href, label }) => {
            const current = segments.includes(group);
            return (
              <button
                key={group}
                type='button'
                aria-current={current ? "page" : undefined}
                className={`${css.tab} ${current ? css.current : ""}`}
                onClick={() => router.navigate(href)}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className={css.end}>
          <button
            type='button'
            className={css.icon}
            aria-label={t("tabs.search")}
            onClick={() => router.navigate(SEARCH_HREF)}
          >
            <TideIcon name='search' size={22} color={tide.text} />
          </button>
          <button
            type='button'
            className={css.icon}
            aria-label={t("adafin.shell.account")}
            onClick={() => router.push(ACCOUNT_HREF)}
          >
            <AccountAvatar size={32} />
          </button>
        </div>
      </nav>
      {children}
    </div>
  );
}
