import orderBy from "lodash/orderBy";
import uniqBy from "lodash/uniqBy";
import { formatSeerrDate } from "./dates";
import type { PersonCreditCast, PersonDetails } from "./types";

// TMDB numbers films and series apart.
export const roleKey = (role: PersonCreditCast): string =>
  `${role.mediaType}-${role.id}`;

export const personRoles = (
  cast: PersonCreditCast[] | undefined,
): PersonCreditCast[] =>
  uniqBy(orderBy(cast ?? [], ["voteCount", "voteAverage"], "desc"), roleKey);

export const birthLine = (
  t: (key: string) => string,
  person: Pick<PersonDetails, "birthday" | "placeOfBirth"> | undefined,
  tag: string | undefined,
): string | undefined => {
  const birthday = formatSeerrDate(person?.birthday, tag);
  const parts = [
    birthday && `${t("seerr.born")} ${birthday}`,
    person?.placeOfBirth,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" | ") : undefined;
};
