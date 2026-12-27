/**
 * Draws the email signature's icons as PNGs, one set per suggested color, in src/features/signature/icons.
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

import { ICON_GRAY, SIGNATURE_COLORS } from "../src/features/signature/signature.ts"

const chrome = process.env.CHROME
if (!chrome) throw new Error("Set CHROME to a Chrome or Chromium executable.")

const line = (outline) => (color) =>
  `<g fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${outline}</g>`
const badge = (mark) => (color) => `<circle cx="12" cy="12" r="12" fill="${color}"/><g fill="#ffffff">${mark}</g>`

/** Glyphs from Lucide (mail, phone, globe) and the networks' own marks, all on a 24 unit grid. */
const ICONS = {
  mail: {
    size: 42,
    draw: line(
      '<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/>'
    ),
  },
  phone: {
    size: 42,
    draw: line(
      '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>'
    ),
  },
  web: {
    size: 42,
    draw: line(
      '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'
    ),
  },
  linkedin: {
    size: 66,
    draw: badge(
      '<g transform="translate(4.68 4.6) scale(.61)"><circle cx="5.337" cy="5.433" r="2.3"/><path d="M3.4 9h3.88v11.452H3.4zM20.6 20.452h-3.86v-5.569c0-1.328-.027-3.037-1.7-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.2V9h3.565v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.419 2.37 4.419 5.455z"/></g>'
    ),
  },
  telegram: {
    size: 66,
    draw: badge(
      '<path d="M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>'
    ),
  },
  github: {
    size: 66,
    draw: badge(
      '<g transform="translate(4.8 4.6) scale(.6)"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></g>'
    ),
  },
}

const jobs = [...SIGNATURE_COLORS.map((color) => color.hex), ICON_GRAY].flatMap((color) =>
  Object.entries(ICONS).map(([name, { size, draw }]) => ({
    file: `${color.slice(1)}/${name}.png`,
    size,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}">${draw(color)}</svg>`,
  }))
)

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
  for (const [, file, bytes] of icons) {
    mkdirSync(new URL("./", new URL(file, root)), { recursive: true })
    writeFileSync(new URL(file, root), Buffer.from(bytes, "base64"))
  }
  console.log(`${icons.length} icons`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
