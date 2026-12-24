import { useState } from "react";
import css from "./Portrait.module.css";

const initials = (name: string) => {
  const words = name.split(/\s+/).filter(Boolean);
  const last = words.length > 1 ? words[words.length - 1] : "";
  return ((words[0]?.[0] ?? "") + (last[0] ?? "")).toUpperCase();
};

/** A person's picture in a browser, or their initials where the server has none. */
export function Portrait({
  uri,
  name,
  classes,
}: {
  uri?: string | null;
  name?: string | null;
  /** Its CSS classes. */
  classes?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={`${css.portrait} ${classes ?? ""}`} aria-hidden>
      {uri && failed !== uri ? (
        <img src={uri} alt='' loading='lazy' onError={() => setFailed(uri)} />
      ) : (
        initials(name ?? "")
      )}
    </span>
  );
}
