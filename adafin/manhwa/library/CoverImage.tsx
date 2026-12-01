import { Image as ExpoImage } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { manhwaLimiter } from "@/adafin/manhwa/session/state";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { useManhwaContext } from "./queries";
import { Neutral } from "./styles";

const styles = StyleSheet.create({
  placeholder: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  placeholderText: { color: Neutral.n400, textAlign: "center", fontSize: 12 },
});

interface Props {
  uri?: string;
  title: string;
  /** Width over height; covers are drawn 2:3 unless told otherwise. */
  aspectRatio?: number;
  rounded?: boolean;
}

/**
 * A series cover from the bridge (app-v1-spec §2.3). It needs the session
 * header, so the image loader is handed it directly. The first load of each
 * cover waits for a slot of the app's request budget (maxConcurrentRequests):
 * it is prefetched into the disk cache through the limiter, then drawn from
 * there. While loading, or when it fails, the title stands in, as on the web.
 */
export const CoverImage: React.FC<Props> = ({
  uri,
  title,
  aspectRatio = 2 / 3,
  rounded = true,
}) => {
  const { session, generation } = useManhwaContext();
  // A cover saved with downloaded chapters: on disk, no session needed.
  const local = Boolean(uri?.startsWith("file:"));
  // The generation changes with each new session, and with it the header.
  const headers = uri && !local ? session?.imageHeaders(uri) : undefined;
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [admitted, setAdmitted] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setAdmitted(local);
    if (!uri || !headers) return;
    let cancelled = false;
    // Prefetch is used for its place in the queue: a miss still lets the
    // image try on its own, so a cover never depends on the prefetch working.
    manhwaLimiter
      .run(() =>
        ExpoImage.prefetch(uri, { cachePolicy: "disk", headers }).catch(
          () => false,
        ),
      )
      .finally(() => {
        if (!cancelled) setAdmitted(true);
      });
    return () => {
      cancelled = true;
    };
    // headers is rebuilt every render; the generation stands for it.
  }, [uri, generation]);

  const radius = rounded ? 8 : 0;
  return (
    <View
      style={{
        width: "100%",
        aspectRatio,
        borderRadius: radius,
        overflow: "hidden",
        backgroundColor: Neutral.n800,
      }}
    >
      {!loaded || failed ? (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderText} numberOfLines={4}>
            {title}
          </Text>
        </View>
      ) : null}
      {uri && local && !failed ? (
        <ExpoImage
          source={{ uri }}
          contentFit='cover'
          style={StyleSheet.absoluteFill}
          accessibilityIgnoresInvertColors
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
      {uri && !local && headers && admitted && !failed ? (
        <Image
          source={{ uri, headers }}
          cachePolicy='disk'
          recyclingKey={uri}
          contentFit='cover'
          transition={150}
          style={StyleSheet.absoluteFill}
          accessibilityIgnoresInvertColors
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </View>
  );
};
