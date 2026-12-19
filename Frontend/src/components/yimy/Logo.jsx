import React from "react";
import { cn } from "@/lib/utils";

export default function Logo({ compact = false, className }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-primary text-primary-foreground shadow-sm"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
          <path
            d="M5.2 6.8A2.8 2.8 0 0 1 8 4h8a2.8 2.8 0 0 1 2.8 2.8v5.4A2.8 2.8 0 0 1 16 15H10l-3.6 3v-3H8a2.8 2.8 0 0 1-2.8-2.8V6.8Z"
            fill="currentColor"
            opacity="0.92"
          />
          <circle cx="9.2" cy="9.4" r="1.1" fill="hsl(var(--primary))" />
          <circle cx="12" cy="9.4" r="1.1" fill="hsl(var(--primary))" />
          <circle cx="14.8" cy="9.4" r="1.1" fill="hsl(var(--primary))" />
        </svg>
      </span>
      {!compact && (
        <span className="font-display text-[17px] font-semibold tracking-tight text-foreground">
          YimyChat
        </span>
      )}
    </span>
  );
}