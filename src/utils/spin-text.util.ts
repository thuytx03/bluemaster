/**
 * Random-variant ("spin") text helpers shared by the bulk posting / commenting
 * tools. Each tool keeps the syntax its xthuy-social original documented.
 */

const pick = <T>(items: T[]): T =>
  items[Math.floor(Math.random() * items.length)]
/** Trimmed, non-empty options of `a | b | c`. */
export const splitOptions = (text: string) =>
  text
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean)

/** `Chào {anh|chị} {bạn|nhé}` → every `{a|b|c}` group replaced by one option. */
export function spinBraces(raw: string): string {
  return raw.replace(/\{([^{}]+)\}/g, (_, inner: string) => {
    const parts = splitOptions(inner)
    return parts.length ? pick(parts) : ""
  })
}

/** A `{a|b}` group anywhere in the text. */
const BRACE_GROUP = /\{[^{}]*\|[^{}]*\}/
/** A line holding only `|` (or starting / ending with one): separates whole variants. */
const SEPARATOR_LINE = /^[ \t]*\|[ \t]*$|\|[ \t]*$|^[ \t]*\|/m

/**
 * Bare spin, used for whole posts and comments:
 * - `{a|b}` groups present → only those are spun (`spinBraces`), the rest is kept;
 * - single line `a | b | c` → one of the options;
 * - several lines with `|` at a line start / end, or alone on a line →
 *   one of the multi-line variants split there;
 * - otherwise (a `|` inside a multi-line text, e.g. "Giá 100k | Ship toàn
 *   quốc" followed by the post body) → unchanged, so a post is never cut down
 *   to a fragment.
 */
export function spinBare(raw: string): string {
  if (!raw.includes("|")) return raw
  if (BRACE_GROUP.test(raw)) return spinBraces(raw)
  const multiLine = /\r?\n/.test(raw.trim())
  if (multiLine && !SEPARATOR_LINE.test(raw)) return raw
  const parts = splitOptions(raw)
  return parts.length > 1 ? pick(parts) : raw
}
