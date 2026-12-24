import type { CultureDto } from "@jellyfin/sdk/lib/generated-client";
import type { OptionGroup, RadioOption } from "@/components/PlatformDropdown";

/** The language choices as a dropdown's groups. A browser's put the likely ones first. */
export const languageGroups = (
  options: RadioOption<string>[],
  _cultures: CultureDto[],
): OptionGroup[] => [{ options }];
