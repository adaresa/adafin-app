import { BottomSheetModal } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { DismissKeyboardArea } from "@/components/common/DismissKeyboardArea";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { radii, sizes } from "@/design/space";
import type { AccountSecurityType } from "@/utils/secureCredentials";
import { PinInput } from "./inputs/PinInput";
import { KeyboardSheet } from "./KeyboardSheet";

interface SaveAccountModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (securityType: AccountSecurityType, pinCode?: string) => void;
  username: string;
}

interface SecurityOption {
  type: AccountSecurityType;
  titleKey: string;
  descriptionKey: string;
  icon: TideIconName;
}

const SECURITY_OPTIONS: SecurityOption[] = [
  {
    type: "none",
    titleKey: "save_account.no_protection",
    descriptionKey: "save_account.no_protection_desc",
    icon: "bolt",
  },
  {
    type: "pin",
    titleKey: "save_account.pin_code",
    descriptionKey: "save_account.pin_code_desc",
    icon: "keypad",
  },
  {
    type: "password",
    titleKey: "save_account.password",
    descriptionKey: "save_account.password_desc",
    icon: "lock",
  },
];

export const SaveAccountModal: React.FC<SaveAccountModalProps> = ({
  visible,
  onClose,
  onSave,
  username,
}) => {
  const { t } = useTranslation();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const [selectedType, setSelectedType] = useState<AccountSecurityType>("none");
  const [pinCode, setPinCode] = useState("");

  const isPresentedRef = useRef(false);

  useEffect(() => {
    if (visible) {
      bottomSheetModalRef.current?.present();
    } else if (isPresentedRef.current) {
      bottomSheetModalRef.current?.dismiss();
      isPresentedRef.current = false;
    }
  }, [visible]);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index >= 0) {
        isPresentedRef.current = true;
      } else if (index === -1 && isPresentedRef.current) {
        isPresentedRef.current = false;
        resetState();
        onClose();
      }
    },
    [onClose],
  );

  const resetState = () => {
    setSelectedType("none");
    setPinCode("");
  };

  const handleOptionSelect = (type: AccountSecurityType) => {
    setSelectedType(type);
    setPinCode("");
  };

  const handleSave = () => {
    onSave(selectedType, selectedType === "pin" ? pinCode : undefined);
    resetState();
  };

  const handleCancel = () => {
    resetState();
    onClose();
  };

  const settingPin = selectedType === "pin";
  const canSave = !settingPin || pinCode.length === 4;

  return (
    <KeyboardSheet
      sheetRef={bottomSheetModalRef}
      title={t(settingPin ? "pin.choose_pin" : "save_account.title")}
      subtitle={t(
        settingPin ? "pin.choose_pin_for" : "save_account.how_to_switch",
        { username },
      )}
      onClose={handleCancel}
      onChange={handleSheetChanges}
    >
      <DismissKeyboardArea>
        {/* One step at a time: with the choices above it, the PIN and Save
            would not fit over a small phone's keyboard. */}
        {settingPin ? (
          <PinInput
            value={pinCode}
            onChangeText={setPinCode}
            length={4}
            autoFocus
            accessibilityLabel={t("pin.choose_pin")}
          />
        ) : (
          <View accessibilityRole='radiogroup' style={styles.options}>
            {SECURITY_OPTIONS.map((option) => {
              const selected = selectedType === option.type;
              return (
                <PressableScale
                  key={option.type}
                  onPress={() => handleOptionSelect(option.type)}
                  highlight={tide.surface2}
                  style={[styles.option, selected && styles.selected]}
                  accessibilityRole='radio'
                  accessibilityState={{ checked: selected }}
                >
                  <TideIcon
                    name={option.icon}
                    size={22}
                    color={selected ? tide.accentText : tide.text2}
                  />
                  <View style={styles.optionText}>
                    <TideText variant='rowTitle'>{t(option.titleKey)}</TideText>
                    <TideText variant='secondary' color='text2'>
                      {t(option.descriptionKey)}
                    </TideText>
                  </View>
                  {selected ? (
                    <TideIcon name='check' size={18} color={tide.accentText} />
                  ) : null}
                </PressableScale>
              );
            })}
          </View>
        )}

        <Button
          label={t("save_account.save_button")}
          onPress={handleSave}
          disabled={!canSave}
          style={styles.action}
        />
        {settingPin ? (
          <Pressable
            onPress={() => handleOptionSelect("none")}
            style={styles.other}
            accessibilityRole='button'
          >
            <TideText variant='rowTitle' color='accentText'>
              {t("save_account.other_protection")}
            </TideText>
          </Pressable>
        ) : null}
      </DismissKeyboardArea>
    </KeyboardSheet>
  );
};

const styles = StyleSheet.create({
  options: { gap: 8 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.group,
    borderWidth: 1,
    borderColor: tide.outline,
    overflow: "hidden",
  },
  selected: { borderColor: tide.accentText },
  optionText: { flex: 1, gap: 2 },
  action: { marginTop: 20 },
  other: {
    alignSelf: "center",
    justifyContent: "center",
    minHeight: sizes.minTarget,
    paddingHorizontal: 16,
    marginTop: 4,
  },
});
