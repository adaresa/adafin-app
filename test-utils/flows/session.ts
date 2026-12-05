/**
 * Sessions on the flow test server, for what a flow does not test itself:
 * starting signed in, and reading what the server recorded.
 */
import { type Api, Jellyfin } from "@jellyfin/sdk";
import type {
  SessionInfoDto,
  UpdateUserItemDataDto,
  UserDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  getAuthenticationApi,
  getItemUpdateApi,
  getLibraryApi,
  getSessionApi,
  getShowApi,
  getUserDataApi,
} from "@jellyfin/sdk/lib/utils/api";
import axios from "axios";
import { ADAFIN_CLIENT_NAME } from "@/constants/Identity";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  capabilitiesUrl,
  parseCapabilitiesDocument,
} from "@/utils/capabilities/parse";
import { getOrSetDeviceId } from "@/utils/device";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import { storage } from "@/utils/mmkv";
import { store } from "@/utils/store";
import { network, testerAdapter } from "./network";
import { type FlowAccount, flowServer } from "./server";

export interface SignedIn {
  readonly api: Api;
  readonly user: UserDto;
}

const client = (deviceId: string) =>
  new Jellyfin({
    clientInfo: { name: ADAFIN_CLIENT_NAME, version: "flows" },
    deviceInfo: { name: "Flow test", id: deviceId },
  });

/**
 * Signs `account` in under `deviceId` with the SDK, as the app's client: over
 * the phone's network by default, or, for a device of the test's own
 * (`tester`), whatever the phone's network does.
 */
export const signIn = async (
  account: FlowAccount,
  {
    url = flowServer().url,
    deviceId = getOrSetDeviceId(),
    tester = false,
  }: { url?: string; deviceId?: string; tester?: boolean } = {},
): Promise<SignedIn> => {
  const jellyfin = client(deviceId);
  const api = (token?: string) =>
    tester
      ? jellyfin.createApi(url, token, axios.create({ adapter: testerAdapter }))
      : createApiWithCustomHeaders(jellyfin, url, token);
  const auth = await getAuthenticationApi(api()).authenticateUserByName({
    authenticateUserByName: { Username: account.name, Pw: account.password },
  });
  const token = auth.data.AccessToken;
  const user = auth.data.User;
  if (!token || !user) throw new Error(`No session for ${account.name}`);
  return { api: api(token), user };
};

/** Ends a session on the server. */
export const signOut = async ({ api }: SignedIn): Promise<void> => {
  await getSessionApi(api).reportSessionEnded();
};

/**
 * Starts the app signed in, as a cold start finds it: the session in storage
 * and in the session atoms. Returns the sign-out for `afterAll`.
 */
export const startSignedIn = async (
  account: FlowAccount = flowServer().users.root,
): Promise<SignedIn & { end: () => Promise<void> }> => {
  const session = await signIn(account);
  storage.set("serverUrl", session.api.basePath);
  storage.set("token", session.api.accessToken);
  storage.set("user", JSON.stringify(session.user));
  store.set(apiAtom, session.api);
  store.set(userAtom, session.user);
  return {
    ...session,
    end: async () => {
      store.set(apiAtom, null);
      store.set(userAtom, null);
      // What the app still has in flight is answered before the session ends.
      await network.idle();
      await signOut(session);
    },
  };
};

/** Runs `work` as `account` on a device of the test's own, not the app's. */
const elsewhere = async <T>(
  work: (session: SignedIn) => Promise<T>,
  account: FlowAccount = flowServer().users.root,
): Promise<T> => {
  const session = await signIn(account, {
    deviceId: "flow-test-observer",
    tester: true,
  });
  try {
    return await work(session);
  } finally {
    await signOut(session);
  }
};

/**
 * Sets what the server holds for `account` and these items (progress,
 * played), as another device of theirs would have left it.
 */
export const setUserData = (
  itemIds: readonly string[],
  data: UpdateUserItemDataDto,
  account: FlowAccount = flowServer().users.root,
) =>
  elsewhere(async ({ api, user }) => {
    for (const itemId of itemIds) {
      await getUserDataApi(api).updateItemUserData({
        itemId,
        userId: user.Id,
        updateUserItemDataDto: data,
      });
    }
  }, account);

/**
 * Every seeded video back to never watched. Marking unplayed clears the
 * last-played date too, which next up and "started" read; user data alone
 * cannot.
 */
export const resetVideoUserData = (
  account: FlowAccount = flowServer().users.root,
) => {
  const server = flowServer();
  const ids = [
    ...Object.values(server.movies).map((movie) => movie.id),
    ...server.episodes.map((episode) => episode.id),
  ];
  return elsewhere(async ({ api, user }) => {
    for (const itemId of ids) {
      await getUserDataApi(api).markUnplayedItem({ itemId, userId: user.Id });
    }
  }, account);
};

/**
 * Says the server added these items at `date`, as the administrator edits
 * them. What is "new since you watched" is read from it, and Jellyfin takes it
 * from the files, which the seed keeps between resets: a test that depends on
 * it sets it. Returns what puts the dates back; call it in `afterEach`.
 */
export const setDateAdded = async (
  itemIds: readonly string[],
  date: string,
): Promise<() => Promise<void>> => {
  const setTo = (dates: ReadonlyMap<string, string>) =>
    elsewhere(async ({ api, user }) => {
      const before = new Map<string, string>();
      for (const [itemId, dateCreated] of dates) {
        // The whole item, as the server's metadata editor sends it back.
        const { data: item } = await getLibraryApi(api).getItem({
          itemId,
          userId: user.Id,
        });
        before.set(itemId, item.DateCreated ?? dateCreated);
        await getItemUpdateApi(api).updateItem({
          itemId,
          baseItemDto: { ...item, DateCreated: dateCreated },
        });
      }
      return before;
    });
  const before = await setTo(new Map(itemIds.map((id) => [id, date])));
  return async () => {
    await setTo(before);
  };
};

/**
 * The sessions the server holds for the app's device (`getOrSetDeviceId`),
 * read by the test server's administrator on a device of its own.
 */
export const appSessions = (): Promise<SessionInfoDto[]> =>
  elsewhere(async ({ api }) => {
    const { data } = await getSessionApi(api).getSessions({
      deviceId: getOrSetDeviceId(),
    });
    return data;
  });

/** What the server holds for `account` and this item: progress, played. */
export const userData = (
  itemId: string,
  account: FlowAccount = flowServer().users.root,
) =>
  elsewhere(async ({ api, user }) => {
    const { data } = await getUserDataApi(api).getItemUserData({
      itemId,
      userId: user.Id,
    });
    return data;
  }, account);

/** The episode the server offers next in a show, for `account`. */
export const nextUp = (
  seriesId: string,
  account: FlowAccount = flowServer().users.root,
) =>
  elsewhere(async ({ api, user }) => {
    const { data } = await getShowApi(api).getNextUp({
      userId: user.Id,
      seriesId,
    });
    return data.Items?.[0];
  }, account);

const homeRequest = async (
  { api }: SignedIn,
  method: "get" | "post",
  path: string,
  body?: unknown,
) =>
  (
    await api.axiosInstance.request({
      method,
      url: `${api.basePath}/adafin/v1/home/${path}`,
      data: body,
      headers: { Authorization: api.authorizationHeader },
    })
  ).data;

/**
 * Whether the flow server's plugin offers Home's feeds: 1.3.0.0 and later do.
 * Without them the app keeps hides on the device.
 */
export const serverHasHomeFeed = async () => {
  const url = capabilitiesUrl(flowServer().url);
  const { data } = await axios.get(url, { adapter: testerAdapter });
  return Boolean(parseCapabilitiesDocument(data, url)?.home);
};

/**
 * The names of what the plugin's Continue feed holds for `account`, as
 * another of their devices would see it.
 */
export const serverContinue = (
  account: FlowAccount = flowServer().users.root,
) =>
  elsewhere(async (session) => {
    const body = (await homeRequest(session, "get", "continue")) as {
      entries: { item?: { Name?: string }; series?: { title?: string } }[];
    };
    return body.entries.map(
      (entry) => entry.item?.Name ?? entry.series?.title ?? "",
    );
  }, account);

/** Puts a title back in the plugin's Continue for `account` (its undo). */
export const unhideOnServer = (
  titleKey: string,
  account: FlowAccount = flowServer().users.root,
) =>
  elsewhere(async (session) => {
    await homeRequest(session, "post", "continue/unhide", { titleKey });
  }, account);
