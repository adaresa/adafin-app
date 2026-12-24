export {
  addOrientationChangeListener,
  getOrientationAsync,
  Orientation,
  OrientationLock,
} from "expo-screen-orientation";

// A browser's window turns as its owner likes. Asked to hold still it refuses,
// and two such requests in a row cancel each other with an uncaught error.
export const lockAsync = async () => {};
export const unlockAsync = async () => {};
