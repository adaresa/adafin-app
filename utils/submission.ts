/**
 * One action at a time, and no answer once the sheet is gone: Android TV can deliver a
 * press twice before the disabled state lands, and a late answer closed the screen below.
 */
export const createSubmission = () => {
  let running = false;
  let dismissed = false;
  return {
    /** From the mount effect: Fast Refresh and StrictMode rerun it without unmounting. */
    show: (): void => {
      dismissed = false;
    },
    start: (): boolean => {
      if (running || dismissed) return false;
      running = true;
      return true;
    },
    /** Whether the sheet is still there to show the outcome. */
    finish: (): boolean => {
      running = false;
      return !dismissed;
    },
    /** True the first time only. */
    dismiss: (): boolean => {
      if (dismissed) return false;
      dismissed = true;
      return true;
    },
  };
};
