import { Slot, Stack } from "expo-router";
import TopTabs from "expo-router/js-top-tabs";
import { Platform } from "react-native";
import { Colors } from "@/constants/Colors";

// Opens on Programs; without an anchor the tabs open on the first by name, Channels.
export const unstable_settings = { anchor: "programs" };

const Layout = () => {
  // The TV page draws its own tabs.
  if (Platform.isTV) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <Slot />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: "Live TV" }} />
      <TopTabs
        keyboardDismissMode='none'
        screenOptions={{
          tabBarBounces: true,
          tabBarLabelStyle: { fontSize: 10 },
          tabBarItemStyle: {
            width: 100,
          },
          tabBarStyle: { backgroundColor: "black" },
          animationEnabled: true,
          lazy: true,
          swipeEnabled: true,
          tabBarIndicatorStyle: { backgroundColor: Colors.primary },
          tabBarScrollEnabled: true,
        }}
      >
        <TopTabs.Screen name='programs' />
        <TopTabs.Screen name='guide' />
        <TopTabs.Screen name='channels' />
        <TopTabs.Screen name='recordings' />
      </TopTabs>
    </>
  );
};

export default Layout;
