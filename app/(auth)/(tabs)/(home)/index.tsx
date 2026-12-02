import { Platform } from "react-native";
import { Home } from "../../../../components/home/Home";

// Adafin: the phone Home is ours (M9, `adafin/home/`); TV keeps upstream's.
const AdafinHome = Platform.isTV
  ? null
  : require("@/adafin/home/HomeScreen").HomeScreen;

const Index = () => {
  return AdafinHome ? <AdafinHome /> : <Home />;
};

export default Index;
