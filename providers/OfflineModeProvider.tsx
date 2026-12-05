import { createContext, type ReactNode, useContext } from "react";

const UNSET = Symbol("OfflineModeNotProvided");

const OfflineModeContext = createContext<boolean | typeof UNSET>(UNSET);

interface OfflineModeProviderProps {
  isOffline: boolean;
  children: ReactNode;
}

/** Wrap pages that serve downloaded content. */
export function OfflineModeProvider({
  isOffline,
  children,
}: OfflineModeProviderProps) {
  return (
    <OfflineModeContext.Provider value={isOffline}>
      {children}
    </OfflineModeContext.Provider>
  );
}

/** Set at page level by an OfflineModeProvider. */
export function useOfflineMode(): boolean {
  const context = useContext(OfflineModeContext);
  if (context === UNSET) {
    return false;
  }
  return context;
}
