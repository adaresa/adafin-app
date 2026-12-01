import { Stack } from "expo-router";
import { SystemBars } from "react-native-edge-to-edge";

// AdaFin's manhwa reader, full screen above the tabs as the video player is:
// no status bar, and the home indicator hides itself (app-v1-spec §2.5). The
// orientation is left to the device. The screen lives in adafin/manhwa/reader.
export default function ManhwaReaderLayout() {
  return (
    <>
      <SystemBars hidden />
      <Stack>
        <Stack.Screen
          name='[bookId]'
          options={{
            headerShown: false,
            autoHideHomeIndicator: true,
            title: "",
          }}
        />
      </Stack>
    </>
  );
}
