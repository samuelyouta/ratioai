import { registerPlugin } from "@capacitor/core";
import { isNative } from "@/lib/native";

interface MealCameraPlugin {
  start(options: { facing: "environment" | "user" }): Promise<void>;
  stop(): Promise<void>;
  capture(): Promise<{ base64: string }>;
  flip(): Promise<{ facing: "environment" | "user" }>;
}

const MealCamera = registerPlugin<MealCameraPlugin>("MealCamera");

export const NATIVE_CAMERA_CLASS = "native-camera";

/** True on the iOS app, where the live preview is a native camera behind the page. */
export function usesNativeMealCamera(): boolean {
  return isNative();
}

export async function startMealCamera(facing: "environment" | "user"): Promise<void> {
  await MealCamera.start({ facing });
  document.documentElement.classList.add(NATIVE_CAMERA_CLASS);
}

export async function stopMealCamera(): Promise<void> {
  document.documentElement.classList.remove(NATIVE_CAMERA_CLASS);
  try {
    await MealCamera.stop();
  } catch {
    /* already stopped */
  }
}

export async function captureMealPhoto(): Promise<string> {
  const { base64 } = await MealCamera.capture();
  return `data:image/jpeg;base64,${base64}`;
}

export async function flipMealCamera(): Promise<"environment" | "user"> {
  const { facing } = await MealCamera.flip();
  return facing;
}
