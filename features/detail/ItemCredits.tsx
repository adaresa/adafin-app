import type { BaseItemPerson } from "@jellyfin/sdk/lib/generated-client/models";
import type React from "react";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { View, type ViewProps } from "react-native";
import { Text } from "@/components/common/Text";
import {
  DETAIL_FACTS_MAX_FONT_SCALE,
  useTextScale,
} from "@/design/useTextScale";
import useRouter from "@/hooks/useAppRouter";
import { useCreditLines } from "@/hooks/useCastCrew";
import { useOfflineMode } from "@/providers/OfflineModeProvider";

// Wide enough for the English labels, so every line's names start at one column.
const LABEL_MIN_WIDTH = 96;

/** Grows with the text size, as the rest of the page does. */
const SCALING = {
  allowFontScaling: true,
  maxFontSizeMultiplier: DETAIL_FACTS_MAX_FONT_SCALE,
} as const;

interface Props extends ViewProps {
  people?: BaseItemPerson[] | null;
}

/** Labelled credits lines (directors, writers, ...), each name a link. */
export const ItemCredits: React.FC<Props> = ({ people, ...props }) => {
  const { t } = useTranslation();
  const router = useRouter();
  const isOffline = useOfflineMode();
  const textScale = useTextScale(DETAIL_FACTS_MAX_FONT_SCALE);
  const lines = useCreditLines(people);

  if (lines.length === 0) return null;

  return (
    <View {...props}>
      {lines.map((line) => (
        <View key={line.kind} className='flex flex-row mb-1'>
          {/* A minimum, so a longer translated label pushes its names over, unbroken. */}
          <Text
            {...SCALING}
            className='text-neutral-400 mr-2'
            style={{ minWidth: LABEL_MIN_WIDTH * textScale }}
          >
            {t(`item_card.credits.${line.kind}`, {
              count: line.people.length,
            })}
          </Text>
          <Text {...SCALING} className='flex-1'>
            {line.people.map(({ id, name }, index) => (
              <Fragment key={id ?? name}>
                {index > 0 && ", "}
                {/* Offline, a person page would open onto an error. */}
                {id && !isOffline ? (
                  <Text
                    {...SCALING}
                    accessibilityRole='link'
                    onPress={() =>
                      router.push({
                        pathname: "/persons/[personId]",
                        params: { personId: id },
                      })
                    }
                  >
                    {name}
                  </Text>
                ) : (
                  name
                )}
              </Fragment>
            ))}
          </Text>
        </View>
      ))}
    </View>
  );
};
