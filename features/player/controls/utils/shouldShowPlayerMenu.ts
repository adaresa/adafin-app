// Every non-TV device, transcoded downloads included (they ship text subs).
// TV has its own selectors.
export function shouldShowPlayerMenu(options: { isTV: boolean }): boolean {
  return !options.isTV;
}
