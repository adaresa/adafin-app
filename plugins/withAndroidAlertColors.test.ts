import palette from "../design/tailwind-colors.json";
import {
  ALERT_DIALOG_STYLE,
  applyAlertDialogTheme,
} from "./withAndroidAlertColors";

// expo/config-plugins pulls in the xcode package, which Jest cannot parse;
// only the styles edit is under test here.
jest.mock("expo/config-plugins", () => ({}));

const prebuiltStyles = () => ({
  resources: {
    style: [
      {
        $: { name: "AppTheme", parent: "Theme.EdgeToEdge.Material3" },
        item: [{ $: { name: "colorPrimary" }, _: "@color/colorPrimary" }],
      },
    ],
  },
});

const itemsOf = (
  styles: ReturnType<typeof prebuiltStyles>,
  name: string,
): Record<string, string> =>
  Object.fromEntries(
    (
      (styles.resources.style.find((style) => style.$.name === name) as {
        item?: { $: { name: string }; _: string }[];
      }) ?? { item: [] }
    ).item?.map((item) => [item.$.name, item._]) ?? [],
  );

describe("applyAlertDialogTheme", () => {
  // In light mode the phone's dialogs drew their buttons white on white.
  test("points AppCompat's and the framework's alerts at a dark dialog theme", () => {
    const styles = applyAlertDialogTheme(prebuiltStyles()) as ReturnType<
      typeof prebuiltStyles
    >;
    const app = itemsOf(styles, "AppTheme");

    expect(app.alertDialogTheme).toBe(`@style/${ALERT_DIALOG_STYLE}`);
    expect(app["android:alertDialogTheme"]).toBe(
      `@style/${ALERT_DIALOG_STYLE}`,
    );
    expect(app.colorPrimary).toBe("@color/colorPrimary");
  });

  test("gives the dialog the app's dark surface, light text and accent buttons", () => {
    const styles = applyAlertDialogTheme(prebuiltStyles()) as ReturnType<
      typeof prebuiltStyles
    >;
    const dialog = styles.resources.style.find(
      (style) => style.$.name === ALERT_DIALOG_STYLE,
    );
    const items = itemsOf(styles, ALERT_DIALOG_STYLE);

    expect(dialog?.$.parent).toBe("Theme.Material3.Dark.Dialog.Alert");
    expect(items.colorSurface).toBe("#222125");
    expect(items["android:textColorPrimary"]).toBe("#F4F2F8");
    expect(items.colorPrimary).toBe(palette.accent["400"]);
  });

  test("edits the styles once, however often prebuild runs", () => {
    const styles = applyAlertDialogTheme(
      applyAlertDialogTheme(prebuiltStyles()),
    ) as ReturnType<typeof prebuiltStyles>;

    expect(
      styles.resources.style.filter(
        (style) => style.$.name === ALERT_DIALOG_STYLE,
      ),
    ).toHaveLength(1);
    expect(
      styles.resources.style[0].item.filter(
        (item) => item.$.name === "alertDialogTheme",
      ),
    ).toHaveLength(1);
  });
});
