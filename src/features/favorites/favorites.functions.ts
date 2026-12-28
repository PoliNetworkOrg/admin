import { createServerFn } from "@tanstack/react-start"

import { favoritesSelfMiddleware } from "@/server/auth.middleware"

import { favoritesApi } from "./favorites.api.server"
import { setMyFavoriteInputSchema } from "./favorites.validation"

/** The pages the signed-in account keeps in its favorites, the first added first. */
export const getMyFavorites = createServerFn({ method: "GET" })
  .middleware([favoritesSelfMiddleware])
  .handler(async ({ context }) => (await favoritesApi(context)).list())

/** Adds a page to the signed-in account's favorites or removes it, and returns them all. */
export const setFavorite = createServerFn({ method: "POST" })
  .middleware([favoritesSelfMiddleware])
  .validator(setMyFavoriteInputSchema)
  .handler(async ({ data: { account, ...change }, context }) => {
    if (account !== context.user.sub) throw new Error("The session belongs to another account now.")
    return (await favoritesApi(context)).set(change)
  })
