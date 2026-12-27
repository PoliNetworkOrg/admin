/**
 * Draws the email signature's icons as PNGs, in the gray of its quiet text, in src/features/signature/icons.
 *
 *   CHROME=/path/to/chrome node scripts/build-signature-icons.mjs
 *
 * Mail clients show no SVG, so each icon is a transparent PNG at three times the size it shows at. Signatures link
 * them on GitHub at a fixed commit (`ICONS_COMMIT` in signature.ts): after a change, commit and push the new files,
 * then point `ICONS_COMMIT` at that commit. Signatures already in use keep the icons they were made with.
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { MUTED } from "../src/features/signature/signature.ts"

const chrome = process.env.CHROME
if (!chrome) throw new Error("Set CHROME to a Chrome or Chromium executable.")

const SIZE = 42

/** Lucide's glyphs, on its 24 unit grid: one family and one weight, so no contact stands out over another. */
const ICONS = {
  mail: '<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/>',
  phone:
    '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>',
  web: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  linkedin:
    '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/>',
  telegram:
    '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  github:
    '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
}

const jobs = Object.entries(ICONS).map(([name, outline]) => ({
  file: `${name}.png`,
  size: SIZE,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${SIZE}" height="${SIZE}" fill="none" stroke="${MUTED}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${outline}</svg>`,
}))

// The browser draws each icon on a canvas and leaves the PNGs in the page, which --dump-dom prints.
const page = `<!DOCTYPE html><meta charset="utf-8"><body><script>
for (const job of ${JSON.stringify(jobs).replaceAll("</", "<\\/")}) {
  const image = new Image()
  image.onload = () => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = job.size
    canvas.getContext("2d").drawImage(image, 0, 0)
    const out = document.createElement("p")
    out.textContent = job.file + "," + canvas.toDataURL("image/png")
    document.body.append(out)
  }
  image.src = "data:image/svg+xml," + encodeURIComponent(job.svg)
}
</script>`

const work = mkdtempSync(join(tmpdir(), "signature-icons-"))
try {
  writeFileSync(join(work, "page.html"), page)
  const dom = execFileSync(
    chrome,
    [
      "--headless",
      `--user-data-dir=${work}/profile`,
      "--virtual-time-budget=5000",
      "--dump-dom",
      `file://${work}/page.html`,
    ],
    { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }
  )
  const icons = [...dom.matchAll(/<p>([^,<]+),data:image\/png;base64,([^<]+)<\/p>/g)]
  if (icons.length !== jobs.length) throw new Error(`Drew ${icons.length} of ${jobs.length} icons`)
  const root = new URL("../src/features/signature/icons/", import.meta.url)
  mkdirSync(root, { recursive: true })
  for (const [, file, bytes] of icons) writeFileSync(new URL(file, root), Buffer.from(bytes, "base64"))
  console.log(`${icons.length} icons`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
