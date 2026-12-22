"use client";

import { useEffect, useState, useTransition } from "react";
import { Fingerprint } from "lucide-react";
import { signIn, type SignInState } from "@/lib/auth/actions";
import {
  clearBiometricCredentials,
  enrollBiometricCredentials,
  getBiometricStatus,
  signInWithBiometrics,
} from "@/lib/auth/native-biometric";

const initialState: SignInState = {};

export function SignInForm() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [enrolledUser, setEnrolledUser] = useState<string | null>(null);
  const [saveBiometric, setSaveBiometric] = useState(true);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    void getBiometricStatus().then((status) => {
      if (cancelled) return;
      setBiometricAvailable(status.available);
      setEnrolledUser(status.enrolledUser);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("identifier", identifier);
      formData.set("password", password);

      let enrolledNow = false;
      if (
        biometricAvailable &&
        saveBiometric &&
        identifier.trim() &&
        password
      ) {
        enrolledNow = await enrollBiometricCredentials(
          identifier.trim(),
          password,
        );
      }

      const res = await signIn(initialState, formData);
      if (res?.error) {
        if (enrolledNow) {
          await clearBiometricCredentials();
        }
        setError(res.error);
      }
    });
  }

  function handleBiometricSignIn() {
    setError(undefined);
    startTransition(async () => {
      try {
        const creds = await signInWithBiometrics();
        if (!creds) {
          setError("No saved fingerprint credentials found.");
          return;
        }
        const formData = new FormData();
        formData.set("identifier", creds.username);
        formData.set("password", creds.password);
        const res = await signIn(initialState, formData);
        if (res?.error) {
          await clearBiometricCredentials();
          setEnrolledUser(null);
          setError(
            `${res.error} Saved fingerprint was cleared — sign in with password.`,
          );
        }
      } catch {
        setError("Fingerprint verification cancelled or failed.");
      }
    });
  }

  async function handleForgetBiometric() {
    await clearBiometricCredentials();
    setEnrolledUser(null);
  }

  return (
    <div className="space-y-4">
      {biometricAvailable && enrolledUser ? (
        <div className="border-border bg-surface-muted/50 space-y-2 rounded-lg border p-3">
          <button
            type="button"
            disabled={pending}
            onClick={handleBiometricSignIn}
            className="bg-primary text-primary-foreground flex h-10 w-full items-center justify-center gap-2 rounded-md text-sm font-medium disabled:opacity-60"
          >
            <Fingerprint className="size-4" aria-hidden />
            {pending
              ? "Verifying…"
              : `Sign in with Fingerprint (${enrolledUser})`}
          </button>
          <button
            type="button"
            onClick={() => void handleForgetBiometric()}
            className="text-muted-foreground hover:text-foreground block w-full text-center text-[11.5px] underline-offset-2 hover:underline"
          >
            Remove saved fingerprint
          </button>
        </div>
      ) : null}

      <form onSubmit={handlePasswordSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="identifier" className="text-[13px] font-medium">
            Username
          </label>
          <input
            id="identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={160}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            className="border-border bg-surface focus:border-border-strong focus:ring-border-strong/30 h-10 w-full rounded-md border px-3 text-sm outline-none focus:ring-2"
          />
          <p className="text-muted-foreground text-[11px]">
            Existing accounts can still sign in with their email.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="text-[13px] font-medium">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="border-border bg-surface focus:border-border-strong focus:ring-border-strong/30 h-10 w-full rounded-md border px-3 text-sm outline-none focus:ring-2"
          />
        </div>

        {biometricAvailable ? (
          <label className="flex items-center gap-2 text-[12.5px]">
            <input
              type="checkbox"
              checked={saveBiometric}
              onChange={(e) => setSaveBiometric(e.target.checked)}
              className="size-4 rounded"
            />
            <span>Enable Fingerprint Sign-In on this device</span>
          </label>
        ) : null}

        {error ? (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className="bg-primary text-primary-foreground h-10 w-full rounded-md text-sm font-medium disabled:opacity-60"
        >
          {pending ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}
