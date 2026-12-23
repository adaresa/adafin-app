import type React from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { TVMessage } from "@/components/tv/TVMessage";
import { TVGrid, TVPage, useTVGridCards } from "@/components/tv/TVPage";
import { TVSeerrPosterCard } from "@/components/tv/TVSeerrPosterCard";
import { tide } from "@/design/colors";
import {
  type SeerrTitlesSource,
  useSeerrDiscoverTitles,
} from "@/features/seerr/useSeerrDiscoverTitles";
import useRouter from "@/hooks/useAppRouter";

export const TVSeerrTitlesPage: React.FC<{
  source: SeerrTitlesSource;
  heading: React.ReactNode;
}> = ({ source, heading }) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { columns, width } = useTVGridCards();
  const { titles, loadMore, isLoading, failed, refetch } =
    useSeerrDiscoverTitles(source);

  if (failed && titles.length === 0)
    return (
      <TVMessage
        title={t("adafin.search.titles_failed")}
        message={t("adafin.detail.load_failed_message")}
        action={{
          label: t("home.retry"),
          icon: "restart",
          onPress: () => void refetch(),
        }}
      />
    );

  return (
    <TVPage onEndReached={loadMore}>
      {heading}
      {isLoading ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : (
        <TVGrid columns={columns}>
          {titles.map((item, index) => (
            <TVSeerrPosterCard
              width={width}
              key={item.id}
              item={item}
              hasTVPreferredFocus={index === 0}
              onPress={() =>
                router.push({
                  pathname: "/(auth)/(tabs)/(search)/seerr/page",
                  params: { id: String(item.id), mediaType: item.mediaType },
                })
              }
            />
          ))}
        </TVGrid>
      )}
    </TVPage>
  );
};
