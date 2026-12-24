import {
  type ReactNode,
  type SyntheticEvent,
  useLayoutEffect,
  useRef,
} from "react";
import css from "./Dialog.module.css";

interface DialogProps {
  /** What a screen reader calls it. */
  label?: string;
  /** Escape and a click outside. Leave out for one that only its own buttons close. */
  onClose?: () => void;
  children: ReactNode;
  /** In place of the panel's look. */
  classes?: string;
  role?: "dialog" | "alertdialog";
}

// The page behind has its own keys and clicks: a card this was opened from, the player's Space.
const keep = (event: SyntheticEvent) => event.stopPropagation();

/**
 * The browser's own dialog: above everything whatever it is rendered in, with
 * the focus kept inside and given back when it goes.
 */
export function Dialog({
  label,
  onClose,
  children,
  classes = css.panel,
  role,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // A press that began inside and ended outside (selecting text) is not a click outside.
  const pressedOutside = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      role={role}
      aria-label={label}
      className={`${css.dialog} ${classes}`}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        if (event.target === event.currentTarget) onClose?.();
      }}
      onKeyDown={keep}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && pressedOutside.current)
          onClose?.();
      }}
      onContextMenu={(event) => {
        event.stopPropagation();
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose?.();
      }}
    >
      {children}
    </dialog>
  );
}
