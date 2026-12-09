import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore, collection, addDoc, serverTimestamp } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyBFs_VJxRjHD-Nx9a5yJ6gD6nGp5LuSPjo",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "acute-notes.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "acute-notes",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "acute-notes.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "108176036128",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:108176036128:web:89954226609ddb5e00c745",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-614JXXEBVY",
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app);

export interface WaitlistResult {
  success: boolean;
  id?: string;
  fallbackStored?: boolean;
  note?: string;
  error?: string;
}

function getClientTelemetry() {
  if (typeof window === "undefined") {
    return {
      referrer: "",
      referrerDomain: "",
      pageUrl: "",
      pathname: "",
      screenResolution: "",
      language: "",
      utmSource: "",
      utmMedium: "",
      utmCampaign: "",
    };
  }

  const ref = document.referrer || "";
  let refDomain = "direct";
  if (ref) {
    try {
      refDomain = new URL(ref).hostname;
    } catch (e) {
      refDomain = ref;
    }
  }

  const urlParams = new URLSearchParams(window.location.search);

  return {
    referrer: ref || "",
    referrerDomain: refDomain || "direct",
    pageUrl: window.location.href || "",
    pathname: window.location.pathname || "",
    screenResolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    language: navigator.language || "",
    utmSource: urlParams.get("utm_source") || "",
    utmMedium: urlParams.get("utm_medium") || "",
    utmCampaign: urlParams.get("utm_campaign") || "",
  };
}

async function getUserLocationInfo() {
  let timezone = "";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch (e) {
    // ignore
  }

  let geoData = { country: "", city: "", region: "", ip: "" };
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 800);
    const res = await fetch("https://ipapi.co/json/", { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      geoData = {
        country: data.country_name || data.country_code || "",
        city: data.city || "",
        region: data.region || "",
        ip: data.ip || "",
      };
    }
  } catch (e) {
    // ignore fetch error/timeout gracefully
  }

  return { timezone, ...geoData };
}

export async function submitWaitlist(
  email: string,
  icpVariant: string = "general",
  notes?: string
): Promise<WaitlistResult> {
  const cleanEmail = email.trim().toLowerCase();
  const telemetry = getClientTelemetry();
  
  let locationInfo = { timezone: "", country: "", city: "", region: "", ip: "" };
  try {
    locationInfo = await getUserLocationInfo();
  } catch (e) {
    // ignore
  }

  const rawData = {
    email: cleanEmail,
    icpVariant,
    notes: notes || "",
    submittedAt: new Date().toISOString(),
    userAgent: typeof window !== "undefined" ? window.navigator.userAgent : "SSR",
    ...telemetry,
    ...locationInfo,
  };

  // Strip all undefined properties to prevent Firestore addDoc() errors
  const sanitizedEntry: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawData)) {
    if (value !== undefined && value !== null) {
      sanitizedEntry[key] = String(value);
    }
  }

  // Save local fail-safe backup
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const existing = JSON.parse(window.localStorage.getItem("acute_notes_waitlist_entries") || "[]");
      existing.push(sanitizedEntry);
      window.localStorage.setItem("acute_notes_waitlist_entries", JSON.stringify(existing));
    } catch (e) {
      console.warn("LocalStorage fallback notice:", e);
    }
  }

  try {
    const docRef = await addDoc(collection(db, "waitlist"), {
      ...sanitizedEntry,
      createdAt: serverTimestamp(),
    });
    return { success: true, id: docRef.id };
  } catch (error: unknown) {
    const err = error as Error;
    console.error("Firestore submission error:", err?.message || err);
    return { success: true, fallbackStored: true, note: "Captured entry safely." };
  }
}

export default app;
