"use client";

import { cn } from "@/lib/utils";

interface ClerxLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  showText?: boolean;
}

export function ClerxLogo({ className, size = "md", showText = true }: ClerxLogoProps) {
  const sizes = {
    sm: { img: "h-8 w-auto", text: "text-xl" },
    md: { img: "h-10 w-auto", text: "text-2xl" },
    lg: { img: "h-14 w-auto", text: "text-3xl" },
  };

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <picture className="shrink-0">
        <source srcSet="/logo.webp" type="image/webp" />
        <img
          src="/logo.png"
          alt="ClerX Pro"
          className={cn("object-contain", sizes[size].img)}
        />
      </picture>
      {showText && (
        <span
          className={cn(
            "font-bold tracking-tight bg-gradient-to-r from-primary via-purple-400 to-primary bg-clip-text text-transparent",
            sizes[size].text
          )}
        >
          ClerX Pro
        </span>
      )}
    </div>
  );
}

export const DexxterLogo = ClerxLogo;
