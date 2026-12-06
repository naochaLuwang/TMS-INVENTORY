import type { Metadata } from "next";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Sign in — TMS Inventory",
};

export default function SignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          TMS Inventory
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-muted-foreground mt-1 mb-6 text-sm">
          Staff accounts are created by an administrator.
        </p>
        <SignInForm />
      </div>
    </main>
  );
}
