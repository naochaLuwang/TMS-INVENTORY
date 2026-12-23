"use client";

import { useEffect, useState, useTransition } from "react";
import { Eye, EyeOff, Fingerprint, Lock, User } from "lucide-react";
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
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [enrolledUser, setEnrolledUser] = useState<string | null>(null);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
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
      let creds: { username: string; password: string } | null = null;
      try {
        creds = await signInWithBiometrics();
      } catch {
        setError("Fingerprint verification cancelled or failed.");
        return;
      }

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
    });
  }

  async function handleForgetBiometric() {
    await clearBiometricCredentials();
    setEnrolledUser(null);
    setShowPasswordForm(true);
  }

  const showBiometricHero =
    biometricAvailable && Boolean(enrolledUser) && !showPasswordForm;

  return (
    <div className="space-y-5">
      {showBiometricHero ? (
        <div className="flex flex-col items-center space-y-4 py-2 text-center">
          <div className="bg-surface-muted border-border inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium">
            <User className="text-muted-foreground size-3.5" aria-hidden />
            <span>{enrolledUser}</span>
          </div>

          <button
            type="button"
            disabled={pending}
            onClick={handleBiometricSignIn}
            aria-label={`Sign in with fingerprint as ${enrolledUser}`}
            className="border-accent/40 bg-accent-soft/50 text-accent hover:bg-accent-soft ring-accent/10 flex size-20 items-center justify-center rounded-full border-2 ring-8 transition-transform active:scale-95 disabled:opacity-60"
          >
            <Fingerprint
              className={`size-9 ${pending ? "animate-pulse" : ""}`}
              aria-hidden
            />
          </button>

          <div className="space-y-1">
            <p className="text-[14px] font-semibold">
              {pending
                ? "Verifying fingerprint…"
                : "Tap to sign in with fingerprint"}
            </p>
            <p className="text-muted-foreground text-[12px]">
              Use your device sensor for quick counter access.
            </p>
          </div>

          {error ? (
            <p
              role="alert"
              className="border-danger/30 bg-danger/10 text-danger w-full rounded-lg border px-3 py-2 text-[12.5px]"
            >
              {error}
            </p>
          ) : null}

          <div className="border-border flex w-full items-center justify-between border-t pt-3.5 text-[12px]">
            <button
              type="button"
              onClick={() => {
                setError(undefined);
                setShowPasswordForm(true);
              }}
              className="text-foreground font-medium underline-offset-2 hover:underline"
            >
              Use password instead
            </button>
            <button
              type="button"
              onClick={() => void handleForgetBiometric()}
              className="text-muted-foreground hover:text-danger underline-offset-2 hover:underline"
            >
              Remove fingerprint
            </button>
          </div>
        </div>
      ) : (
        <>
          {biometricAvailable && enrolledUser ? (
            <button
              type="button"
              onClick={() => {
                setError(undefined);
                setShowPasswordForm(false);
              }}
              className="border-border bg-surface-muted/50 hover:bg-surface-muted flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-[12.5px] font-medium transition-colors"
            >
              <Fingerprint className="text-accent size-4" aria-hidden />
              Back to fingerprint sign-in ({enrolledUser})
            </button>
          ) : null}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="identifier"
                className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase"
              >
                Username or email
              </label>
              <div className="relative">
                <User
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden
                />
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
                  placeholder="e.g. wangkhei.pos"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="border-border bg-background focus:border-border-strong focus:ring-border-strong/30 h-10 w-full rounded-lg border pr-3 pl-9 text-sm outline-none focus:ring-2"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="password"
                className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="border-border bg-background focus:border-border-strong focus:ring-border-strong/30 h-10 w-full rounded-lg border pr-10 pl-9 text-sm outline-none focus:ring-2"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden />
                  ) : (
                    <Eye className="size-4" aria-hidden />
                  )}
                </button>
              </div>
            </div>

            {biometricAvailable ? (
              <label className="border-border bg-surface-muted/40 flex items-center gap-2.5 rounded-lg border px-3 py-2 text-[12.5px]">
                <input
                  type="checkbox"
                  checked={saveBiometric}
                  onChange={(e) => setSaveBiometric(e.target.checked)}
                  className="border-border accent-accent size-4 rounded"
                />
                <Fingerprint
                  className="text-accent size-4 shrink-0"
                  aria-hidden
                />
                <span>Enable fingerprint sign-in on this device</span>
              </label>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="border-danger/30 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-[12.5px]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={pending}
              className="bg-primary text-primary-foreground h-10 w-full rounded-lg text-sm font-semibold transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {pending ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
