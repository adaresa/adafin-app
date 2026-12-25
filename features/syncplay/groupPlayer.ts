let open = 0;

/** The JS player is up. What it answers with takes it down, and says if another one is up. */
export const groupPlayerOpened = () => {
  open += 1;
  return () => {
    open -= 1;
    return open > 0;
  };
};

export const isGroupPlayerOpen = () => open > 0;
