// SPDX-License-Identifier: GPL-3.0-only
import { defineConfig } from "vite"
import { macDownload } from "./downloads.ts"
import react from "@vitejs/plugin-react"
import pair from "./api/pair.ts"

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    macDownload("downloads", command === "build"),
    {
      name: "dev-pair",
      configureServer(server) {
        server.middlewares.use("/api/pair", async (req, res) => {
          try {
            const body = []
            for await (const chunk of req) body.push(chunk)
            const response = await pair.fetch(
              new Request("http://" + req.headers.host + "/api/pair", {
                method: req.method,
                headers: req.headers as Record<string, string>,
                body: req.method === "POST" ? Buffer.concat(body) : undefined,
              }),
            )
            res.writeHead(response.status, Object.fromEntries(response.headers))
            res.end(await response.text())
          } catch {
            res.writeHead(500).end()
          }
        })
      },
    },
  ],
}))
