import { onlineManager } from "@tanstack/react-query";
import { PLUGIN_READ_RETRIES } from "@/constants/Notifications";
import { markExpectedError } from "@/utils/errors";

export const statusOf = (error: unknown): number | undefined =>
  (error as { response?: { status?: number } })?.response?.status;

/** A plugin without the route answers 404, which only means it is not offered. */
export const isNotFound = (error: unknown): boolean => statusOf(error) === 404;

/** A 404 from a plugin without the route is marked expected: no defect to report. */
export const readPluginRoute = async <T>(
  read: () => Promise<T>,
): Promise<T> => {
  try {
    return await read();
  } catch (error) {
    throw isNotFound(error) ? markExpectedError(error) : error;
  }
};

/** No retry offline: it would wait for the network and leave the screen blank. */
export const retryPluginRead = (count: number, error: unknown): boolean =>
  onlineManager.isOnline() && !isNotFound(error) && count < PLUGIN_READ_RETRIES;
