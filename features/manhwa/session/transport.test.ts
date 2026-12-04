import { parseRetryAfter } from "./transport";

describe("parseRetryAfter", () => {
  test("reads seconds and HTTP dates, capped", () => {
    expect(parseRetryAfter("2")).toBe(2000);
    expect(parseRetryAfter("100000")).toBe(30_000);
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(parseRetryAfter("Tue, 01 Dec 2026 12:00:05 GMT", now)).toBe(5000);
    expect(parseRetryAfter("Tue, 01 Dec 2026 11:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter("soon")).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});
