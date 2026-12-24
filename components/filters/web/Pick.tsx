import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Menu, type MenuItem } from "@/components/menu/web/Menu";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import css from "./Pick.module.css";

interface PickProps {
  /** What it picks: "Genres". */
  name: string;
  /** The choice made, shown in place of the name. */
  value?: string;
  /** Drawn as a filter that is on. */
  chosen?: boolean;
  icon?: TideIconName;
  groups: MenuItem[][];
}

/** A button over a grid with its choices in a menu under it. */
export function Pick({ name, value, chosen, icon, groups }: PickProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type='button'
        className={`${css.pick} ${chosen ? css.chosen : ""}`}
        aria-haspopup='menu'
        aria-expanded={anchor !== null}
        aria-label={value ? `${name}: ${value}` : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {icon ? <TideIcon name={icon} size={18} color={tide.text2} /> : null}
        <span className={css.label}>{value ?? name}</span>
        <TideIcon
          name='chevronDown'
          size={18}
          color={chosen ? tide.accentText : tide.text2}
        />
      </button>
      <Menu
        anchor={anchor}
        title={name}
        groups={groups}
        onClose={() => setAnchor(null)}
      />
    </>
  );
}

export function ResetButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <button type='button' className={css.reset} onClick={onPress}>
      {t("library.filters.reset")}
    </button>
  );
}
