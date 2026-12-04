// The type generator's decisions as plain functions, so Jest can run them.
import { createHash } from "node:crypto";

export interface Pin {
  repo: string;
  /** A tag, so the generated types never move under us. */
  ref: string;
  /** Of the spec source: catches a tag that moved. */
  sha256: string;
}

export const pinUrl = (pin: Pin): string =>
  `https://raw.githubusercontent.com/${pin.repo}/${pin.ref}/seerr-api.yml`;

export const fingerprint = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

/** Refuses a spec whose tag moved. A pin with no fingerprint records one. */
export const checkPin = (pin: Pin, sha256: string): void => {
  if (pin.sha256 && pin.sha256 !== sha256) {
    throw new Error(
      `The spec at ${pin.ref} no longer matches the pin. Its sha256 was ${pin.sha256}, it is now ${sha256}.`,
    );
  }
};

export type Schema = Record<string, unknown>;

/**
 * The property paths each response declares, as flat names for the contract
 * test to compare; a property under an array reads as `results[].id`.
 */
export const declaredShapes = (spec: Schema): Record<string, string[]> => {
  const schemas = ((spec.components as Schema)?.schemas ?? {}) as Record<
    string,
    Schema
  >;

  // Only names already on this path are refused, so a type reached by two
  // properties is described under both.
  const deref = (
    node: Schema | undefined,
    seen: string[],
  ): [Schema | undefined, string[]] => {
    let current = node;
    let names = seen;

    while (current && typeof current.$ref === "string") {
      const name = current.$ref.split("/").pop() as string;
      if (names.includes(name)) return [undefined, names];
      names = [...names, name];
      current = schemas[name];
    }

    return [current, names];
  };

  const walk = (
    node: Schema | undefined,
    prefix: string,
    seen: string[],
  ): string[] => {
    const [resolved, names] = deref(node, seen);
    if (!resolved) return [];

    // allOf, anyOf and oneOf all collapse to the union of their parts, without
    // duplicates.
    const parts = (resolved.allOf ?? resolved.anyOf ?? resolved.oneOf) as
      | Schema[]
      | undefined;

    if (Array.isArray(parts)) {
      return [...new Set(parts.flatMap((part) => walk(part, prefix, names)))];
    }

    // `items`, not `type`: WatchProviders declares `flatrate` with items alone.
    if (resolved.items) {
      const inner = `${prefix}[]`;
      return [inner, ...walk(resolved.items as Schema, inner, names)];
    }

    const properties = resolved.properties as
      | Record<string, Schema>
      | undefined;

    if (!properties) {
      // Keys that are data (certifications by country): the value shape is
      // described once under `*`, which the contract test matches any key to.
      const values = resolved.additionalProperties;
      if (values && typeof values === "object") {
        const any = prefix ? `${prefix}.*` : "*";
        return [any, ...walk(values as Schema, any, names)];
      }
      return [];
    }

    return Object.entries(properties).flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return [path, ...walk(value, path, names)];
    });
  };

  const shapes: Record<string, string[]> = {};

  for (const [route, item] of Object.entries(
    (spec.paths ?? {}) as Record<string, Schema>,
  )) {
    for (const [method, operation] of Object.entries(item)) {
      const responses = (operation as Schema).responses as
        | Record<string, Schema>
        | undefined;
      const answered = Object.entries(responses ?? {}).find(([code]) =>
        code.startsWith("2"),
      );
      const body = (answered?.[1].content as Schema | undefined)?.[
        "application/json"
      ] as Schema | undefined;

      if (!body?.schema) continue;

      shapes[`${method.toUpperCase()} ${route}`] = walk(
        body.schema as Schema,
        "",
        [],
      );
    }
  }

  return shapes;
};
