// The `setlists` area, both languages. See `messages/voting.ts` for why areas are
// separate modules.
import type { Locale } from "../locale.js";
import { setlists as cs } from "./cs/setlists.js";
import { setlists as en } from "./en/setlists.js";

export const setlistsByLocale: Record<Locale, typeof en> = { en, cs };

export function setlistsMessages(locale: Locale): typeof en {
  return setlistsByLocale[locale];
}
