/** Connects a translation runtime's locale lookup to Svelte reactions. */
export function connectReactiveLocale<Locale extends string>(
  initial: Locale,
  registerGetter: (read: () => Locale) => void,
): (locale: Locale) => void {
  let active = $state(initial);
  registerGetter(() => active);
  return (locale) => { active = locale; };
}
