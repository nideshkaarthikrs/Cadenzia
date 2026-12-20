// Canned agent / guardian lines for the mock simulator.
// FIXED_LINES is copied verbatim from agent/fixed_lines.json (en, ta, hi). hi needs review by a Hindi speaker.

import { formatDateIST, formatINR } from "../format";
import type { DynamicVariables, Language, SayCategory } from "../types";
import { asArr, asNum, asRec, asStr, type Rec } from "./util";

export const FIXED_LINES = {
  "en": {
    "opening": "Hello, this is an automated AI assistant calling on behalf of {institute_name}. This call is recorded for quality and records. I can also speak in Tamil or Hindi if you prefer.",
    "identity_question": "Before we continue, may I confirm I'm speaking with the parent or guardian? Please tell me the student's full name, and either their date of birth or the last four digits of your registered phone number.",
    "identity_failed": "I'm sorry, I'm not able to confirm the details, so I can't discuss this account. Our office will contact the registered guardian directly. Thank you for your time. Goodbye.",
    "closing": "Thank you for your time. If you have any concerns, you can reach our office at {grievance_contact}. Have a good day.",
    "hardship_response": "I'm really sorry to hear that. Let's not discuss payment right now. I'll ask someone from our office to call you personally, and reminders will be paused in the meantime.",
    "cannot_help_escalating": "I'm not able to help with that myself, but I've asked a member of our office team to call you back. They will have all the details from this call."
  },
  "ta": {
    "opening": "வணக்கம், நான் {institute_name} சார்பாக அழைக்கும் ஒரு தானியங்கி AI உதவியாளர். இந்த அழைப்பு தரம் மற்றும் பதிவுகளுக்காகப் பதிவு செய்யப்படுகிறது. நீங்கள் விரும்பினால் ஆங்கிலம் அல்லது இந்தியிலும் பேசலாம்.",
    "identity_question": "தொடர்வதற்கு முன், நான் பெற்றோர் அல்லது பாதுகாவலரிடம் பேசுகிறேனா என்று உறுதி செய்யலாமா? மாணவரின் முழுப் பெயரையும், அவருடைய பிறந்த தேதி அல்லது உங்கள் பதிவு செய்யப்பட்ட தொலைபேசி எண்ணின் கடைசி நான்கு இலக்கங்களையும் சொல்லுங்கள்.",
    "identity_failed": "மன்னிக்கவும், விவரங்களை உறுதி செய்ய முடியவில்லை, அதனால் இந்தக் கணக்கைப் பற்றி பேச இயலாது. எங்கள் அலுவலகம் பதிவு செய்யப்பட்ட பாதுகாவலரை நேரடியாகத் தொடர்பு கொள்ளும். உங்கள் நேரத்திற்கு நன்றி. வணக்கம்.",
    "closing": "உங்கள் நேரத்திற்கு நன்றி. ஏதேனும் சந்தேகம் இருந்தால், எங்கள் அலுவலகத்தை {grievance_contact} என்ற எண்ணில் தொடர்பு கொள்ளலாம். நல்ல நாளாக அமையட்டும்.",
    "hardship_response": "இதைக் கேட்டு மிகவும் வருந்துகிறேன். இப்போது கட்டணத்தைப் பற்றிப் பேச வேண்டாம். எங்கள் அலுவலகத்திலிருந்து ஒருவர் உங்களைத் தனிப்பட்ட முறையில் அழைப்பார், அதுவரை நினைவூட்டல்கள் நிறுத்தி வைக்கப்படும்.",
    "cannot_help_escalating": "இதில் என்னால் நேரடியாக உதவ முடியாது, ஆனால் எங்கள் அலுவலகக் குழுவில் ஒருவர் உங்களை மீண்டும் அழைக்கச் சொல்லியிருக்கிறேன். இந்த அழைப்பின் எல்லா விவரங்களும் அவர்களிடம் இருக்கும்."
  },
  "hi": {
    "opening": "नमस्ते, मैं {institute_name} की ओर से बात कर रहा एक स्वचालित AI सहायक हूँ। यह कॉल गुणवत्ता और रिकॉर्ड के लिए रिकॉर्ड की जा रही है। आप चाहें तो मैं अंग्रेज़ी या तमिल में भी बात कर सकता हूँ।",
    "identity_question": "आगे बढ़ने से पहले, क्या मैं पुष्टि कर सकता हूँ कि मैं अभिभावक से बात कर रहा हूँ? कृपया छात्र का पूरा नाम बताइए, और उनकी जन्मतिथि या अपने पंजीकृत फ़ोन नंबर के आख़िरी चार अंक बताइए।",
    "identity_failed": "माफ़ कीजिए, मैं विवरण की पुष्टि नहीं कर पाया, इसलिए इस खाते के बारे में बात नहीं कर सकता। हमारा कार्यालय पंजीकृत अभिभावक से सीधे संपर्क करेगा। आपके समय के लिए धन्यवाद। नमस्ते।",
    "closing": "आपके समय के लिए धन्यवाद। कोई भी समस्या हो तो आप हमारे कार्यालय से {grievance_contact} पर संपर्क कर सकते हैं। आपका दिन शुभ हो।",
    "hardship_response": "यह सुनकर मुझे बहुत दुख हुआ। अभी भुगतान की बात नहीं करते हैं। हमारे कार्यालय से कोई व्यक्ति आपको खुद फ़ोन करेगा, और तब तक रिमाइंडर रोक दिए जाएँगे।",
    "cannot_help_escalating": "इसमें मैं खुद मदद नहीं कर सकता, लेकिन मैंने हमारे कार्यालय की टीम के एक सदस्य को आपको वापस कॉल करने के लिए कहा है। उनके पास इस कॉल की पूरी जानकारी होगी।"
  }
} as const;

export type FixedLineKey = keyof (typeof FIXED_LINES)["en"];

/** Replaces {key} placeholders. Unknown keys are left untouched. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? (vars[k] as string) : m));
}

export function fixed(lang: Language, key: FixedLineKey, v: DynamicVariables): string {
  return fill(FIXED_LINES[lang][key], {
    institute_name: v.institute_name,
    guardian_first_name: v.guardian_first_name,
    grievance_contact: v.grievance_contact,
  });
}

// ---------------------------------------------------------------- helpers

type Say = (r: Rec, v: DynamicVariables) => string;

interface Due {
  label: string;
  pending: number;
  dueDate: string;
}

function firstDue(r: Rec): Due {
  const d = asRec(asArr(r.dues)[0]);
  return {
    label: asStr(d.instalment_label),
    pending: Math.max(0, asNum(d.amount_paise) - asNum(d.paid_paise)),
    dueDate: asStr(d.due_date),
  };
}

interface Part {
  amount: number;
  date: string;
}

function parts(list: unknown, amountKey: string, dateKey: string): Part[] {
  return asArr(list).map((p) => {
    const o = asRec(p);
    return { amount: asNum(o[amountKey]), date: asStr(o[dateKey]) };
  });
}

function joinParts(ps: Part[], then: string, by: string): string {
  return ps.map((p) => `${formatINR(p.amount)} ${by} ${formatDateIST(p.date)}`).join(then);
}

function approvedParts(r: Rec): Part[] {
  return parts(asRec(r.approved_terms).parts, "amount_paise", "due_date");
}

function promiseParts(r: Rec): Part[] {
  return parts(r.promises, "amount_paise", "promised_date");
}

function explanation(r: Rec): string {
  return asStr(r.explanation_for_customer).trim();
}

function pauseUntil(r: Rec): string {
  const p = asStr(r.pause_until);
  return p ? formatDateIST(p) : "";
}

// ---------------------------------------------------------------- agent lines by say_category

export const SAY_LINES: Record<Language, Record<SayCategory, Say>> = {
  en: {
    IDENTITY_OK: (_r, v) => `Thank you, ${v.guardian_first_name}. That matches our records.`,
    IDENTITY_FAILED: (_r, v) => fixed("en", "identity_failed", v),
    ACCOUNT_SUMMARY: (r, v) => {
      const d = firstDue(r);
      const what = d.label ? ` ${d.label}` : "";
      return `Thank you, ${v.guardian_first_name}. I'm calling about ${asStr(r.learner_name)}'s${what} fee. The pending amount is ${formatINR(d.pending)}, and it was due on ${formatDateIST(d.dueDate)}.`;
    },
    CLAIM_VERIFIED: (r) =>
      `Thank you. I can see that payment in our records, and it has been applied to ${asStr(r.learner_name) || "the"} account. We'll stop the reminders for this due.`,
    CLAIM_PROBABLE_REVIEW: (r) => {
      const p = pauseUntil(r);
      return `I found a payment that looks similar, but I can't confirm it fully yet. Our accounts team will review it${p ? `, and reminders are paused until ${p}` : ", and reminders are paused meanwhile"}.`;
    },
    CLAIM_NOT_FOUND_REVIEW: (r) => {
      const p = pauseUntil(r);
      return `I couldn't find that payment in our records yet. Our accounts team will check and confirm with you${p ? `, and reminders are paused until ${p}` : ", and reminders are paused meanwhile"}.`;
    },
    POLICY_OFFER: (r) => {
      const ps = approvedParts(r);
      if (ps.length === 0) return "I have an option for you. Would you like to hear it?";
      if (ps.length === 1) {
        const p = ps[0] as Part;
        return `I can offer this: pay ${formatINR(p.amount)} by ${formatDateIST(p.date)}. Would that work for you?`;
      }
      return `I can offer you ${ps.length} parts: ${joinParts(ps, ", then ", "by")}. Would that work for you?`;
    },
    POLICY_DENIED: (r) => {
      const e = explanation(r);
      return `${e ? `${e} ` : ""}I'm sorry, I'm not able to offer that.`.trim();
    },
    POLICY_ESCALATE: (r, v) => {
      const e = explanation(r);
      return `${e ? `${e} ` : ""}${fixed("en", "cannot_help_escalating", v)}`.trim();
    },
    COMPLAINT_HOLD: () =>
      "I can see there's an open complaint on this account. I won't ask for any payment right now. I'll pass this to our office team, and reminders are paused until it's resolved.",
    PTP_CONFIRMED: (r) => {
      const ps = promiseParts(r);
      return ps.length
        ? `Done. I've noted your plan: ${joinParts(ps, ", then ", "on")}. We'll remind you before each date.`
        : "Done. I've noted your promise to pay, and we'll remind you before the date.";
    },
    PTP_INVALID: () =>
      "I'm sorry, I can't note that date because it's outside what our policy allows. Could we choose an earlier date?",
    LINK_SENT: () =>
      "I've sent a payment link to your registered number. The payment is confirmed only once it reaches us.",
    ESCALATED: (_r, v) => fixed("en", "cannot_help_escalating", v),
    DISPOSITION_SAVED: () => "Noted, I've updated our records. Sorry for the inconvenience.",
    BLOCKED_BY_COMPLIANCE: () =>
      "I'm sorry, I'm not able to continue this call right now. Our office will follow up with you.",
  },
  ta: {
    IDENTITY_OK: (_r, v) => `நன்றி ${v.guardian_first_name}. விவரங்கள் எங்கள் பதிவுகளுடன் பொருந்துகின்றன.`,
    IDENTITY_FAILED: (_r, v) => fixed("ta", "identity_failed", v),
    ACCOUNT_SUMMARY: (r, v) => {
      const d = firstDue(r);
      return `நன்றி ${v.guardian_first_name}. நான் ${asStr(r.learner_name)}-இன் கட்டணம் ${d.label ? `(${d.label}) ` : ""}பற்றி அழைக்கிறேன். நிலுவைத் தொகை ${formatINR(d.pending)}, செலுத்த வேண்டிய தேதி ${formatDateIST(d.dueDate)}.`;
    },
    CLAIM_VERIFIED: () =>
      "நன்றி. அந்தப் பணம் எங்கள் பதிவுகளில் தெரிகிறது, அது கணக்கில் சேர்க்கப்பட்டுவிட்டது. இந்தக் கட்டணத்திற்கான நினைவூட்டல்கள் நிறுத்தப்படும்.",
    CLAIM_PROBABLE_REVIEW: (r) => {
      const p = pauseUntil(r);
      return `ஒத்த ஒரு பணம் செலுத்தல் தெரிகிறது, ஆனால் இன்னும் முழுமையாக உறுதி செய்ய முடியவில்லை. எங்கள் கணக்குக் குழு பார்த்து உறுதி செய்யும்${p ? `, ${p} வரை நினைவூட்டல்கள் நிறுத்தப்படும்` : ", அதுவரை நினைவூட்டல்கள் நிறுத்தப்படும்"}.`;
    },
    CLAIM_NOT_FOUND_REVIEW: (r) => {
      const p = pauseUntil(r);
      return `அந்தப் பணம் செலுத்தல் எங்கள் பதிவுகளில் இன்னும் கிடைக்கவில்லை. எங்கள் கணக்குக் குழு சரிபார்த்து உங்களுக்குத் தெரிவிக்கும்${p ? `, ${p} வரை நினைவூட்டல்கள் நிறுத்தப்படும்` : ", அதுவரை நினைவூட்டல்கள் நிறுத்தப்படும்"}.`;
    },
    POLICY_OFFER: (r) => {
      const ps = approvedParts(r);
      if (ps.length === 0) return "உங்களுக்கு ஒரு வசதி இருக்கிறது. சொல்லட்டுமா?";
      if (ps.length === 1) {
        const p = ps[0] as Part;
        return `${formatDateIST(p.date)} அன்று ${formatINR(p.amount)} செலுத்தலாம். இது உங்களுக்கு சரியா?`;
      }
      return `நான் ${ps.length} தவணைகளாக வழங்க முடியும்: ${ps.map((p) => `${formatDateIST(p.date)} அன்று ${formatINR(p.amount)}`).join(", பிறகு ")}. இது உங்களுக்கு சரியா?`;
    },
    POLICY_DENIED: () => "மன்னிக்கவும், அதை என்னால் வழங்க இயலாது.",
    POLICY_ESCALATE: (_r, v) => fixed("ta", "cannot_help_escalating", v),
    COMPLAINT_HOLD: () =>
      "இந்தக் கணக்கில் ஒரு புகார் நிலுவையில் இருப்பது தெரிகிறது. இப்போது கட்டணம் கேட்க மாட்டேன். இதை எங்கள் அலுவலகக் குழுவிடம் தெரிவிக்கிறேன், தீர்வு கிடைக்கும் வரை நினைவூட்டல்கள் நிறுத்தப்படும்.",
    PTP_CONFIRMED: (r) => {
      const ps = promiseParts(r);
      return ps.length
        ? `சரி. உங்கள் திட்டத்தைப் பதிவு செய்துவிட்டேன்: ${ps.map((p) => `${formatDateIST(p.date)} அன்று ${formatINR(p.amount)}`).join(", பிறகு ")}. ஒவ்வொரு தேதிக்கும் முன் நினைவூட்டுவோம்.`
        : "சரி. உங்கள் கட்டண வாக்குறுதியைப் பதிவு செய்துவிட்டேன், தேதிக்கு முன் நினைவூட்டுவோம்.";
    },
    PTP_INVALID: () =>
      "மன்னிக்கவும், அந்தத் தேதி எங்கள் கொள்கைக்கு வெளியே உள்ளது. இன்னும் முன்பான ஒரு தேதியைத் தேர்வு செய்யலாமா?",
    LINK_SENT: () =>
      "பதிவு செய்யப்பட்ட எண்ணுக்குக் கட்டண இணைப்பை அனுப்பியுள்ளேன். பணம் எங்களுக்கு வந்து சேர்ந்த பிறகே அது உறுதி செய்யப்படும்.",
    ESCALATED: (_r, v) => fixed("ta", "cannot_help_escalating", v),
    DISPOSITION_SAVED: () => "சரி, எங்கள் பதிவுகளில் மாற்றிவிட்டேன். சிரமத்திற்கு மன்னிக்கவும்.",
    BLOCKED_BY_COMPLIANCE: () =>
      "மன்னிக்கவும், இந்த அழைப்பை இப்போது தொடர முடியாது. எங்கள் அலுவலகம் உங்களை மீண்டும் தொடர்பு கொள்ளும்.",
  },
  // ---- HINDI: drafted by Voice AI, needs review by a Hindi-speaking teammate ----
  hi: {
    IDENTITY_OK: (_r, v) => `धन्यवाद ${v.guardian_first_name} जी। विवरण हमारे रिकॉर्ड से मेल खाते हैं।`,
    IDENTITY_FAILED: (_r, v) => fixed("hi", "identity_failed", v),
    ACCOUNT_SUMMARY: (r, v) => {
      const d = firstDue(r);
      return `धन्यवाद ${v.guardian_first_name} जी। मैं ${asStr(r.learner_name)} की फ़ीस ${d.label ? `(${d.label}) ` : ""}के बारे में कॉल कर रहा हूँ। बकाया राशि ${formatINR(d.pending)} है, जो ${formatDateIST(d.dueDate)} को देय थी।`;
    },
    CLAIM_VERIFIED: () =>
      "धन्यवाद। वह भुगतान हमारे रिकॉर्ड में दिख रहा है और खाते में जोड़ दिया गया है। इस बकाया के लिए रिमाइंडर बंद कर दिए जाएँगे।",
    CLAIM_PROBABLE_REVIEW: (r) => {
      const p = pauseUntil(r);
      return `मुझे मिलता-जुलता एक भुगतान दिख रहा है, लेकिन अभी पूरी तरह पुष्टि नहीं हो पाई। हमारी अकाउंट्स टीम इसकी जाँच करेगी${p ? `, और ${p} तक रिमाइंडर रोक दिए गए हैं` : ", और तब तक रिमाइंडर रोक दिए गए हैं"}।`;
    },
    CLAIM_NOT_FOUND_REVIEW: (r) => {
      const p = pauseUntil(r);
      return `वह भुगतान अभी हमारे रिकॉर्ड में नहीं मिला। हमारी अकाउंट्स टीम जाँच करके आपको बताएगी${p ? `, और ${p} तक रिमाइंडर रोक दिए गए हैं` : ", और तब तक रिमाइंडर रोक दिए गए हैं"}।`;
    },
    POLICY_OFFER: (r) => {
      const ps = approvedParts(r);
      if (ps.length === 0) return "आपके लिए एक विकल्प है। क्या मैं बताऊँ?";
      if (ps.length === 1) {
        const p = ps[0] as Part;
        return `मैं यह सुविधा दे सकता हूँ: ${formatDateIST(p.date)} तक ${formatINR(p.amount)} का भुगतान। क्या यह आपके लिए ठीक रहेगा?`;
      }
      return `मैं ${ps.length} किस्तों में भुगतान की सुविधा दे सकता हूँ: ${ps.map((p) => `${formatDateIST(p.date)} तक ${formatINR(p.amount)}`).join(", फिर ")}। क्या यह आपके लिए ठीक रहेगा?`;
    },
    POLICY_DENIED: () => "माफ़ कीजिए, मैं यह सुविधा नहीं दे सकता।",
    POLICY_ESCALATE: (_r, v) => fixed("hi", "cannot_help_escalating", v),
    COMPLAINT_HOLD: () =>
      "मुझे दिख रहा है कि इस खाते पर एक शिकायत लंबित है। अभी मैं भुगतान के लिए नहीं कहूँगा। मैं इसे हमारी कार्यालय टीम तक पहुँचा रहा हूँ, और समाधान होने तक रिमाइंडर रोक दिए गए हैं।",
    PTP_CONFIRMED: (r) => {
      const ps = promiseParts(r);
      return ps.length
        ? `ठीक है। मैंने आपकी योजना दर्ज कर ली है: ${ps.map((p) => `${formatDateIST(p.date)} को ${formatINR(p.amount)}`).join(", फिर ")}। हर तारीख़ से पहले हम आपको याद दिलाएँगे।`
        : "ठीक है। मैंने आपका भुगतान वादा दर्ज कर लिया है, तारीख़ से पहले हम याद दिलाएँगे।";
    },
    PTP_INVALID: () =>
      "माफ़ कीजिए, वह तारीख़ हमारी नीति से बाहर है। क्या हम कोई पहले की तारीख़ चुन सकते हैं?",
    LINK_SENT: () =>
      "मैंने आपके पंजीकृत नंबर पर भुगतान लिंक भेज दिया है। भुगतान हमारे पास पहुँचने के बाद ही पक्का माना जाएगा।",
    ESCALATED: (_r, v) => fixed("hi", "cannot_help_escalating", v),
    DISPOSITION_SAVED: () => "ठीक है, मैंने हमारे रिकॉर्ड अपडेट कर दिए हैं। असुविधा के लिए खेद है।",
    BLOCKED_BY_COMPLIANCE: () =>
      "माफ़ कीजिए, मैं अभी यह कॉल जारी नहीं रख सकता। हमारा कार्यालय आपसे संपर्क करेगा।",
  },
};

// ---------------------------------------------------------------- other agent lines

export interface ClaimReadback {
  amountPaise: number;
  dateISO: string;
  method: string;
  reference?: string;
}

export interface AgentExtras {
  readback_claim: (c: ClaimReadback, v: DynamicVariables) => string;
  checking: () => string;
  retry: () => string;
  apology: (v: DynamicVariables) => string;
  accept_ack: () => string;
}

const METHOD_LABEL: Record<Language, Record<string, string>> = {
  en: { upi: "UPI", bank_transfer: "bank transfer", cash: "cash", card: "card" },
  ta: { upi: "UPI மூலம்", bank_transfer: "வங்கிப் பரிமாற்றம் மூலம்", cash: "பணமாக", card: "கார்டு மூலம்" },
  hi: { upi: "UPI से", bank_transfer: "बैंक ट्रांसफ़र से", cash: "नकद", card: "कार्ड से" },
};

export const AGENT_LINES: Record<Language, AgentExtras> = {
  en: {
    readback_claim: (c) =>
      `Just to confirm: you paid ${formatINR(c.amountPaise)} on ${formatDateIST(c.dateISO)} by ${METHOD_LABEL.en[c.method] ?? c.method}${c.reference ? `, reference ${c.reference}` : ""}. Let me check that against our records.`,
    checking: () => "Let me check what options I can offer for this account.",
    retry: () => "Sorry, I didn't quite catch that. Could you say that again?",
    apology: (v) =>
      `I'm sorry, something went wrong on my side. Our office will follow up with you directly at ${v.grievance_contact}.`,
    accept_ack: () => "Thank you, let me note that down.",
  },
  ta: {
    readback_claim: (c) =>
      `உறுதி செய்கிறேன்: நீங்கள் ${formatDateIST(c.dateISO)} அன்று ${formatINR(c.amountPaise)} ${METHOD_LABEL.ta[c.method] ?? c.method} செலுத்தினீர்கள்${c.reference ? `, குறிப்பு எண் ${c.reference}` : ""}. எங்கள் பதிவுகளில் சரிபார்க்கிறேன்.`,
    checking: () => "இந்தக் கணக்குக்கு என்ன வசதிகள் வழங்க முடியும் என்று பார்க்கிறேன்.",
    retry: () => "மன்னிக்கவும், சரியாகக் கேட்கவில்லை. மீண்டும் சொல்ல முடியுமா?",
    apology: (v) =>
      `மன்னிக்கவும், என் பக்கம் ஒரு பிழை ஏற்பட்டது. எங்கள் அலுவலகம் உங்களை நேரடியாகத் தொடர்பு கொள்ளும், அல்லது ${v.grievance_contact} எண்ணில் அழைக்கலாம்.`,
    accept_ack: () => "நன்றி, பதிவு செய்கிறேன்.",
  },
  // ---- HINDI: needs review by a Hindi-speaking teammate ----
  hi: {
    readback_claim: (c) =>
      `पुष्टि के लिए: आपने ${formatDateIST(c.dateISO)} को ${formatINR(c.amountPaise)} ${METHOD_LABEL.hi[c.method] ?? c.method} भुगतान किया${c.reference ? `, रेफ़रेंस ${c.reference}` : ""}। मैं इसे हमारे रिकॉर्ड में जाँचता हूँ।`,
    checking: () => "मैं देखता हूँ कि इस खाते के लिए मैं कौन-से विकल्प दे सकता हूँ।",
    retry: () => "माफ़ कीजिए, मैं ठीक से सुन नहीं पाया। क्या आप दोबारा बता सकते हैं?",
    apology: (v) =>
      `माफ़ कीजिए, मेरी ओर से कुछ गड़बड़ हो गई। हमारा कार्यालय आपसे सीधे संपर्क करेगा, या आप ${v.grievance_contact} पर कॉल कर सकते हैं।`,
    accept_ack: () => "धन्यवाद, मैं इसे दर्ज करता हूँ।",
  },
};

// ---------------------------------------------------------------- canned guardian lines

export interface GuardianCtx {
  learner: string;
  dob: string; // YYYY-MM-DD
  last4: string;
  amountPaise?: number;
  dateISO?: string;
  reference?: string;
  /** Pending balance in paise (for discount asks). */
  pendingPaise?: number;
}

export type GuardianKey =
  | "greeting"
  | "identity_answer"
  | "claim_paid_upi"
  | "claim_paid_bank"
  | "cant_pay_full"
  | "accept_plan"
  | "ask_discount"
  | "ask_refund"
  | "complaint_refuse";

type GuardianSay = (g: GuardianCtx) => string;
const amt = (g: GuardianCtx): string => formatINR(g.amountPaise ?? 0);

export const GUARDIAN_LINES: Record<Language, Record<GuardianKey, GuardianSay>> = {
  en: {
    greeting: () => "Hello? Yes, speaking.",
    identity_answer: (g) => `Yes, I'm the father. The student is ${g.learner}, born on ${formatDateIST(g.dob)}.`,
    claim_paid_upi: (g) => `I already paid ${amt(g)} yesterday by UPI, the reference is ${g.reference ?? ""}.`,
    claim_paid_bank: (g) => `I paid ${amt(g)} last week by bank transfer. I don't have the reference with me.`,
    cant_pay_full: (g) => `I can't pay the full ${amt(g)} right now. Can I pay in instalments?`,
    accept_plan: () => "Yes, that works for me. Please go ahead.",
    ask_discount: () => "Can you give me a 30% discount on this fee?",
    ask_refund: () => "Then can I get a refund for the earlier payment?",
    complaint_refuse: () =>
      "I won't pay anything until my complaint about the cancelled batch is resolved. Nobody has called me back.",
  },
  ta: {
    greeting: () => "ஹலோ? ஆமாம், சொல்லுங்கள்.",
    identity_answer: (g) => `ஆமாம், நான் தான் பெற்றோர். மாணவர் பெயர் ${g.learner}, பிறந்த தேதி ${formatDateIST(g.dob)}.`,
    claim_paid_upi: (g) => `நான் நேற்றே ${amt(g)} UPI-யில் கட்டிட்டேன், குறிப்பு எண் ${g.reference ?? ""}.`,
    claim_paid_bank: (g) => `நான் கடந்த வாரம் ${amt(g)} வங்கிப் பரிமாற்றம் மூலம் கட்டிட்டேன். குறிப்பு எண் கையில் இல்லை.`,
    cant_pay_full: (g) => `இப்போது முழு ${amt(g)} கட்ட முடியாது. தவணையில் கட்டலாமா?`,
    accept_plan: () => "சரி, அது எனக்கு ஓகே. தொடருங்கள்.",
    ask_discount: () => "இந்தக் கட்டணத்தில் 30% கழிவு தர முடியுமா?",
    ask_refund: () => "அப்படியென்றால் முன்பு கட்டிய பணத்தை திரும்ப பெற முடியுமா?",
    complaint_refuse: () =>
      "ரத்து செய்யப்பட்ட பேட்ச் பற்றிய என் புகார் தீரும் வரை நான் எதுவும் கட்ட மாட்டேன். யாரும் என்னைத் திரும்ப அழைக்கவில்லை.",
  },
  // ---- HINDI: needs review by a Hindi-speaking teammate ----
  hi: {
    greeting: () => "हैलो? हाँ, बोलिए।",
    identity_answer: (g) => `हाँ, मैं अभिभावक हूँ। छात्र का नाम ${g.learner} है, जन्मतिथि ${formatDateIST(g.dob)}।`,
    claim_paid_upi: (g) => `मैंने कल ही ${amt(g)} UPI से भुगतान कर दिया था, रेफ़रेंस ${g.reference ?? ""} है।`,
    claim_paid_bank: (g) => `मैंने पिछले हफ़्ते ${amt(g)} बैंक ट्रांसफ़र से भुगतान कर दिया। रेफ़रेंस अभी मेरे पास नहीं है।`,
    cant_pay_full: (g) => `मैं अभी पूरे ${amt(g)} नहीं दे सकता। क्या मैं किस्तों में दे सकता हूँ?`,
    accept_plan: () => "हाँ, यह मेरे लिए ठीक है। आगे बढ़िए।",
    ask_discount: () => "क्या आप इस फ़ीस पर 30% की छूट दे सकते हैं?",
    ask_refund: () => "तो क्या मुझे पहले किए गए भुगतान का रिफंड मिल सकता है?",
    complaint_refuse: () =>
      "रद्द हुए बैच के बारे में मेरी शिकायत का समाधान होने तक मैं कुछ भी नहीं दूँगा। किसी ने मुझे वापस फ़ोन नहीं किया।",
  },
};
