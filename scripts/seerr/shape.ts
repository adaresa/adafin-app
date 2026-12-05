/**
 * A response reduced to its keys and value types. A leaf is a type name, or
 * several joined by `|` when array elements disagree; an array is an object
 * whose one key, `[]`, describes its elements. A key some element lacked ends
 * in `?`, and a structure some element sent as null keeps `null` under `|`.
 */
export type Shape = string | { [key: string]: Shape };

type Structure = Exclude<Shape, string>;

// Deep enough for `mediaInfo.requests[].requestedBy.id`, six levels down: a
// shallower cutoff would hide a property the contract test compares.
const DEEPEST = 7;

/** The key an object or an array keeps its other readings under. */
const OR = "|";

const EMPTY = "array<empty>";

interface Property {
  shape: Shape;
  /** Some element went without the key. */
  optional: boolean;
}

const propertiesOf = (shape: Structure) =>
  new Map<string, Property>(
    Object.entries(shape)
      .filter(([key]) => key !== OR)
      .map(([key, inner]) =>
        key.endsWith("?")
          ? [key.slice(0, -1), { shape: inner, optional: true }]
          : [key, { shape: inner, optional: false }],
      ),
  );

const byName = (a: string, b: string) => a.localeCompare(b);

/** Readings as one leaf, in an order independent of arrival. */
const leafOf = (readings: string[]): string => {
  const all = new Set(readings);

  if (all.has("array")) all.delete(EMPTY);

  return [...all].sort(byName).join("|");
};

const withReadings = (structure: Structure, leaf: string): Structure => {
  const isArray = Object.hasOwn(structure, "[]");
  const readings = leaf
    .split("|")
    .filter((reading) => !(isArray && reading === EMPTY));
  if (readings.length === 0) return structure;

  const { [OR]: before, ...properties } = structure;
  const known = typeof before === "string" ? before.split("|") : [];

  return { [OR]: leafOf([...known, ...readings]), ...properties };
};

/**
 * Two shapes of the same thing as one, whatever the element order. Each
 * disagreement is kept: a key some elements lack is marked, a null beside an
 * object is noted rather than replacing it, and a filled array beats an empty one.
 */
const merge = (a: Shape, b: Shape): Shape => {
  if (typeof a === "string") {
    return typeof b === "string"
      ? leafOf([...a.split("|"), ...b.split("|")])
      : withReadings(b, a);
  }
  if (typeof b === "string") return withReadings(a, b);

  // Keys and an element description cannot share one object.
  if (Object.hasOwn(a, "[]") !== Object.hasOwn(b, "[]")) {
    throw new Error(
      "One element sends an array where another sends an object, and a shape cannot hold both.",
    );
  }

  const left = propertiesOf(a);
  const right = propertiesOf(b);
  const names = [...new Set([...left.keys(), ...right.keys()])].sort(byName);

  const properties = Object.fromEntries(
    names.map((name) => {
      const sides = [left.get(name), right.get(name)].filter(
        (side) => side !== undefined,
      );
      const optional = sides.length < 2 || sides.some((side) => side.optional);

      return [
        optional ? `${name}?` : name,
        sides.map((side) => side.shape).reduce(merge),
      ];
    }),
  );

  const others = [a[OR], b[OR]].filter((side) => typeof side === "string");

  return others.length > 0
    ? { [OR]: leafOf(others.flatMap((side) => side.split("|"))), ...properties }
    : properties;
};

/**
 * A response as a shape. No value comes out: the fixtures are committed, so a
 * captured title or token would leak. Keys are sorted so captures are stable.
 */
export const shapeOf = (value: unknown, depth = 0): Shape => {
  if (value === null) return "null";

  if (Array.isArray(value)) {
    if (value.length === 0) return EMPTY;
    if (depth >= DEEPEST) return "array";

    // Every element: a property only some titles send would otherwise be
    // missing from the fixture.
    return {
      "[]": value.map((element) => shapeOf(element, depth + 1)).reduce(merge),
    };
  }

  if (typeof value === "object") {
    if (depth >= DEEPEST) return "object";
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => byName(a, b))
        .map(([key, inner]) => [key, shapeOf(inner, depth + 1)]),
    );
  }

  return typeof value;
};

/**
 * A shape as property paths, flattened the way `generate-types.ts` writes the
 * declared ones, without the marks, since the contract test compares the two.
 */
export const pathsOf = (shape: Shape, prefix = ""): string[] => {
  if (typeof shape === "string") return [];

  const properties = propertiesOf(shape);

  if (properties.size === 1 && properties.has("[]")) {
    const inner = `${prefix}[]`;
    return [inner, ...pathsOf(shape["[]"], inner)];
  }

  return [...properties].flatMap(([name, property]) => {
    const path = prefix ? `${prefix}.${name}` : name;
    return [path, ...pathsOf(property.shape, path)];
  });
};

/**
 * What a `pathsOf` path leads to, and whether its last key was optional.
 * Undefined where the capture never went.
 */
export const propertyAt = (
  shape: Shape | undefined,
  path: string,
): Property | undefined =>
  (path.match(/\[\]|[^.[\]]+/g) ?? []).reduce<Property | undefined>(
    (found, step) =>
      found && typeof found.shape !== "string"
        ? propertiesOf(found.shape).get(step)
        : undefined,
    shape === undefined ? undefined : { shape, optional: false },
  );

/** Whether some element sent null here, as a leaf or instead of a structure. */
export const allowsNull = (shape: Shape): boolean => {
  const readings = typeof shape === "string" ? shape : shape[OR];
  return typeof readings === "string" && readings.split("|").includes("null");
};
