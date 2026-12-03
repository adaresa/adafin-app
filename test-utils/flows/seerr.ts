/**
 * The flow test server's Seerr, as its administrator (the Jellyfin profile
 * `root`, which onboarded it) sees it from a device of the test's own: to read
 * what the app asked for, and to clear it again.
 */
import { testerFetch } from "./network";
import { flowServer } from "./server";

export interface SeerrRequest {
  id: number;
  type: "movie" | "tv";
  status: number;
  media: { id: number; tmdbId: number };
  requestedBy: { id: number; displayName?: string; jellyfinUsername?: string };
}

/** Runs `work` with a Seerr session of the administrator, signed out after. */
const asAdmin = async <T>(
  work: (
    call: (path: string, init?: RequestInit) => Promise<Response>,
  ) => Promise<T>,
): Promise<T> => {
  const { seerrUrl, users } = flowServer();
  const login = await testerFetch(`${seerrUrl}/api/v1/auth/jellyfin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: users.root.name,
      password: users.root.password,
    }),
  });
  if (!login.ok) throw new Error(`Seerr sign-in: ${login.status}`);
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  const call = async (path: string, init: RequestInit = {}) => {
    const response = await testerFetch(`${seerrUrl}${path}`, {
      ...init,
      headers: { ...(init.headers as object), Cookie: cookie },
    });
    if (!response.ok) {
      throw new Error(`${init.method ?? "GET"} ${path}: ${response.status}`);
    }
    return response;
  };
  try {
    return await work(call);
  } finally {
    await call("/api/v1/auth/logout", { method: "POST" }).catch(() => {});
  }
};

/** Every request Seerr holds, newest first. */
export const seerrRequests = () =>
  asAdmin(async (call) => {
    const response = await call(
      "/api/v1/request?take=100&filter=all&sort=added",
    );
    return ((await response.json()) as { results: SeerrRequest[] }).results;
  });

/** Removes every request and the media they made, so the next test starts clean. */
export const clearSeerrRequests = () =>
  asAdmin(async (call) => {
    const response = await call("/api/v1/request?take=100&filter=all");
    const { results } = (await response.json()) as { results: SeerrRequest[] };
    for (const request of results) {
      await call(`/api/v1/request/${request.id}`, { method: "DELETE" });
      await call(`/api/v1/media/${request.media.id}`, {
        method: "DELETE",
      }).catch(() => {});
    }
  });

/** What Seerr finds for `query`; throws when it cannot reach its catalogue. */
export const seerrSearch = (query: string) =>
  asAdmin(async (call) => {
    const response = await call(
      `/api/v1/search?query=${encodeURIComponent(query)}&page=1`,
    );
    return (
      (await response.json()) as {
        results: {
          id: number;
          mediaType: string;
          title?: string;
          name?: string;
        }[];
      }
    ).results;
  });
