import { useRouter } from "@tanstack/react-router"
import { createIsomorphicFn, useServerFn } from "@tanstack/react-start"
import { getRequestHeader } from "@tanstack/react-start/server"
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"

import { appToast } from "@/components/shell/toast"

import { favoritesStore, type LoadedFavorites } from "./favorites-store"
import { getMyFavorites, setFavorite } from "./favorites.functions"

const SIDEBAR_COOKIE = "polinetwork-sidebar"
const YEAR_SECONDS = 31_536_000

/** Which sidebar this browser was left on. In a cookie, so the server renders the right one from the first paint. */
const isFavoritesSidebar = createIsomorphicFn()
  .server(() => readSidebar(getRequestHeader("cookie") ?? ""))
  .client(() => readSidebar(document.cookie))

function readSidebar(cookies: string) {
  return cookies.split(";").some((cookie) => cookie.trim() === `${SIDEBAR_COOKIE}=favorites`)
}

function rememberSidebar(favorites: boolean) {
  const secure = window.location.protocol === "https:" ? "; Secure" : ""
  document.cookie = `${SIDEBAR_COOKIE}=${favorites ? "favorites" : ""}; Path=/; Max-Age=${favorites ? YEAR_SECONDS : 0}; SameSite=Lax${secure}`
}

type AccountFavorites = LoadedFavorites & { account: string }

/** For the `/dashboard` loader. A failure leaves the dashboard usable, with its stars hidden. */
export async function loadFavorites(account: string): Promise<AccountFavorites> {
  const startedAt = Date.now()
  try {
    return { ...(await getMyFavorites()), startedAt, account }
  } catch (error) {
    console.error(error)
    return { sections: null, startedAt, account }
  }
}

type FavoritesContextValue = {
  /** The saved keys (`favoriteKey`), the first added first; null when they couldn't be loaded. */
  keys: readonly string[] | null
  /** Shows at once and is saved in the background; a failed save undoes it and says so. */
  setFavorite: (key: string, favorite: boolean) => void
  /** Loads them again after a failure. */
  reload: () => Promise<void>
  /** Whether the sidebar lists the favorites instead of every area. */
  sidebar: boolean
  toggleSidebar: () => void
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null)

type FavoritesProviderProps = { loaded: AccountFavorites; children: ReactNode }

/**
 * The account's favorite pages, from the `/dashboard` loader, and which sidebar this browser shows. Another account,
 * signed in from another tab, starts over: it never sees or saves the changes of the one before.
 */
export function FavoritesProvider(props: FavoritesProviderProps) {
  return <AccountFavoritesProvider key={props.loaded.account} {...props} />
}

function AccountFavoritesProvider({ loaded, children }: FavoritesProviderProps) {
  const router = useRouter()
  const save = useServerFn(setFavorite)
  const [store] = useState(() =>
    favoritesStore(loaded, {
      save: (change) => save({ data: { ...change, account: loaded.account } }),
      onFailed: ({ favorite }) =>
        appToast.error(
          favorite ? "Couldn't add the page to your favorites." : "Couldn't remove the page from your favorites."
        ),
    })
  )
  useEffect(() => store.load(loaded), [store, loaded])
  const keys = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)

  const [sidebar, setSidebar] = useState(isFavoritesSidebar)
  const toggleSidebar = useCallback(() => {
    rememberSidebar(!sidebar)
    setSidebar(!sidebar)
  }, [sidebar])

  const reload = useCallback(
    () => router.invalidate({ filter: (match) => match.routeId === "/dashboard", sync: true }),
    [router]
  )

  const value = useMemo(
    (): FavoritesContextValue => ({ keys, setFavorite: store.set, reload, sidebar, toggleSidebar }),
    [keys, store, reload, sidebar, toggleSidebar]
  )
  return <FavoritesContext value={value}>{children}</FavoritesContext>
}

export function useFavorites() {
  const favorites = use(FavoritesContext)
  if (!favorites) throw new Error("useFavorites must be rendered inside FavoritesProvider.")
  return favorites
}
