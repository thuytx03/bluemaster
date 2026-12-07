import type {
  AttachKind,
  PostSlot
} from "src/modules/automation/types/post-campaign.types"

const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim())

/** i18n key of what the chosen attachment is missing, or null when it is ready to post. */
export function slotAttachmentIssue(slot: PostSlot): string | null {
  switch (slot.attachKind) {
    case "image":
      return slot.images.length ? null : "campaign_manager_issue_no_images"
    case "status":
      return slot.statusBgIds.length
        ? null
        : "campaign_manager_issue_no_background"
    case "status_images":
      if (!slot.statusBgIds.length)
        return "campaign_manager_issue_no_background"
      return slot.images.length ? null : "campaign_manager_issue_no_images"
    case "video":
      return slot.video ? null : "campaign_manager_issue_no_video"
    case "video_link":
      return isHttpUrl(slot.videoLinkUrl)
        ? null
        : "campaign_manager_issue_no_video_link"
    case "link":
      return isHttpUrl(slot.shareLinkUrl)
        ? null
        : "campaign_manager_issue_no_share_link"
    default:
      return null
  }
}

/** The attachment the runner will actually send for this slot (from its data, not the picker). */
export function sentAttachKind(slot: PostSlot): AttachKind {
  const hasBg = slot.statusBgIds.length > 0
  const hasImages = slot.images.length > 0
  if (hasBg && hasImages) return "status_images"
  if (hasBg) return "status"
  if (hasImages) return "image"
  if (slot.video) return "video"
  if (slot.videoLinkUrl.trim()) return "video_link"
  if (slot.shareLinkUrl.trim()) return "link"
  return "none"
}
