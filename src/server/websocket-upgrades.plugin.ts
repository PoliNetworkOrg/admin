import { definePlugin } from "nitro"

import { onlyLiveUpgrades } from "./websocket-upgrades"

export default definePlugin((app) => {
  app.fetch = onlyLiveUpgrades(app.fetch)
})
