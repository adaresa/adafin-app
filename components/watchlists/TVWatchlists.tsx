import { useAtomValue } from "jotai";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { TVBelowTabBar } from "@/components/tv/TVBelowTabBar";
import { TVMessage } from "@/components/tv/TVMessage";
import {
  TV_NAMED_CARD_COLUMNS,
  TVNamedCard,
  useTVNamedCardWidth,
} from "@/components/tv/TVNamedCard";
import { TVGrid, TVPage } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { aspect } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { useWatchlistsQuery } from "@/hooks/useWatchlists";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import type { StreamystatsWatchlist } from "@/utils/streamystats/types";

/** The TV's Watchlists tab: one's own first, then everyone's. */
export function TVWatchlists() {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const width = useTVNamedCardWidth();
  const { data, isFetching, errorUpdateCount, refetch } = useWatchlistsQuery();

  // Pending again during a retry: the failure stays, with the focus on its button.
  if (!data && errorUpdateCount > 0) {
    return (
      <TVMessage
        title={t("watchlists.load_failed_title")}
        message={t("watchlists.load_failed_description")}
        action={{
          label: t("home.retry"),
          busy: isFetching,
          onPress: () => void refetch(),
        }}
      />
    );
  }

  const isMine = ({ userId: owner }: StreamystatsWatchlist) => owner === userId;
  const groups = [
    {
      title: t("watchlists.my_watchlists"),
      lists: data?.filter(isMine) ?? [],
    },
    {
      title: t("watchlists.public_watchlists"),
      lists: data?.filter((list) => !isMine(list)) ?? [],
    },
  ].filter(({ lists }) => lists.length > 0);

  return (
    <TVBelowTabBar>
      <TVPage underTabBar>
        {!data ? (
          <ActivityIndicator
            testID='watchlists-loading'
            size='large'
            color={tide.text2}
          />
        ) : groups.length === 0 ? (
          <TVPageNote
            title={t("watchlists.empty_title")}
            message={t("watchlists.empty_description")}
          />
        ) : (
          groups.map(({ title, lists }, group) => (
            <Fragment key={title}>
              <TVText variant='heading'>{title}</TVText>
              <TVGrid columns={TV_NAMED_CARD_COLUMNS} underRows={group > 0}>
                {lists.map((list) => (
                  <TVNamedCard
                    key={list.id}
                    name={list.name}
                    detail={t("watchlists.item_count", {
                      count: list.itemCount ?? 0,
                    })}
                    uri={
                      list.previewItems?.[0] &&
                      getItemImageUrl(
                        api,
                        { Id: list.previewItems[0].id },
                        "backdrop",
                        { width, height: Math.round(width / aspect.landscape) },
                      )
                    }
                    width={width}
                    onPress={() => router.push(`/watchlists/${list.id}`)}
                  />
                ))}
              </TVGrid>
            </Fragment>
          ))
        )}
      </TVPage>
    </TVBelowTabBar>
  );
}
