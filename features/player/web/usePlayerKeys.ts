import { useEffect, useRef } from "react";
import { type PlayerCommand, playerCommand } from "./playerKeys";

/** Every key on the page goes to the player first; `onAny` hears them all. */
export const usePlayerKeys = (
  run: (command: PlayerCommand) => void,
  onAny: () => void,
  enabled: boolean,
) => {
  const latest = useRef({ run, onAny });
  useEffect(() => {
    latest.current = { run, onAny };
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      latest.current.onAny();
      const target = event.target instanceof HTMLElement ? event.target : null;
      const command = playerCommand({
        key: event.key,
        repeat: event.repeat,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        on: target?.tagName ?? "",
        inMenu: !!target?.closest("[role=dialog]"),
      });
      if (!command) return;
      event.preventDefault();
      latest.current.run(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
};
