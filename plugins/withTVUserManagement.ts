import { type ConfigPlugin, withEntitlementsPlist } from "expo/config-plugins";

const withTVUserManagement: ConfigPlugin = (config) => {
  // tvOS only: the entitlement is restricted and must be in the provisioning
  // profile, so mobile builds would fail to sign.
  if (process.env.EXPO_TV !== "1") {
    return config;
  }

  return withEntitlementsPlist(config, (config) => {
    config.modResults["com.apple.developer.user-management"] = [
      "runs-as-current-user",
    ];

    console.log("[withTVUserManagement] Added user-management entitlement");

    return config;
  });
};

export default withTVUserManagement;
