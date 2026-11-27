import { defineConfig } from 'astro/config'
import cloudflare from '@astrojs/cloudflare'
import { cacheCloudflare } from '@astrojs/cloudflare/cache'
import mdx from '@astrojs/mdx'
import react from '@astrojs/react'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { validatePosterOverrides } from './src/lib/poster-overrides.ts'
import { githubReplacements } from './src/lib/git-repositories.ts'

githubReplacements(
  parse(
    readFileSync(new URL('./src/data/git-repositories.yaml', import.meta.url), 'utf8')
  )
)

validatePosterOverrides(
  parse(
    readFileSync(new URL('./src/data/poster-overrides.yaml', import.meta.url), 'utf8')
  )
)

export default defineConfig({
  output: 'server',
  site: 'https://days.ohn.sh',
  adapter: cloudflare({ imageService: 'compile' }),
  integrations: [mdx(), react()],
  cache: {
    provider: {
      ...cacheCloudflare(),
      entrypoint: new URL('./src/server/cache-provider.ts', import.meta.url),
    },
  },
  session: false,
  vite: { resolve: { preserveSymlinks: true }, server: { allowedHosts: ['mak.local'] } },
})
