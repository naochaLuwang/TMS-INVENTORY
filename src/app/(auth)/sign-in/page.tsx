import type { Metadata } from "next";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Sign in — The Makeup Store Operations",
};

export default function SignInPage() {
  return (
    <main className="bg-background relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="The Makeup Store — Operations Management System"
            className="h-20 w-auto object-contain dark:invert"
          />
        </div>

        <section className="bg-surface border-border shadow-card rounded-xl border p-6 sm:p-7">
          <div className="mb-5 space-y-1">
            <h1 className="text-[19px] font-semibold tracking-tight">
              Staff sign in
            </h1>
            <p className="text-muted-foreground text-[12.5px]">
              Enter your username and password to access POS and inventory.
            </p>
          </div>

          <SignInForm />
        </section>

        <p className="text-muted-foreground text-center text-[11px] leading-relaxed">
          THE MAKEUP STORE · All stock &amp; POS actions are audit-logged to
          your account.
        </p>
      </div>
    </main>
  );
}
