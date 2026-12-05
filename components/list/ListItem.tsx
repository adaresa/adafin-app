import { Ionicons } from "@expo/vector-icons";
import type { PropsWithChildren, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, TouchableOpacity, View, type ViewProps } from "react-native";
import { Colors } from "@/constants/Colors";
import { Text } from "../common/Text";

interface Props extends ViewProps {
  title?: string | null | undefined;
  subtitle?: string | null | undefined;
  subtitleColor?: "default" | "red";
  value?: string | null | undefined;
  children?: ReactNode;
  iconAfter?: ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
  showArrow?: boolean;
  textColor?: "default" | "blue" | "red";
  onPress?: () => void;
  disabled?: boolean;
  disabledByAdmin?: boolean;
}

export const ListItem: React.FC<PropsWithChildren<Props>> = ({
  title,
  subtitle,
  value,
  iconAfter,
  children,
  showArrow = false,
  icon,
  textColor = "default",
  onPress,
  disabled = false,
  disabledByAdmin = false,
  ...viewProps
}) => {
  const { t } = useTranslation();
  const effectiveSubtitle = disabledByAdmin
    ? t("home.settings.disabled_by_admin")
    : subtitle;
  const isDisabled = disabled || disabledByAdmin;
  // Android trims the padding (its controls sit taller); SettingSwitch caps the switch height.
  const rowSizing =
    Platform.OS === "android" ? "min-h-[42px] py-1.5" : "min-h-[42px] py-2";
  if (onPress)
    return (
      <TouchableOpacity
        disabled={isDisabled}
        onPress={onPress}
        className={`flex flex-row items-center justify-between bg-neutral-900 ${rowSizing} pr-4 pl-4 ${isDisabled ? "opacity-50" : ""}`}
        {...(viewProps as any)}
      >
        <ListItemContent
          title={title}
          subtitle={effectiveSubtitle}
          subtitleColor={disabledByAdmin ? "red" : undefined}
          value={value}
          icon={icon}
          textColor={textColor}
          showArrow={showArrow}
          iconAfter={iconAfter}
        >
          {children}
        </ListItemContent>
      </TouchableOpacity>
    );
  return (
    <View
      className={`flex flex-row items-center justify-between bg-neutral-900 ${rowSizing} pr-4 pl-4 ${isDisabled ? "opacity-50" : ""}`}
      {...viewProps}
    >
      <ListItemContent
        title={title}
        subtitle={effectiveSubtitle}
        subtitleColor={disabledByAdmin ? "red" : undefined}
        value={value}
        icon={icon}
        textColor={textColor}
        showArrow={showArrow}
        iconAfter={iconAfter}
      >
        {children}
      </ListItemContent>
    </View>
  );
};

const ListItemContent = ({
  title,
  subtitle,
  subtitleColor,
  textColor,
  icon,
  value,
  showArrow,
  iconAfter,
  children,
}: Props) => {
  return (
    <>
      <View className='flex flex-row items-center w-full'>
        {icon && (
          <View className='mr-3'>
            <Ionicons name={icon} size={20} color={Colors.primary} />
          </View>
        )}
        {/* The label shrinks only if it alone overflows; the value column takes the rest. */}
        <View className='shrink'>
          <Text
            className={
              textColor === "blue"
                ? "text-[#0584FE]"
                : textColor === "red"
                  ? "text-red-600"
                  : "text-white"
            }
          >
            {title}
          </Text>
          {subtitle && (
            <Text
              className={`text-[12px] mt-0.5 ${subtitleColor === "red" ? "text-red-600" : "text-[#9899A1]"}`}
            >
              {subtitle}
            </Text>
          )}
        </View>
        {value && (
          // Diagnostics (build string, token, URL) are only useful in full: wrap, the row grows to fit.
          <View className='flex-1 items-end pl-3'>
            <Text selectable className='text-right text-[#9899A1]'>
              {value}
            </Text>
          </View>
        )}
        {/* Capped so a control sized to its content (a URL field) can't squeeze the label to single letters. */}
        {children && (
          <View className='ml-auto pl-3 max-w-[70%]'>{children}</View>
        )}
        {showArrow && (
          <View className={children ? "ml-1" : "ml-auto"}>
            <Ionicons name='chevron-forward' size={18} color='#5A5960' />
          </View>
        )}
      </View>
      {iconAfter}
    </>
  );
};
