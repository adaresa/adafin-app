import type { Api } from "@jellyfin/sdk";
import { useEffect, useState } from "react";
import { isQuickConnectEnabled } from "@/utils/jellyfin/quickConnect";

/**
 * False only once the server said Quick Connect is off: a question it did not
 * answer must not hide someone's only way in.
 */
export const useQuickConnectOffered = (api: Api | null): boolean => {
  const [refusedBy, setRefusedBy] = useState<string | null>(null);
  useEffect(() => {
    if (!api?.basePath) return;
    let current = true;
    isQuickConnectEnabled(api)
      .then((enabled) => {
        if (current) setRefusedBy(enabled ? null : api.basePath);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [api]);
  return !api?.basePath || refusedBy !== api.basePath;
};
