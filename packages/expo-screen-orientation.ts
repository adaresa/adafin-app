import { Platform } from "react-native";
import {
  Orientation as DummyOrientation,
  OrientationLock as DummyOrientationLock,
} from "./expo-screen-orientation.tv";

const dummyLockAsync = async () => {};
const dummyUnlockAsync = async () => {};
const dummyGetOrientationAsync = async () => DummyOrientation.UNKNOWN;

// TV has no expo-screen-orientation native module.
let ScreenOrientation: any;
if (!Platform.isTV) {
  ScreenOrientation = require("expo-screen-orientation");
}

export const OrientationLock = Platform.isTV
  ? DummyOrientationLock
  : ScreenOrientation?.OrientationLock;
export const Orientation = Platform.isTV
  ? DummyOrientation
  : ScreenOrientation?.Orientation;

export const lockAsync = Platform.isTV
  ? dummyLockAsync
  : ScreenOrientation?.lockAsync;
export const unlockAsync = Platform.isTV
  ? dummyUnlockAsync
  : ScreenOrientation?.unlockAsync;
export const getOrientationAsync = Platform.isTV
  ? dummyGetOrientationAsync
  : ScreenOrientation?.getOrientationAsync;
export const addOrientationChangeListener = Platform.isTV
  ? () => ({ remove: () => {} })
  : ScreenOrientation?.addOrientationChangeListener;
