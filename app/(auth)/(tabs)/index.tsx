import { Redirect } from "expo-router";

// "/" matches this route. Native tabs redirect instead; the Android TV stack renders it.
export default function Index() {
  return <Redirect href='/(auth)/(tabs)/(home)' />;
}
