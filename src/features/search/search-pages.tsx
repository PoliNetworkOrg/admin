import { useNavigate } from "@tanstack/react-router"
import { LogOut, type LucideIcon, Moon, Sun, UserRound } from "lucide-react"
import { useMemo } from "react"

import { GithubIcon, REPOSITORY_URL } from "@/components/shell/github-icon"
import type { Service } from "@/components/shell/nav"
import { useTheme } from "@/components/shell/theme"
import { useVisibleServices } from "@/components/shell/use-can"

import type { SearchDoc } from "./search-doc"
import { buildIndex } from "./search-engine"
import { searchKind } from "./search-kinds"

type Page = { doc: SearchDoc; service?: Service; icon?: LucideIcon; run: () => void }

/** The pages the user can open and what the shell does from anywhere, found like everything else. */
export function useSearchPages(onSignOut: () => void) {
  const services = useVisibleServices()
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()

  const pages: Page[] = services.flatMap((service) =>
    (service.sections.length > 0 ? service.sections : [service]).map((section) => ({
      doc: {
        id: section.path,
        title: section.title === service.title ? service.title : `${service.title} › ${section.title}`,
        path: section.path,
      },
      service,
      run: () => void navigate({ to: section.path }),
    }))
  )
  const actions: Page[] = [
    {
      doc: {
        id: "action:theme",
        title: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        words: "mode",
        path: "",
      },
      icon: theme === "dark" ? Sun : Moon,
      run: toggleTheme,
    },
    {
      doc: { id: "action:account", title: "Open account", words: "profile passkey", path: "/dashboard/account" },
      icon: UserRound,
      run: () => void navigate({ to: "/dashboard/account" }),
    },
    {
      doc: { id: "action:github", title: "Open the GitHub repository", words: "source code", path: REPOSITORY_URL },
      icon: GithubIcon,
      run: () => void window.open(REPOSITORY_URL, "_blank", "noopener"),
    },
    { doc: { id: "action:sign-out", title: "Sign out", words: "log out", path: "" }, icon: LogOut, run: onSignOut },
  ]
  const all = [...pages, ...actions]
  const byId = new Map(all.map((page) => [page.doc.id, page]))

  // Rebuilt only when a title changes: the results compare entries by identity.
  const signature = all.map(({ doc }) => `${doc.id}\t${doc.title}`).join("\n")
  // oxlint-disable-next-line react/exhaustive-deps -- `signature` stands for `all`.
  const index = useMemo(
    () =>
      buildIndex(
        searchKind("pages"),
        all.map(({ doc }) => doc)
      ),
    [signature]
  )
  return { index, page: (id: string) => byId.get(id) }
}

export type SearchPages = ReturnType<typeof useSearchPages>
