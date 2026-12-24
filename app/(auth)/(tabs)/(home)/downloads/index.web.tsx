import { Redirect } from "expo-router";

/** Downloads are the phone's: a browser has nowhere to keep them. */
export default function DownloadsPage() {
  return <Redirect href='/(auth)/(tabs)/(home)' />;
}
