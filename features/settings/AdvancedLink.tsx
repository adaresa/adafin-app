import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import useRouter from "@/hooks/useAppRouter";

/** Ends an everyday settings page: where its power-user options went. */
export function AdvancedLink({ href }: { href: Href }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <ListGroup>
      <ListItem
        onPress={() => router.push(href)}
        showArrow
        title={t("home.settings.advanced.title")}
      />
    </ListGroup>
  );
}
