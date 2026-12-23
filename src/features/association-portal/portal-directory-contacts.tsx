import { Sensitive, usePrivacy } from "@/components/primitives"

import { ContactList, PortalBadge } from "./portal-ui"
import type { DirectoryEntry } from "./portal.contract"

/**
 * A directory card's contacts and collaboration flag, exactly as the backend returned them for this viewer: the admin
 * never filters them itself.
 */
export function DirectoryContacts({ entry }: { entry: DirectoryEntry | undefined }) {
  const { privacy } = usePrivacy()
  if (!entry || (!entry.contacts.length && !entry.collaboration.open)) return null
  const dedicated = entry.contacts.find((c) => c.id === entry.collaboration.contactId)
  return (
    <div className="space-y-2">
      {entry.collaboration.open && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <PortalBadge tone="success">Aperta a collaborazioni</PortalBadge>
          {dedicated && (
            <span className="min-w-0 wrap-anywhere">
              Scrivi a{" "}
              <a href={privacy ? undefined : `mailto:${dedicated.email}`} className="text-(--pn-accent) underline">
                <Sensitive>{dedicated.email}</Sensitive>
              </a>
            </span>
          )}
        </p>
      )}
      {entry.contacts.length > 0 && <ContactList contacts={entry.contacts} />}
    </div>
  )
}
