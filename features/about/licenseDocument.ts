// The generated licence list is close to a megabyte: required on first use, never at import.
import type { LicenseDocument } from "@/scripts/licenses";

let document: LicenseDocument | null = null;

export const licenseDocument = (): LicenseDocument => {
  if (!document) {
    document = require("./licenses.generated.json") as LicenseDocument;
  }
  return document;
};
