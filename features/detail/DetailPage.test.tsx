import { render, screen } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { DetailPage } from "./DetailPage";

// Native tabs follow each view's first child to a scroll view and inset it
// under the header, which left a black band over the picture on iPhone.
test("the scroll view is not the page's first child", async () => {
  await render(
    <DetailPage>
      <ScrollView testID='scroll' />
    </DetailPage>,
  );
  const page = screen.toJSON();
  if (!page || Array.isArray(page)) throw new Error("no page");
  const [first] = page.children ?? [];
  if (!first || typeof first === "string") throw new Error("no first child");
  expect(first.children ?? []).toHaveLength(0);
  // Flattened away, it would leave the scroll view first.
  expect(first.props.collapsable).toBe(false);
  expect(screen.getByTestId("scroll")).toBeTruthy();
});
