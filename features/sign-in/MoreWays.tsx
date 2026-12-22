import { Ionicons } from "@expo/vector-icons";
import { type PropsWithChildren, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Text } from "@/components/common/Text";
import { tide } from "@/design/colors";

/** The ways in that most people never need, folded away under one quiet line. */
export function MoreWays({
  label,
  children,
}: PropsWithChildren<{ label: string }>) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <TouchableOpacity
        onPress={() => setOpen(!open)}
        accessibilityRole='button'
        accessibilityState={{ expanded: open }}
        className='flex flex-row items-center justify-center py-3'
        activeOpacity={0.7}
      >
        <Text className='text-neutral-400 mr-1'>{label}</Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={16}
          color={tide.text2}
        />
      </TouchableOpacity>
      {open ? children : null}
    </View>
  );
}
