import type { Metadata } from "next";
import { Panel } from "@/components/ui/panel";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Sign in — TMS Inventory",
};

export default function SignInPage() {
  return (
    <main className="bg-surface-muted flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center gap-2.5">
          <span className="bg-primary text-primary-foreground grid size-8 shrink-0 place-items-center rounded-md text-[10px] font-semibold tracking-wide">
            TMS
          </span>
          <div>
            <p className="text-[13px] font-semibold tracking-tight">
              TMS Inventory
            </p>
            <p className="text-muted-foreground text-[11px]">
              THE MAKEUP STORE
            </p>
          </div>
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
