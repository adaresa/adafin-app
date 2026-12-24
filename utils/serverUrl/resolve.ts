import { hasHeaders } from "@/utils/customHeaders/optionalHeaders";
import { getServerUrlCandidates } from "./candidates";
import type { ServerProbe, ServerProbeOutcome } from "./types";

export type ResolveFailureReason =
  | "empty"
  | "invalid"
  | "wrong-service"
  | "unreachable"
  /** The resolution was superseded or aborted; discard the result. */
  | "cancelled";

export type ResolveResult =
  | { ok: true; url: string; meta?: Record<string, unknown> }
  | { ok: false; reason: ResolveFailureReason };

export interface ResolveOptions {
  /** Per candidate, in ms. */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Custom proxy auth headers: secrets, so any keeps http untried unless https gives no answer. */
  headers?: Record<string, string>;
}

// The most actionable failure first.
const FAILURE_PRIORITY = [
  "wrong-service",
  "unreachable",
] as const satisfies ReadonlyArray<ResolveFailureReason>;

export async function resolveServerUrl(
  input: string,
  probe: ServerProbe,
  options: ResolveOptions = {},
): Promise<ResolveResult> {
  const { timeoutMs = 5000, signal, headers } = options;

  if (!input.trim()) return { ok: false, reason: "empty" };
  if (signal?.aborted) return { ok: false, reason: "cancelled" };

  const candidates = getServerUrlCandidates(input);
  if (candidates.length === 0) return { ok: false, reason: "invalid" };

  const launch = (url: string) =>
    runProbe(url, probe, timeoutMs, signal, headers);
  const guarded = hasHeaders(headers);

  // Probes run in parallel but are awaited in preference order, so a
  // blackholed http fallback never delays a working https. With headers each
  // waits its turn: launched together, http would send them in clear text.
  const probes = guarded ? [] : candidates.map(launch);
  const outcomes: ServerProbeOutcome[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const outcome = await (guarded ? launch(candidates[i]) : probes[i]);
    // A cancelled resolution never reports success.
    if (signal?.aborted) return { ok: false, reason: "cancelled" };
    if (outcome.status === "ok") {
      return { ok: true, url: candidates[i], meta: outcome.meta };
    }
    // Something answered: the headers stay off http. A refusal can come from
    // the headers themselves, so it is not told as a server out of reach.
    if (guarded && (outcome.status === "wrong-service" || outcome.answered)) {
      const failed =
        outcome.status === "unreachable" && outcome.answered === "failed";
      return { ok: false, reason: failed ? "unreachable" : "wrong-service" };
    }
    outcomes.push(outcome);
  }

  // An abort mid-flight surfaces as unreachable probes.
  if (signal?.aborted) return { ok: false, reason: "cancelled" };

  for (const reason of FAILURE_PRIORITY) {
    const hit = outcomes.find((outcome) => outcome.status === reason);
    if (hit) {
      return { ok: false, reason };
    }
  }
  return { ok: false, reason: "unreachable" };
}

async function runProbe(
  url: string,
  probe: ServerProbe,
  timeoutMs: number,
  parentSignal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<ServerProbeOutcome> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  parentSignal?.addEventListener("abort", abort);
  const timer = setTimeout(abort, timeoutMs);

  try {
    return await probe(url, controller.signal, headers);
  } catch {
    return { status: "unreachable" };
  } finally {
    clearTimeout(timer);
    // The outcome is known: close an answer the probe did not read to the end.
    abort();
    parentSignal?.removeEventListener("abort", abort);
  }
}
