"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Masukkan email dan kata sandi akun tim Swayanaka.");
      return;
    }

    setIsSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMessage(
          error.message === "Invalid login credentials"
            ? "Email atau kata sandi salah. Silakan periksa kembali."
            : error.message,
        );
        setIsSubmitting(false);
        return;
      }

      const safeDestination =
        nextPath &&
        (nextPath.startsWith("/admin") || nextPath.startsWith("/booth"))
          ? nextPath
          : "/admin";

      router.replace(safeDestination);
      router.refresh();
    } catch {
      setErrorMessage("Gagal terhubung ke server autentikasi. Coba lagi.");
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-4">
      <div>
        <label
          htmlFor="login-email"
          className="block text-sm font-semibold text-foreground"
        >
          Email Akun Tim
        </label>
        <input
          id="login-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tim@swayanaka.org"
          className="mt-1.5 h-12 w-full rounded-xl border border-border-accent bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      <div>
        <label
          htmlFor="login-password"
          className="block text-sm font-semibold text-foreground"
        >
          Kata Sandi
        </label>
        <input
          id="login-password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="mt-1.5 h-12 w-full rounded-xl border border-border-accent bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive"
        >
          {errorMessage}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-2 inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-55"
      >
        {isSubmitting ? "Memproses Masuk..." : "Masuk ke Workspace"}
      </button>

      <p className="pt-2 text-center text-xs leading-relaxed text-muted-foreground">
        Akses terbatas khusus tim operasional{" "}
        <span className="font-semibold text-primary">Photo by Swayanaka</span>.
        Hubungi koordinator jika lupa kredensial akun bersama.
      </p>
    </form>
  );
}
