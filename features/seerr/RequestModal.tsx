import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import type { BottomSheetModalMethods } from "@gorhom/bottom-sheet/lib/typescript/types";
import { useQuery } from "@tanstack/react-query";
import {
  type ComponentProps,
  forwardRef,
  useCallback,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewProps,
} from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { SheetModal } from "@/components/common/SheetModal";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { SHEET_MAX_HEIGHT_RATIO } from "@/constants/Values";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { radii, sizes } from "@/design/space";
import { RequestButton } from "@/features/seerr/RequestButton";
import {
  canRequestForOthers,
  requestTagIds,
  requestTagsLabel,
} from "@/features/seerr/requests";
import { rootFolderLabel } from "@/features/seerr/rootFolder";
import { SeasonPicker } from "@/features/seerr/SeasonPicker";
import { SeasonQuota } from "@/features/seerr/SeasonQuota";
import type {
  MediaRequestBody,
  MediaType,
  QualityProfile,
  RootFolder,
  ServarrTag as Tag,
  TvDetails,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrSeasonRequest } from "@/features/seerr/useSeerrSeasonRequest";
import { writeDebugLog } from "@/utils/log";

interface Props {
  id: number;
  title: string;
  requestBody?: MediaRequestBody;
  type: MediaType;
  isAnime?: boolean;
  is4k?: boolean;
  details?: TvDetails;
  advanced?: boolean;
  onRequested?: () => void;
  onDismiss?: () => void;
}

const RequestModal = forwardRef<
  BottomSheetModalMethods,
  Props & Omit<ViewProps, "id">
>(
  (
    {
      id,
      title,
      requestBody,
      type,
      isAnime = false,
      details,
      advanced = true,
      onRequested,
      onDismiss,
    },
    ref,
  ) => {
    const { seerrApi, seerrUser, requestMedia } = useSeerr();
    const { height: windowHeight } = useWindowDimensions();
    const isSeries = type === "tv" && !!details;
    // Seerr refuses a request naming any user from one who may not pick one.
    const [requestOverrides, setRequestOverrides] = useState<MediaRequestBody>({
      mediaId: Number(id),
      mediaType: type,
    });
    const forOthers = canRequestForOthers(seerrUser?.permissions ?? 0);

    const [qualityProfileOpen, setQualityProfileOpen] = useState(false);
    const [rootFolderOpen, setRootFolderOpen] = useState(false);
    const [tagsOpen, setTagsOpen] = useState(false);
    const [usersOpen, setUsersOpen] = useState(false);

    const { t } = useTranslation();

    const {
      partial,
      rows,
      unrequested,
      selected: selectedSeasons,
      toggle: toggleSelectedSeason,
      toggleAll: toggleAllSelectedSeasons,
      selecting,
      canToggleAll,
      roomForOneMore: roomForOneMoreSeason,
      tvQuota,
      limited,
      overLimit,
      overQuota,
      remaining,
      approvedAutomatically,
      seasons: seasonsToRequest,
      label: seriesLabel,
      needsSeason,
      blocked: seriesBlocked,
    } = useSeerrSeasonRequest({
      details,
      enabled: isSeries,
      opened: requestBody,
      // Someone else's quota needs the same permissions as picking them: a 403.
      quotaUserId:
        (advanced && forOthers ? requestOverrides.userId : undefined) ??
        seerrUser?.id,
    });

    const handleDismiss = useCallback(() => {
      setQualityProfileOpen(false);
      setRootFolderOpen(false);
      setTagsOpen(false);
      setUsersOpen(false);
      onDismiss?.();
    }, [onDismiss]);

    const { data: serviceSettings } = useQuery({
      queryKey: ["seerr", "request", type, "service"],
      queryFn: async () =>
        seerrApi?.service(type === "movie" ? "radarr" : "sonarr"),
      enabled: advanced && !!seerrApi && !!seerrUser,
      refetchOnMount: "always",
    });

    const { data: users } = useQuery({
      queryKey: ["seerr", "users"],
      queryFn: async () => seerrApi?.user({ take: 1000, sort: "displayname" }),
      enabled: advanced && forOthers && !!seerrApi && !!seerrUser,
      refetchOnMount: "always",
    });

    const defaultService = useMemo(
      () => serviceSettings?.find?.((v) => v.isDefault),
      [serviceSettings],
    );

    const { data: defaultServiceDetails } = useQuery({
      queryKey: [
        "seerr",
        "request",
        type,
        "service",
        "details",
        defaultService?.id,
      ],
      queryFn: async () => {
        setRequestOverrides((prev) => ({
          ...prev,
          serverId: defaultService?.id,
        }));
        return seerrApi?.serviceDetails(
          type === "movie" ? "radarr" : "sonarr",
          defaultService!.id,
        );
      },
      enabled: advanced && !!seerrApi && !!seerrUser && !!defaultService,
      refetchOnMount: "always",
    });

    const defaultProfile: QualityProfile | undefined = useMemo(
      () =>
        defaultServiceDetails?.profiles.find(
          (p) =>
            p.id ===
            (isAnime
              ? defaultServiceDetails.server?.activeAnimeProfileId
              : defaultServiceDetails.server?.activeProfileId),
        ),
      [defaultServiceDetails],
    );

    const defaultFolder: RootFolder | undefined = useMemo(
      () =>
        defaultServiceDetails?.rootFolders.find(
          (f) =>
            f.path ===
            (isAnime
              ? defaultServiceDetails?.server.activeAnimeDirectory
              : defaultServiceDetails.server?.activeDirectory),
        ),
      [defaultServiceDetails],
    );

    const defaultTags: Tag[] = useMemo(() => {
      const tags =
        defaultServiceDetails?.tags.filter((t) =>
          (isAnime
            ? defaultServiceDetails?.server.activeAnimeTags
            : defaultServiceDetails?.server.activeTags
          )?.includes(t.id),
        ) ?? [];
      return tags;
    }, [defaultServiceDetails]);

    const seasonTitle = useMemo(() => {
      if (!requestBody?.seasons || requestBody.seasons.length === 0) {
        return undefined;
      }
      if (requestBody.seasons.length > 1) {
        return t("seerr.season_all");
      }
      return t("seerr.season_number", {
        season_number: requestBody.seasons[0],
      });
    }, [requestBody?.seasons]);

    // `defaultFolder` can be undefined despite its type: the active directory
    // may match no root folder.
    const selectedFolder: RootFolder | undefined = useMemo(
      () =>
        defaultServiceDetails?.rootFolders.find(
          (f) =>
            f.path === (requestOverrides.rootFolder || defaultFolder?.path),
        ) ?? defaultFolder,
      [defaultServiceDetails, requestOverrides.rootFolder, defaultFolder],
    );

    const qualityProfileOptions = useMemo(
      () => [
        {
          options:
            defaultServiceDetails?.profiles.map((profile) => ({
              type: "radio" as const,
              label: profile.name,
              value: profile.id.toString(),
              selected:
                (requestOverrides.profileId || defaultProfile?.id) ===
                profile.id,
              onPress: () =>
                setRequestOverrides((prev) => ({
                  ...prev,
                  profileId: profile.id,
                })),
            })) || [],
        },
      ],
      [
        defaultServiceDetails?.profiles,
        defaultProfile,
        requestOverrides.profileId,
      ],
    );

    const rootFolderOptions = useMemo(
      () => [
        {
          options:
            defaultServiceDetails?.rootFolders.map((folder) => ({
              type: "radio" as const,
              label: rootFolderLabel(folder),
              value: folder.id.toString(),
              selected:
                (requestOverrides.rootFolder || defaultFolder?.path) ===
                folder.path,
              onPress: () =>
                setRequestOverrides((prev) => ({
                  ...prev,
                  rootFolder: folder.path,
                })),
            })) || [],
        },
      ],
      [
        defaultServiceDetails?.rootFolders,
        defaultFolder,
        requestOverrides.rootFolder,
      ],
    );

    const tagIds = useMemo(
      () => requestTagIds(requestOverrides.tags, defaultTags),
      [requestOverrides.tags, defaultTags],
    );

    const tagsOptions = useMemo(
      () => [
        {
          options:
            defaultServiceDetails?.tags.map((tag) => ({
              type: "toggle" as const,
              label: tag.label,
              value: tagIds.includes(tag.id),
              onToggle: () =>
                setRequestOverrides((prev) => {
                  const currentTags = requestTagIds(prev.tags, defaultTags);
                  const hasTag = currentTags.includes(tag.id);
                  return {
                    ...prev,
                    tags: hasTag
                      ? currentTags.filter((id) => id !== tag.id)
                      : [...currentTags, tag.id],
                  };
                }),
            })) || [],
        },
      ],
      [defaultServiceDetails?.tags, defaultTags, tagIds],
    );

    const usersOptions = useMemo(
      () => [
        {
          options:
            users?.map((user) => ({
              type: "radio" as const,
              label: user.displayName,
              value: user.id.toString(),
              selected: (requestOverrides.userId || seerrUser?.id) === user.id,
              onPress: () =>
                setRequestOverrides((prev) => ({
                  ...prev,
                  userId: user.id,
                })),
            })) || [],
        },
      ],
      [users, seerrUser, requestOverrides.userId],
    );

    const request = useCallback(() => {
      const body = {
        // Seerr picks the defaults for anyone who may not choose them.
        ...(advanced && {
          is4k: defaultService?.is4k || defaultServiceDetails?.server.is4k,
          profileId: defaultProfile?.id,
          rootFolder: defaultFolder?.path,
          tags: defaultTags.map((t) => t.id),
        }),
        ...requestBody,
        ...(advanced && requestOverrides),
        // A server that only takes whole series gets every season left.
        ...(isSeries && { seasons: seasonsToRequest }),
      } as MediaRequestBody;

      writeDebugLog("Sending Seerr request", body);

      requestMedia(
        !isSeries && seasonTitle ? `${title}, ${seasonTitle}` : title,
        body,
        onRequested,
      );
    }, [
      advanced,
      isSeries,
      seasonsToRequest,
      requestBody,
      requestOverrides,
      defaultProfile,
      defaultFolder,
      defaultTags,
    ]);

    const requestLabel = isSeries ? seriesLabel : t("seerr.request_button");
    const requestDisabled = isSeries && seriesBlocked;

    const profile =
      defaultServiceDetails?.profiles.find(
        (p) => p.id === (requestOverrides.profileId || defaultProfile?.id),
      )?.name ?? defaultProfile?.name;

    // iOS groups the sheet by default, hiding its controls from accessibility.
    return (
      <SheetModal
        ref={ref}
        accessible={Platform.OS === "ios" && !Platform.isTV ? false : undefined}
        enableDynamicSizing
        enableDismissOnClose
        onDismiss={handleDismiss}
        handleIndicatorStyle={{ backgroundColor: tide.text3 }}
        backgroundStyle={{ backgroundColor: tide.sheet }}
        backdropComponent={(sheetProps: BottomSheetBackdropProps) => (
          <BottomSheetBackdrop
            {...sheetProps}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
          />
        )}
        stackBehavior='push'
        maxDynamicContentSize={windowHeight * SHEET_MAX_HEIGHT_RATIO}
      >
        <SheetScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <View style={styles.titles}>
              <TideText variant='sectionTitle' accessibilityRole='header'>
                {isSeries
                  ? t("seerr.request_series")
                  : t("seerr.request_button")}
              </TideText>
              <TideText variant='bodySmall' color='text2'>
                {seasonTitle && !isSeries ? `${title}, ${seasonTitle}` : title}
              </TideText>
            </View>
            {isSeries && partial && unrequested.length > 1 ? (
              <PressableScale
                accessibilityRole='button'
                disabled={!canToggleAll}
                scale={PRESS_SCALE_SMALL}
                onPress={toggleAllSelectedSeasons}
                style={styles.selectAll}
              >
                <TideText
                  variant='bodySmall'
                  color={canToggleAll ? "accentText" : "text3"}
                >
                  {selecting
                    ? t("seerr.select_all")
                    : t("seerr.clear_selection")}
                </TideText>
              </PressableScale>
            ) : null}
          </View>

          {isSeries && !partial ? (
            <TideText variant='secondary' color='text2'>
              {t("seerr.whole_series_only")}
            </TideText>
          ) : null}
          {isSeries ? (
            <SeasonPicker
              rows={rows}
              // A whole-series server requests every season left.
              selected={partial ? selectedSeasons : unrequested}
              choosable={partial}
              roomForOneMore={roomForOneMoreSeason}
              onToggle={toggleSelectedSeason}
            />
          ) : null}
          {isSeries && limited ? (
            <SeasonQuota
              remaining={remaining}
              limit={tvQuota?.limit}
              days={tvQuota?.days}
              overLimit={
                overLimit
                  ? unrequested.length
                  : overQuota
                    ? selectedSeasons.length
                    : undefined
              }
              restricted={tvQuota?.restricted}
            />
          ) : null}

          {advanced && defaultService && defaultServiceDetails ? (
            <View>
              <TideText
                variant='eyebrow'
                color='text2'
                style={styles.optionsTitle}
              >
                {t("seerr.advanced")}
              </TideText>
              <View style={styles.options}>
                <Choice
                  label={t("seerr.quality_profile")}
                  value={profile}
                  groups={qualityProfileOptions}
                  open={qualityProfileOpen}
                  onOpenChange={setQualityProfileOpen}
                />
                <Choice
                  label={t("seerr.root_folder")}
                  value={selectedFolder && rootFolderLabel(selectedFolder)}
                  groups={rootFolderOptions}
                  open={rootFolderOpen}
                  onOpenChange={setRootFolderOpen}
                />
                <Choice
                  label={t("seerr.tags")}
                  value={
                    requestTagsLabel(defaultServiceDetails.tags, tagIds) ??
                    t("seerr.no_tags")
                  }
                  groups={tagsOptions}
                  open={tagsOpen}
                  onOpenChange={setTagsOpen}
                />
                {forOthers && users ? (
                  <Choice
                    label={t("seerr.request_as")}
                    value={
                      users.find(
                        (u) =>
                          u.id === (requestOverrides.userId || seerrUser?.id),
                      )?.displayName || seerrUser?.displayName
                    }
                    groups={usersOptions}
                    open={usersOpen}
                    onOpenChange={setUsersOpen}
                  />
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.actions}>
            <RequestButton
              label={requestLabel}
              needsSeason={isSeries && needsSeason}
              disabled={requestDisabled}
              onPress={request}
            />
            {approvedAutomatically ? (
              <TideText variant='caption' color='text2' style={styles.center}>
                {t("seerr.request_approved_automatically")}
              </TideText>
            ) : null}
          </View>
        </SheetScrollView>
      </SheetModal>
    );
  },
);

/** One of the request's options: its name, what is chosen, and the menu to change it. */
function Choice({
  label,
  value,
  groups,
  open,
  onOpenChange,
}: {
  label: string;
  value?: string;
  groups: ComponentProps<typeof PlatformDropdown>["groups"];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <PlatformDropdown
      groups={groups}
      title={label}
      open={open}
      onOpenChange={onOpenChange}
      trigger={
        <View
          style={styles.choice}
          accessible
          accessibilityRole='button'
          accessibilityLabel={[label, value].filter(Boolean).join(", ")}
        >
          <TideText variant='bodySmall'>{label}</TideText>
          <TideText
            variant='bodySmall'
            color='text2'
            numberOfLines={1}
            style={styles.choiceValue}
          >
            {value ?? "—"}
          </TideText>
          <TideIcon name='chevronDown' size={14} color={tide.text3} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 4, gap: 14 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  titles: { flex: 1, gap: 4, paddingTop: 8 },
  selectAll: {
    minHeight: sizes.minTarget,
    justifyContent: "center",
    paddingLeft: 12,
  },
  optionsTitle: { marginTop: 6, marginBottom: 10 },
  options: {
    backgroundColor: tide.surface,
    borderRadius: radii.group,
    overflow: "hidden",
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  choiceValue: { flex: 1, textAlign: "right" },
  actions: { marginTop: 8, gap: 12 },
  center: { textAlign: "center" },
});

export default RequestModal;
