import { useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { CompanyScreen } from "@/features/search/CompanyScreen";
import { TVSeerrTitlesHeading } from "@/features/seerr/tv/TVSeerrTitlesHeading";
import { TVSeerrTitlesPage } from "@/features/seerr/tv/TVSeerrTitlesPage";
import type { DiscoverSliderType } from "@/features/seerr/types";

export default function SeerrCompanyPage() {
  const local = useLocalSearchParams();
  const { companyId, name, image, type } = local as unknown as {
    companyId: string;
    name: string;
    image: string;
    type: DiscoverSliderType;
  };
  // The phone's page scrolls posters no remote can reach.
  if (Platform.isTV)
    return (
      <TVSeerrTitlesPage
        source={{ kind: "company", type, id: companyId }}
        heading={<TVSeerrTitlesHeading text={name} logo={image} />}
      />
    );
  // Tide's grid, with an order, filters and the request sheet.
  return <CompanyScreen />;
}
