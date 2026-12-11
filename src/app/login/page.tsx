import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Masuk Tim",
  description: "Login akun tim bersama Photo by Swayanaka.",
};

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-5 py-12 text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,90,106,0.10),transparent_50%),radial-gradient(circle_at_bottom_right,rgba(176,196,222,0.32),transparent_50%)]"
      />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-border-accent bg-surface p-8 shadow-[0_20px_60px_rgba(44,62,80,0.09)] sm:p-10">
        <div className="flex flex-col items-center text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3.5 py-1 text-xs font-semibold tracking-[0.16em] text-primary uppercase">
            Single Shared Workspace
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground">
            Photo by <span className="text-primary">Swayanaka</span>
          </h1>
          <p className="mt-2 text-sm text-body">
            Masuk menggunakan akun tim bersama untuk mengelola frame atau
            mengoperasikan mode booth.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="mt-8 flex justify-center py-6">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-secondary border-t-primary" />
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
