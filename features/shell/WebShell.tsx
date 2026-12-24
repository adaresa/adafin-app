import { type Href, usePathname, useRouter, useSegments } from "expo-router";
import {
  type ReactNode,
  type UIEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import "@/web/theme";
import { tide } from "@/design/colors";
import { AdafinMark } from "@/design/components/AdafinMark";
import { TideIcon } from "@/design/components/TideIcon";
import { AccountAvatar } from "./AccountButton";
import {
  ACCOUNT_HREF,
  HOME_HREF,
  READ_HREF,
  SEARCH_HREF,
  WATCH_HREF,
} from "./routes";
import { WebLink } from "./WebLink";
import css from "./WebShell.module.css";

const TAB_GROUPS = new Set(["(home)", "(libraries)", "(manhwa)", "(search)"]);

/** How far a page scrolls before the bar gets a background. */
const SOLID_FROM = 24;
/** Less than this to scroll is a rounding matter, not a page. */
const SCROLLS = 40;

const isPage = (el: Element) => el.scrollHeight > el.clientHeight + SCROLLS;

/** What scrolls in the middle of the window: the page in front, as each tab keeps its own mounted. */
const pageInFront = (shell: HTMLElement | null): Element | null => {
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  for (; el && shell?.contains(el); el = el.parentElement) {
    if (isPage(el) && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
      return el;
    }
  }
  return null;
};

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
  const pathname = usePathname();
  const shell = useRef<HTMLDivElement>(null);
  const [solid, setSolid] = useState(false);
  const onScroll = (event: UIEvent<HTMLElement>) => {
    const el = event.target as HTMLElement;
    // A row scrolling sideways says nothing about the page.
    if (isPage(el)) setSolid(el.scrollTop > SOLID_FROM);
  };
  // Another page may be scrolled or not, and sends no event to say so.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setSolid((pageInFront(shell.current)?.scrollTop ?? 0) > SOLID_FROM),
    );
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  // Opened from a link, a collection is in the first tab that has such pages, Home.
  const inFront = pathname.startsWith("/collections/")
    ? "(libraries)"
    : segments.find((segment) => TAB_GROUPS.has(segment));
  const tabs = [
    {
      group: "(home)",
      page: "/",
      href: HOME_HREF,
      label: t("tabs.home"),
    },
    {
      group: "(libraries)",
      page: "/watch",
      href: WATCH_HREF,
      label: t("adafin.shell.watch"),
    },
    ...(read
      ? [
          {
            group: "(manhwa)",
            page: "/read",
            href: READ_HREF,
            label: t("adafin.shell.read"),
          },
        ]
      : []),
  ];
  /** To a tab's first page, or to the top of it when it is in front already. */
  const go = (href: Href, page: string) => {
    if (pathname === page) {
      pageInFront(shell.current)?.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      router.navigate(href);
    }
  };

  return (
    <div ref={shell} className={css.shell} onScrollCapture={onScroll}>
      <nav className={`${css.nav} ${solid ? css.solid : ""}`}>
        <WebLink
          href={HOME_HREF}
          classes={css.brand}
          aria-label='Adafin'
          onPress={() => go(HOME_HREF, "/")}
        >
          <AdafinMark size={28} />
          <span className={css.word}>Adafin</span>
        </WebLink>
        <div className={css.tabs}>
          {tabs.map(({ group, page, href, label }) => {
            const current = group === inFront;
            return (
              <WebLink
                key={group}
                href={href}
                aria-current={current ? "page" : undefined}
                classes={`${css.tab} ${current ? css.current : ""}`}
                onPress={() => go(href, page)}
              >
                {label}
              </WebLink>
            );
          })}
        </div>
        <div className={css.end}>
          <WebLink
            href={SEARCH_HREF}
            classes={`${css.icon} ${inFront === "(search)" ? css.iconOn : ""}`}
            aria-label={t("tabs.search")}
            aria-current={inFront === "(search)" ? "page" : undefined}
            onPress={() => go(SEARCH_HREF, "/search")}
          >
            <TideIcon name='search' size={22} color={tide.text} />
          </WebLink>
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
