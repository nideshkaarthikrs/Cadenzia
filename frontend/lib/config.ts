export const APP_NAME = "Cadenzia";
export const VOICE_CONSOLE_ENABLED =
  process.env.NEXT_PUBLIC_VOICE_CONSOLE_ENABLED !== "false";
export const VOICE_CONSOLE_PATH = VOICE_CONSOLE_ENABLED
  ? "/voice-console"
  : "/voice-preview";
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? ""
).trim().replace(/\/+$/, "");
export const DEMO_ORG_ID = (process.env.NEXT_PUBLIC_DEMO_ORG_ID ?? "").trim();
export const DEMO_USER_ID = (process.env.NEXT_PUBLIC_DEMO_USER_ID ?? "").trim();
export const DEMO_KEY_STORAGE = "cadenzia-demo-key";

function isConfigured() {
  if (!API_BASE_URL || !DEMO_ORG_ID || !DEMO_USER_ID) return false;
  try {
    const url = new URL(API_BASE_URL);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export const API_CONFIGURATION_ERROR = isConfigured()
  ? null
  : "The workspace connection is awaiting configuration. Contact your administrator.";
