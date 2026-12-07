/**
 * Renders the extension icons from the vector logos, each straight at its final
 * size (never scaled up from a smaller bitmap), so nothing looks blurry:
 *   assets/logo-small.svg -> assets/icon16.png, icon32.png (bold, pixel-aligned)
 *   assets/logo.svg       -> assets/icon48.png, icon64.png, icon128.png, icon.png (1024)
 * Plasmo uses assets/icon{size}.png as-is when it exists. Run: pnpm icons
 */
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
// sharp ships with plasmo (it builds the icons), so no extra dependency
const sharp = createRequire(require.resolve("plasmo/package.json"))("sharp")
const assets = (f) => fileURLToPath(new URL(`../assets/${f}`, import.meta.url))

const render = (svg, size, out) =>
  sharp(assets(svg), { density: Math.max(72, (size / 128) * 72 * 4) })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(assets(out))

await Promise.all([
  render("logo-small.svg", 16, "icon16.png"),
  render("logo-small.svg", 32, "icon32.png"),
  render("logo.svg", 48, "icon48.png"),
  render("logo.svg", 64, "icon64.png"),
  render("logo.svg", 128, "icon128.png"),
  render("logo.svg", 1024, "icon.png")
])
console.log("Icons rendered into assets/")
