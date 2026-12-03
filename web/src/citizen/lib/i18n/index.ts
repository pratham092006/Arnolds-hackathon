// Citizen PWA i18n. One file per language so translators (and teammates)
// never edit the same file. en.ts defines the keys; the others must match.
//   t("key", { n: 3 })  → UI strings with {placeholders}
//   tx("English text")  → fixed content (categories, tips, warning signs);
//                         falls back to the English text if not translated.
// Server-generated text (timeline notes, SMS, checker reasons) stays as sent.

import { en, enContent, type Content, type Dict, type TKey } from "./en";
import { hi, hiContent } from "./hi";
import { mr, mrContent } from "./mr";
import { ta, taContent } from "./ta";
import { bn, bnContent } from "./bn";
import { te, teContent } from "./te";
import { gu, guContent } from "./gu";

export type { TKey, Dict, Content };
export type Lang = "en" | "hi" | "mr" | "ta" | "bn" | "te" | "gu";

export const LANGS: { code: Lang; label: string; speech: string; locale: string }[] = [
  { code: "en", label: "English", speech: "en-IN", locale: "en-IN" },
  { code: "hi", label: "हिन्दी", speech: "hi-IN", locale: "hi-IN" },
  { code: "mr", label: "मराठी", speech: "mr-IN", locale: "mr-IN" },
  { code: "ta", label: "தமிழ்", speech: "ta-IN", locale: "ta-IN" },
  { code: "bn", label: "বাংলা", speech: "bn-IN", locale: "bn-IN" },
  { code: "te", label: "తెలుగు", speech: "te-IN", locale: "te-IN" },
  { code: "gu", label: "ગુજરાતી", speech: "gu-IN", locale: "gu-IN" },
];

export const SPEECH_LANGS = LANGS.map((l) => ({ code: l.speech, label: l.label }));

export const DICT: Record<Lang, Dict> = { en, hi, mr, ta, bn, te, gu };
export const CONTENT: Record<Lang, Content> = {
  en: enContent, hi: hiContent, mr: mrContent, ta: taContent, bn: bnContent, te: teContent, gu: guContent,
};

export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
