import { FontAwesome } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { TouchableOpacity } from "react-native";
import { Text } from "@/components/common/Text";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import {
  SortSheetContent,
  type SortSheetContentProps,
} from "./SortSheetContent";

export type SortButtonProps = Omit<SortSheetContentProps, "onClose">;

/** What a grid is sorted by, opening the choices. */
export const SortButton = ({
  options,
  sortBy,
  sortOrder,
  onChange,
}: SortButtonProps) => {
  const { t } = useTranslation();
  const { showModal, hideModal } = useGlobalModal();
  return (
    <TouchableOpacity
      onPress={() =>
        showModal(
          <SortSheetContent
            options={options}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onChange={onChange}
            onClose={hideModal}
          />,
        )
      }
      accessibilityRole='button'
      accessibilityHint={t("library.filters.sort_by")}
      className='mr-1 px-3 py-1.5 rounded-full flex flex-row items-center space-x-1 bg-neutral-900 border border-neutral-900'
    >
      <Text className='text-neutral-100 text-xs font-semibold'>
        {options.find((option) => option.key === sortBy)?.value ??
          t("library.filters.sort_by")}
      </Text>
      <FontAwesome
        name='sort'
        size={14}
        color='white'
        style={{ opacity: 0.5 }}
      />
    </TouchableOpacity>
  );
};
