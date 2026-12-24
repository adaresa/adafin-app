import type { RequestKinds } from "./myRequests";

// Your requests' caption and empty text name what the list holds.
export const REQUESTS_CAPTION: Record<RequestKinds, string> = {
  seerr: "adafin.search.requests_caption",
  manhwa: "adafin.search.requests_caption_manhwa",
  both: "adafin.search.requests_caption",
};
export const REQUESTS_EMPTY_MESSAGE: Record<RequestKinds, string> = {
  seerr: "adafin.search.requests_empty_message",
  manhwa: "adafin.search.requests_empty_message_manhwa",
  both: "adafin.search.requests_empty_message_all",
};
