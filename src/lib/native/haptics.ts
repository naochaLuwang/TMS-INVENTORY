import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

const IMPACT_MAP = {
  light: ImpactStyle.Light,
  medium: ImpactStyle.Medium,
  heavy: ImpactStyle.Heavy,
} as const;

const VIBRATE_MS = {
  light: 10,
  medium: 18,
  heavy: 28,
} as const;

const NOTIFICATION_MAP = {
  success: NotificationType.Success,
  warning: NotificationType.Warning,
  error: NotificationType.Error,
} as const;

export function hapticImpact(
  style: "light" | "medium" | "heavy" = "light",
): void {
  try {
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({ style: IMPACT_MAP[style] });
      return;
    }
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(VIBRATE_MS[style]);
    }
  } catch {
    // Ignore when haptics are unavailable.
  }
}

export function hapticNotification(
  type: "success" | "warning" | "error",
): void {
  try {
    if (Capacitor.isNativePlatform()) {
      void Haptics.notification({ type: NOTIFICATION_MAP[type] });
      return;
    }
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(type === "error" ? [25, 40, 25] : [14, 30, 14]);
    }
  } catch {
    // Ignore when haptics are unavailable.
  }
}
