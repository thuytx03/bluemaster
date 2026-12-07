import { ImagePlus, X } from "lucide-react"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { ImageThumbGrid } from "src/modules/automation/components/shared/ImageThumbGrid"
import type { CkImage } from "src/modules/automation/types/comment-hunter.types"
import { readImageFiles } from "src/modules/automation/utils/comment-hunter.util"
import { Button, IconButton } from "src/modules/shared/ui"

/** Image picker of the source Step 2: each post gets one random image from the list. */
export function ImageAttachments({
  images,
  setImages,
  disabled
}: {
  images: CkImage[]
  setImages: (updater: (prev: CkImage[]) => CkImage[]) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleAddImages = (files: FileList | null) => {
    if (!files?.length) return
    const all = Array.from(files)
    const picked = all.filter((f) => f.type.startsWith("image/"))
    if (fileInputRef.current) fileInputRef.current.value = ""
    if (picked.length < all.length)
      toast.error(t("comment_hunter_toast_not_image"))
    if (!picked.length) return
    // unreadable files are skipped by the reader; say so when some were
    void readImageFiles(picked).then((loaded) => {
      if (loaded.length < picked.length)
        toast.error(t("comment_hunter_toast_image_read_failed"))
      if (loaded.length) setImages((prev) => [...prev, ...loaded])
    })
  }

  return (
    <div className="bm-flex bm-flex-col bm-gap-1.5">
      <p className="bm-text-[12px] bm-font-medium bm-text-fg-muted">
        {t("comment_hunter_label_attach_image")}
      </p>
      <div className="bm-flex bm-flex-wrap bm-items-center bm-gap-2">
        <Button
          variant="outline"
          size="sm"
          icon={<ImagePlus size={14} />}
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}>
          {t("comment_hunter_button_choose_image")}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="bm-hidden"
          onChange={(e) => handleAddImages(e.target.files)}
        />
        {images.length > 0 && (
          <>
            <span className="bm-min-w-0 bm-max-w-[200px] bm-truncate bm-text-[12px] bm-text-fg-muted">
              {images.length === 1
                ? images[0].name
                : t("comment_hunter_image_count_random", {
                    count: images.length
                  })}
            </span>
            <IconButton
              size="xs"
              label={t("comment_hunter_button_clear_images")}
              onClick={() => setImages(() => [])}
              disabled={disabled}>
              <X size={13} />
            </IconButton>
          </>
        )}
      </div>
      <p className="bm-text-[11.5px] bm-text-fg-subtle">
        {t("comment_hunter_hint_image_prefix")}{" "}
        <strong>{t("comment_hunter_hint_image_multiple")}</strong>
        {t("comment_hunter_hint_image_middle")}
        <strong>{t("comment_hunter_hint_image_random_label")}</strong>
        {t("comment_hunter_hint_image_suffix")}
      </p>
      <ImageThumbGrid
        className="bm-mt-1"
        images={images.map((img) => ({ src: img.dataUrl, name: img.name }))}
        onRemove={(idx) => setImages((prev) => prev.filter((_, j) => j !== idx))}
        removeLabel={t("comment_hunter_button_remove_image")}
        disabled={disabled}
      />
    </div>
  )
}
