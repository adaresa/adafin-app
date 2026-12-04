import {
  BaseItemKind,
  ItemSortBy,
  SortOrder,
} from "@jellyfin/sdk/lib/generated-client/models";
import { type AxiosResponse, isAxiosError, isCancel } from "axios";
import { JELLYFIN_ID_PATTERN } from "@/constants/Jellyfin";

/** A user-facing outcome (wrong password, denied permission), not an app defect; log the cause first. */
const EXPECTED_ERROR = Symbol.for("adafin.expectedError");

export const markExpectedError = <T>(error: T): T => {
  if (error !== null && typeof error === "object") {
    (error as Record<symbol, unknown>)[EXPECTED_ERROR] = true;
  }
  return error;
};

// expo/fetch rejects a cancel with a plain Error naming the native exception,
// not an AbortError.
const FETCH_CANCEL_PATTERN =
  /FetchRequestCanceledException|fetch request has been canceled/i;

/** Cancelled requests are routine control flow, never a reported failure. */
export const isAbortLikeError = (error: unknown): boolean =>
  isCancel(error) ||
  (error instanceof Error &&
    (error.name === "AbortError" ||
      error.name === "CanceledError" ||
      FETCH_CANCEL_PATTERN.test(error.message)));

// The proxy answered but the server did not: unreachable, not an app bug.
// 52x and 530 are Cloudflare's own; 421 and nginx's 444 are a proxy refusing.
const GATEWAY_STATUSES = new Set([
  421, 444, 502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530,
]);

export const isGatewayStatus = (status: number): boolean =>
  GATEWAY_STATUSES.has(status);

// expo/fetch with no answer: "fetch failed: " plus iOS's "UnexpectedException: …"
// or Android's OkHttp exception class. Expo's own rejections match neither.
const FETCH_NO_RESPONSE_PATTERN =
  /^fetch failed: (?:UnexpectedException: |(?:[a-z_][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error)(?=:|$))/;

const carriesHttpAnswer = (error: Error): boolean => {
  const { status, response } = error as {
    status?: unknown;
    response?: unknown;
  };
  return typeof status === "number" || (response ?? null) !== null;
};

/** No usable HTTP response (unreachable server or its proxy): the user's environment, not an app bug. */
export const isConnectivityError = (error: unknown): boolean => {
  if (isAxiosError(error)) {
    return !error.response || isGatewayStatus(error.response.status);
  }
  if (!(error instanceof Error)) return false;
  if (error instanceof TypeError) {
    return /network request failed/i.test(error.message);
  }
  return (
    FETCH_NO_RESPONSE_PATTERN.test(error.message) && !carriesHttpAnswer(error)
  );
};

// Room for a BOM, whitespace and the opening tag; this runs for every 403.
const HTML_SNIFF_CHARS = 256;

const HTML_DOCUMENT_START = /^\s*<(?:!doctype\s+html|html)(?=[\s>])/i;

const HTML_CONTENT_TYPE = /^text\/html\b/i;

const isHtmlDocument = (body: unknown): boolean =>
  typeof body === "string" &&
  HTML_DOCUMENT_START.test(body.slice(0, HTML_SNIFF_CHARS));

// A gateway does not always label its page, and sometimes labels it wrong.
const isHtmlPage = (response: AxiosResponse): boolean =>
  HTML_CONTENT_TYPE.test(String(response.headers?.["content-type"] ?? "")) ||
  isHtmlDocument(response.data);

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  Object.getPrototypeOf(value) === Object.prototype;

/**
 * A 2xx page from a captive portal or a proxy's sign-in, thrown by call sites
 * that find the wrong body (utils/jellyfin/queryResult.ts). The app never asks for a page.
 */
export const isGatewayPageError = (error: unknown): boolean => {
  if (!isAxiosError(error) || !error.response) return false;
  const { status } = error.response;
  return status >= 200 && status < 300 && isHtmlPage(error.response);
};

export const isExpectedError = (error: unknown): boolean =>
  error !== null &&
  typeof error === "object" &&
  (error as Record<symbol, unknown>)[EXPECTED_ERROR] === true;

const ID_SEGMENT = new RegExp(`^(?:${JELLYFIN_ID_PATTERN}|\\d+)$`, "i");
const ROUTE_WORD = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** "https://host/Users/3f2a…/Items/12?api_key=x" → "/Users/:id/Items/:id": groups without leaking host or item. */
export const templateRequestPath = (url: string | undefined): string => {
  if (!url) return "?";
  const path = url
    .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "")
    .split(/[?#]/)[0];
  return path
    .split("/")
    .map((segment) => {
      if (segment === "") return segment;
      if (ID_SEGMENT.test(segment)) return ":id";
      if (!ROUTE_WORD.test(segment)) return ":param";
      return segment;
    })
    .join("/");
};

export type HttpErrorDescription = {
  method: string;
  path: string;
  status: number;
};

export const describeHttpError = (
  error: unknown,
): HttpErrorDescription | null => {
  if (!isAxiosError(error) || !error.response) return null;
  return {
    method: (error.config?.method ?? "?").toUpperCase(),
    path: templateRequestPath(error.config?.url),
    status: error.response.status,
  };
};

// Jellyfin's ExceptionMiddleware outside development mode.
const JELLYFIN_EXCEPTION_REASON = "Error processing request.";

// The only reasons quoted: fixed in the server's source, so they say nothing about the user.
const FIXED_RESPONSE_REASONS: ReadonlySet<string> = new Set([
  JELLYFIN_EXCEPTION_REASON,
]);

// Keys chosen by the server (a host, a path, a name) are data and do not pass.
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
const MAX_RESPONSE_BODY_KEYS = 12;
// ASP.NET problem details `errors` keys: "sortBy" or "$.PlayableMediaTypes", never a host.
const ERROR_FIELD_NAME = /^(?:\$\.)?[A-Za-z_][A-Za-z0-9_]{0,31}$/;

type ResponseBodyDescription = {
  bodyKind: "empty" | "html" | "text" | "json" | "other";
  bodyLength?: number;
  bodyKeys?: string[];
  /** For a Jellyfin 400, the rejected parameters: tells an app bug from a server one. */
  errorFields?: string[];
  body?: string;
};

export type HttpResponseDescription = ResponseBodyDescription & {
  status: number;
  contentType?: string;
  server?: string;
};

const describeResponseBody = (
  data: unknown,
  contentType: string,
): ResponseBodyDescription => {
  if (data === undefined || data === null || data === "") {
    return { bodyKind: "empty" };
  }
  if (typeof data === "string") {
    if (HTML_CONTENT_TYPE.test(contentType) || isHtmlDocument(data)) {
      return { bodyKind: "html", bodyLength: data.length };
    }
    const reason = data.trim();
    return {
      bodyKind: "text",
      bodyLength: data.length,
      ...(FIXED_RESPONSE_REASONS.has(reason) ? { body: reason } : {}),
    };
  }
  if (Array.isArray(data)) return { bodyKind: "json" };
  if (isPlainObject(data)) {
    const { errors } = data;
    const errorFields = isPlainObject(errors)
      ? Object.keys(errors)
          .filter((key) => ERROR_FIELD_NAME.test(key))
          .slice(0, MAX_RESPONSE_BODY_KEYS)
      : [];
    return {
      bodyKind: "json",
      bodyKeys: Object.keys(data)
        .filter((key) => FIELD_NAME.test(key))
        .slice(0, MAX_RESPONSE_BODY_KEYS),
      ...(errorFields.length > 0 ? { errorFields } : {}),
    };
  }
  return { bodyKind: "other" };
};

// "Kestrel", "nginx/1.25.3". The header can hold a host ("nas:8096"), so a dot
// or colon after the name, or a version running into ":" or "/", matches nothing.
const SERVER_PRODUCT =
  /^([A-Za-z][A-Za-z0-9_-]{0,31})(?=$|[\s/(,;])(?:\/(\d{1,5}(?:\.\d{1,5}){0,2})(?![.\d:/]))?/;

// Kestrel always names itself, so even a withheld Server header says a proxy answered.
const WITHHELD_HEADER = "[withheld]";

// axios gives a list for a repeated header, which stringifies comma-joined.
const headerText = (header: unknown): string =>
  header ? String(header).trim() : "";

const describeServer = (header: unknown): string | undefined => {
  const value = headerText(header);
  if (!value) return undefined;
  const match = SERVER_PRODUCT.exec(value);
  if (!match) return WITHHELD_HEADER;
  const [, name, version] = match;
  return version ? `${name}/${version}` : name;
};

// No dots, so vendor types and a host in the subtype are withheld.
const MEDIA_TYPE =
  /^([a-z0-9][a-z0-9_+-]{0,31})\/([a-z0-9][a-z0-9_+-]{0,63})(?=$|[\s;,])/i;

// Can match inside another parameter's quoted value, so only KNOWN_CHARSETS are repeated.
const CHARSET_PARAMETER =
  /;\s*charset\s*=\s*"?([a-z0-9][a-z0-9_-]{0,23})"?\s*(?=$|;)/i;

const KNOWN_CHARSETS: ReadonlySet<string> = new Set([
  "utf-8",
  "utf8",
  "utf-16",
  "us-ascii",
  "iso-8859-1",
  "windows-1252",
]);

// Every other parameter is dropped: a boundary or a profile is free text.
const describeContentType = (header: unknown): string | undefined => {
  const value = headerText(header);
  if (!value) return undefined;
  const mediaType = MEDIA_TYPE.exec(value);
  if (!mediaType) return WITHHELD_HEADER;
  const charset = CHARSET_PARAMETER.exec(
    value.slice(mediaType[0].length),
  )?.[1].toLowerCase();
  return `${mediaType[1]}/${mediaType[2]}${
    charset && KNOWN_CHARSETS.has(charset) ? `; charset=${charset}` : ""
  }`.toLowerCase();
};

/**
 * Enough to tell who answered (Kestrel, Seerr, a proxy) without quoting it:
 * the log is exportable and a body can name a host, path, title or user.
 */
export const describeHttpResponse = (
  error: unknown,
): HttpResponseDescription | undefined => {
  if (!isAxiosError(error) || !error.response) return undefined;
  const headers = error.response.headers ?? {};
  const contentType = headers["content-type"];
  return {
    status: error.response.status,
    contentType: describeContentType(contentType),
    server: describeServer(headers.server),
    // Read against the content type as it came, not the cut of it.
    ...describeResponseBody(error.response.data, String(contentType ?? "")),
  };
};

type RequestQuery = { url?: string; params?: unknown } | undefined;

// Runs while an error is handled, so it must not throw.
const decodeQueryPart = (part: string): string => {
  try {
    return decodeURIComponent(part.replace(/\+/g, " "));
  } catch {
    return part;
  }
};

// From the url (the SDK) and axios params, the name in any case as ASP.NET binds it.
const queryValues = (config: RequestQuery, name: string): string[] => {
  const wanted = name.toLowerCase();
  const values: string[] = [];
  const url = config?.url ?? "";
  const start = url.indexOf("?");
  const query = start === -1 ? "" : url.slice(start + 1).split("#")[0];
  for (const pair of query.split("&")) {
    const at = pair.indexOf("=");
    const key = decodeQueryPart(at === -1 ? pair : pair.slice(0, at));
    if (key.toLowerCase() !== wanted) continue;
    values.push(at === -1 ? "" : decodeQueryPart(pair.slice(at + 1)));
  }
  const params = config?.params;
  if (isPlainObject(params)) {
    for (const [key, value] of Object.entries(params)) {
      if (key.toLowerCase() !== wanted || value == null) continue;
      for (const item of Array.isArray(value) ? value : [value]) {
        values.push(String(item));
      }
    }
  }
  return values;
};

// Jellyfin's CommaDelimitedCollectionModelBinder: one value splits on commas
// (empties dropped), repeated values stay whole; each entry is trimmed.
const boundEntries = (values: string[]): string[] =>
  (values.length === 1
    ? values[0].split(",").filter((piece) => piece !== "")
    : values
  ).map((entry) => entry.trim());

const lowerCased = (names: readonly string[]): ReadonlySet<string> =>
  new Set(names.map((name) => name.toLowerCase()));

const enumNames = (values: Record<string, string>): ReadonlySet<string> =>
  lowerCased(Object.values(values));

const SORT_FIELDS = enumNames(ItemSortBy);
const SORT_ORDERS = enumNames(SortOrder);
const ITEM_KINDS = enumNames(BaseItemKind);

// The binder silently drops an entry that names no enum value.
const keptEnumEntries = (
  values: string[],
  names: ReadonlySet<string>,
): string[] =>
  boundEntries(values)
    .map((entry) => entry.toLowerCase())
    .filter((entry) => names.has(entry));

const INT32_TEXT = /^[+-]?\d+$/;
const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;

const isInt32 = (text: string): boolean => {
  if (!INT32_TEXT.test(text)) return false;
  const value = Number(text);
  return value >= INT32_MIN && value <= INT32_MAX;
};

// Any base path ("/jellyfin"), but only route words, so "/Users/:id/Items" stays out.
const ITEMS_QUERY_ROUTE = /^(?:\/[A-Za-z][\w-]*)*\/Items(?:\/Filters)?$/;

// GET /Items answers these request faults in the same words as an unknown
// parent: a non-Int32 year, or more sort orders than kept sort fields (GetOrderBy).
const carriesItemsQueryFault = (config: RequestQuery): boolean => {
  const years = boundEntries(queryValues(config, "years"));
  if (years.some((year) => !isInt32(year))) return true;
  const sortFields = keptEnumEntries(
    queryValues(config, "sortBy"),
    SORT_FIELDS,
  ).length;
  const sortOrders = keptEnumEntries(
    queryValues(config, "sortOrder"),
    SORT_ORDERS,
  ).length;
  return sortFields > 0 && sortOrders > sortFields;
};

// Asked for alone, these keep Jellyfin 10.10 and 10.11 from looking the parent
// up. Jellyfin 12 looks it up more often, but its answer does not say its version.
const PARENT_SKIPPED_ON_ITEMS = lowerCased([BaseItemKind.BoxSet]);
const PARENT_SKIPPED_ON_FILTERS = lowerCased([
  BaseItemKind.BoxSet,
  BaseItemKind.Playlist,
  BaseItemKind.Trailer,
  BaseItemKind.Program,
]);

const skipsParentLookup = (path: string, config: RequestQuery): boolean => {
  const kinds = keptEnumEntries(
    queryValues(config, "includeItemTypes"),
    ITEM_KINDS,
  );
  const skipping = path.endsWith("/Filters")
    ? PARENT_SKIPPED_ON_FILTERS
    : PARENT_SKIPPED_ON_ITEMS;
  return kinds.length === 1 && skipping.has(kinds[0]);
};

// Guid.Empty in any form .NET reads: refused like an unknown parent, but it names no record.
const isEmptyGuid = (guid: string): boolean => {
  const digits = guid.replace(/0x/gi, "").replace(/[\s{}(),+-]/g, "");
  return /^0+$/.test(digits);
};

// ASP.NET binds a blank parentId as no parent, and reads a GUID trimmed.
const namesParent = (id: string): boolean => {
  const guid = id.trim();
  return guid !== "" && !isEmptyGuid(guid);
};

/**
 * A library the server no longer has (a rename gives a new id), asked for again
 * from the day-old restored cache: never reported or retried. Every other 4xx,
 * a series' 404 included, looks like an app bug.
 */
export const isStaleIdError = (error: unknown): boolean => {
  if (!isAxiosError(error)) return false;
  const http = describeHttpError(error);
  if (http?.method !== "GET" || http.status !== 400) return false;
  if (!ITEMS_QUERY_ROUTE.test(http.path)) return false;
  const body = error.response?.data;
  return (
    typeof body === "string" &&
    body.trim() === JELLYFIN_EXCEPTION_REASON &&
    queryValues(error.config, "parentId").some(namesParent) &&
    !skipsParentLookup(http.path, error.config) &&
    !carriesItemsQueryFault(error.config)
  );
};
