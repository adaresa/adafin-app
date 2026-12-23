import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { TVOptionRow } from "@/components/tv/TVOptionRow";
import { TVPill } from "@/components/tv/TVPill";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAPS } from "@/constants/TVScroll";
import { seasonQuotaText } from "@/features/seerr/quota";
import { seasonRequestState } from "@/features/seerr/tv/TVRequestStatus";
import type { MediaRequestBody } from "@/features/seerr/types";
import { MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrSeasonRequest } from "@/features/seerr/useSeerrSeasonRequest";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import { useTVRequestModal } from "@/hooks/useTVRequestModal";
import { tvSeasonSelectModalAtom } from "@/utils/atoms/tvSeasonSelectModal";
import { scaleSize } from "@/utils/scaleSize";

/** Which seasons to ask for, on the same hook as the phone's (useSeerrSeasonRequest). */
export default function TVSeasonSelectModalPage() {
  const { t } = useTranslation();
  const modalState = useAtomValue(tvSeasonSelectModalAtom);
  const { requestMedia, seerrUser } = useSeerr();
  const { showRequestModal } = useTVRequestModal();
  const { submission, close } = useTVPanelRoute(tvSeasonSelectModalAtom);

  const {
    partial,
    rows,
    unrequested,
    selected,
    toggle,
    toggleAll,
    selecting,
    canToggleAll,
    roomForOneMore,
    tvQuota,
    limited,
    overLimit,
    overQuota,
    remaining,
    approvedAutomatically,
    seasons,
    label,
    blocked,
  } = useSeerrSeasonRequest({
    details: modalState?.series,
    enabled: !!modalState,
    quotaUserId: seerrUser?.id,
  });

  const request = useCallback(async () => {
    if (!modalState || blocked) return;
    // One request at a time: Android TV can deliver one press twice.
    if (!submission.start()) return;
    const body: MediaRequestBody = {
      mediaId: modalState.mediaId,
      mediaType: MediaType.TV,
      tvdbId: modalState.tvdbId,
      seasons,
    };

    if (modalState.hasAdvancedRequestPermission) {
      // The next panel takes this one's place rather than stacking on it.
      close();
      showRequestModal({
        requestBody: body,
        title: modalState.title,
        id: modalState.mediaId,
        mediaType: MediaType.TV,
        onRequested: modalState.onRequested,
      });
      return;
    }

    await requestMedia(modalState.title, body, () => {
      modalState.onRequested();
      close();
    });
    // A refusal leaves the panel open, to try again.
    submission.finish();
  }, [
    modalState,
    blocked,
    seasons,
    requestMedia,
    showRequestModal,
    submission,
    close,
  ]);

  if (!modalState) return null;

  const firstChoosable = rows.findIndex((row) => !row.locked);
  const spent = remaining <= 0 || tvQuota?.restricted || overLimit || overQuota;
  // The phone's words for it (SeasonQuota), one line each.
  const quota = seasonQuotaText(t, {
    remaining,
    limit: tvQuota?.limit,
    days: tvQuota?.days,
    overLimit: overLimit
      ? unrequested.length
      : overQuota
        ? selected.length
        : undefined,
  });
  const notes = [
    approvedAutomatically && t("seerr.request_approved_automatically"),
    limited && quota.period,
    limited && quota.required,
    !partial && t("seerr.whole_series_only"),
  ].filter((note): note is string => Boolean(note));

  return (
    <TVSidePanel title={t("seerr.request_series")} subtitle={modalState.title}>
      <View style={styles.actions}>
        <TVPill
          look='primary'
          icon={blocked ? undefined : "add"}
          label={label}
          onPress={() => void request()}
          disabled={blocked}
          // A server that only takes whole series leaves nothing to choose.
          hasTVPreferredFocus={!partial}
        />
        {partial && unrequested.length > 1 ? (
          <TVPill
            label={
              selecting ? t("seerr.select_all") : t("seerr.clear_selection")
            }
            onPress={toggleAll}
            disabled={!canToggleAll}
          />
        ) : null}
      </View>
      {limited || notes.length > 0 ? (
        <View style={styles.notes}>
          {limited ? (
            <TVText variant='caption' color={spent ? "waiting" : "textBody"}>
              {quota.status}
            </TVText>
          ) : null}
          {notes.map((note) => (
            <TVText key={note} variant='caption' color='text2'>
              {note}
            </TVText>
          ))}
        </View>
      ) : null}
      <ScrollView
        {...TV_SNAPS}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
      >
        {rows.map((row, index) => {
          const chosen =
            !row.locked &&
            (partial
              ? selected.includes(row.seasonNumber)
              : unrequested.includes(row.seasonNumber));
          const state = seasonRequestState(row);
          return (
            <TVOptionRow
              // Keyed by number: a server can send one id for every season.
              key={row.seasonNumber}
              label={
                row.seasonNumber === 0
                  ? t("seerr.specials")
                  : t("seerr.season_number", {
                      season_number: row.seasonNumber,
                    })
              }
              sublabel={t("adafin.detail.episodes_count", {
                count: row.episodeCount,
              })}
              detail={
                row.locked && state
                  ? t(`adafin.search.status.${state}`)
                  : undefined
              }
              selected={chosen}
              disabled={!partial || row.locked || (!chosen && !roomForOneMore)}
              hasTVPreferredFocus={index === firstChoosable}
              onPress={() => toggle(row.seasonNumber)}
            />
          );
        })}
      </ScrollView>
    </TVSidePanel>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleSize(16),
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(20),
  },
  notes: {
    gap: scaleSize(4),
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(20),
  },
  list: { paddingBottom: scaleSize(64) },
});
