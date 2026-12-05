import { useAtom, useAtomValue } from "jotai";
import type React from "react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { toast } from "sonner-native";
import { SaveAccountModal } from "@/components/SaveAccountModal";
import {
  pendingAccountSaveAtom,
  useJellyfin,
  userAtom,
} from "@/providers/JellyfinProvider";
import { writeErrorLog } from "@/utils/log";

// Login flows only set pendingAccountSaveAtom; the picker shows here, after authorization, because
// the login screen unmounts as soon as the user is set.
export const PendingAccountSaveModal: React.FC = () => {
  const [pending, setPending] = useAtom(pendingAccountSaveAtom);
  const user = useAtomValue(userAtom);
  const { saveCurrentAccount } = useJellyfin();
  const { t } = useTranslation();

  // A logout before answering drops the intent, so it can't resurface on the next login.
  useEffect(() => {
    if (!user && pending) setPending(null);
  }, [user, pending, setPending]);

  if (Platform.isTV) return null;

  return (
    <SaveAccountModal
      visible={!!pending && !!user}
      username={user?.Name ?? ""}
      onClose={() => setPending(null)}
      onSave={(securityType, pinCode) => {
        const serverName = pending?.serverName;
        setPending(null);
        saveCurrentAccount({ securityType, pinCode, serverName }).catch(
          (error) => {
            writeErrorLog(`Failed to save account: ${error?.message ?? error}`);
            toast.error(t("save_account.not_saved"));
          },
        );
      }}
    />
  );
};
