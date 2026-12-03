/**
 * The reading service of the flow test server, reached as another device of
 * the reader would: through the bridge's exchange and the front's gate.
 */
import { testerFetch } from "./network";
import { type FlowAccount, flowServer } from "./server";
import { signIn, signOut } from "./session";

const request = async (
  path: string,
  init: RequestInit & { headers: Record<string, string> },
) => {
  const response = await testerFetch(flowServer().url + path, {
    ...init,
    credentials: "omit",
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path}: ${response.status}`);
  }
  return response;
};

/** Runs `work` with a bridge session of `account`, opened and closed around it. */
const withReadingSession = async <T>(
  work: (headers: Record<string, string>) => Promise<T>,
  account: FlowAccount = flowServer().users.root,
): Promise<T> => {
  const jellyfin = await signIn(account, {
    deviceId: "flow-test-reader",
    tester: true,
  });
  const origin = { Origin: flowServer().url };
  try {
    const exchanged = await request("/manhwa-auth/native/exchange", {
      method: "POST",
      headers: {
        ...origin,
        Authorization: `Bearer ${jellyfin.api.accessToken}`,
      },
    });
    const { session } = (await exchanged.json()) as { session: string };
    const headers = { ...origin, "X-Manhwa-Session": session };
    try {
      return await work(headers);
    } finally {
      await request("/manhwa-auth/logout", { method: "POST", headers });
    }
  } finally {
    await signOut(jellyfin);
  }
};

/** Leaves `bookId` read up to `page` (1-based), as another device would. */
export const setChapterRead = (bookId: string, page: number) =>
  withReadingSession((headers) =>
    request(`/manhwa/api/v1/books/${bookId}/read-progress`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ page }),
    }),
  );

/** Every seeded chapter back to unread. */
export const resetReading = () =>
  withReadingSession(async (headers) => {
    for (const book of flowServer().manhwa.books) {
      await testerFetch(
        `${flowServer().url}/manhwa/api/v1/books/${book.id}/read-progress`,
        { method: "DELETE", headers, credentials: "omit" },
      );
    }
  });

/** Where the server says the reader got to in `bookId`: the page, or nothing. */
export const readProgress = (bookId: string) =>
  withReadingSession(async (headers) => {
    const response = await request(`/manhwa/api/v1/books/${bookId}`, {
      headers,
    });
    const book = (await response.json()) as {
      readProgress?: { page: number; completed: boolean } | null;
    };
    return book.readProgress ?? undefined;
  });
