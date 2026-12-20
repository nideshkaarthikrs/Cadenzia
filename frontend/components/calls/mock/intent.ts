// Keyword intent / language detection for the mock simulator (English + Tamil + Hindi, native script and romanised).

import type { Language } from "../types";

export type Intent =
  | "already_paid"
  | "instalment"
  | "more_time"
  | "discount"
  | "refund"
  | "complaint"
  | "wrong_number"
  | "stop_calling"
  | "accept";

export interface Analysis {
  intent: Intent | null;
  language: Language | null;
  /** Amount in paise, if the text mentions one. */
  amountPaise: number | null;
  reference: string | null;
}

type Keyword = string | RegExp;

/** Order matters: first match wins. already_paid / accept are last because they are the broadest. */
const RULES: ReadonlyArray<readonly [Intent, readonly Keyword[]]> = [
  [
    "stop_calling",
    [
      /\b(do not|don'?t|dont|stop)\s+(call|calling|phone)/,
      "unsubscribe",
      "அழைக்க வேண்டாம்",
      "அழைக்காதீர்கள்",
      "फोन मत",
      "फ़ोन मत",
      /\bcall\s+mat\b/,
      /\bphone\s+mat\b/,
      "कॉल मत",
    ],
  ],
  [
    "wrong_number",
    ["wrong number", "தவறான எண்", "தப்பான நம்பர்", "गलत नंबर", "गलत नम्बर", /\bgalat\s+nam?b[ae]r\b/, "wrong person"],
  ],
  ["complaint", [/\bcomplain/, "grievance", "புகார்", /\bpugar\b/, "शिकायत", /\bshikayat\b/]],
  ["refund", [/\brefund/, "திரும்ப", "திருப்பி", "रिफंड", "रिफ़ंड", "पैसे वापस", /\bwapas\b/, "वापस"]],
  [
    "discount",
    [/\bdiscount/, /\bconcession\b/, /\bwaive/, "கழிவு", /\bkazhivu\b/, /\bkuraiv?u?\b/, "छूट", /\bchhoot\b/, /\bchhut\b/],
  ],
  [
    "instalment",
    [
      /\binstal?lments?\b/,
      /\bemi\b/,
      /\bin parts\b/,
      "தவணை",
      /\bthavanai\b/,
      /\bthavanaiyil\b/,
      "किस्त",
      "किश्त",
      /\bkist\b/,
      /\bkisht\b/,
    ],
  ],
  [
    "more_time",
    [
      /\bmore time\b/,
      /\bextension\b/,
      /\bpay later\b/,
      /\bnext week\b/,
      /\btime venum\b/,
      /\bavakasam\b/,
      "கால அவகாசம்",
      "நேரம் வேண்டும்",
      "அவகாசம்",
      "समय",
      "वक़्त",
      "वक्त",
      "बाद में",
      /\bbaad mein\b/,
      /\bthoda time\b/,
    ],
  ],
  [
    "already_paid",
    [
      /\balready paid\b/,
      /\bi paid\b/,
      /\bhave paid\b/,
      /\bpaid\b/,
      /\bkattiten\b/,
      /\bkattitten\b/,
      /\bkatti vitten\b/,
      /\bpay panniten\b/,
      /\bpay kar diya\b/,
      "கட்டிட்டேன்",
      "கட்டிவிட்டேன்",
      "கட்டி விட்டேன்",
      "செலுத்திவிட்டேன்",
      "செலுத்திட்டேன்",
      "भुगतान कर",
      "भुगतान हो",
      "पैसे दे दिए",
      "दे दिया",
      "भर दिया",
      "भुगतान",
    ],
  ],
  [
    "accept",
    [
      /\byes\b/,
      /\bok(ay)?\b/,
      /\bsure\b/,
      /\bagree/,
      /\bgo ahead\b/,
      /\bfine\b/,
      /\bsounds good\b/,
      "ஆம்",
      "சரி",
      /\baama\b/,
      /\bseri\b/,
      "हाँ",
      "हां",
      "ठीक",
      /\btheek\b/,
      /\bhaan\b/,
    ],
  ],
];

function matches(text: string, kw: Keyword): boolean {
  return typeof kw === "string" ? text.includes(kw) : kw.test(text);
}

export function detectIntent(text: string): Intent | null {
  const t = text.toLowerCase();
  for (const [intent, kws] of RULES) {
    if (kws.some((k) => matches(t, k))) return intent;
  }
  return null;
}

export function detectLanguage(text: string): Language | null {
  let ta = 0;
  let hi = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0x0b80 && c <= 0x0bff) ta++;
    else if (c >= 0x0900 && c <= 0x097f) hi++;
  }
  if (ta === 0 && hi === 0) return null;
  return ta >= hi ? "ta" : "hi";
}

/** First amount mentioned, in paise. Handles ₹/rs/rupees prefixes or suffixes, "8,000", "8000", "8k". */
export function extractAmountPaise(text: string): number | null {
  const t = text.replace(/,/g, "");
  const prefixed = /(?:₹|\brs\.?|\binr\b|\brupees?\b)\s*(\d+(?:\.\d+)?)\s*(k\b)?/i.exec(t);
  const suffixed = /(\d+(?:\.\d+)?)\s*(k\b)?\s*(?:rupees?|rs\b|ரூபாய்|रुपये|रुपए|रुपया)/i.exec(t);
  const kOnly = /\b(\d+(?:\.\d+)?)\s*k\b/i.exec(t);
  const m = prefixed ?? suffixed ?? kOnly;
  if (m) {
    const n = Number(m[1]) * (m[2] || /k$/i.test(m[0].trim()) ? 1000 : 1);
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  return null;
}

/** UPI-like reference: UPI + digits, or a 12-digit UTR, or a short-alpha-prefixed long number. */
export function extractReference(text: string): string | null {
  const m = /\b(UPI\d{6,}|[A-Z]{3,5}\d{8,}|\d{12})\b/i.exec(text);
  return m ? (m[1] as string).toUpperCase() : null;
}

export function analyse(text: string): Analysis {
  return {
    intent: detectIntent(text),
    language: detectLanguage(text),
    amountPaise: extractAmountPaise(text),
    reference: extractReference(text),
  };
}
