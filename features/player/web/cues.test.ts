import { cuesAt, parseCues, parseCueText } from "./cues";

const event = (Text: string, from = 0, to = 1) => ({
  Text,
  StartPositionTicks: from * 10_000_000,
  EndPositionTicks: to * 10_000_000,
});

describe("parseCueText", () => {
  test("keeps italics and drops the rest of the mark-up", () => {
    expect(
      parseCueText('<font color="#fff"><i>Out</i> there</font><b>!</b>'),
    ).toEqual([
      { text: "Out", italic: true },
      { text: " there!", italic: false },
    ]);
    expect(parseCueText("{\\i1}Far{\\i0} away{\\pos(1,2)}")).toEqual([
      { text: "Far", italic: true },
      { text: " away", italic: false },
    ]);
  });

  test("breaks lines however the file writes them", () => {
    expect(parseCueText("one\\Ntwo<br />three\r\nfour")).toEqual([
      { text: "one\ntwo\nthree\nfour", italic: false },
    ]);
  });

  test("leaves what only looks like a tag, and reads entities", () => {
    expect(parseCueText("I <3 you &amp; me")).toEqual([
      { text: "I <3 you & me", italic: false },
    ]);
  });
});

describe("parseCues", () => {
  test("knows a line the file puts at the top, and drops empty ones", () => {
    const cues = parseCues([
      event("{\\an8}A sign"),
      event("Speech"),
      event("<i></i>"),
    ]);
    expect(cues.map((cue) => cue.top)).toEqual([true, false]);
  });

  test("shows a line from its start until its end", () => {
    const cues = parseCues([event("a", 1, 2), event("b", 2, 3)]);
    const at = (time: number) =>
      cuesAt(cues, time).map((cue) => cue.parts[0].text);
    expect(at(0.9)).toEqual([]);
    expect(at(1)).toEqual(["a"]);
    expect(at(2)).toEqual(["b"]);
    expect(at(3)).toEqual([]);
  });
});
