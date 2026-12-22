import { cutOverview } from "./overviewCut";

const line = (text: string) => ({ text, width: text.trimEnd().length * 10 });

describe("cutOverview", () => {
  const first = line("Avatar Aang, the last Airbender, learns of ");
  const second = line("an ancient power that could save his world. ");

  test("shortens the last line to the end of a word that leaves room", () => {
    const third = line("With the help of his friends, he embarks on ");
    const cut = cutOverview([first, second, third, line("a")], 3, "… more");
    expect(cut).toBe(
      `${first.text}${second.text}With the help of his friends, he`,
    );
  });

  test("leaves a short last line whole", () => {
    const cut = cutOverview(
      [first, second, line("The end.\n"), line("a")],
      3,
      "… more",
    );
    expect(cut).toBe(`${first.text}${second.text}The end.`);
  });

  test("an empty last line between paragraphs is dropped", () => {
    const cut = cutOverview(
      [first, second, line("\n"), line("a")],
      3,
      "… more",
    );
    expect(cut).toBe(`${first.text}${second.text}`.trimEnd());
  });

  test("a line without spaces is cut between letters", () => {
    const long = line("字".repeat(20));
    expect(cutOverview([long, long], 1, "… more")).toBe("字".repeat(12));
  });
});
