export const APP_NAME = "Cadenzia";
export const USE_MOCK_API = process.env.NEXT_PUBLIC_USE_MOCK_API === "true";
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1"
).replace(/\/$/, "");
export const DEMO_KEY_STORAGE = "cadenzia-demo-key";
