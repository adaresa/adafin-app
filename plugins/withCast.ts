import {
  AndroidConfig,
  type ConfigPlugin,
  withInfoPlist,
  withStringsXml,
} from "expo/config-plugins";

/**
 * The native module configures the Cast SDK and reads the receiver id at launch
 * from this Info.plist key (iOS) or string resource (Android). This also adds
 * the Bonjour services iOS needs to browse for Cast devices.
 */
export const CAST_RECEIVER_APP_ID_PLIST_KEY = "StreamyfinCastReceiverAppId";
export const CAST_RECEIVER_APP_ID_STRING = "streamyfin_cast_receiver_app_id";

interface WithCastOptions {
  receiverAppId: string;
}

export const castBonjourServices = (
  existing: string[] | undefined,
  receiverAppId: string,
): string[] => [
  ...new Set([
    ...(existing ?? []),
    "_googlecast._tcp",
    `_${receiverAppId}._googlecast._tcp`,
  ]),
];

const withCast: ConfigPlugin<WithCastOptions> = (config, { receiverAppId }) => {
  config = withInfoPlist(config, (plist) => {
    plist.modResults.NSBonjourServices = castBonjourServices(
      plist.modResults.NSBonjourServices as string[] | undefined,
      receiverAppId,
    );
    plist.modResults[CAST_RECEIVER_APP_ID_PLIST_KEY] = receiverAppId;
    return plist;
  });

  return withStringsXml(config, (strings) => {
    strings.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: { name: CAST_RECEIVER_APP_ID_STRING, translatable: "false" },
          _: receiverAppId,
        },
      ],
      strings.modResults,
    );
    return strings;
  });
};

export default withCast;
