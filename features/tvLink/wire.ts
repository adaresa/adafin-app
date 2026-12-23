/** The little of protobuf that Android TV's remote service needs: numbers, text and nested messages. */

export type WireValue = number | string | Uint8Array | WireMessage;
/** By field number. */
export interface WireMessage {
  [field: number]: WireValue;
}
/** Decoded: what holds a nested message or text is left as bytes. */
export type WireFields = Map<number, number | Uint8Array>;

const varint = (value: number): number[] => {
  const bytes: number[] = [];
  let rest = value;
  while (rest > 127) {
    bytes.push((rest % 128) | 128);
    rest = Math.floor(rest / 128);
  }
  bytes.push(rest);
  return bytes;
};

const readVarint = (
  bytes: Uint8Array,
  start: number,
): { value: number; next: number } | null => {
  let value = 0;
  let factor = 1;
  for (let at = start; at < bytes.length; at++) {
    value += (bytes[at] & 127) * factor;
    if (bytes[at] < 128) return { value, next: at + 1 };
    factor *= 128;
  }
  return null;
};

export const encode = (message: WireMessage): Uint8Array => {
  const bytes: number[] = [];
  for (const [key, value] of Object.entries(message)) {
    const field = Number(key);
    if (typeof value === "number") {
      bytes.push(...varint(field * 8), ...varint(value));
      continue;
    }
    const body =
      typeof value === "string"
        ? new TextEncoder().encode(value)
        : value instanceof Uint8Array
          ? value
          : encode(value);
    bytes.push(...varint(field * 8 + 2), ...varint(body.length), ...body);
  }
  return Uint8Array.from(bytes);
};

/** Null for bytes that are no message. */
export const decode = (bytes: Uint8Array): WireFields | null => {
  const fields: WireFields = new Map();
  let at = 0;
  while (at < bytes.length) {
    const tag = readVarint(bytes, at);
    if (!tag) return null;
    const field = Math.floor(tag.value / 8);
    const kind = tag.value % 8;
    at = tag.next;
    if (kind === 0) {
      const number = readVarint(bytes, at);
      if (!number) return null;
      fields.set(field, number.value);
      at = number.next;
    } else if (kind === 2) {
      const length = readVarint(bytes, at);
      if (!length || length.next + length.value > bytes.length) return null;
      at = length.next + length.value;
      fields.set(field, bytes.subarray(length.next, at));
    } else if (kind === 1 || kind === 5) {
      at += kind === 1 ? 8 : 4;
      if (at > bytes.length) return null;
    } else return null;
  }
  return fields;
};

export const frame = (message: WireMessage): Uint8Array => {
  const body = encode(message);
  return Uint8Array.from([...varint(body.length), ...body]);
};

/** Messages out of a stream that is cut anywhere. */
export const createFrameReader = (onMessage: (fields: WireFields) => void) => {
  let waiting = new Uint8Array();
  return (data: Uint8Array) => {
    const bytes = new Uint8Array(waiting.length + data.length);
    bytes.set(waiting);
    bytes.set(data, waiting.length);
    let at = 0;
    for (;;) {
      const length = readVarint(bytes, at);
      if (!length || length.next + length.value > bytes.length) break;
      at = length.next + length.value;
      const fields = decode(bytes.subarray(length.next, at));
      if (fields) onMessage(fields);
    }
    waiting = bytes.slice(at);
  };
};
