import type { OptionGroup } from "@/components/PlatformDropdown";
import { dropdownMenu } from "./dropdownGroups";

const pick = jest.fn();
const toggle = jest.fn();
const act = jest.fn();
const radio = (label: string, selected = false) => ({
  type: "radio" as const,
  label,
  value: label,
  selected,
  onPress: pick,
});
const actions: OptionGroup = {
  options: [{ type: "action", label: "File details", onPress: act }],
};
const audio: OptionGroup = {
  title: "Audio",
  options: [radio("English", true), radio("Japanese")],
};

const open = (groups: OptionGroup[], inside: number | null = null) => {
  const onInside = jest.fn();
  const onOption = jest.fn();
  return {
    ...dropdownMenu(groups, inside, onInside, onOption),
    onInside,
    onOption,
  };
};

test("one group is listed as it is, with what is chosen checked", () => {
  const menu = open([audio]);
  expect(menu.title).toBe("Audio");
  expect(menu.groups[0].map(({ label, checked }) => [label, checked])).toEqual([
    ["English", true],
    ["Japanese", false],
  ]);
  menu.groups[0][1].onSelect();
  expect(pick).toHaveBeenCalled();
  expect(menu.onOption).toHaveBeenCalledWith("Japanese");
});

test("a named group beside others is a row that opens it", () => {
  const menu = open([actions, audio]);
  expect(menu.groups.map((items) => items.map(({ label }) => label))).toEqual([
    ["File details"],
    ["Audio"],
  ]);
  expect(menu.groups[1][0]).toMatchObject({
    detail: "English",
    keepOpen: true,
  });
  menu.groups[1][0].onSelect();
  expect(menu.onInside).toHaveBeenCalledWith(1);
  expect(open([actions, audio], 1).groups[0]).toHaveLength(2);
});

test("a command is no choice, and switches leave the menu open", () => {
  const menu = open([
    actions,
    {
      options: [
        { type: "toggle", label: "4K", value: false, onToggle: toggle },
      ],
    },
  ]);
  expect(menu.groups[0][0].checked).toBeUndefined();
  menu.groups[0][0].onSelect();
  expect(menu.onOption).not.toHaveBeenCalled();
  expect(menu.groups[1][0]).toMatchObject({ checked: false, keepOpen: true });
  menu.groups[1][0].onSelect();
  expect(toggle).toHaveBeenCalled();
});
