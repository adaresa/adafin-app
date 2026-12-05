import {
  FLOATING_BAR_BOTTOM_GAP,
  FLOATING_BAR_GAP,
  FLOATING_BAR_HEIGHT,
  FLOATING_BAR_INSET,
  FLOATING_BAR_MARGIN,
  floatingBarLayout,
  reselectAction,
  WIDE_TAB_WIDTH,
} from "./floatingTabBarLayout";

const phone = {
  windowWidth: 411,
  insetLeft: 0,
  insetRight: 0,
  insetBottom: 24,
  tabCount: 4,
};

describe("floatingBarLayout", () => {
  it("spans a phone's width: capsule, gap, search disc, margins", () => {
    const layout = floatingBarLayout(phone);
    expect(layout.wide).toBe(false);
    expect(layout.barLeft).toBe(FLOATING_BAR_MARGIN);
    expect(layout.searchLeft + FLOATING_BAR_HEIGHT + FLOATING_BAR_MARGIN).toBe(
      phone.windowWidth,
    );
    expect(layout.searchLeft - (layout.barLeft + layout.barWidth)).toBe(
      FLOATING_BAR_GAP,
    );
  });

  it("splits the capsule evenly between the tabs inside its inset", () => {
    const layout = floatingBarLayout(phone);
    expect(layout.tabWidth * 4 + 2 * FLOATING_BAR_INSET).toBeCloseTo(
      layout.barWidth,
    );
    const three = floatingBarLayout({ ...phone, tabCount: 3 });
    expect(three.tabWidth).toBeGreaterThan(layout.tabWidth);
  });

  it("sits just above the system navigation bar", () => {
    expect(floatingBarLayout(phone).bottom).toBe(24 + FLOATING_BAR_BOTTOM_GAP);
    expect(floatingBarLayout({ ...phone, insetBottom: 48 }).bottom).toBe(
      48 + FLOATING_BAR_BOTTOM_GAP,
    );
  });

  it("keeps clear of side insets (landscape three-button navigation)", () => {
    const layout = floatingBarLayout({
      ...phone,
      windowWidth: 500,
      insetRight: 48,
    });
    expect(layout.searchLeft + FLOATING_BAR_HEIGHT).toBe(
      500 - 48 - FLOATING_BAR_MARGIN,
    );
  });

  it("centres at its own width on a wide window, labels beside icons", () => {
    const layout = floatingBarLayout({ ...phone, windowWidth: 1000 });
    expect(layout.wide).toBe(true);
    expect(layout.tabWidth).toBe(WIDE_TAB_WIDTH);
    const group = layout.barWidth + FLOATING_BAR_GAP + FLOATING_BAR_HEIGHT;
    expect(layout.barLeft).toBeCloseTo((1000 - group) / 2);
  });

  it("never divides by zero tabs", () => {
    expect(
      Number.isFinite(floatingBarLayout({ ...phone, tabCount: 0 }).tabWidth),
    ).toBe(true);
  });
});

describe("reselectAction", () => {
  it("pops a tab with a page pushed back to its root", () => {
    expect(reselectAction(2)).toBe("popToRoot");
  });

  it("scrolls a tab already at its root", () => {
    expect(reselectAction(1)).toBe("scrollToTop");
  });
});
