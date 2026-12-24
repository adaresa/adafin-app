// A browser has no keychain, and what a page stores any script on it can read.
// So secrets (saved accounts, the request server's password, header values) last
// only as long as the page; the session itself is stored as Jellyfin web's is.
const values = new Map();

export const AFTER_FIRST_UNLOCK = 0;
export const getItem = (key) => values.get(key) ?? null;
export const setItem = (key, value) => {
  values.set(key, value);
};
export const getItemAsync = async (key) => getItem(key);
export const setItemAsync = async (key, value) => setItem(key, value);
export const deleteItemAsync = async (key) => {
  values.delete(key);
};
