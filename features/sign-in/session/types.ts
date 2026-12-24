import type { Api, Jellyfin } from "@jellyfin/sdk";
import type { UserDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { QueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import type { SetStateAction } from "react";
import type { QuickConnectStatus } from "@/hooks/useQuickConnect";
import type { AccountSecurityType } from "@/utils/secureCredentials";

export interface Server {
  address: string;
  /** What the server calls itself, kept beside its address in the saved servers. */
  name?: string;
}

export interface LoginOptions {
  saveAccount?: boolean;
  securityType?: AccountSecurityType;
  pinCode?: string;
}

export interface SaveAccountOptions {
  securityType?: AccountSecurityType;
  pinCode?: string;
  serverName?: string;
}

export interface JellyfinContextValue {
  discoverServers: (url: string) => Promise<Server[]>;
  setServer: (server: Server) => Promise<void>;
  removeServer: () => void;
  login: (
    username: string,
    password: string,
    serverName?: string,
    options?: LoginOptions,
  ) => Promise<void>;
  saveCurrentAccount: (options?: SaveAccountOptions) => Promise<void>;
  logout: () => Promise<void>;
  initiateQuickConnect: () => Promise<string | undefined>;
  stopQuickConnectPolling: () => void;
  isQuickConnectApproved: () => Promise<boolean | undefined>;
  quickConnectStatus: QuickConnectStatus;
  loginWithSavedCredential: (
    serverUrl: string,
    userId: string,
  ) => Promise<void>;
  loginWithPassword: (
    serverUrl: string,
    username: string,
    password: string,
  ) => Promise<void>;
  removeSavedCredential: (serverUrl: string, userId: string) => Promise<void>;
  removeSavedServer: (serverUrl: string) => Promise<void>;
  switchServerUrl: (newUrl: string) => void;
}

/** What the provider's layers share: the client, the session atoms, and the query cache. */
export interface SessionEnv {
  jellyfin: Jellyfin | undefined;
  api: Api | null;
  setApi: (update: SetStateAction<Api | null>) => void;
  user: UserDto | null;
  setUser: (update: SetStateAction<UserDto | null>) => void;
  queryClient: QueryClient;
  t: TFunction;
}
