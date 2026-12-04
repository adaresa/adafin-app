import { createContext, useContext } from "react";

// Expo Router 58 gives a child route none of its parent's params, so the layout hands the id down.
export const MusicLibraryIdContext = createContext<string | undefined>(
  undefined,
);

export const useMusicLibraryId = () => useContext(MusicLibraryIdContext);
