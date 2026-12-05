export type ServerProbeOutcome =
  | { status: "ok"; meta?: Record<string, unknown> }
  | { status: "wrong-service" }
  | { status: "unreachable" };

/**
 * Must resolve, never reject. Without the proxy auth `headers` a server behind
 * an access gateway answers 403 and looks like the wrong service.
 */
export type ServerProbe = (
  url: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
) => Promise<ServerProbeOutcome>;
