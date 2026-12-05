import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import { View } from "react-native";
import { Text } from "../../components/common/Text";
import { Ratings } from "../../components/Ratings";
import { ItemCredits } from "./ItemCredits";
import { ItemActions } from "./SeriesActions";

interface Props {
  item: BaseItemDto;
}

export const SeriesHeader = ({ item }: Props) => {
  const startYear = useMemo(() => {
    if (item?.StartDate) {
      return new Date(item.StartDate)
        .toLocaleDateString("sv-SE", {
          calendar: "gregory",
          year: "numeric",
        })
        .toString()
        .trim();
    }
    return item.ProductionYear?.toString().trim();
  }, [item]);

  const endYear = useMemo(() => {
    if (item.EndDate) {
      return new Date(item.EndDate)
        .toLocaleDateString("sv-SE", {
          calendar: "gregory",
          year: "numeric",
        })
        .toString()
        .trim();
    }
    return "";
  }, [item]);

  const yearString = useMemo(() => {
    if (startYear && endYear) {
      if (startYear === endYear) return startYear;
      return `${startYear} - ${endYear}`;
    }
    if (startYear) {
      return startYear;
    }
    if (endYear) {
      return endYear;
    }
    return "";
  }, [startYear, endYear]);

  return (
    <View className='px-4 py-4'>
      <Text className='text-3xl font-bold' style={{ lineHeight: 38 }}>
        {item?.Name}
      </Text>
      {Boolean(yearString) && (
        // An explicit line height, or the descenders spill past the box the next line follows.
        <Text
          className='opacity-50'
          style={{ lineHeight: 20, marginBottom: 16 }}
        >
          {yearString}
        </Text>
      )}
      {/* Top-aligned: centring the taller actions pulled the badges up to the year. */}
      <View className='flex flex-row items-start justify-between mb-2'>
        <Ratings item={item} className='flex-1 mr-2' />
        <ItemActions item={item} />
      </View>
      <Text>{item?.Overview}</Text>
      <ItemCredits people={item.People} className='mt-4' />
    </View>
  );
};
