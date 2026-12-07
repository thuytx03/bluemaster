import { X } from "lucide-react"
import type { ReactNode } from "react"

/** Row of image thumbnails, each with a small remove button (post, comment and bot-content pickers). */
export function ImageThumbGrid({
  images,
  onRemove,
  removeLabel,
  disabled,
  className = "bm-mt-2",
  children
}: {
  images: { src: string; name?: string }[]
  onRemove: (index: number) => void
  removeLabel: string
  disabled?: boolean
  className?: string
  /** Shown after the thumbnails (e.g. an "add" tile or a count) */
  children?: ReactNode
}) {
  if (!images.length) return null
  return (
    <div className={`bm-flex bm-flex-wrap bm-items-center bm-gap-2 ${className}`}>
      {images.map((img, i) => (
        <div key={`${i}-${img.src.length}`} className="bm-relative">
          <img
            src={img.src}
            alt={img.name ?? ""}
            className="bm-h-14 bm-w-14 bm-rounded-lg bm-border bm-border-line bm-object-cover"
          />
          <button
            type="button"
            aria-label={removeLabel}
            disabled={disabled}
            onClick={() => onRemove(i)}
            className="bm-absolute -bm-right-1 -bm-top-1 bm-flex bm-h-5 bm-w-5 bm-items-center bm-justify-center bm-rounded-full bm-bg-danger bm-text-white bm-shadow disabled:bm-opacity-50">
            <X size={11} />
          </button>
        </div>
      ))}
      {children}
    </div>
  )
}
