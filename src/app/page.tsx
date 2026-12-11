import Link from "next/link";

export default function HomePage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-6 py-16 text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,90,106,0.10),transparent_52%),radial-gradient(circle_at_bottom_right,rgba(176,196,222,0.28),transparent_50%)]"
      />

      <div className="relative z-10 flex w-full max-w-xl flex-col items-center rounded-3xl border border-border-accent bg-surface px-8 py-12 text-center shadow-[0_20px_60px_rgba(44,62,80,0.08)] sm:px-12 sm:py-14">
        <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-xs font-semibold tracking-[0.18em] text-primary uppercase">
          Studio Photobooth
        </span>

        <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
          Photo by <span className="text-primary">Swayanaka</span>
        </h1>

        <p className="mt-4 max-w-md text-base leading-relaxed text-body sm:text-lg">
          Abadikan momen terbaik Anda dengan pengalaman photobooth layar penuh
          yang bersih, hangat, dan instan.
        </p>

        <div className="mt-9 flex w-full flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/booth"
            className="inline-flex h-13 w-full items-center justify-center gap-2.5 rounded-full bg-accent px-8 text-base font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:w-auto"
          >
            Buka Mode Booth
            <span aria-hidden="true">→</span>
          </Link>

          <Link
            href="/admin"
            className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-full border-2 border-primary bg-surface px-7 text-base font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground sm:w-auto"
          >
            Panel Admin
          </Link>
        </div>

        <p className="mt-8 text-xs font-medium tracking-wide text-muted-foreground">
          Photo by Swayanaka · Photobooth 4R Instan
        </p>
      </div>
    </main>
  );
}
