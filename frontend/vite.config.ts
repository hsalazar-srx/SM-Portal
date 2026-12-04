import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { execSync } from 'child_process'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** A git answer from the frontend folder, or null when git is not there (a build from a copied folder). */
function git(args: string): string | null {
  try {
    return execSync(`git ${args}`, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return null
  }
}

// Which build this is (src/lib/buildInfo.ts): shown in the footer, sent with feedback, and written to version.json so
// an open tab can tell a newer build has been deployed. "dirty": the frontend had changes not committed.
const packageVersion = (JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as { version: string }).version
const build = {
  version: packageVersion,
  commit: git('rev-parse --short=7 HEAD') ?? 'unknown',
  dirty: (git('status --porcelain -- .') ?? '') !== '',
  built: `${new Date().toISOString().slice(0, 19)}Z`,
}

/** Writes the build stamp to dist/version.json, which the page fetches uncached to compare with its own. */
function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify(build, null, 2)}\n` })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), versionFile()],
  define: {
    __APP_BUILD__: JSON.stringify(build),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    // In development, proxy /api calls to the Kestrel backend so the frontend
    // can use VITE_API_URL=/api in .env.production without changing the URL for dev.
    // This removes the need for CORS and keeps the API base URL consistent.
    proxy: {
      '/api': {
        target: 'http://localhost:5050',
        changeOrigin: true,
      },
    },
  },
})
