import { registerPlugin } from "@capacitor/core";
import { getPlatform } from "@/lib/native";
import { dayBounds, type DayKey } from "@/lib/dayKey";

interface AppleHealthPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  requestAuthorization(): Promise<{ completed: boolean }>;
  getActiveEnergy(options: { startMs: number; endMs: number }): Promise<{ kilocalories: number }>;
}

/** Native bridge lives in plugins/capacitor-apple-health (iOS only, read-only). */
const AppleHealth = registerPlugin<AppleHealthPlugin>("AppleHealth");

const CONNECTED_KEY = "ratioai.appleHealth.connected";

/** Apple Health only exists in the iOS app. */
export function supportsAppleHealth(): boolean {
  return getPlatform() === "ios";
}

/**
 * HealthKit never says whether read access was granted, so this records that
 * the user went through the prompt; a user who declined reads back zero.
 */
export function isAppleHealthConnected(): boolean {
  if (!supportsAppleHealth()) return false;
  try {
    return localStorage.getItem(CONNECTED_KEY) === "1";
  } catch {
    return false;
  }
}

export async function connectAppleHealth(): Promise<boolean> {
  if (!supportsAppleHealth()) return false;
  try {
    const { available } = await AppleHealth.isAvailable();
    if (!available) return false;
    await AppleHealth.requestAuthorization();
    localStorage.setItem(CONNECTED_KEY, "1");
    return true;
  } catch (e) {
    console.warn("Apple Health connection failed", e);
    return false;
  }
}

/** Active calories burned on `day` (iPhone, Apple Watch and fitness apps), or null if unavailable. */
export async function getActiveCaloriesForDay(day: DayKey): Promise<number | null> {
  if (!isAppleHealthConnected()) return null;
  const { start, end } = dayBounds(day);
  try {
    const { kilocalories } = await AppleHealth.getActiveEnergy({
      startMs: start.getTime(),
      endMs: end.getTime(),
    });
    return Math.round(kilocalories);
  } catch (e) {
    console.warn("Apple Health read failed", e);
    return null;
  }
}
