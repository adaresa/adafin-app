/**
 * The arithmetic behind the performance trace (utils/perf/trace.ts): how much
 * of a wait was spent on the network, and the summary of repeated runs.
 */

export interface Interval {
  start: number;
  end: number;
}

/**
 * How long `intervals` cover inside [from, to], counting overlaps once: two
 * requests in flight together are one stretch of waiting on the network, not
 * two.
 */
export const coveredMs = (
  intervals: readonly Interval[],
  from: number,
  to: number,
): number => {
  const clipped = intervals
    .map(({ start, end }) => ({
      start: Math.max(start, from),
      end: Math.min(end, to),
    }))
    .filter(({ start, end }) => end > start)
    .sort((a, b) => a.start - b.start);

  let total = 0;
  let runStart = Number.NaN;
  let runEnd = Number.NaN;
  for (const { start, end } of clipped) {
    if (Number.isNaN(runEnd) || start > runEnd) {
      if (!Number.isNaN(runEnd)) total += runEnd - runStart;
      runStart = start;
      runEnd = end;
    } else if (end > runEnd) {
      runEnd = end;
    }
  }
  if (!Number.isNaN(runEnd)) total += runEnd - runStart;
  return total;
};

/** The middle value; the mean of the two middle ones for an even count. */
export const median = (values: readonly number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

export interface Summary {
  runs: number;
  median: number;
  min: number;
  max: number;
}

/** Median and spread of repeated runs, rounded to whole milliseconds. */
export const summarize = (values: readonly number[]): Summary | undefined => {
  const middle = median(values);
  if (middle === undefined) return undefined;
  return {
    runs: values.length,
    median: Math.round(middle),
    min: Math.round(Math.min(...values)),
    max: Math.round(Math.max(...values)),
  };
};

/**
 * A request's address without its origin or query: the query can carry an
 * access token, and the host says nothing the path does not.
 */
export const requestPath = (url: string): string => {
  const withoutQuery = url.split(/[?#]/)[0];
  const origin = withoutQuery.match(/^([a-z][a-z0-9+.-]*:)?\/\/[^/]*/i);
  const path = origin ? withoutQuery.slice(origin[0].length) : withoutQuery;
  return path === "" ? "/" : path;
};
