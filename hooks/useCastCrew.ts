import type {
  BaseItemPerson,
  PersonKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

interface Options {
  /** Pass a constant (`constants/CastCrew.ts`): a new array gives a new answer. */
  kinds?: readonly PersonKind[];
  /** A person with no role gets their credit's name instead, translated. */
  labelRoles?: boolean;
  /** Counted after the merge. */
  limit?: number;
}

export type CastCrewPerson = BaseItemPerson & { Id: string };

/** The role when there is one, else the credit kind: crew usually has no role. */
const creditText = (
  person: BaseItemPerson,
  kindLabel: ((kind: string) => string) | undefined,
): string | undefined => {
  const role = person.Role?.trim();
  if (role) return role;
  if (!kindLabel || !person.Type || person.Type === "Unknown") return undefined;
  return kindLabel(person.Type).trim() || undefined;
};

/**
 * One entry per person, in first-appearance order; `Role` lists every credit
 * once, or is null. New objects: the input is the query's cached data.
 */
const mergePeopleById = (
  people: BaseItemPerson[] | null | undefined,
  kindLabel: ((kind: string) => string) | undefined,
): CastCrewPerson[] => {
  const merged = new Map<string, { person: BaseItemPerson; roles: string[] }>();

  for (const person of people ?? []) {
    if (!person.Id) continue;

    let entry = merged.get(person.Id);
    if (!entry) {
      entry = { person, roles: [] };
      merged.set(person.Id, entry);
    } else if (!entry.person.Name?.trim() && person.Name?.trim()) {
      // A later credit can carry the name the first one lacked.
      entry.person = { ...entry.person, Name: person.Name };
    }

    const text = creditText(person, kindLabel);
    if (text && !entry.roles.includes(text)) entry.roles.push(text);
  }

  return [...merged].map(([id, { person, roles }]) => ({
    ...person,
    Id: id,
    Role: roles.length > 0 ? roles.join(", ") : null,
  }));
};

/**
 * The people of an item, one entry per person: the server lists a person once
 * per credit, so `Id` would not be a safe list key. People without an `Id`
 * are dropped: they cannot be opened.
 */
export const useCastCrew = (
  people: BaseItemPerson[] | null | undefined,
  { kinds, labelRoles = false, limit }: Options = {},
): CastCrewPerson[] => {
  const { t } = useTranslation();

  return useMemo(
    () =>
      mergePeopleById(
        kinds
          ? people?.filter((p) => !!p.Type && kinds.includes(p.Type))
          : people,
        // A kind newer than the catalogue shows the server's own word.
        labelRoles
          ? (k) => t(`item_card.person_kind.${k}`, { defaultValue: k })
          : undefined,
      ).slice(0, limit),
    [people, kinds, labelRoles, limit, t],
  );
};

/** In the order the lines are drawn. */
const CREDIT_KINDS = [
  "Director",
  "Writer",
  "Creator",
  "Author",
  "Narrator",
] as const satisfies readonly PersonKind[];

type CreditKind = (typeof CREDIT_KINDS)[number];

interface CreditPerson {
  /** Missing for a bare name: shown, but not linked. */
  id?: string;
  name: string;
}

interface CreditLine {
  kind: CreditKind;
  people: CreditPerson[];
}

/**
 * Labelled credits lines (directors, writers, ...), one per kind that has
 * people. Deduped by id or name within a kind, apart from useCastCrew, so
 * unlinked credits are kept.
 */
export const useCreditLines = (
  people: BaseItemPerson[] | null | undefined,
): CreditLine[] =>
  useMemo(() => {
    const lines: CreditLine[] = [];

    for (const kind of CREDIT_KINDS) {
      // Story and screenplay arrive as two writer credits.
      const seen = new Set<string>();
      const credited: CreditPerson[] = [];

      for (const person of people ?? []) {
        if (person.Type !== kind) continue;
        const name = person.Name?.trim();
        if (!name) continue;
        // Keyed on "", every such person would collapse into the first.
        const id = person.Id || undefined;
        const key = id ?? name;
        if (seen.has(key)) continue;
        seen.add(key);
        credited.push({ id, name });
      }

      if (credited.length > 0) lines.push({ kind, people: credited });
    }

    return lines;
  }, [people]);
