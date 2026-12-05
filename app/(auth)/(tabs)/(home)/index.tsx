import { Platform } from "react-native";
import { Home } from "../../../../features/home/Home";

const AdafinHome = Platform.isTV
  ? null
  : require("@/features/home/HomeScreen").HomeScreen;

const Index = () => {
  return AdafinHome ? <AdafinHome /> : <Home />;
};

export default Index;
