import type { ComponentProps } from "react"

import { cn, StatTile } from "src/modules/shared/ui"

type StatItem = Omit<ComponentProps<typeof StatTile>, "size">

const COLS: Record<number, string> = {
  1: "bm-grid-cols-1",
  2: "bm-grid-cols-2",
  3: "bm-grid-cols-3",
  4: "bm-grid-cols-4"
}

/** Row of small stat tiles shown on top of every run view. */
export function RunStats({
  items,
  className
}: {
  items: StatItem[]
  className?: string
}) {
  return (
    <div
      className={cn(
        "bm-grid bm-gap-2",
        COLS[items.length] ?? "bm-grid-cols-3",
        className
      )}>
      {items.map((item, i) => (
        <StatTile key={i} size="sm" {...item} />
      ))}
    </div>
  )
}
