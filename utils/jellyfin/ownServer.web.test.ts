import { serverAt } from "./ownServer.web";

describe("serverAt", () => {
  it("is the address the page came from", () => {
    expect(serverAt("https://tv.example", "/adafin/web/app")).toBe(
      "https://tv.example",
    );
  });

  it("keeps the server's base URL", () => {
    expect(serverAt("https://example.org", "/jellyfin/adafin/web/app")).toBe(
      "https://example.org/jellyfin",
    );
  });

  it("is unknown when the plugin does not serve the page", () => {
    expect(serverAt("http://localhost:8081", "")).toBeNull();
  });
});
