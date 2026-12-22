import { useAtomValue } from "jotai";
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { SegmentedControl } from "@/design/components/SegmentedControl";
import { TideText } from "@/design/components/TideText";
import {
  type CustomHeader,
  customHeadersVersionAtom,
  getIntegrationHeaderConfig,
  getJellyfinHeaders,
  type HeaderConfig,
  type HeaderSource,
  type IntegrationKey,
  updateIntegrationHeaderConfig,
} from "@/utils/customHeaders";
import { storage } from "@/utils/mmkv";
import { CustomHeaderList } from "./CustomHeaderList";

const SOURCES = [
  { value: "none", label: "custom_headers.source_none" },
  { value: "jellyfin", label: "custom_headers.source_jellyfin" },
  { value: "custom", label: "custom_headers.source_custom" },
] as const satisfies readonly { value: HeaderSource; label: string }[];

interface CustomHeaderSelectorProps {
  integrationKey: IntegrationKey;
}

export function CustomHeaderSelector({
  integrationKey,
}: CustomHeaderSelectorProps): React.ReactElement {
  const { t } = useTranslation();
  const serverUrl = storage.getString("serverUrl");

  const [config, setConfig] = useState<HeaderConfig>(() =>
    getIntegrationHeaderConfig(integrationKey),
  );

  const persist = useCallback(
    (next: HeaderConfig) => {
      setConfig(next);
      updateIntegrationHeaderConfig(integrationKey, next);
    },
    [integrationKey],
  );

  const setSource = useCallback(
    (source: HeaderSource) => persist({ ...config, source }),
    [config, persist],
  );

  const setHeaders = useCallback(
    (customHeaders: CustomHeader[]) =>
      setConfig((prev) => ({ ...prev, customHeaders })),
    [],
  );

  const commitHeaders = useCallback(
    (customHeaders: CustomHeader[]) =>
      persist({ ...config, source: "custom", customHeaders }),
    [config, persist],
  );

  // So the preview follows edits made on another screen.
  const customHeadersVersion = useAtomValue(customHeadersVersionAtom);
  const jellyfinHeaderNames = useMemo(
    () => Object.keys(getJellyfinHeaders(serverUrl)),
    [serverUrl, customHeadersVersion],
  );

  return (
    <View style={styles.block}>
      <TideText variant='rowTitle' accessibilityRole='header'>
        {t("custom_headers.title")}
      </TideText>
      <TideText variant='secondary' color='text2'>
        {t("custom_headers.integration_description")}
      </TideText>

      <SegmentedControl
        fill
        accessibilityLabel={t("custom_headers.title")}
        value={config.source}
        onChange={setSource}
        segments={SOURCES.filter(
          ({ value }) =>
            value !== "jellyfin" || !!serverUrl || config.source === value,
        ).map(({ value, label }) => ({ value, label: t(label) }))}
      />

      {config.source === "jellyfin" ? (
        <TideText variant='caption' color='text3'>
          {jellyfinHeaderNames.length === 0
            ? t("custom_headers.no_jellyfin_headers")
            : t("custom_headers.using_these", {
                names: jellyfinHeaderNames.join(", "),
              })}
        </TideText>
      ) : null}
      {config.source === "custom" ? (
        <CustomHeaderList
          headers={config.customHeaders}
          onChange={setHeaders}
          onCommit={commitHeaders}
        />
      ) : null}
      {config.source === "none" ? (
        <TideText variant='caption' color='text3'>
          {t("custom_headers.integration_none")}
        </TideText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 10 },
});
