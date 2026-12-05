import type { ViewProps } from "react-native";

export interface TvSearchTextChangeEvent {
  nativeEvent: { text: string };
}

export interface TvSearchViewProps extends ViewProps {
  placeholder?: string;
  onChangeText?: (event: TvSearchTextChangeEvent) => void;
}
