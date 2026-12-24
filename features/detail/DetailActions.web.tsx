import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import type { DetailAction } from "./DetailActions";
import css from "./DetailActions.module.css";

/** The page's other actions in a browser: named buttons on one line. Downloads are the phone's. */
export function DetailActions({ actions }: { actions: DetailAction[] }) {
  const shown = actions.filter((action) => !action.control);
  if (shown.length === 0) return null;
  return (
    <div className={css.row}>
      {shown.map((action) => {
        const button = (
          <button
            key={action.key}
            type='button'
            className={css.button}
            aria-label={action.accessibilityLabel}
            aria-pressed={action.active}
            disabled={!action.onPress && !action.wrap}
            onClick={action.onPress}
          >
            {action.icon ? (
              <TideIcon
                name={action.icon}
                size={20}
                color={action.active ? tide.accentText : tide.text}
              />
            ) : null}
            {action.label}
          </button>
        );
        return action.wrap ? (
          <div key={action.key}>{action.wrap(button)}</div>
        ) : (
          button
        );
      })}
    </div>
  );
}
