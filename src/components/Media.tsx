"use client";

/* eslint-disable @next/next/no-img-element -- arbitrary GIF links from submitters */
export function Media({ url, className = "" }: { url: string | null | undefined; className?: string }) {
  if (!url) return null;
  return (
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      className={`mx-auto max-h-64 rounded-2xl object-contain shadow-xl ${className}`}
      onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
    />
  );
}
