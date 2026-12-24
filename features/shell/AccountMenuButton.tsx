import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Menu } from "@/components/menu/web/Menu";
import { useManhwaRequests } from "@/features/manhwa/requests/queries";
import { SEARCH_REQUESTS_HREF } from "@/features/search/routes";
import { useSeerr } from "@/features/seerr/useSeerr";
import useRouter from "@/hooks/useAppRouter";
import { userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { showsWatchlists } from "@/utils/tvTabs";
import { AccountAvatar } from "./AccountButton";
import css from "./AccountMenuButton.module.css";
import {
  SETTINGS_HREF,
  WATCH_FAVORITES_HREF,
  WATCH_WATCHLISTS_HREF,
} from "./routes";
import { useConfirmLogOut } from "./useConfirmLogOut";

/** The top bar's picture, and what the phone's account sheet holds as a menu under it. */
export function AccountMenuButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  const { seerrApi } = useSeerr();
  const manhwaRequests = useManhwaRequests().offered;
  const confirmLogOut = useConfirmLogOut();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  const page = (href: Parameters<typeof router.navigate>[0]) => () =>
    router.navigate(href, { withAnchor: true });

  return (
    <>
      <button
        type='button'
        className={css.button}
        aria-label={t("adafin.shell.account")}
        aria-haspopup='menu'
        aria-expanded={anchor !== null}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        <AccountAvatar size={32} />
      </button>
      <Menu
        anchor={anchor}
        title={user?.Name ?? undefined}
        onClose={() => setAnchor(null)}
        groups={[
          [
            {
              key: "favorites",
              icon: "favorite",
              label: t("tabs.favorites"),
              onSelect: page(WATCH_FAVORITES_HREF),
            },
            ...(showsWatchlists(settings)
              ? [
                  {
                    key: "watchlists",
                    icon: "watchlist" as const,
                    label: t("watchlists.title"),
                    onSelect: page(WATCH_WATCHLISTS_HREF),
                  },
                ]
              : []),
            ...(seerrApi || manhwaRequests
              ? [
                  {
                    key: "requests",
                    icon: "requests" as const,
                    label: t("adafin.search.your_requests"),
                    onSelect: page(SEARCH_REQUESTS_HREF),
                  },
                ]
              : []),
          ],
          [
            {
              key: "settings",
              icon: "settings",
              label: t("tabs.settings"),
              onSelect: () => router.navigate(SETTINGS_HREF),
            },
            {
              key: "logout",
              icon: "signOut",
              label: t("home.settings.log_out_button"),
              onSelect: confirmLogOut,
            },
          ],
        ]}
      />
    </>
  );
}
