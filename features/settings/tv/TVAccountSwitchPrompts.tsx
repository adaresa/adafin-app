import { TVPasswordEntryModal } from "@/features/sign-in/TVPasswordEntryModal";
import { TVPINEntryModal } from "@/features/sign-in/TVPINEntryModal";
import type { TVAccountSwitch } from "./useTVAccountSwitch";

/** The PIN and password prompts of a switch to a protected account. */
export function TVAccountSwitchPrompts({ state }: { state: TVAccountSwitch }) {
  return (
    <>
      <TVPINEntryModal
        visible={state.pinModalVisible}
        onClose={state.closePinPrompt}
        onSuccess={state.handlePinSuccess}
        onForgotPIN={state.closePinPrompt}
        serverUrl={state.selectedServer?.address || ""}
        userId={state.selectedAccount?.userId || ""}
        username={state.selectedAccount?.username || ""}
      />
      <TVPasswordEntryModal
        visible={state.passwordModalVisible}
        onClose={state.closePasswordPrompt}
        onSubmit={state.handlePasswordSubmit}
        username={state.selectedAccount?.username || ""}
      />
    </>
  );
}
