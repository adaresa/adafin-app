import { useLocalSearchParams } from "expo-router";
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { LibraryPage } from "@/features/watch/LibraryPage";
import { describeValueShape, isJellyfinId } from "@/utils/jellyfin/itemId";
import { writeToLog } from "@/utils/log";

/** What the route shows for a link that does not name a library. */
const LibraryNotFound = () => {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();
  return (
    <View className='w-full h-full flex items-center justify-center px-8'>
      {Platform.isTV ? (
        <Text style={{ fontSize: typography.body, color: "#737373" }}>
          {t("not_found.title")}
        </Text>
      ) : (
        <Text className='font-bold text-xl text-neutral-500 text-center'>
          {t("not_found.title")}
        </Text>
      )}
    </View>
  );
};

/**
 * The route answers any one-word link, so its id is checked before anything is
 * asked of the server: the music notification's link on Android can reach it
 * as the library "notification.click". Covered by
 * features/watch/libraryPage.test.tsx.
 */
const Page = () => {
  const { libraryId } = useLocalSearchParams<{
    libraryId?: string | string[];
  }>();
  const isLibraryId = isJellyfinId(libraryId);
  // The link is the user's or another app's, so the log gets its shape only.
  const refusedShape = isLibraryId ? null : describeValueShape(libraryId);

  useEffect(() => {
    if (!refusedShape) return;
    writeToLog(
      "WARN",
      `Did not open a library: its libraryId (${refusedShape}) is not a Jellyfin id`,
    );
  }, [refusedShape]);

  if (!isLibraryId) return <LibraryNotFound />;
  return <LibraryPage />;
};

export default React.memo(Page);
