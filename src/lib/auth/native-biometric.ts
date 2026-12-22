"use client";

import { Capacitor } from "@capacitor/core";
import { NativeBiometric } from "@capgo/capacitor-native-biometric";

const BIOMETRIC_SERVER = "ops.themakeupstorewangkhei.com";
const ENROLLED_KEY = "tms:biometric:enrolled";
const ENROLLED_USER_KEY = "tms:biometric:user";

export async function getBiometricStatus(): Promise<{
  available: boolean;
  enrolledUser: string | null;
}> {
  if (!Capacitor.isNativePlatform()) {
    return { available: false, enrolledUser: null };
  }
  try {
    const res = await NativeBiometric.isAvailable();
    if (!res.isAvailable) {
      return { available: false, enrolledUser: null };
    }
    const enrolled =
      window.localStorage.getItem(ENROLLED_KEY) === "1"
        ? window.localStorage.getItem(ENROLLED_USER_KEY) || "saved account"
        : null;
    return { available: true, enrolledUser: enrolled };
  } catch {
    return { available: false, enrolledUser: null };
  }
}

export async function enrollBiometricCredentials(
  username: string,
  password: string,
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await NativeBiometric.verifyIdentity({
      reason: "Confirm fingerprint to enable quick sign-in",
      title: "Enable Fingerprint Sign-In",
      subtitle: username,
    });
    await NativeBiometric.setCredentials({
      server: BIOMETRIC_SERVER,
      username,
      password,
    });
    window.localStorage.setItem(ENROLLED_KEY, "1");
    window.localStorage.setItem(ENROLLED_USER_KEY, username);
    return true;
  } catch {
    return false;
  }
}

export async function signInWithBiometrics(): Promise<{
  username: string;
  password: string;
} | null> {
  if (!Capacitor.isNativePlatform()) return null;
  await NativeBiometric.verifyIdentity({
    reason: "Sign in to TMS Inventory",
    title: "Fingerprint Sign-In",
    subtitle: "THE MAKEUP STORE",
  });
  const creds = await NativeBiometric.getCredentials({
    server: BIOMETRIC_SERVER,
  });
  if (!creds?.username || !creds?.password) return null;
  return { username: creds.username, password: creds.password };
}

export async function clearBiometricCredentials(): Promise<void> {
  try {
    window.localStorage.removeItem(ENROLLED_KEY);
    window.localStorage.removeItem(ENROLLED_USER_KEY);
    if (Capacitor.isNativePlatform()) {
      await NativeBiometric.deleteCredentials({ server: BIOMETRIC_SERVER });
    }
  } catch {
    // Ignore cleanup errors.
  }
}
