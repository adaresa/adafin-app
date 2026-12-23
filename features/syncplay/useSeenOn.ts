import { useRef } from "react";

/** True from the first time `on` is: a row must not leave under the press that turns it off. */
export const useSeenOn = (on: boolean): boolean => {
  const seen = useRef(on);
  if (on) seen.current = true;
  return seen.current;
};
