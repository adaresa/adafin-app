import { useSegments } from "expo-router";
import { StyleSheet, View } from "react-native";
import { CardImage } from "@/design/components/CardImage";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { aspect } from "@/design/space";
import { seerrTabGroup } from "@/features/seerr/navigation";
import { useSeerr } from "@/features/seerr/useSeerr";
import useRouter from "@/hooks/useAppRouter";
import { SEERR_POSTER_SIZE } from "@/utils/media/fromSeerr";

const WIDTH = 104;

/** Someone in a Seerr title's cast; opens their page. */
export default function PersonPoster({
  id,
  posterPath,
  name,
  subName,
}: {
  id: string;
  posterPath?: string | null;
  name: string;
  subName?: string;
}) {
  const { seerrApi } = useSeerr();
  const router = useRouter();
  const segments = useSegments();
  const from = seerrTabGroup(segments as string[]);
  if (!from) return null;

  return (
    <PressableScale
      onPress={() => router.push(`/(auth)/(tabs)/${from}/seerr/person/${id}`)}
      accessibilityRole='button'
      accessibilityLabel={[name, subName].filter(Boolean).join(", ")}
      style={styles.card}
    >
      <CardImage
        image={{
          uri: posterPath
            ? seerrApi?.imageProxy(posterPath, SEERR_POSTER_SIZE)
            : undefined,
          aspect: aspect.poster,
          fit: "fill",
        }}
        placeholder={name}
      />
      <View style={styles.text}>
        <TideText variant='cardTitle' numberOfLines={2}>
          {name}
        </TideText>
        {subName ? (
          <TideText variant='caption' color='text2' numberOfLines={2}>
            {subName}
          </TideText>
        ) : null}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { width: WIDTH },
  text: { marginTop: 8, gap: 2 },
});
