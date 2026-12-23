import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { PIN_LENGTH, TVPinInput } from "@/components/inputs/TVPinInput";
import { TVOptionList } from "@/components/tv/TVOptionList";
import { TVPill } from "@/components/tv/TVPill";
import type { TideIconName } from "@/design/components/TideIcon";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";
import type { AccountSecurityType } from "@/utils/secureCredentials";
import { TVSignInPanel } from "./TVSignInPanel";

interface TVSaveAccountPanelProps {
  onClose: () => void;
  onSave: (securityType: AccountSecurityType, pinCode?: string) => void;
  username: string;
  /** Off after Quick Connect: an account that signs in through SSO has no password. */
  allowPassword?: boolean;
}

const PROTECTIONS: {
  type: AccountSecurityType;
  label: string;
  hint: string;
  icon: TideIconName;
}[] = [
  {
    type: "none",
    label: "save_account.no_protection",
    hint: "save_account.no_protection_desc",
    icon: "bolt",
  },
  {
    type: "pin",
    label: "save_account.pin_code",
    hint: "save_account.pin_code_desc",
    icon: "keypad",
  },
  {
    type: "password",
    label: "save_account.password",
    hint: "save_account.password_desc",
    icon: "lock",
  },
];

/** What this TV asks for before it opens the account again. */
export const TVSaveAccountPanel: React.FC<TVSaveAccountPanelProps> = ({
  onClose,
  onSave,
  username,
  allowPassword = true,
}) => {
  const { t } = useTranslation();
  const [choosingPin, setChoosingPin] = useState(false);
  const [pinCode, setPinCode] = useState("");
  const saveButton = useRef<ViewInstance | null>(null);
  const complete = pinCode.length === PIN_LENGTH;

  useEffect(() => {
    if (complete) requestTVFocus(saveButton.current);
  }, [complete]);

  if (choosingPin) {
    return (
      <TVSignInPanel
        title={t("pin.choose_pin")}
        subtitle={username}
        onBack={() => {
          setChoosingPin(false);
          setPinCode("");
        }}
      >
        <View style={styles.pin}>
          <TVPinInput value={pinCode} onChangeText={setPinCode} />
          <TVPill
            look='primary'
            label={t("save_account.save_button")}
            refSetter={(view) => {
              saveButton.current = view;
            }}
            // Not `disabled`: the focus is asked for as the last digit lands.
            onPress={() => {
              if (complete) onSave("pin", pinCode);
            }}
          />
        </View>
      </TVSignInPanel>
    );
  }

  const options = PROTECTIONS.filter(
    ({ type }) => allowPassword || type !== "password",
  );
  return (
    <TVSignInPanel
      title={t("save_account.title")}
      subtitle={username}
      onBack={onClose}
    >
      <TVOptionList
        options={options.map(({ type, label, hint, icon }) => ({
          label: t(label),
          sublabel: t(hint),
          icon,
          value: type,
          selected: false,
        }))}
        onPick={({ value }) => {
          if (value === "pin") setChoosingPin(true);
          else onSave(value);
        }}
      />
    </TVSignInPanel>
  );
};

const styles = StyleSheet.create({
  pin: { alignItems: "center", gap: scaleSize(48), paddingTop: scaleSize(32) },
});
