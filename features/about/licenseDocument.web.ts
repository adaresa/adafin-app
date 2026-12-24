// The generated licence list is close to a megabyte: a file of its own, fetched
// by the first screen that asks, which waits in its route's Suspense.
import type { LicenseDocument } from "@/scripts/licenses";

let document: LicenseDocument | null = null;
let loading: Promise<void> | null = null;

export const licenseDocument = (): LicenseDocument => {
  if (document) return document;
  loading ??= import("./licenses.generated.json").then(
    (module) => {
      document = module.default as LicenseDocument;
    },
    (error) => {
      loading = null;
      throw error;
    },
  );
  throw loading;
};
