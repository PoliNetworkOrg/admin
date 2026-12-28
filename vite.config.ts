import { fileURLToPath } from "node:url"

import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { nitro } from "nitro/vite"
import { defineConfig, lazyPlugins } from "vite-plus"

import { malformedAssociationPath } from "./src/server/association-path"

export default defineConfig({
  fmt: {
    ignorePatterns: [
      ".output/**",
      ".tanstack/**",
      "src/routeTree.gen.ts",
      "docs/people/prototype/**",
      "tools/oxlint/anti-slop/**",
    ],
    printWidth: 120,
    semi: false,
    sortImports: true,
    trailingComma: "es5",
  },
  lint: {
    ignorePatterns: [
      ".output/**",
      ".tanstack/**",
      "src/routeTree.gen.ts",
      "docs/people/prototype/**",
      "tools/oxlint/anti-slop/**",
    ],
    jsPlugins: [
      {
        name: "anti-slop",
        specifier: fileURLToPath(new URL("./tools/oxlint/anti-slop/index.ts", import.meta.url)),
      },
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
    ],
    rules: {
      "anti-slop/no-chained-type-assertions": "error",
      "anti-slop/no-conditional-empty-object-spread": "error",
      "anti-slop/no-known-value-widening": "error",
      "anti-slop/no-module-mocking": "error",
      "anti-slop/no-object-parameters": "error",
      "anti-slop/no-reflect-apply": "error",
      "anti-slop/no-reflect-get": "error",
      "anti-slop/no-runtime-typeof": "error",
      "anti-slop/no-shape-in-symbol-names": "error",
      "anti-slop/no-unknown-parameters": "error",
      "anti-slop/no-unknown-returns": "error",
      "anti-slop/no-unknown-type-aliases": "error",
      "anti-slop/no-unsafe-dictionary-type": "error",
      "anti-slop/no-widen-then-assert": "error",
      "anti-slop/require-safety-comment-for-type-assertion": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    // `node:test` runs every `test()` it is given; the promise it returns needs no handling.
    overrides: [{ files: ["tests/**"], rules: { "typescript/no-floating-promises": "off" } }],
    options: { typeAware: true, typeCheck: true },
  },
  resolve: { tsconfigPaths: true },
  plugins: lazyPlugins(() => [
    {
      name: "association-path",
      enforce: "pre",
      // Vite's Nitro dispatch decodes the path before reaching Nitro runtime plugins.
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (!malformedAssociationPath(request.url?.split("?", 1)[0] ?? "")) return next()
          response.statusCode = 404
          response.end("Page not found")
        })
      },
    },
    tailwindcss(),
    // `src/start.ts` checks the Origin of every state-changing request against the configured dashboard origin.
    tanstackStart({ serverFns: { disableCsrfMiddlewareWarning: true } }),
    nitro({
      // The live updates (`src/features/live/`), on their own path only.
      features: { websocket: true },
      plugins: ["malformed-association-path", "websocket-upgrades.plugin"].map((name) =>
        fileURLToPath(new URL(`./src/server/${name}.ts`, import.meta.url))
      ),
    }),
    viteReact(),
  ]),
  server: { host: "0.0.0.0", port: Number(process.env.PORT) || 3001 },
})
