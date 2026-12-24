/** @jest-environment node */
import { existsSync } from "node:fs";
import path from "node:path";

jest.mock("react-native-web/dist/exports/UIManager", () => ({
  __esModule: true,
  default: { measure: jest.fn(), measureLayout: jest.fn() },
}));

import setPlatformMethods from "./setPlatformMethods";

test("elements can be measured but have no setNativeProps for Reanimated to call", () => {
  const node: Record<string, unknown> = {};
  setPlatformMethods(node);
  expect(typeof node.measure).toBe("function");
  expect(typeof node.measureLayout).toBe("function");
  expect(typeof node.measureInWindow).toBe("function");
  expect(node.setNativeProps).toBeUndefined();
});

test("the file it stands in for is still where the web build looks", () => {
  const original = path.join(
    process.cwd(),
    "node_modules/react-native-web/dist/modules/setPlatformMethods/index.js",
  );
  expect(existsSync(original)).toBe(true);
});
