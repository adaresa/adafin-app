import { useNavigation } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CardGrid } from "@/components/cards/CardGrid";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { useStudioItems } from "@/hooks/useStudioItems";

const COLUMNS = 3;

export const StudioPage: React.FC<{ studioId: string }> = ({ studioId }) => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { studio, items, isLoading, loadMore, pageFailed } =
    useStudioItems(studioId);

  useEffect(() => {
    navigation.setOptions({ title: studio?.Name ?? "" });
  }, [navigation, studio?.Name]);

  if (isLoading) {
    return (
      <View className='w-full h-full flex items-center justify-center'>
        <Loader />
      </View>
    );
  }

  return (
    <CardGrid
      items={items}
      columns={COLUMNS}
      enableActionSheet
      ListEmptyComponent={
        <View className='flex flex-col items-center justify-center h-full'>
          <Text className='font-bold text-xl text-neutral-500'>
            {t("search.no_results")}
          </Text>
        </View>
      }
      pageFailed={pageFailed}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      // The grid sizes its cards for the width between the side insets.
      contentContainerStyle={{
        paddingTop: 16,
        paddingBottom: 24,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    />
  );
};
