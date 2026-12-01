import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { useManhwaChapters, useManhwaLibrary } from "./queries";
import { StateView } from "./StateView";

/**
 * Where a chapter opens until the reader lands (milestone M3). It names the
 * chapter and the page the reader would open at, so the routing and the
 * resume target can be checked on a device now.
 */
export const ChapterPlaceholderScreen: React.FC = () => {
  const { t } = useTranslation();
  const { bookId, seriesId, page } = useLocalSearchParams<{
    bookId: string;
    seriesId?: string;
    page?: string;
  }>();
  const series = useManhwaLibrary().data?.find(
    (entry) => entry.id === seriesId,
  );
  const chapter = useManhwaChapters(seriesId).data?.find(
    (entry) => entry.id === bookId,
  );
  const number = chapter?.number ?? series?.resume?.number;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <StateView
        icon='book-outline'
        title={
          number
            ? t("adafin.manhwa.chapter_number", { number })
            : t("adafin.manhwa.chapter")
        }
        message={[
          series?.title,
          page ? t("adafin.manhwa.opens_at_page", { page }) : undefined,
          t("adafin.manhwa.reader_coming"),
        ]
          .filter(Boolean)
          .join("\n")}
      />
    </ScrollView>
  );
};
