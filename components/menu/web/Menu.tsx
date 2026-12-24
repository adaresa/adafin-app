import {
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { Dialog } from "./Dialog";
import css from "./Menu.module.css";
import { placeMenu } from "./placeMenu";

export interface MenuItem {
  key: string;
  label: string;
  /** A smaller line under the label. */
  detail?: string;
  icon?: TideIconName;
  /** Set on a choice: checked or not. Leave out for a command. */
  checked?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  /** Stays open, for choices that others can be picked beside. */
  keepOpen?: boolean;
  onSelect: () => void;
}

/** The button it opens under, or a place on the page: where the pointer was. */
export type MenuAnchor = Element | { x: number; y: number };

interface MenuProps {
  /** Null: closed. */
  anchor: MenuAnchor | null;
  title?: string;
  /** For a button at the right end of a row: the menu ends where the row does. */
  alignRight?: boolean;
  /** Lines between the groups. */
  groups: MenuItem[][];
  /** Called before the picked item's `onSelect`, and when it closes without one. */
  onClose: (picked: boolean) => void;
}

/** Letters typed within this long make one search. */
const TYPING_MS = 700;

const roleOf = ({ checked, keepOpen }: MenuItem) =>
  checked === undefined
    ? "menuitem"
    : keepOpen
      ? "menuitemcheckbox"
      : "menuitemradio";

function OpenMenu({
  anchor,
  title,
  alignRight,
  groups,
  onClose,
}: MenuProps & { anchor: MenuAnchor }) {
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const [place, setPlace] = useState<ReturnType<typeof placeMenu>>();

  useLayoutEffect(() => {
    const menu = list.current?.getBoundingClientRect();
    if (!menu) return;
    const at =
      anchor instanceof Element
        ? anchor.getBoundingClientRect()
        : new DOMRect(anchor.x, anchor.y, 0, 0);
    setPlace(
      placeMenu(
        at,
        menu,
        { width: window.innerWidth, height: window.innerHeight },
        alignRight,
      ),
    );
  }, [anchor, alignRight]);

  // Once it has its place: nothing hidden takes the focus.
  const placed = place !== undefined;
  useEffect(() => {
    if (!placed) return;
    const checked = list.current?.querySelector<HTMLElement>(
      "[aria-checked=true]:enabled",
    );
    const start =
      checked ?? list.current?.querySelector<HTMLElement>("button:enabled");
    start?.focus();
    checked?.scrollIntoView({ block: "center" });
  }, [placed]);

  // A menu does not follow its button: it goes when the window changes.
  useEffect(() => {
    const close = () => onClose(false);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [onClose]);

  const onKeyDown = (event: KeyboardEvent) => {
    const rows = [
      ...(list.current?.querySelectorAll<HTMLElement>("button:enabled") ?? []),
    ];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => {
      event.preventDefault();
      rows[(index + rows.length) % rows.length]?.focus();
    };
    if (event.key === "ArrowDown") return go(at + 1);
    if (event.key === "ArrowUp") return go(at < 0 ? -1 : at - 1);
    if (event.key === "Home") return go(0);
    if (event.key === "End") return go(-1);
    if (event.key === "Tab") {
      event.preventDefault();
      return onClose(false);
    }
    if (event.key.length !== 1 || event.metaKey || event.ctrlKey) return;
    const now = Date.now();
    const before = now - typed.current.at < TYPING_MS ? typed.current.text : "";
    // A first Space picks the row, as on any button.
    if (event.key === " " && !before) return;
    const text = before + event.key.toLowerCase();
    typed.current = { text, at: now };
    // One letter goes on to the next match, more letters narrow the one found.
    const from = text.length === 1 ? at + 1 : Math.max(at, 0);
    const found = rows.findIndex((_, i) =>
      rows[(from + i) % rows.length].textContent
        ?.trim()
        .toLowerCase()
        .startsWith(text),
    );
    if (found >= 0) go(from + found);
    else if (event.key === " ") event.preventDefault();
  };

  return (
    <Dialog classes={css.menu} label={title} onClose={() => onClose(false)}>
      <div
        ref={list}
        role='menu'
        tabIndex={-1}
        aria-label={title}
        className={css.list}
        style={place ?? { visibility: "hidden" }}
        onKeyDown={onKeyDown}
      >
        {title ? <div className={css.title}>{title}</div> : null}
        {groups
          .filter((group) => group.length > 0)
          .map((group) => (
            // biome-ignore lint/a11y/useSemanticElements: a fieldset is for forms
            <div key={group[0].key} role='group' className={css.group}>
              {group.map((item) => (
                // biome-ignore lint/a11y/useAriaPropsSupportedByRole: only set with a role that can be checked
                <button
                  key={item.key}
                  type='button'
                  role={roleOf(item)}
                  aria-checked={item.checked}
                  disabled={item.disabled}
                  className={`${css.item} ${item.destructive ? css.danger : ""}`}
                  onPointerMove={(event) =>
                    event.currentTarget.focus({ preventScroll: true })
                  }
                  onClick={() => {
                    if (!item.keepOpen) onClose(true);
                    item.onSelect();
                  }}
                >
                  {item.icon ? (
                    <TideIcon
                      name={item.icon}
                      size={18}
                      color={item.destructive ? tide.danger : tide.text2}
                    />
                  ) : null}
                  <span className={css.label}>
                    {item.label}
                    {item.detail ? <small>{item.detail}</small> : null}
                  </span>
                  {item.checked === undefined ? null : (
                    <span className={css.check}>
                      {item.checked ? (
                        <TideIcon
                          name='check'
                          size={18}
                          color={tide.accentText}
                        />
                      ) : null}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
      </div>
    </Dialog>
  );
}

/**
 * A computer's menu: under the button that opened it, or at the pointer.
 * `useActionSheet` draws its sheets with it (`ActionSheetHost.web.tsx`).
 */
export function Menu({ anchor, ...props }: MenuProps) {
  return anchor ? <OpenMenu anchor={anchor} {...props} /> : null;
}
