import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TideText } from "@/design/components/TideText";
import type { CustomHeader } from "@/utils/customHeaders";
import { storage } from "@/utils/mmkv";
import {
  getServerCustomHeaders,
  updateServerCustomHeaders,
} from "@/utils/secureCredentials";
import { CustomHeaderList } from "./CustomHeaderList";
import { MoreOptions } from "./MoreOptions";

export function CustomHeadersSettings(): React.ReactElement | null {
  const { t } = useTranslation();
  // Keyed on the remote address: a local-network URL skips the gateway.
  const remoteUrl = storage.getString("serverUrl");
  const [headers, setHeaders] = useState<CustomHeader[]>(() =>
    remoteUrl ? getServerCustomHeaders(remoteUrl) : [],
  );

  useEffect(() => {
    setHeaders(remoteUrl ? getServerCustomHeaders(remoteUrl) : []);
  }, [remoteUrl]);

  const persist = useCallback(
    (next: CustomHeader[]) => {
      if (!remoteUrl) return;
      updateServerCustomHeaders(remoteUrl, next);
    },
    [remoteUrl],
  );

  if (!remoteUrl) return null;

  return (
    <MoreOptions
      label={t("custom_headers.title")}
      startsOpen={headers.length > 0}
    >
      <TideText variant='secondary' color='text2'>
        {t("custom_headers.description")}
      </TideText>
      <CustomHeaderList
        headers={headers}
        onChange={setHeaders}
        onCommit={persist}
      />
      <TideText variant='caption' color='text3'>
        {t("custom_headers.security_note")}
      </TideText>
    </MoreOptions>
  );
}
