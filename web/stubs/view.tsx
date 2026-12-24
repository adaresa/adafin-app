import { forwardRef, type ReactNode } from "react";

/** A native view the browser has no use for: only its children are drawn. */
export default forwardRef<unknown, { children?: ReactNode }>(
  function NativeView({ children }, _ref) {
    return <>{children}</>;
  },
);
