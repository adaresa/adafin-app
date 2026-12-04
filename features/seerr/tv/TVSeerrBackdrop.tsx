import { LinearGradient } from "expo-linear-gradient";
import { View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { BACKGROUND_IMAGE_TRANSITION } from "@/constants/Values";

/** The full-screen backdrop, darkened toward the bottom and the left. */
export function TVSeerrBackdrop({
  backdropUrl,
}: {
  backdropUrl: string | null | undefined;
}) {
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
      }}
    >
      {backdropUrl ? (
        <Image
          source={{ uri: backdropUrl }}
          style={{ width: "100%", height: "100%" }}
          contentFit='cover'
          cachePolicy='memory-disk'
          transition={BACKGROUND_IMAGE_TRANSITION}
        />
      ) : (
        <View style={{ flex: 1, backgroundColor: "#1a1a1a" }} />
      )}
      <LinearGradient
        colors={["transparent", "rgba(0,0,0,0.7)", "rgba(0,0,0,0.95)"]}
        locations={[0, 0.5, 1]}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "70%",
        }}
      />
      <LinearGradient
        colors={["rgba(0,0,0,0.8)", "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 0 }}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: "60%",
        }}
      />
    </View>
  );
}
