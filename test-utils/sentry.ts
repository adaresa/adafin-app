/**
 * `@/utils/sentry` for every unit spec, wired in `unitSetup.ts`. Adafin
 * replaced the SDK with that no-op module (FORK.md); upstream's specs still
 * assert what would have been reported, so its reporting functions are
 * `jest.fn()`s here and a spec asserts a report with
 * `jest.mocked(Sentry.captureException)`. `withScope` runs its callback with
 * `sentryScope`, or the reporting inside it would never run. The rest of the
 * module (the scrubber, the app-level no-ops) is the real thing.
 */
export const sentryScope = {
  setContext: jest.fn(),
  setFingerprint: jest.fn(),
  setTag: jest.fn(),
  setExtra: jest.fn(),
  setLevel: jest.fn(),
};

export const sentryModule = () => ({
  ...jest.requireActual<typeof import("@/utils/sentry")>("@/utils/sentry"),
  captureException: jest.fn(),
  addBreadcrumb: jest.fn(),
  withScope: jest.fn((run: (scope: unknown) => unknown) => run(sentryScope)),
});
