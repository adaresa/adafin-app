package expo.modules.backgrounddownloader

// As utils/redactCredentials.ts: credential parameters and a URL's userinfo (release builds still log
// Log.d, and a download URL carries the token). Userinfo runs to the last @ before a / ? # or double quote.
private val USERINFO = Regex(
  "([a-z][a-z0-9+.-]*://)[^\\s/?#\"]*@",
  RegexOption.IGNORE_CASE
)
private val CREDENTIAL_PARAM = Regex(
  "([?&](?:api_key|apikey|x-emby-token|access_token|token|userid|deviceid)=)[^&\\s\"']+",
  RegexOption.IGNORE_CASE
)

internal fun redactCredentials(value: String): String =
  value
    .replace(USERINFO, "\$1[redacted]@")
    .replace(CREDENTIAL_PARAM, "\$1[redacted]")
