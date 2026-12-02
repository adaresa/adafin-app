import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { type Href, useSegments } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform, useWindowDimensions } from "react-native";
import { tide } from "@/adafin/design/colors";
import { SHEET_MAX_HEIGHT_RATIO } from "@/constants/Values";
import useRouter from "@/hooks/useAppRouter";
import { useSeerr } from "@/hooks/useSeerr";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import { seerrTabGroup } from "@/utils/seerr/navigation";
import { MediaType } from "@/utils/seerr/types";
import { RequestSheet, type RequestTarget } from "./RequestSheet";

/** TMDB's poster size upstream's Seerr page is handed. */
const DETAIL_POSTER_SIZE = "w600_and_h900_bestv2";

/** Where a title the library holds opens: the M11 detail page. */
export const libraryHref = (jellyfinId: string, mediaType: MediaType): Href =>
  mediaType === MediaType.TV
    ? { pathname: "/series/[id]", params: { id: jellyfinId } }
    : { pathname: "/items/page", params: { id: jellyfinId } };

/**
 * The request sheet of a screen: `open(target)` shows it, and `sheet` is the
 * element the screen renders once. A sheet of its own rather than upstream's
 * global one: that one dismisses a sheet that is already down when it is
 * closed from inside, which leaves gorhom unable to present it again
 * (learned fact `bottom-sheet-dismiss-before-present`); `useSheetOpenState`
 * only dismisses a sheet it presented. Its ways out push in the tab it
 * was opened in (Search's, a show's page in Home or Watch), or in Search's
 * from a tab without the Seerr pages: the title's page in the library, or
 * upstream's full Seerr page.
 */
export const useRequestSheet = () => {
  const [target, setTarget] = useState<RequestTarget>();
  const open = useCallback((next: RequestTarget) => setTarget(next), []);
  const sheet = (
    <RequestSheetModal target={target} onClosed={() => setTarget(undefined)} />
  );
  return { open, sheet };
};

function RequestSheetModal({
  target,
  onClosed,
}: {
  target: RequestTarget | undefined;
  onClosed: () => void;
}) {
  const ref = useRef<BottomSheetModal>(null);
  const router = useRouter();
  const { seerrApi } = useSeerr();
  const { height } = useWindowDimensions();
  const segments = useSegments();
  const tabGroup = seerrTabGroup(segments as string[]) ?? "(search)";
  const onDismiss = useSheetOpenState(ref, Boolean(target));
  // The title stays drawn while the sheet slides away.
  const last = useRef<RequestTarget | undefined>(target);
  if (target) last.current = target;
  const shown = target ?? last.current;

  // Android's back closes the sheet before it leaves the page.
  useEffect(() => {
    if (Platform.OS !== "android" || !target) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        onClosed();
        return true;
      },
    );
    return () => subscription.remove();
  }, [target, onClosed]);

  const leave = (href: Href) => {
    onClosed();
    router.push(href);
  };

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={ref}
      enableDynamicSizing
      maxDynamicContentSize={height * SHEET_MAX_HEIGHT_RATIO}
      enablePanDownToClose
      onDismiss={() => {
        onDismiss();
        onClosed();
      }}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: tide.sheet }}
      handleIndicatorStyle={{ backgroundColor: tide.text3 }}
      stackBehavior='push'
    >
      {shown ? (
        <RequestSheet
          key={`${shown.mediaType}:${shown.id}`}
          target={shown}
          onClose={onClosed}
          onOpenInLibrary={(id, mediaType) => leave(libraryHref(id, mediaType))}
          onMoreDetails={(title, backdropPath) =>
            leave({
              pathname: `/(auth)/(tabs)/${tabGroup}/seerr/page`,
              params: {
                mediaTitle: title.title,
                releaseYear: title.year ?? "",
                canRequest: "true",
                posterSrc: title.posterPath
                  ? (seerrApi?.imageProxy(
                      title.posterPath,
                      DETAIL_POSTER_SIZE,
                    ) ?? "")
                  : "",
                mediaType: title.mediaType,
                id: String(title.id),
                backdropPath: backdropPath ?? "",
                overview: title.overview ?? "",
              },
            })
          }
        />
      ) : null}
    </BottomSheetModal>
  );
}
