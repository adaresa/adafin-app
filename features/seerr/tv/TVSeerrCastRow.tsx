import { useTranslation } from "react-i18next";
import {
  ScrollView,
  TVFocusGuideView,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import { useScaledTVTypography } from "@/constants/TVTypography";
import type { SeerrApi } from "@/features/seerr/SeerrApi";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import { TVCastCard } from "./TVCastCard";

/**
 * A one-point-high, full-width guide sending the focus to `destination`. The
 * page's padding is cancelled so it spans the screen.
 */
export function TVSeerrGuideLine({
  destination,
}: {
  destination: ViewInstance;
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  return (
    <TVFocusGuideView
      destinations={[destination]}
      style={{
        height: 1,
        width: windowWidth,
        marginLeft: -(insets.left + 80),
      }}
    />
  );
}

type CastMember = NonNullable<
  NonNullable<(MovieDetails | TvDetails)["credits"]>["cast"]
>[number];

interface TVSeerrCastRowProps {
  cast: CastMember[];
  seerrApi: SeerrApi;
  firstSeasonCardRef: ViewInstance | null;
  firstCastCardRef: ViewInstance | null;
  playButtonRef: ViewInstance | null;
  setFirstCastCardRef: (ref: ViewInstance | null) => void;
  onCastPress: (personId: number) => void;
}

/** The cast cards, with the focus guides to and from the buttons. */
export function TVSeerrCastRow({
  cast,
  seerrApi,
  firstSeasonCardRef,
  firstCastCardRef,
  playButtonRef,
  setFirstCastCardRef,
  onCastPress,
}: TVSeerrCastRowProps) {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();

  return (
    <View style={{ marginTop: 24 }}>
      <Text
        style={{
          fontSize: typography.heading,
          fontWeight: "bold",
          color: "#FFFFFF",
          marginBottom: 16,
        }}
      >
        {t("seerr.cast")}
      </Text>

      {/* Downward: action buttons → first cast card. A series' seasons
          sit in between, and the focus walks through them on its own:
          a guide here would hold it on the cast going back up. */}
      {!firstSeasonCardRef && firstCastCardRef && (
        <TVSeerrGuideLine destination={firstCastCardRef} />
      )}
      {/* Upward: cast → action buttons. A series' seasons sit in
          between, so there the focus goes up to them on its own. */}
      {!firstSeasonCardRef && playButtonRef && (
        <TVSeerrGuideLine destination={playButtonRef} />
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ overflow: "visible" }}
        contentContainerStyle={{
          paddingVertical: 16,
          gap: 28,
        }}
      >
        {cast.map((person, index) => (
          <TVCastCard
            key={person.id}
            person={person}
            imageProxy={(path, size) =>
              seerrApi.imageProxy(path, size || "w185")
            }
            onPress={() => onCastPress(person.id)}
            refSetter={index === 0 ? setFirstCastCardRef : undefined}
          />
        ))}
      </ScrollView>
    </View>
  );
}
