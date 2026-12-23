import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Animated, StyleSheet, View } from "react-native";
import { PIN_LENGTH, TVPinInput } from "@/components/inputs/TVPinInput";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { scaleSize } from "@/utils/scaleSize";
import { verifyAccountPIN } from "@/utils/secureCredentials";
import { createSubmission } from "@/utils/submission";

/** How long the dots of a wrong PIN stay up. */
const WRONG_MS = 300;

interface TVPinEntryProps {
  serverUrl: string;
  userId: string;
  onSuccess: () => void;
  /** Asked for and confirmed; no link without it. */
  onForgotPIN?: () => void;
}

/** In a side panel: the PIN of a saved account. */
export const TVPinEntry: React.FC<TVPinEntryProps> = ({
  serverUrl,
  userId,
  onSuccess,
  onForgotPIN,
}) => {
  const { t } = useTranslation();
  const [pinCode, setPinCode] = useState("");
  const [wrong, setWrong] = useState(false);
  /** Until the next key. */
  const [refused, setRefused] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const submission = useRef(createSubmission()).current;
  const shake = useRef(new Animated.Value(0)).current;

  // A check that answers after the panel closed must not sign anyone in.
  useEffect(() => {
    submission.show();
    return () => {
      submission.dismiss();
    };
  }, [submission]);

  useEffect(() => {
    if (!wrong) return;
    Animated.sequence(
      [15, -15, 15, 0].map((toValue) =>
        Animated.timing(shake, {
          toValue,
          duration: 50,
          useNativeDriver: true,
        }),
      ),
    ).start();
    const timer = setTimeout(() => {
      setPinCode("");
      setWrong(false);
    }, WRONG_MS);
    return () => clearTimeout(timer);
  }, [wrong, shake]);

  const enter = async (pin: string) => {
    if (verifying || wrong) return;
    setPinCode(pin);
    setRefused(false);
    if (pin.length < PIN_LENGTH || !submission.start()) return;
    setVerifying(true);
    const valid = await verifyAccountPIN(serverUrl, userId, pin).catch(
      () => false,
    );
    if (!submission.finish()) return;
    setVerifying(false);
    if (valid) onSuccess();
    else {
      setWrong(true);
      setRefused(true);
    }
  };

  const askToForget = () =>
    Alert.alert(t("pin.forgot_pin"), t("pin.forgot_pin_desc"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        style: "destructive",
        onPress: onForgotPIN,
      },
    ]);

  return (
    <View style={styles.entry}>
      <Animated.View style={{ transform: [{ translateX: shake }] }}>
        <TVPinInput
          value={pinCode}
          onChangeText={(pin) => void enter(pin)}
          wrong={wrong}
          disabled={verifying}
        />
      </Animated.View>
      {/* Always there, so that the keys stay where they are. */}
      <TVText color='danger' accessibilityLiveRegion='assertive'>
        {refused ? t("pin.invalid_pin") : " "}
      </TVText>
      {onForgotPIN ? (
        <TVPill look='bare' label={t("pin.forgot_pin")} onPress={askToForget} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  entry: {
    alignItems: "center",
    gap: scaleSize(40),
    paddingTop: scaleSize(32),
  },
});
