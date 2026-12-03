const base = require("./jest.config");

// The flow tests: the app's code against the live test server of `e2e/flows`
// (`bun run e2e:flows:up`). They share one server and its accounts, so they run
// one file at a time. Not part of `bun run test:unit`.
module.exports = {
  ...base,
  testEnvironment: "<rootDir>/test-utils/flows/environment.ts",
  testMatch: ["**/*.flow-test.ts?(x)"],
  moduleNameMapper: {
    ...base.moduleNameMapper,
    // A disk that keeps what is written to it (`test-utils/flows/fileSystem.ts`).
    "^expo-file-system$": "<rootDir>/test-utils/flows/fileSystemModule.ts",
  },
  setupFilesAfterEnv: [
    ...base.setupFilesAfterEnv,
    "<rootDir>/test-utils/flows/setup.ts",
  ],
  maxWorkers: 1,
  testTimeout: 60_000,
};
