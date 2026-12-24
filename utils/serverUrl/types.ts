export type ServerProbeOutcome =
  | { status: "ok"; meta?: Record<string, unknown> }
  | { status: "wrong-service" }
  /**
   * `answered`: the server replied, to refuse the request (a 403) or because
   * it is failing (a 502, or a body that never ends). Left out, nothing is
   * known to have answered.
   */
  | { status: "unreachable"; answered?: "refused" | "failed" };

/**
 * Must resolve, never reject. Without the proxy auth `headers` a server behind
 * an access gateway answers 403 and looks like the wrong service.
 */
export type ServerProbe = (
  url: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
) => Promise<ServerProbeOutcome>;
