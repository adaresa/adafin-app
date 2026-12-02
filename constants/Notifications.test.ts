// Adafin: upstream hard-coded its own Expo project here, so Adafin's push
// tokens were minted under Streamyfin's project. The ID now comes from the app
// config, which app.json fills (`bun run guards` keeps upstream's ID out of it).
const loadWith = (constants: Record<string, unknown>) => {
  jest.resetModules();
  jest.doMock("expo-constants", () => ({
    __esModule: true,
    default: constants,
  }));
  return require("./Notifications").EXPO_PROJECT_ID as string | undefined;
};

describe("EXPO_PROJECT_ID", () => {
  afterEach(() => {
    jest.dontMock("expo-constants");
  });

  it("is the EAS project of the app config, which app.json fills", () => {
    expect(
      loadWith({
        expoConfig: { extra: { eas: { projectId: "from-app-json" } } },
      }),
    ).toBe("from-app-json");
  });

  it("falls back to the EAS build's own config", () => {
    expect(
      loadWith({ expoConfig: {}, easConfig: { projectId: "from-eas" } }),
    ).toBe("from-eas");
  });
});
