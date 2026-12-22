import { formatClock } from "./time";

test("a time of day follows the device's 12 or 24 hour clock", () => {
  const afternoon = new Date(2026, 0, 1, 14, 5);
  const midnight = new Date(2026, 0, 1, 0, 5);

  expect(formatClock(afternoon, true)).toBe("14:05");
  expect(formatClock(midnight, true)).toBe("00:05");
  expect(formatClock(afternoon, false)).toMatch(/^2:05\sPM$/);
  expect(formatClock(midnight, false)).toMatch(/^12:05\sAM$/);
});
