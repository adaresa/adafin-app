import { useKeepAwake } from "expo-keep-awake";

/** Reading touches the screen too seldom to keep it on. */
export const useScreenAwake = () => useKeepAwake();
