import type { Option, OptionGroup } from "@/components/PlatformDropdown";
import type { MenuItem } from "./Menu";

const checkedOf = (option: Option): boolean | undefined => {
  if (option.type === "radio") return option.selected;
  return option.type === "toggle" ? option.value : undefined;
};

const itemsOf = (
  group: OptionGroup,
  index: number,
  onOption: (value: unknown) => void,
): MenuItem[] =>
  group.options.map((option, place) => ({
    key: `${index}-${place}`,
    label: option.label,
    checked: checkedOf(option),
    disabled: option.disabled,
    // Several can be switched in one visit.
    keepOpen: option.type === "toggle",
    onSelect: () => {
      if (option.type === "toggle") option.onToggle();
      else option.onPress();
      if (option.type !== "action") onOption(option.value);
    },
  }));

/**
 * A dropdown's groups as a menu's. Beside other groups, a named one is a
 * single row that says what is chosen and opens a menu of its own, as on an
 * iPhone; `inside` is the one opened.
 */
export const dropdownMenu = (
  groups: OptionGroup[],
  inside: number | null,
  onInside: (index: number) => void,
  onOption: (value: unknown) => void,
): { title?: string; groups: MenuItem[][] } => {
  const only = groups.length === 1 ? 0 : inside;
  const opened = only === null ? undefined : groups[only];
  if (opened && only !== null) {
    return {
      title: opened.title,
      groups: [itemsOf(opened, only, onOption)],
    };
  }
  const named: MenuItem[] = [];
  const plain: MenuItem[][] = [];
  groups.forEach((group, index) => {
    if (!group.title) {
      plain.push(itemsOf(group, index, onOption));
      return;
    }
    const chosen = group.options.find((option) => checkedOf(option));
    named.push({
      key: String(index),
      label: group.title,
      detail: chosen?.label,
      disabled: group.options.length === 0,
      keepOpen: true,
      onSelect: () => onInside(index),
    });
  });
  return { groups: [...plain, named].filter((items) => items.length > 0) };
};
