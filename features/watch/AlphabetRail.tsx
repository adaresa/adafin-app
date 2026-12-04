import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type GestureResponderEvent,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { CARD_LAYOUTS } from "@/components/cards/CardData";
import { Text } from "@/components/common/Text";
import {
  ALPHABET,
  letterAtIndex,
  letterAtOffset,
  railMarginToClear,
} from "@/utils/jellyfin/alphabetJump";

// The rail stands in the grid's side gutter, beside the artwork.
const RAIL_WIDTH = CARD_LAYOUTS.portrait.contentInset;
const MAX_LETTER_HEIGHT = 18;
const MAX_RAIL_HEIGHT = ALPHABET.length * MAX_LETTER_HEIGHT;
const MAX_FONT_SIZE = 11;
const BUBBLE_SIZE = 56;

interface Props {
  active: string | null;
  onSelect: (letter: string) => void;
  style?: StyleProp<ViewStyle>;
  /** The list header's height: centred on a short screen, the first letters stood on the filter chips. */
  clearTop?: number;
}

export const AlphabetRail: React.FC<Props> = ({
  active,
  onSelect,
  style,
  clearTop = 0,
}) => {
  const { t } = useTranslation();
  const [height, setHeight] = useState(0);
  const [areaHeight, setAreaHeight] = useState(0);
  // Reaches the list only on release: every letter crossed would refetch the library.
  const [scrubbed, setScrubbed] = useState<string | null>(null);

  // Taken as a touch lands: past the first event Android reports `locationY` against
  // whichever view the finger has drifted onto.
  const railTop = useRef(0);

  const letterUnder = (event: GestureResponderEvent) =>
    letterAtOffset(event.nativeEvent.pageY - railTop.current, height);
  const track = (event: GestureResponderEvent) =>
    setScrubbed(letterUnder(event));

  const highlighted = scrubbed ?? active;
  // On a short screen the letters shrink with their slot instead of running together.
  const fontSize = Math.min(
    MAX_FONT_SIZE,
    (height / ALPHABET.length) * 0.85 || MAX_FONT_SIZE,
  );

  return (
    <View
      pointerEvents='box-none'
      onLayout={(event) => setAreaHeight(event.nativeEvent.layout.height)}
      style={[
        { position: "absolute", width: RAIL_WIDTH, justifyContent: "center" },
        style,
      ]}
    >
      <View
        accessible
        accessibilityRole='adjustable'
        accessibilityLabel={t("library.jump_to_letter")}
        accessibilityValue={{ text: active ?? undefined }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const step = nativeEvent.actionName === "increment" ? 1 : -1;
          onSelect(letterAtIndex(ALPHABET.indexOf(active ?? "") + step));
        }}
        onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          railTop.current =
            event.nativeEvent.pageY - event.nativeEvent.locationY;
          track(event);
        }}
        onResponderMove={track}
        onResponderRelease={(event) => {
          setScrubbed(null);
          onSelect(letterUnder(event));
        }}
        onResponderTerminate={() => setScrubbed(null)}
        style={{
          flexGrow: 1,
          maxHeight: MAX_RAIL_HEIGHT,
          marginTop: railMarginToClear(areaHeight, clearTop, MAX_RAIL_HEIGHT),
        }}
      >
        {/* The letters take no touches, so offsets measure from the rail's top. */}
        <View pointerEvents='none' style={{ flex: 1 }}>
          {ALPHABET.map((letter) => (
            <View
              key={letter}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontSize,
                  fontWeight: letter === highlighted ? "800" : "500",
                  color: letter === highlighted ? "#fff" : "#a3a3a3",
                }}
              >
                {letter}
              </Text>
            </View>
          ))}
        </View>
      </View>
      {scrubbed && (
        <View
          pointerEvents='none'
          style={{
            position: "absolute",
            right: RAIL_WIDTH + 12,
            width: BUBBLE_SIZE,
            height: BUBBLE_SIZE,
            borderRadius: BUBBLE_SIZE / 2,
            backgroundColor: "rgba(38,38,38,0.95)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 28, fontWeight: "700" }}>{scrubbed}</Text>
        </View>
      )}
    </View>
  );
};
