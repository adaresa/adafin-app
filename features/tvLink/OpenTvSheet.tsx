import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useStore } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { MenuTitle } from "@/components/menu/MenuSheet";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import { radii, sizes, space } from "@/design/space";
import { type } from "@/design/type";
import {
  type PlayDevice,
  playDevicesAtom,
} from "@/features/remote/playDevices";
import { thisDeviceName } from "@/features/remote/thisDeviceName";
import { useChooseDevice } from "@/features/remote/useChooseDevice";
import type { NetworkTv } from "@/modules/tv-link";
import { writeErrorLog } from "@/utils/log";
import { knownTvsAtom, plainName, withNetworkId } from "./closedTvs";
import { openAdafinOnTv, pairWithTv } from "./connect";
import { type Pairing, TvLinkError } from "./protocol";
import { waitForTv } from "./waitForTv";

/** A TV that was asleep takes a while to wake, start the app and sign in. */
const OPEN_MS = 45_000;
const CODE_LENGTH = 6;

type Step = "opening" | "code" | "failed";

/** Opens Adafin on a TV where it's closed and has videos play there. The first time, the TV asks for a code. */
export function OpenTvSheet({
  tv,
  onOpened,
}: {
  tv: NetworkTv;
  /** In place of choosing the TV for whatever plays next. Closes the sheet itself. */
  onOpened?: (device: PlayDevice) => void;
}) {
  const { t } = useTranslation();
  const store = useStore();
  const choose = useChooseDevice();
  const [step, setStep] = useState<Step>("opening");
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  const pairing = useRef<Pairing | null>(null);
  /** Aborted once the sheet is closed: whoever closes it no longer wants the TV. */
  const life = useRef(new AbortController());
  const device = plainName(tv.name);

  const pair = useCallback(async () => {
    const { signal } = life.current;
    try {
      const started = await pairWithTv(tv, thisDeviceName(t));
      if (signal.aborted) {
        started.cancel();
        return;
      }
      pairing.current = started;
      setStep("code");
    } catch (error) {
      if (signal.aborted) return;
      writeErrorLog("Pairing with a TV failed", String(error));
      setStep("failed");
    }
  }, [tv, t]);

  const open = useCallback(async () => {
    const { signal } = life.current;
    setStep("opening");
    setCode("");
    setWrong(false);
    const openBefore = new Set(
      store.get(playDevicesAtom).map(({ deviceId }) => deviceId),
    );
    try {
      await openAdafinOnTv(tv);
      if (signal.aborted) return;
      const opened = await waitForTv(store, tv, {
        openBefore,
        timeoutMs: OPEN_MS,
        signal,
      });
      if (signal.aborted) return;
      if (!opened) {
        setStep("failed");
        return;
      }
      store.set(
        knownTvsAtom,
        withNetworkId(store.get(knownTvsAtom), opened.deviceId, tv.id),
      );
      (onOpened ?? choose)(opened);
    } catch (error) {
      if (signal.aborted) return;
      if (!(error instanceof TvLinkError && error.problem === "unpaired")) {
        writeErrorLog("Opening Adafin on a TV failed", String(error));
        setStep("failed");
        return;
      }
      await pair();
    }
  }, [store, tv, choose, onOpened, pair]);

  // Once: `open` changes with the Cast state, which is no reason to start over.
  const first = useRef(open);
  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    void first.current();
    return () => {
      controller.abort();
      pairing.current?.cancel();
    };
  }, []);

  const enter = async (text: string) => {
    const typed = text
      .replace(/[^0-9a-f]/gi, "")
      .toUpperCase()
      .slice(0, CODE_LENGTH);
    setCode(typed);
    if (typed) setWrong(false);
    if (typed.length < CODE_LENGTH || typed === code) return;
    try {
      await pairing.current?.finish(typed);
      pairing.current = null;
      if (!life.current.signal.aborted) await open();
    } catch (error) {
      if (life.current.signal.aborted) return;
      if (error instanceof TvLinkError && error.problem === "wrong_code") {
        setCode("");
        setWrong(true);
        // Mostly the TV still shows the same code. One it refused itself is
        // gone, and it shows a new one.
        if (!pairing.current?.isOpen()) await pair();
        return;
      }
      setStep("failed");
    }
  };

  return (
    <SheetScrollView keyboardShouldPersistTaps='handled'>
      <MenuTitle>
        {t(
          step === "opening"
            ? "play_on.opening"
            : step === "code"
              ? "play_on.code_title"
              : "play_on.not_opened",
          { device },
        )}
      </MenuTitle>
      <View style={styles.body}>
        {step === "opening" ? (
          <ActivityIndicator
            color={tide.text}
            style={styles.spinner}
            accessibilityLabel={t("play_on.opening", { device })}
          />
        ) : null}
        {step === "code" ? (
          <>
            <TideText
              variant='secondary'
              color={wrong ? "danger" : "text2"}
              accessibilityLiveRegion='polite'
            >
              {t(wrong ? "play_on.code_wrong" : "play_on.code_help")}
            </TideText>
            <BottomSheetTextInput
              testID='tv-code'
              value={code}
              onChangeText={(text: string) => void enter(text)}
              accessibilityLabel={t("play_on.code_title", { device })}
              autoFocus
              autoCapitalize='characters'
              autoCorrect={false}
              spellCheck={false}
              autoComplete='off'
              keyboardType='ascii-capable'
              selectionColor={tide.accentText}
              style={styles.code}
            />
          </>
        ) : null}
        {step === "failed" ? (
          <>
            <TideText variant='secondary' color='text2'>
              {t("play_on.not_opened_help")}
            </TideText>
            <Button
              label={t("play_on.try_again")}
              onPress={() => void open()}
            />
          </>
        ) : null}
      </View>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: space.xs,
    paddingBottom: space.m,
    gap: space.m,
  },
  spinner: { minHeight: sizes.buttonHeight },
  code: {
    ...type.largeTitle,
    // A line height moves iOS's text off the field's middle.
    lineHeight: undefined,
    minHeight: 64,
    letterSpacing: 8,
    textAlign: "center",
    color: tide.text,
    backgroundColor: tide.surface2,
    borderRadius: radii.group,
  },
});
