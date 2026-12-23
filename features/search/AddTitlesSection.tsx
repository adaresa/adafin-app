import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Button } from "@/design/components/Button";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { canRequest, canRequestAnything } from "@/features/seerr/requests";
import { useSeerr } from "@/features/seerr/useSeerr";
import { spoken } from "@/utils/media/format";
import { fromSeerr, seerrKey } from "@/utils/media/fromSeerr";
import type { SeerrTitle } from "./model";
import { ResultRow, ResultSeparator } from "./ResultRow";
import { titleRequestState } from "./requestStatus";
import { RequestSlot, StatusPill } from "./StatusPill";

/** What matches but isn't in the library, with a Request button for those who may ask. */
export function AddTitlesSection({
  titles,
  first,
  onOpen,
}: {
  titles: readonly SeerrTitle[];
  first: boolean;
  onOpen: (title: SeerrTitle) => void;
}) {
  const { t } = useTranslation();
  const { seerrApi, seerrUser } = useSeerr();
  const permissions = seerrUser?.permissions ?? 0;
  const mayRequest = canRequestAnything(permissions);
  if (titles.length === 0) return null;
  return (
    <View>
      <SectionHeader
        title={t("adafin.search.not_in_library")}
        caption={mayRequest ? t("adafin.search.add_caption") : undefined}
        first={first}
      />
      {titles.map((title, index) => {
        const state = titleRequestState(title.mediaInfo);
        const card = fromSeerr(title, { t, api: seerrApi });
        // The row still opens the title; it just doesn't offer
        // what the server would refuse.
        const plain = state === "none" && !canRequest(title, permissions);
        return (
          <View key={seerrKey(title)}>
            {index > 0 ? <ResultSeparator /> : null}
            <ResultRow
              title={card.title}
              detail={card.subtitle}
              icon={card.mediaKind}
              image={card.poster}
              onPress={() => onOpen(title)}
              trailing={
                plain ? undefined : (
                  <RequestSlot requested={state !== "none"}>
                    {state === "none" ? (
                      <Button
                        variant='soft'
                        icon='add'
                        label={t("adafin.search.request")}
                        onPress={() => onOpen(title)}
                        accessibilityLabel={t("adafin.search.request_title", {
                          title: card.title,
                        })}
                      />
                    ) : (
                      <StatusPill state={state} />
                    )}
                  </RequestSlot>
                )
              }
              accessibilityLabel={spoken(
                card.accessibilityLabel,
                t(`adafin.search.status.${state}`),
              )}
            />
          </View>
        );
      })}
      {mayRequest ? (
        <TideText variant='caption' color='text3' style={styles.footnote}>
          {t("adafin.search.add_footnote")}
        </TideText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footnote: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
});
