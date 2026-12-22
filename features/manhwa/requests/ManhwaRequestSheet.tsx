import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { SHEET_MAX_HEIGHT_RATIO } from "@/constants/Values";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { CardImage } from "@/design/components/CardImage";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { aspect, elevation, radii, sizes } from "@/design/space";
import { searchManhwaSeriesHref } from "@/features/search/routes";
import {
  STATUS_PILL_HEIGHT as EYEBROW_HEIGHT,
  StatusPill,
} from "@/features/search/StatusPill";
import useRouter from "@/hooks/useAppRouter";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import type { RequestableTitle } from "./api";
import {
  useCover,
  useManhwaCatalog,
  useManhwaDetails,
  useManhwaRequests,
  useSendManhwaRequest,
  useStanding,
} from "./queries";
import {
  PILL_TONE,
  type RequestProblem,
  requestProblem,
  seriesStatusKey,
} from "./state";

const SHEET_COVER_WIDTH = 132;
const CLOSE_SIZE = 30;
const DESCRIPTION_LINES = 6;

export type ManhwaRequestTarget = Pick<RequestableTitle, "id" | "title"> &
  Partial<RequestableTitle>;

// Its own sheet, as Seerr's request sheet: the global modal, closed from
// inside, leaves gorhom unable to present it again.
export const useManhwaRequestSheet = () => {
  const [target, setTarget] = useState<ManhwaRequestTarget>();
  const open = useCallback((next: ManhwaRequestTarget) => setTarget(next), []);
  const sheet = (
    <ManhwaRequestSheetModal
      target={target}
      onClosed={() => setTarget(undefined)}
    />
  );
  return { open, sheet };
};

function ManhwaRequestSheetModal({
  target,
  onClosed,
}: {
  target: ManhwaRequestTarget | undefined;
  onClosed: () => void;
}) {
  const ref = useRef<BottomSheetModal>(null);
  const router = useRouter();
  const { height } = useWindowDimensions();
  const onDismiss = useSheetOpenState(ref, Boolean(target));
  const last = useRef<ManhwaRequestTarget | undefined>(target);
  if (target) last.current = target;
  const shown = target ?? last.current;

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
      // VoiceOver reads the sheet as one element otherwise, its rows out of reach.
      accessible={false}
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
        <ManhwaRequestSheet
          key={shown.id}
          target={shown}
          onClose={onClosed}
          onOpenSeries={(seriesId) => {
            onClosed();
            router.push(searchManhwaSeriesHref(seriesId));
          }}
        />
      ) : null}
    </BottomSheetModal>
  );
}

export function ManhwaRequestSheet({
  target,
  onClose,
  onOpenSeries,
}: {
  target: ManhwaRequestTarget;
  onClose: () => void;
  onOpenSeries: (seriesId: string) => void;
}) {
  const { t } = useTranslation();
  const successHaptic = useTideHaptic("done");
  const { on } = useManhwaRequests();
  const details = useManhwaDetails(target.id);
  const send = useSendManhwaRequest();
  const standingOf = useStanding();
  const catalog = useManhwaCatalog();
  const cover = useCover()(target.id);
  const [problem, setProblem] = useState<RequestProblem>();

  const title: ManhwaRequestTarget = { ...target, ...details.data?.item };
  const standing = standingOf({
    id: title.id,
    title: title.title,
    tracked: title.tracked ?? false,
  });
  // Until the catalog is read again after the request, it still says none or
  // failed: show it as sent, so a second tap can't send it twice.
  const sent = send.isSuccess && catalog.dataUpdatedAt <= send.submittedAt;
  const state =
    sent && (standing.state === "none" || standing.state === "failed")
      ? "requested"
      : standing.state;

  const statusKey = title.status ? seriesStatusKey(title.status) : undefined;
  const meta = [
    title.author,
    statusKey ? t(`adafin.manhwa_requests.series_status.${statusKey}`) : "",
    title.chapters
      ? t("adafin.search.chapter_count", { count: title.chapters })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const genres = (title.genres ?? []).slice(0, 4).join(", ");
  // Title and cover come with the search result; the description may follow,
  // while details are asked for: not once the session is gone.
  const describing =
    on &&
    !title.description &&
    !details.isError &&
    !details.stalled &&
    (details.isLoading || details.data?.loading === true);

  const request = () => {
    setProblem(undefined);
    send.mutate(target.id, {
      onSuccess: () => successHaptic(),
      onError: (error) => setProblem(requestProblem(error)),
    });
  };

  return (
    <SheetScrollView contentContainerStyle={styles.content}>
      <View style={styles.closeRow}>
        <PressableScale
          onPress={onClose}
          hitSlop={8}
          scale={PRESS_SCALE_SMALL}
          accessibilityRole='button'
          accessibilityLabel={t("adafin.design.close")}
          style={styles.close}
        >
          <TideIcon name='close' size={14} color={tide.text2} />
        </PressableScale>
      </View>

      <View style={styles.identity}>
        <View style={[styles.cover, elevation.overlap]}>
          <CardImage
            image={{ ...cover, aspect: aspect.poster, fit: "fill" }}
            placeholder={title.title}
          />
        </View>
        {/* Until the catalog is read, the state is not known: nothing to move from. */}
        {!catalog.data && !catalog.isError && !sent ? (
          <View style={styles.eyebrowSlot} />
        ) : (
          <StateTransition
            stateKey={state === "none" ? "none" : "status"}
            resize
            popFrom={popFrom.label}
            // Read out only for the request just sent from here.
            announce={
              send.isSuccess && state !== "none"
                ? t(`adafin.manhwa_requests.status.${state}`)
                : undefined
            }
            style={styles.eyebrowSlot}
          >
            {state === "none" ? (
              <View style={styles.eyebrow}>
                <TideIcon
                  name='manhwa'
                  size={sizes.inlineIcon}
                  color={tide.text3}
                />
                <TideText variant='eyebrow' color='text3'>
                  {t("adafin.search.not_in_library")}
                </TideText>
              </View>
            ) : (
              <StatusPill
                state={PILL_TONE[state]}
                label={t(`adafin.manhwa_requests.status.${state}`)}
                align='center'
                announce={send.isSuccess}
              />
            )}
          </StateTransition>
        )}
        <TideText
          variant='detailTitle'
          style={styles.title}
          accessibilityRole='header'
        >
          {title.title}
        </TideText>
        {meta ? (
          <TideText variant='secondary' color='text2' style={styles.center}>
            {meta}
          </TideText>
        ) : null}
        {genres ? (
          <TideText variant='caption' color='text3' style={styles.center}>
            {genres}
          </TideText>
        ) : null}
        {title.description ? (
          <TideText
            variant='bodySmall'
            color='textBody'
            numberOfLines={DESCRIPTION_LINES}
            style={styles.description}
          >
            {title.description}
          </TideText>
        ) : describing ? (
          <TideText
            variant='bodySmall'
            color='text3'
            style={styles.description}
          >
            {t("adafin.manhwa_requests.loading_description")}
          </TideText>
        ) : null}
      </View>

      <View style={styles.actions}>
        {state === "inLibrary" && standing.seriesId ? (
          <Button
            variant='primary'
            icon='manhwa'
            label={t("adafin.manhwa_requests.open_series")}
            onPress={() => onOpenSeries(standing.seriesId!)}
          />
        ) : state === "none" || state === "failed" ? (
          <Button
            variant='primary'
            icon='add'
            label={
              send.isPending
                ? t("adafin.search.requesting")
                : state === "failed"
                  ? t("adafin.manhwa_requests.request_again")
                  : t("adafin.search.request")
            }
            disabled={send.isPending}
            onPress={request}
            accessibilityLabel={t("adafin.search.request_title", {
              title: title.title,
            })}
          />
        ) : null}
        <TideText
          variant='caption'
          color={problem ? "danger" : "text2"}
          style={styles.center}
        >
          {problem
            ? t(`adafin.manhwa_requests.problem.${problem}`)
            : t(`adafin.manhwa_requests.status_line.${state}`)}
        </TideText>
      </View>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0 },
  closeRow: { alignItems: "flex-end" },
  close: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    backgroundColor: tide.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  identity: { alignItems: "center", paddingHorizontal: 8, gap: 4 },
  cover: { width: SHEET_COVER_WIDTH, borderRadius: radii.image },
  // As tall as the pill, so neither state nor the wait for one moves the title.
  eyebrowSlot: {
    marginTop: 20,
    minHeight: EYEBROW_HEIGHT,
    justifyContent: "center",
    borderRadius: radii.capsule,
  },
  eyebrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  title: { marginTop: 5, textAlign: "center" },
  center: { textAlign: "center" },
  description: { marginTop: 10, textAlign: "center" },
  actions: { marginTop: 28, gap: 12 },
});
