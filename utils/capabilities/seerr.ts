/**
 * Seerr URL precedence: plugin lock, then the user's value (both in
 * `resolveEffectiveSettings`), then the capability document, then none.
 */
import type { Settings } from "@/utils/atoms/settings";

export const withCapabilitySeerrUrl = <
  T extends Pick<Settings, "seerrServerUrl">,
>(
  settings: T,
  capabilityUrl: string | undefined,
): T => {
  if (!capabilityUrl) return settings;
  const own = settings.seerrServerUrl;
  if (typeof own === "string" && own.trim() !== "") return settings;
  return { ...settings, seerrServerUrl: capabilityUrl };
};
