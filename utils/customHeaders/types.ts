// The value never lives in MMKV: it sits in SecureStore under secureValueKey.
export interface CustomHeader {
  key: string;
  value: string;
  enabled: boolean;
  secureValueKey?: string;
  /** Rows of one preset are a set (id and secret), toggled and removed together. */
  presetId?: string;
}

export type IntegrationKey = "seerr" | "streamystats" | "marlin";

export type HeaderSource = "jellyfin" | "custom" | "none";

export interface HeaderConfig {
  source: HeaderSource;
  customHeaders: CustomHeader[];
}
