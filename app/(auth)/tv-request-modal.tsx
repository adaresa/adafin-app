import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { TVOptionList } from "@/components/tv/TVOptionList";
import { TVOptionRow } from "@/components/tv/TVOptionRow";
import { TVPill } from "@/components/tv/TVPill";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAPS } from "@/constants/TVScroll";
import { tide } from "@/design/colors";
import { canRequestForOthers, requestTagIds } from "@/features/seerr/requests";
import { rootFolderLabel } from "@/features/seerr/rootFolder";
import type {
  MediaRequestBody,
  QualityProfile,
  RootFolder,
  ServarrTag as Tag,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { tvRequestModalAtom } from "@/utils/atoms/tvRequestModal";
import { scaleSize } from "@/utils/scaleSize";

type Page = "profile" | "folder" | "user" | "tags";

/** The last step of a request for those who may choose where it goes. */
export default function TVRequestModalPage() {
  const modalState = useAtomValue(tvRequestModalAtom);
  const { t } = useTranslation();
  const { seerrApi, seerrUser, requestMedia } = useSeerr();

  // Only what the user changes; the media comes from the request body. No user
  // until one is picked: Seerr refuses a request naming one, even the caller's,
  // from anyone who may not request for others.
  const [requestOverrides, setRequestOverrides] = useState<
    Partial<MediaRequestBody>
  >({});
  const forOthers = canRequestForOthers(seerrUser?.permissions ?? 0);

  const [page, setPage] = useState<Page | null>(null);
  const { submission, close } = useTVPanelRoute(
    tvRequestModalAtom,
    useCallback(() => {
      if (!page) return false;
      setPage(null);
      return true;
    }, [page]),
  );

  const { data: serviceSettings, isPending: servicesPending } = useQuery({
    queryKey: ["seerr", "request", modalState?.mediaType, "service"],
    queryFn: async () =>
      seerrApi?.service(
        modalState?.mediaType === "movie" ? "radarr" : "sonarr",
      ),
    enabled: !!seerrApi && !!seerrUser && !!modalState,
  });

  const { data: users } = useQuery({
    queryKey: ["seerr", "users"],
    queryFn: async () => seerrApi?.user({ take: 1000, sort: "displayname" }),
    enabled: forOthers && !!seerrApi && !!seerrUser && !!modalState,
  });

  const defaultService = useMemo(
    () => serviceSettings?.find?.((v) => v.isDefault),
    [serviceSettings],
  );

  const { data: defaultServiceDetails, isPending: detailsPending } = useQuery({
    queryKey: [
      "seerr",
      "request",
      modalState?.mediaType,
      "service",
      "details",
      defaultService?.id,
    ],
    queryFn: async () =>
      seerrApi?.serviceDetails(
        modalState?.mediaType === "movie" ? "radarr" : "sonarr",
        defaultService!.id,
      ),
    enabled: !!seerrApi && !!seerrUser && !!defaultService && !!modalState,
  });

  const defaultProfile: QualityProfile | undefined = useMemo(
    () =>
      defaultServiceDetails?.profiles.find(
        (p) => p.id === defaultServiceDetails.server?.activeProfileId,
      ),
    [defaultServiceDetails],
  );

  const defaultFolder: RootFolder | undefined = useMemo(
    () =>
      defaultServiceDetails?.rootFolders.find(
        (f) => f.path === defaultServiceDetails.server?.activeDirectory,
      ),
    [defaultServiceDetails],
  );

  const defaultTags: Tag[] = useMemo(() => {
    return (
      defaultServiceDetails?.tags.filter((t) =>
        defaultServiceDetails?.server.activeTags?.includes(t.id),
      ) ?? []
    );
  }, [defaultServiceDetails]);

  const qualityProfileOptions: TVOptionItem<number>[] = useMemo(
    () =>
      defaultServiceDetails?.profiles.map((profile) => ({
        label: profile.name,
        value: profile.id,
        selected:
          (requestOverrides.profileId || defaultProfile?.id) === profile.id,
      })) || [],
    [
      defaultServiceDetails?.profiles,
      defaultProfile,
      requestOverrides.profileId,
    ],
  );

  const rootFolderOptions: TVOptionItem<string>[] = useMemo(
    () =>
      defaultServiceDetails?.rootFolders.map((folder) => ({
        label: rootFolderLabel(folder),
        value: folder.path,
        selected:
          (requestOverrides.rootFolder || defaultFolder?.path) === folder.path,
      })) || [],
    [
      defaultServiceDetails?.rootFolders,
      defaultFolder,
      requestOverrides.rootFolder,
    ],
  );

  const userOptions: TVOptionItem<number>[] = useMemo(
    () =>
      users?.map((user) => ({
        label: user.displayName,
        value: user.id,
        selected: (requestOverrides.userId || seerrUser?.id) === user.id,
      })) || [],
    [users, seerrUser, requestOverrides.userId],
  );

  const tagItems = useMemo(() => {
    return (
      defaultServiceDetails?.tags.map((tag) => ({
        id: tag.id,
        label: tag.label,
        selected: requestTagIds(requestOverrides.tags, defaultTags).includes(
          tag.id,
        ),
      })) ?? []
    );
  }, [defaultServiceDetails?.tags, defaultTags, requestOverrides.tags]);

  const selectedProfileName = useMemo(() => {
    const profile = defaultServiceDetails?.profiles.find(
      (p) => p.id === (requestOverrides.profileId || defaultProfile?.id),
    );
    return profile?.name || defaultProfile?.name || t("seerr.select");
  }, [
    defaultServiceDetails?.profiles,
    requestOverrides.profileId,
    defaultProfile,
    t,
  ]);

  const selectedFolderName = useMemo(() => {
    const folder = defaultServiceDetails?.rootFolders.find(
      (f) => f.path === (requestOverrides.rootFolder || defaultFolder?.path),
    );
    return folder
      ? rootFolderLabel(folder)
      : defaultFolder
        ? rootFolderLabel(defaultFolder)
        : t("seerr.select");
  }, [
    defaultServiceDetails?.rootFolders,
    requestOverrides.rootFolder,
    defaultFolder,
    t,
  ]);

  const selectedUserName = useMemo(() => {
    const user = users?.find(
      (u) => u.id === (requestOverrides.userId || seerrUser?.id),
    );
    return user?.displayName || seerrUser?.displayName || t("seerr.select");
  }, [users, requestOverrides.userId, seerrUser, t]);

  const handleProfileChange = useCallback((profileId: number) => {
    setRequestOverrides((prev) => ({ ...prev, profileId }));
    setPage(null);
  }, []);

  const handleFolderChange = useCallback((rootFolder: string) => {
    setRequestOverrides((prev) => ({ ...prev, rootFolder }));
    setPage(null);
  }, []);

  const handleUserChange = useCallback((userId: number) => {
    setRequestOverrides((prev) => ({ ...prev, userId }));
    setPage(null);
  }, []);

  const handleTagToggle = useCallback(
    (tagId: number) => {
      setRequestOverrides((prev) => {
        const currentTags = requestTagIds(prev.tags, defaultTags);
        const hasTag = currentTags.includes(tagId);
        return {
          ...prev,
          tags: hasTag
            ? currentTags.filter((id) => id !== tagId)
            : [...currentTags, tagId],
        };
      });
    },
    [defaultTags],
  );

  // One request at a time, and none closing a screen once this panel is gone.
  const handleRequest = useCallback(async () => {
    if (!modalState) return;

    const body = {
      serverId: defaultService?.id,
      is4k: defaultService?.is4k || defaultServiceDetails?.server.is4k,
      profileId: defaultProfile?.id,
      rootFolder: defaultFolder?.path,
      tags: defaultTags.map((t) => t.id),
      ...modalState.requestBody,
      ...requestOverrides,
    };

    const seasonTitle =
      modalState.requestBody?.seasons?.length === 1
        ? t("seerr.season_number", {
            season_number: modalState.requestBody.seasons[0],
          })
        : modalState.requestBody?.seasons &&
            modalState.requestBody.seasons.length > 1
          ? t("seerr.season_all")
          : undefined;

    if (!submission.start()) return;
    await requestMedia(
      seasonTitle ? `${modalState.title}, ${seasonTitle}` : modalState.title,
      body,
      () => {
        modalState.onRequested();
        close();
      },
    );
    // A refusal leaves the panel open, to try again.
    submission.finish();
  }, [
    submission,
    modalState,
    requestOverrides,
    defaultProfile,
    defaultFolder,
    defaultTags,
    defaultService,
    defaultServiceDetails,
    requestMedia,
    close,
    t,
  ]);

  if (!modalState) return null;

  // Not every Seerr has a server to choose from, and one may be down: the
  // request goes out all the same, with Seerr's own choices.
  const loading = servicesPending || (!!defaultService && detailsPending);

  if (page) {
    const choices = {
      profile: {
        title: t("seerr.quality_profile"),
        options: qualityProfileOptions,
        pick: handleProfileChange,
      },
      folder: {
        title: t("seerr.root_folder"),
        options: rootFolderOptions,
        pick: handleFolderChange,
      },
      user: {
        title: t("seerr.request_as"),
        options: userOptions,
        pick: handleUserChange,
      },
    };
    return (
      <TVSidePanel
        title={page === "tags" ? t("seerr.tags") : choices[page].title}
      >
        {page === "tags" ? (
          <ScrollView
            {...TV_SNAPS}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.list}
          >
            {tagItems.map((tag, index) => (
              <TVOptionRow
                key={tag.id}
                label={tag.label}
                selected={tag.selected}
                hasTVPreferredFocus={index === 0}
                onPress={() => handleTagToggle(tag.id)}
              />
            ))}
          </ScrollView>
        ) : (
          <TVOptionList
            key={page}
            options={choices[page].options}
            onPick={({ value }) => choices[page].pick(value as never)}
          />
        )}
      </TVSidePanel>
    );
  }

  const chosenTags = tagItems
    .filter(({ selected }) => selected)
    .map(({ label }) => label)
    .join(", ");
  const rows: { page: Page; label: string; detail: string }[] = [];
  if (qualityProfileOptions.length > 0) {
    rows.push({
      page: "profile",
      label: t("seerr.quality_profile"),
      detail: selectedProfileName,
    });
  }
  if (rootFolderOptions.length > 0) {
    rows.push({
      page: "folder",
      label: t("seerr.root_folder"),
      detail: selectedFolderName,
    });
  }
  if (forOthers && userOptions.length > 0) {
    rows.push({
      page: "user",
      label: t("seerr.request_as"),
      detail: selectedUserName,
    });
  }
  if (tagItems.length > 0) {
    rows.push({ page: "tags", label: t("seerr.tags"), detail: chosenTags });
  }

  return (
    <TVSidePanel title={t("seerr.request_button")} subtitle={modalState.title}>
      {/* The server's defaults are right for most: OK asks at once, and holds
          the focus from the start. */}
      <View style={styles.actions}>
        <TVPill
          look='primary'
          icon='add'
          label={t("seerr.request_button")}
          onPress={() => void handleRequest()}
          hasTVPreferredFocus
        />
      </View>
      {loading ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : rows.length > 0 ? (
        <TVText variant='heading' color='text2' style={styles.section}>
          {t("seerr.advanced")}
        </TVText>
      ) : null}
      {loading
        ? null
        : rows.map((row) => (
            <TVOptionRow
              key={row.page}
              label={row.label}
              detail={row.detail}
              selected={false}
              leads
              onPress={() => setPage(row.page)}
            />
          ))}
    </TVSidePanel>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: scaleSize(64) },
  actions: {
    flexDirection: "row",
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(36),
  },
  section: {
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(8),
  },
});
