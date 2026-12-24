// Learn more https://docs.expo.io/guides/customizing-metro
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Add Hermes parser
config.transformer.hermesParser = true;

// Evaluate a module on first use instead of at import, so the player, cast and
// TV graphs stay unevaluated until a screen needs them. Only named imports are
// inlined. Default and namespace imports compile to `_interopDefault(require())`
// and `_interopNamespace(require())`, which the inliner does not match, so they
// stay eager. A bare `import "x"` stays a plain `require("x")` in its position,
// except when the file also names a specifier of "x": the two merge into one
// inlined binding. Expo Router's sync context map defines each route as a lazy
// getter, so a route loads when the router reads it: the layouts and the
// children of each rendered navigator, not all of `app/`.
const defaultGetTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const options = await defaultGetTransformOptions(...args);
  return {
    ...options,
    transform: { ...options.transform, inlineRequires: true },
  };
};

// When enabled, the optional code below will allow Metro to resolve
// and bundle source files with TV-specific extensions
// (e.g., *.ios.tv.tsx, *.android.tv.tsx, *.tv.tsx)
//
// Metro will still resolve source files with standard extensions
// as usual if TV-specific files are not found for a module.
//
if (process.env?.EXPO_TV === "1") {
  const originalSourceExts = config.resolver.sourceExts;
  const tvSourceExts = [
    ...originalSourceExts.map((e) => `tv.${e}`),
    ...originalSourceExts,
  ];
  config.resolver.sourceExts = tvSourceExts;
}

// The browser build: packages and views that exist only as native code get a stand-in.
const web = (file) => path.join(__dirname, "web/stubs", file);
const WEB_MODULES = {
  "react-native-track-player": web("native.js"),
  "expo-notifications": web("native.js"),
  "expo-file-system": web("native.js"),
  "expo-background-task": web("native.js"),
  "expo-task-manager": web("native.js"),
  "react-native-udp": web("native.js"),
  "expo-secure-store": web("secureStore.js"),
  "@expo/vector-icons": web("vectorIcons.js"),
  "@gorhom/bottom-sheet": web("bottomSheet.tsx"),
};
const EXPO_MODULE_LOOKUP =
  /expo-modules-core\/.*\/requireNativeModule(\.web)?\.[jt]s$/;
const EXPO_VIEW_LOOKUP =
  /expo-modules-core\/.*\/NativeViewManagerAdapter\.[jt]sx?$/;
const NATIVE_VIEWS =
  /modules\/(mpv-player|exoplayer-player|hero-carousel|tv-search)\/.*(View|CastButton)(\.tsx)?$/;
const PLATFORM_METHODS =
  /react-native-web\/dist\/modules\/setPlatformMethods\/index\.js$/;
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  const resolve = resolveRequest ?? context.resolveRequest;
  if (platform !== "web") return resolve(context, name, platform);
  if (WEB_MODULES[name])
    return { type: "sourceFile", filePath: WEB_MODULES[name] };
  // Reanimated asks for a build of react-native-web that this version no longer has.
  const asked = name.replace(
    "react-native-web/dist/cjs/",
    "react-native-web/dist/",
  );
  const found = resolve(context, asked, platform);
  if (found.type !== "sourceFile") return found;
  if (EXPO_MODULE_LOOKUP.test(found.filePath))
    return { type: "sourceFile", filePath: web("requireNativeModule.js") };
  if (EXPO_VIEW_LOOKUP.test(found.filePath))
    return { type: "sourceFile", filePath: web("requireNativeView.js") };
  if (PLATFORM_METHODS.test(found.filePath))
    return { type: "sourceFile", filePath: web("setPlatformMethods.js") };
  if (NATIVE_VIEWS.test(found.filePath))
    return { type: "sourceFile", filePath: web("view.tsx") };
  return found;
};

module.exports = config;
