import { Stack } from "expo-router";
import { SystemBars } from "react-native-edge-to-edge";

// The manhwa reader, full screen above the tabs like the player.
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
