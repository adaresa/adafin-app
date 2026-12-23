import type { PublicKey } from "./protocol";

export const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

export const toBase64 = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes));

/** Reads an RSA public key as iOS gives it: a sequence of two numbers (PKCS#1). */
export const readPublicKey = (der: Uint8Array): PublicKey => {
  let at = 0;
  const open = (tag: number): number => {
    if (der[at++] !== tag) throw new Error("Not an RSA public key");
    const first = der[at++];
    if (first < 128) return first;
    let length = 0;
    for (let left = first - 128; left > 0; left--)
      length = length * 256 + der[at++];
    return length;
  };
  const number = (): Uint8Array => {
    const length = open(0x02);
    const digits = der.subarray(at, at + length);
    at += length;
    // The zero in front only says that the number isn't negative.
    return digits[0] === 0 ? digits.subarray(1) : digits;
  };
  open(0x30);
  return { modulus: number(), exponent: number() };
};
