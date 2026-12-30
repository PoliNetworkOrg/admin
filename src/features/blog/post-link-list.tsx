import { useServerFn } from "@tanstack/react-start"
import { Copy, EllipsisVertical, ExternalLink } from "lucide-react"
import { useEffect, useState } from "react"

import {
  CopyLinkButton,
  IconButton,
  inlineLink,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Sensitive,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { copyText } from "@/lib/clipboard"

import { isPublicText, LANGUAGE_LABELS, postTitle } from "./blog-format"
import { getPost } from "./blog.functions"
import { isShortLinkPending, type PostLink, postLinks, withShortLinks } from "./post-links"
import type { PostDetail, PostSummary } from "./types"

const RETRY_MS = 3_000
const ATTEMPTS = 10

/**
 * The post, read again for a while when its short links are still being prepared, so they appear without reloading the
 * page (under the editor, or the list). `active` says when to look, `delay` how long to wait before the first time.
 */
export function useShortLinks<P extends PostSummary>(post: P, { active = true, delay = RETRY_MS } = {}): P {
  const read = useServerFn(getPost)
  const [found, setFound] = useState<PostDetail | null>(null)
  // Only the links: the rest of the page is what the loaded post says.
  const current = found?.id === post.id && isShortLinkPending(post) ? withShortLinks(post, found) : post
  const looking = active && isShortLinkPending(current)

  useEffect(() => {
    if (!looking) return
    let stopped = false
    let timer: number | undefined

    async function look(attempt: number) {
      let fresh: PostDetail | null = null
      try {
        fresh = await read({ data: { id: post.id } })
      } catch (error) {
        console.error(error)
      }
      if (stopped) return
      if (fresh && !isShortLinkPending(fresh)) setFound(fresh)
      else if (attempt < ATTEMPTS) timer = window.setTimeout(() => void look(attempt + 1), RETRY_MS)
    }

    timer = window.setTimeout(() => void look(1), delay)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [looking, delay, post.id, read])

  return current
}

const named = ({ language, short }: PostLink) =>
  `${short ? "il link breve" : "l’indirizzo"} in ${LANGUAGE_LABELS[language].toLowerCase()}`

/** Each language's link with its copy button; it opens only while the page is there. */
export function PostLinkList({ links, online }: { links: PostLink[]; online: boolean }) {
  return (
    <ul className="flex flex-col">
      {links.map((link) => {
        const address = link.url.replace("https://", "")
        // It tells the title, which privacy mode hides until the post is online.
        const text = <span className="wrap-anywhere">{online ? address : <Sensitive>{address}</Sensitive>}</span>
        return (
          <li
            key={link.language}
            className="flex min-h-9 items-center gap-1.5 max-shell:justify-between max-shell:py-1"
          >
            <span className="flex min-w-0 gap-1.5 max-shell:flex-col max-shell:gap-0">
              <span className="w-16 shrink-0 text-(--pn-fg-muted)">{LANGUAGE_LABELS[link.language]}</span>
              <span className="min-w-0">
                {online ? (
                  <a href={link.url} target="_blank" rel="noreferrer" className={inlineLink}>
                    {text}
                    <ExternalLink aria-hidden className="ml-1 inline size-3.5" />
                  </a>
                ) : (
                  text
                )}
              </span>
            </span>
            <CopyLinkButton
              value={link.url}
              label={`Copia ${named(link)}`}
              copied={link.short ? "Link breve copiato." : "Indirizzo copiato."}
              failed="Non è stato copiato. Selezionalo e copialo a mano."
            />
          </li>
        )
      })}
    </ul>
  )
}

/** The list's row actions for a post that is online: copy its link in either language. */
export function PostLinksMenu({ post: listed }: { post: PostSummary }) {
  const [open, setOpen] = useState(false)
  // The list may have been read before the short links were ready.
  const post = useShortLinks(listed, { active: open, delay: 0 })
  const pending = isShortLinkPending(post)
  const unlessPrivate = useUnlessPrivate()
  const title = isPublicText(post) ? postTitle(post) : unlessPrivate(postTitle(post), "un post")

  async function copy({ url, short }: PostLink) {
    try {
      await copyText(url)
      if (short) appToast.success("Link breve copiato.")
      else if (pending) appToast.success("Copiato l’indirizzo completo: il link breve è ancora in preparazione.")
      else appToast.success("Indirizzo copiato.")
    } catch (error) {
      console.error(error)
      appToast.error("Non è stato copiato. Apri il post e copialo a mano.")
    }
  }

  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger
        render={<IconButton label="Copia link" ariaLabel={`Copia link di ${title}`} icon={EllipsisVertical} />}
      />
      <MenuContent align="end" className="w-64">
        {postLinks(post).map((link) => (
          <MenuItem key={link.language} onClick={() => void copy(link)}>
            <Copy aria-hidden />
            {`Copia ${named(link)}`}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  )
}
