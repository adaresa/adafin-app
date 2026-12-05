// Fixture shape and paths as plain functions, so Jest can run them.
import { type AppRoute, SIGNED_IN_USER } from "../../features/seerr/routes";
import type { Shape } from "./shape";

export interface Fixture {
  /** The route as the spec templates it, so a fixture says what it describes. */
  route: string;
  status: number;
  /** Absent when there was no body. */
  shape?: Shape;
}

export const fileNameFor = (template: string): string =>
  `${template
    .replace(/^GET /, "")
    .replace(/[{}]/g, "")
    .replace(/^\//, "")
    .replace(/\//g, "-")}.json`;

// The signed-in account stands where a route asks for one.
export const urlFor = (
  route: AppRoute,
  base: string,
  signedIn?: number,
): string => {
  const path = route.template
    .replace(/^GET /, "")
    .replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = route.params?.[name];
      if (value === SIGNED_IN_USER) {
        if (signedIn === undefined) {
          throw new Error(`${route.template} needs the account signed in`);
        }
        return String(signedIn);
      }
      if (value === undefined) {
        throw new Error(`${route.template} has no value for {${name}}`);
      }
      return String(value);
    });

  const query = new URLSearchParams(
    Object.entries(route.query ?? {}).map(([k, v]) => [k, String(v)]),
  ).toString();

  return `${base}/api/v1${path}${query ? `?${query}` : ""}`;
};
