import { useServerFn } from "@tanstack/react-start"
import { useEffect, useState, useSyncExternalStore } from "react"

import { uploadPostImage } from "./blog.functions"
import { createPostImages, type PostImages } from "./post-images"
import type { PostDetail } from "./types"
import { uploadFetch } from "./upload-fetch"

/** The open post's images and their uploads, which stop when the page closes. */
export function usePostImages(post: PostDetail) {
  const upload = useServerFn(uploadPostImage)
  const [images] = useState(() =>
    createPostImages({
      images: post.images,
      send: (file, { signal, onProgress }) => {
        const data = new FormData()
        data.append("id", post.id)
        data.append("file", file)
        return upload({ data, signal, fetch: uploadFetch(onProgress) })
      },
    })
  )
  useEffect(() => images.stop, [images])
  return images
}

export function usePostImagesSnapshot(images: PostImages) {
  return useSyncExternalStore(images.subscribe, images.getSnapshot, images.getSnapshot)
}
