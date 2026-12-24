/**
 * A video that waits for its Chromecast to connect. One at a time, and gone
 * once the person does anything else about playing: it would start unasked.
 */
let drop: (() => void) | null = null;

export const dropCastWait = () => {
  const dropped = drop;
  drop = null;
  dropped?.();
};

/** `onDrop` cleans up, however the wait ends. */
export const holdCastWait = (onDrop: () => void) => {
  dropCastWait();
  drop = onDrop;
};
