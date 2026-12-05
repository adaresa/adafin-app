import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { Slider } from "react-native-awesome-slider";
import { type SharedValue, useSharedValue } from "react-native-reanimated";

/** The thumbless 0–100 slider with an icon that the volume and brightness controls share. */
export const ControlSlider = ({
  progress,
  onValueChange,
  icon,
}: {
  progress: SharedValue<number>;
  onValueChange: (value: number) => void;
  icon: ComponentProps<typeof Ionicons>["name"];
}) => {
  const min = useSharedValue(0);
  const max = useSharedValue(100);
  return (
    <View style={styles.sliderContainer}>
      <Slider
        progress={progress}
        minimumValue={min}
        maximumValue={max}
        thumbWidth={0}
        onValueChange={onValueChange}
        renderBubble={() => null}
        renderThumb={() => null}
        containerStyle={{
          borderRadius: 50,
        }}
        theme={{
          minimumTrackTintColor: "#FDFDFD",
          maximumTrackTintColor: "#5A5A5A",
        }}
      />
      <Ionicons
        name={icon}
        size={20}
        color='#FDFDFD'
        style={{
          marginLeft: 8,
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  sliderContainer: {
    width: 130,
    display: "flex",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
});
