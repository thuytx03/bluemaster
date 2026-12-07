import logoMarkUrl from "url:assets/logo-mark.svg"
import logoUrl from "url:assets/logo.svg"

import { cn } from "./cn"

interface LogoProps {
  /** Rendered width and height in px */
  size?: number
  /** `full`: the blue tile. `mark`: only the white B and crown, for a brand-coloured surface (round buttons) */
  variant?: "full" | "mark"
  className?: string
}

/** The Bluemaster logo. Every place that shows the brand mark goes through here. */
export default function Logo({
  size = 32,
  variant = "full",
  className
}: LogoProps) {
  return (
    <img
      src={variant === "mark" ? logoMarkUrl : logoUrl}
      alt="Bluemaster"
      width={size}
      height={size}
      draggable={false}
      className={cn("bm-shrink-0 bm-select-none", className)}
    />
  )
}
