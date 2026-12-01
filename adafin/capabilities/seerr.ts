/**
 * The Seerr URL a server advertises in its capabilities, merged into the
 * effective settings (app-v1-spec §1.2). Precedence:
 *
 * 1. a value the Streamyfin plugin locks;
 * 2. a value the user typed (or an unlocked plugin default it was seeded with);
 * 3. the capability document's `features.seerr.url`;
 * 4. none, which hides Seerr, as upstream.
 *
 * Steps 1 and 2 are upstream's `resolveEffectiveSettings`; this only fills
 * the gap it leaves. Types only, so the policy is testable on its own.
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
