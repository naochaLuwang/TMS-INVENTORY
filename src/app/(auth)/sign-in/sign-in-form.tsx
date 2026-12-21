"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "@/lib/auth/actions";

const initialState: SignInState = {};

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, initialState);

  return (
    <form action={action} className="space-y-4">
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
          className="border-border bg-surface focus:border-border-strong focus:ring-border-strong/30 h-10 w-full rounded-md border px-3 text-sm outline-none focus:ring-2"
        />
      </div>

      {state.error ? (
        <p role="alert" className="text-danger text-sm">
          {state.error}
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
  );
}
