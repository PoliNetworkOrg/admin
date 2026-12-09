import { Building2, ImageIcon } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const uploadOrigin = "https://polinetworksa.blob.core.windows.net"

function absoluteUrl(value: string) {
  try {
    return new URL(value)
  } catch (error) {
    console.error(error)
    return null
  }
}

export function PortalMedia({
  url,
  alt,
  label,
  className,
  imageClassName,
  reveal = true,
  fallback,
}: {
  url: string | null
  alt: string
  label: string
  className?: string
  imageClassName?: string
  reveal?: boolean
  fallback?: ReactNode
}) {
  const [revealed, setRevealed] = useState<string | null>(null)
  // The reveal button disappears on click: focus moves to the preview instead of being lost.
  const frame = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState<string | null>(null)
  // A value that isn't an absolute URL (a legacy import) counts as no image instead of breaking the page.
  const asset = url ? absoluteUrl(url) : null
  const demo = asset?.hostname === "localhost" && asset.pathname.startsWith("/association-preview/")
  // As with the previous logo preview, third-party hosts load only on request. Uploads live on the backend's default
  // storage account (`AZURE_BLOB_STORAGE_ACCOUNT`); if it ever changes, they need a click to load until this does too.
  const allowed = demo || asset?.origin === uploadOrigin
  const icon = fallback ?? <ImageIcon className="size-5" aria-hidden />
  return (
    <div
      ref={frame}
      tabIndex={-1}
      className={cn(
        "relative grid min-w-0 place-items-center overflow-hidden bg-(--pn-accent-soft) text-(--pn-accent) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent)",
        className
      )}
    >
      {url && failed !== url && (allowed || revealed === url) ? (
        <img
          src={demo ? asset.pathname : url}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(url)}
          className={cn("absolute inset-0 size-full object-cover", imageClassName)}
        />
      ) : url && asset && failed !== url && reveal ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          title={`Carica da ${asset.hostname}`}
          className="z-10 mx-2 h-auto min-h-8 whitespace-normal text-balance"
          onClick={() => {
            setRevealed(url)
            requestAnimationFrame(() => frame.current?.focus())
          }}
        >
          {label}
        </Button>
      ) : (
        icon
      )}
    </div>
  )
}

export function AssociationMark({
  name,
  logo,
  className,
  reveal = false,
}: {
  name: string
  logo: string | null
  className?: string
  reveal?: boolean
}) {
  return (
    <PortalMedia
      url={logo}
      alt={`Logo di ${name}`}
      label="Mostra logo"
      reveal={reveal}
      className={cn("size-14 shrink-0 rounded-xl border border-(--pn-line)", className)}
      imageClassName="object-contain"
      fallback={<Building2 className="size-[40%]" aria-hidden />}
    />
  )
}
