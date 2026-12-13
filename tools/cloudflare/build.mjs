import { copyFile, mkdir, writeFile } from 'node:fs/promises'

// The Worker is a single ES module. Stage Cloudflare's v1 build output without a bundler.
const output = new URL('../../.cache/cloudflare/.cloudflare/output/v1/', import.meta.url)
const worker = new URL('workers/default/', output)
const config = {
  name: 'noodle-radio',
  compatibilityDate: '2026-12-13',
  manifest: { type: 'partial', mainModule: 'radio.mjs', modules: {} },
  domains: ['noodle.ntropic-labs.com'],
  workersDev: false,
  previewUrls: false,
  observability: {
    enabled: true,
    headSamplingRate: 0.01,
    redactQueryString: true,
    traces: { enabled: true, headSamplingRate: 0.01 },
  },
}

await mkdir(new URL('bundle/', worker), { recursive: true })
await copyFile(new URL('radio.mjs', import.meta.url), new URL('bundle/radio.mjs', worker))
await writeFile(new URL('worker.config.json', worker), JSON.stringify(config))
await writeFile(new URL('config.json', output), JSON.stringify({ buildContext: { isPreview: false } }))
