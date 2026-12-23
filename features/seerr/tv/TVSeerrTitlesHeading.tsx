import type React from "react";
import { StyleSheet } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVText } from "@/components/tv/TVText";
import { COMPANY_LOGO_IMAGE_FILTER } from "@/features/seerr/data";
import { useSeerr } from "@/features/seerr/useSeerr";
import { scaleSize } from "@/utils/scaleSize";

export const TVSeerrTitlesHeading: React.FC<{
  text: string;
  logo?: string;
}> = ({ text, logo }) => {
  const { seerrApi } = useSeerr();
  return logo ? (
    <Image
      source={{ uri: seerrApi?.imageProxy(logo, COMPANY_LOGO_IMAGE_FILTER) }}
      accessibilityLabel={text}
      cachePolicy='memory-disk'
      contentFit='contain'
      contentPosition='left'
      style={styles.logo}
    />
  ) : (
    <TVText variant='title' accessibilityRole='header'>
      {text}
    </TVText>
  );
};

const styles = StyleSheet.create({
  logo: { width: scaleSize(360), height: scaleSize(120) },
});
