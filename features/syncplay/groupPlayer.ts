let open = 0;

/** The JS player is up. What it answers with takes it down. */
export const groupPlayerOpened = () => {
  open += 1;
  return () => {
    open -= 1;
  };
};

export const isGroupPlayerOpen = () => open > 0;
