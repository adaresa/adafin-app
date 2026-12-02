import { Platform } from "react-native";
import { Home } from "../../../../features/home/Home";

// Adafin: the phone Home is ours (M9, `features/home/`); TV keeps upstream's.
const AdafinHome = Platform.isTV
  ? null
  : require("@/features/home/HomeScreen").HomeScreen;

const Index = () => {
  return AdafinHome ? <AdafinHome /> : <Home />;
};

export default Index;
