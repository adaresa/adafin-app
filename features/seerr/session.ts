import {
  SEERR_COOKIES_STORAGE_KEY,
  SEERR_USER_STORAGE_KEY,
} from "@/constants/Seerr";

interface SessionStore {
  get<T>(key: string): T | undefined;
  setAny(key: string, value: unknown): void;
}

// The cookie list must exist for useSeerr to build a client, even empty (iOS
// hides Set-Cookie from JavaScript); an automatic sign-in never calls test().
export const rememberSeerrSession = (store: SessionStore, user: unknown) => {
  store.setAny(SEERR_USER_STORAGE_KEY, user);
  if (store.get<string[]>(SEERR_COOKIES_STORAGE_KEY) === undefined) {
    store.setAny(SEERR_COOKIES_STORAGE_KEY, []);
  }
};
