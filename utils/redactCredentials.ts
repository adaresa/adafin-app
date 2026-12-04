import { REDACTED_PLACEHOLDER } from "@/constants/Privacy";

// Matched anywhere, not only in full URLs: relative paths and URLs split by a space
// carry them too. userId/deviceId identify the person, so they go as well.
const CREDENTIAL_PARAM_PATTERN =
  /([?&](?:api_key|apikey|x-emby-token|access_token|token|userid|deviceid)=)[^&\s"']+/gi;

// Everything before the authority's last @ (a proxy's basic auth in the server address).
// A double quote ends it, as in a JSON log line; a single quote may be userinfo.
const USERINFO_PATTERN = /([a-z][a-z0-9+.-]*:\/\/)[^\s/?#"]*@/gi;

export const redactCredentials = (value: string): string =>
  value
    .replace(USERINFO_PATTERN, `$1${REDACTED_PLACEHOLDER}@`)
    .replace(CREDENTIAL_PARAM_PATTERN, `$1${REDACTED_PLACEHOLDER}`);
