import { Platform } from "react-native";
import { Login } from "@/features/sign-in/Login";
import { TVLogin } from "@/features/sign-in/TVLogin";

const LoginPage: React.FC = () => {
  if (Platform.isTV) {
    return <TVLogin />;
  }

  return <Login />;
};

export default LoginPage;
