import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  HeaderButton,
  HeaderButtonGroup,
} from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import useRouter from "@/hooks/useAppRouter";
import { AccountButton } from "./AccountButton";

/**
 * The Watch root's header buttons (mockup A, Watch): Favorites, which More
 * held until now, the upstream display options when the server allows them,
 * and the account avatar last.
 */
export function WatchHeaderButtons({ options }: { options?: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <HeaderButtonGroup>
      <HeaderButton
        onPress={() => router.push("/favorites")}
        accessibilityRole='button'
        accessibilityLabel={t("tabs.favorites")}
      >
        <HeaderIcon name='favorite' />
      </HeaderButton>
      {options || null}
      <AccountButton />
    </HeaderButtonGroup>
  );
}
