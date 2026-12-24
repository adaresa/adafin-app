import type { NetInfoState } from "@react-native-community/netinfo";

/** Cellular, or a network the system calls expensive (Low Data Mode). */
export const isMeteredNetwork = (state: NetInfoState | null): boolean => {
  if (!state) return false;
  const details = state.details as { isConnectionExpensive?: boolean } | null;
  return state.type === "cellular" || details?.isConnectionExpensive === true;
};
