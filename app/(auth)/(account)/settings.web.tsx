import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { CustomLinksGroup } from "@/components/more/CustomLinksGroup";
import { AppLanguageSelector } from "@/features/settings/AppLanguageSelector";
import { QuickConnect } from "@/features/settings/QuickConnect";
import { SettingsPage } from "@/features/settings/SettingsPage";
import css from "@/features/settings/web/account.module.css";
import { AccountAvatar } from "@/features/shell/AccountButton";
import { useConfirmLogOut } from "@/features/shell/useConfirmLogOut";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { serverLine } from "@/utils/serverUrl/serverLine";

/**
 * Settings opens on the account in a browser. Saved accounts and their PINs
 * are left to the phone: a page can't keep a secret (`web/stubs/secureStore.js`).
 */
export default function AccountSettingsPage() {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  const confirmLogOut = useConfirmLogOut();

  return (
    <SettingsPage title={t("adafin.shell.account")}>
      <div className={css.identity}>
        <AccountAvatar size={64} />
        <div>
          <strong>{user?.Name}</strong>
          <span>{serverLine(api?.basePath)}</span>
        </div>
      </div>
      <ListGroup>
        <AppLanguageSelector />
        <QuickConnect />
      </ListGroup>
      {settings?.showCustomMenuLinks ? <CustomLinksGroup /> : null}
      <ListGroup>
        <ListItem
          icon='signOut'
          title={t("home.settings.log_out_button")}
          textColor='red'
          onPress={confirmLogOut}
        />
      </ListGroup>
    </SettingsPage>
  );
}
