"use client";

import { useRouter } from "next/navigation";

/** "← Back": goes to the previous page in this site, or to `fallback` when opened directly (e.g. from a QR code). */
export function BackButton({ fallback = "/", label = "Back", className = "" }: { fallback?: string; label?: string; className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label={label}
      className={`btn btn-ghost !px-3 !py-1.5 text-sm ${className}`}
      onClick={() => {
        const sameSite = document.referrer && new URL(document.referrer).origin === window.location.origin;
        if (sameSite && window.history.length > 1) router.back();
        else router.push(fallback);
      }}
    >
      ← {label}
    </button>
  );
}
