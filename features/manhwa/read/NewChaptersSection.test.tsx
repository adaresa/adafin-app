import { fireEvent, render, screen } from "@testing-library/react-native";
import type { LibrarySeries } from "@/features/manhwa/api/library";
import type { NewChapterGroup } from "@/features/manhwa/library/newChapters";
import { NewChaptersSection } from "./NewChaptersSection";

const group = (...ids: string[]): NewChapterGroup => ({
  id: "today",
  entries: ids.map((id) => ({
    series: { id, title: id, newChapters: ["53"] } as LibrarySeries,
  })),
});

const show = (groups: NewChapterGroup[], inSight: string[]) =>
  render(
    <NewChaptersSection
      groups={groups}
      inSight={new Set(inSight)}
      cover={() => ({ uri: undefined, aspect: 2 / 3, fit: "fill" })}
      onOpen={() => {}}
    />,
  );

const row = (id: string) => screen.queryByRole("button", { name: RegExp(id) });

test("a series that is new above waits behind See all", async () => {
  await show([group("tidebound", "lantern")], ["tidebound"]);
  expect(row("tidebound")).toBeNull();
  expect(row("lantern")).toBeTruthy();

  await fireEvent.press(screen.getByText("adafin.design.see_all"));
  expect(row("tidebound")).toBeTruthy();
});

test("nothing is drawn when all of it is new above", async () => {
  await show([group("tidebound")], ["tidebound"]);
  expect(screen.toJSON()).toBeNull();
});
