import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { SheetModal } from "@/components/common/SheetModal";
import { SHEET_MAX_HEIGHT_RATIO } from "@/constants/Values";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { aspect } from "@/design/space";
import { RequestSheetHeader } from "@/features/search/RequestSheetHeader";
import { RequestStatusCard } from "@/features/search/RequestStatusCard";
import { searchManhwaSeriesHref } from "@/features/search/routes";
import { StatusPill, statusColor } from "@/features/search/StatusPill";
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
    <SheetModal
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
    </SheetModal>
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
    (title.genres ?? []).slice(0, 3).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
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
      <RequestSheetHeader
        image={{ ...cover, aspect: aspect.poster, fit: "fill" }}
        title={title.title}
        meta={meta}
        kindIcon='manhwa'
        status={
          !catalog.data && !catalog.isError && !sent ? undefined : state ===
            "none" ? null : (
            <StatusPill
              state={PILL_TONE[state]}
              label={t(`adafin.manhwa_requests.status.${state}`)}
              align='start'
              announce={send.isSuccess}
            />
          )
        }
        announce={
          send.isSuccess && state !== "none"
            ? t(`adafin.manhwa_requests.status.${state}`)
            : undefined
        }
        onClose={onClose}
      />
      {title.description || describing ? (
        <TideText
          variant='bodySmall'
          color={title.description ? "textBody" : "text2"}
          numberOfLines={DESCRIPTION_LINES}
          style={styles.description}
        >
          {title.description ?? t("adafin.manhwa_requests.loading_description")}
        </TideText>
      ) : null}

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
        {!problem && (state === "requested" || state === "adding") ? (
          <RequestStatusCard
            color={statusColor(PILL_TONE[state])}
            text={t(`adafin.manhwa_requests.status_line.${state}`)}
          />
        ) : (
          <TideText
            variant='caption'
            color={problem ? "danger" : "text2"}
            style={styles.center}
          >
            {problem
              ? t(`adafin.manhwa_requests.problem.${problem}`)
              : t(`adafin.manhwa_requests.status_line.${state}`)}
          </TideText>
        )}
      </View>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 4 },
  center: { textAlign: "center" },
  description: { marginTop: 18 },
  actions: { marginTop: 24, gap: 12 },
});
