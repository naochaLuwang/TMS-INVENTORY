import type { Metadata } from "next";
import { Panel } from "@/components/ui/panel";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { BrandLockup } from "@/components/shared/brand";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Sign in — The Makeup Store Operations",
};

export default function SignInPage() {
  return (
    <main className="bg-surface-muted relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-5">
          <BrandLockup />
        </div>

        <Panel>
          <div className="px-5 py-5">
            <h1 className="text-[20px] font-semibold tracking-tight">
              Sign in
            </h1>
            <p className="text-muted-foreground mt-1 mb-5 text-[12.5px]">
              Staff accounts are created by an administrator.
            </p>
            <SignInForm />
          </div>
        </Panel>

        <p className="text-muted-foreground mt-4 text-center text-[11px]">
          Stock changes are posted by signed-in staff and recorded against them.
        </p>
      </div>
    </main>
  );
}
