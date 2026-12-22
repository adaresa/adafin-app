import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { View, type ViewProps } from "react-native";
import { MediaType } from "@/features/seerr/types";

const SeerrMediaIcon: React.FC<
  {
    mediaType?: "tv" | "movie";
    small?: boolean;
  } & ViewProps
> = ({ mediaType, small = false, className, ...props }) => {
  return (
    mediaType && (
      <View
        className={`${className} border bg-neutral-900/80 border-white/20 rounded-full p-1`}
        {...props}
      >
        {mediaType === MediaType.MOVIE ? (
          <MaterialCommunityIcons
            name='movie-open'
            size={small ? 12 : 16}
            color='white'
          />
        ) : (
          <Feather size={small ? 12 : 16} name='tv' color='white' />
        )}
      </View>
    )
  );
};

export default SeerrMediaIcon;
