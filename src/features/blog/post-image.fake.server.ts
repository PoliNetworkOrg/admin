import { logoKind } from "@/features/project-portal/project-logo"

import type { PostImage } from "./types"

/** The EXIF orientation in a JPEG's APP1 segment: from 5 to 8 the picture is drawn on its side. */
function orientationOf(segment: Buffer) {
  if (segment.toString("latin1", 0, 6) !== "Exif\0\0") return 1
  const tiff = segment.subarray(6)
  const little = tiff.toString("latin1", 0, 2) === "II"
  const short = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at))
  const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4)
  const entries = Array.from({ length: short(directory) }, (_, index) => directory + 2 + index * 12)
  const entry = entries.find((at) => short(at) === 0x0112)
  return entry === undefined ? 1 : short(entry + 8)
}

function jpegSize(bytes: Buffer) {
  let orientation = 1
  for (let at = 2; at < bytes.length;) {
    const marker = bytes.readUInt8(at + 1)
    const length = bytes.readUInt16BE(at + 2)
    if (marker === 0xe1) orientation = orientationOf(bytes.subarray(at + 4, at + 2 + length))
    // The frame header, which has the size: every SOF marker but the three that aren't one.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = bytes.readUInt16BE(at + 5)
      const width = bytes.readUInt16BE(at + 7)
      return orientation >= 5 ? { width: height, height: width } : { width, height }
    }
    at += 2 + length
  }
  return null
}

function sizeOf(bytes: Buffer, type: string) {
  const kind = logoKind(bytes)
  if (kind === null || type !== `image/${kind}`) return null
  try {
    return kind === "png" ? { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) } : jpegSize(bytes)
  } catch (error) {
    // A file cut short.
    console.error(error)
    return null
  }
}

/**
 * An upload as the backend would answer it, null for what isn't a PNG or JPEG it can read. Nothing here resizes: the
 * only copy, and the link preview, are the file itself, which the page crops.
 */
export async function fakePostImage(id: number, file: File): Promise<PostImage | null> {
  const bytes = Buffer.from(await file.arrayBuffer())
  const size = sizeOf(bytes, file.type)
  if (!size || size.width * size.height > 50_000_000) return null
  const url = `data:${file.type};base64,${bytes.toString("base64")}`
  return { id, ...size, copies: [{ url, ...size }], linkPreviewUrl: url }
}
