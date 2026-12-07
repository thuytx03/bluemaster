/**
 * Facebook error texts that mean the account is rate-limited, blocked or at a
 * checkpoint: the bulk tools stop the whole run on these instead of carrying on.
 */
export const BLOCK_PATTERN =
  /limit|giới hạn|tạm thời|temporar|block|chặn|spam|too many|quá nhiều|can't use this feature|không thể sử dụng tính năng|checkpoint|1390008|1545012|\b368\b/i

/** True when an error message means "rate-limited / blocked / checkpoint" */
export const isBlockedMessage = (msg: string | null | undefined): boolean => !!msg && BLOCK_PATTERN.test(msg)

/** Default stop after this many failures in a row, for tools without a setting */
export const DEFAULT_MAX_CONSECUTIVE_FAILS = 3

const ATTACHMENT_PATTERN = /attachment|photo|upload|\bimage\b|\bmedia\b|hình ảnh|tệp đính kèm/i

/**
 * True only when a failed comment clearly failed because of its image, so
 * sending it again without the image cannot post a duplicate. Anything else
 * (network error, no answer …) may have gone through and must not be retried.
 *
 * Duck-typed on fb-post.service's `CommentOnPostError` (code
 * "attachment_rejected"), not imported: this file is also bundled into the
 * MAIN-world capture script through page-invite-template.util.
 */
export function isAttachmentError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false
  const err = e as { name?: unknown; code?: unknown; message?: unknown }
  if (err.name === "CommentOnPostError") return err.code === "attachment_rejected"
  // other errors: only when the message clearly blames the attachment
  return typeof err.message === "string" && ATTACHMENT_PATTERN.test(err.message)
}

/** Message of an unknown thrown value */
export const errorMessage = (e: unknown, fallback: string): string =>
  e instanceof Error ? e.message : typeof e === "string" && e ? e : fallback
