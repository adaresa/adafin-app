import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TideIcon } from "@/design/components/TideIcon";
import { apiAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import css from "./PlayerScreens.module.css";

/** The title's picture, dimmed, until the first frame: never a black page. */
export function Backdrop({ item }: { item: BaseItemDto | null }) {
  const api = useAtomValue(apiAtom);
  const url = item
    ? getItemImageUrl(api, item, "backdrop", { width: 1920 })
    : null;
  return url ? (
    <div
      className={css.backdrop}
      style={{ backgroundImage: `url("${url}")` }}
      aria-hidden
    />
  ) : null;
}

export interface ScreenButton {
  label: string;
  onPress: () => void;
}

/** A question or a trouble in the place of the picture, with what can be done about it. */
export function PlayerNotice({
  title,
  message,
  icon,
  main,
  other,
}: {
  title: string;
  message?: string;
  icon?: ReactNode;
  main: ScreenButton;
  other: ScreenButton;
}) {
  return (
    <div className={css.notice} role='alertdialog' aria-label={title}>
      {icon}
      <h2>{title}</h2>
      {message ? <p>{message}</p> : null}
      <div>
        {/* biome-ignore lint/a11y/noAutofocus: the one thing left to do on the page */}
        <button type='button' autoFocus onClick={main.onPress}>
          {main.label}
        </button>
        <button type='button' className={css.quiet} onClick={other.onPress}>
          {other.label}
        </button>
      </div>
    </div>
  );
}

export function PlayerTrouble({
  offline,
  message,
  onRetry,
  onClose,
}: {
  /** The server is away; the player goes on by itself once it is back. */
  offline: boolean;
  message?: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <PlayerNotice
      icon={<TideIcon name={offline ? "offline" : "warning"} size={34} />}
      title={t(offline ? "player.connection_lost_title" : "player.error_title")}
      message={
        message ??
        t(offline ? "player.connection_lost_message" : "player.error_message")
      }
      main={{ label: t("player.try_again"), onPress: onRetry }}
      other={{ label: t("player.go_back"), onPress: onClose }}
    />
  );
}

/** Shown only when the wait is long enough to notice. */
export function Spinner() {
  const { t } = useTranslation();
  return (
    <div
      className={css.spinner}
      role='status'
      aria-label={t("player.loading")}
    />
  );
}
