import { type KeyboardEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { dropdownMenu } from "@/components/menu/web/dropdownGroups";
import { Menu } from "@/components/menu/web/Menu";
import type { OptionGroup } from "./PlatformDropdown";
import css from "./PlatformDropdown.module.css";

interface PlatformDropdownProps {
  trigger?: ReactNode;
  title?: string;
  groups: OptionGroup[];
  disabled?: boolean;
  /** With it the caller holds the state, and its trigger may be a button itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onOptionSelect?: (value?: any) => void;
}

/** A menu under what it changes, with the phone's props. */
export function PlatformDropdown({
  trigger,
  title,
  groups,
  disabled,
  open,
  onOpenChange,
  onOptionSelect,
}: PlatformDropdownProps) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const [inside, setInside] = useState<number | null>(null);
  const controlled = open !== undefined;
  const shown = (controlled ? open : ownOpen) && !disabled;
  const setOpen = (next: boolean) => {
    setInside(null);
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const menu = dropdownMenu(groups, inside, setInside, (value) =>
    onOptionSelect?.(value),
  );

  return (
    <>
      {controlled ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: the trigger inside is the button
        <div
          ref={setAnchor}
          className={css.wrap}
          onClick={() => {
            if (!disabled) setOpen(true);
          }}
          onKeyDown={(event: KeyboardEvent) => {
            // A real button turns these into a click by itself.
            if (event.target instanceof HTMLButtonElement || disabled) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            setOpen(true);
          }}
        >
          {trigger}
        </div>
      ) : (
        <button
          ref={setAnchor}
          type='button'
          className={css.trigger}
          disabled={disabled}
          aria-haspopup='menu'
          aria-expanded={shown}
          onClick={() => setOpen(true)}
        >
          {trigger ?? t("common.open_menu")}
        </button>
      )}
      <Menu
        // Another menu, of another size: it takes its place again.
        key={inside}
        anchor={shown ? anchor : null}
        title={menu.title ?? title}
        // A plain one is a value at the end of its row.
        alignRight={!controlled}
        groups={menu.groups}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
