const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')

const output = (file) => path.resolve(__dirname, '../../.cache/test', file)
const playerUrl = pathToFileURL(output('Noodle-Radio.html')).href
const standaloneUrl = pathToFileURL(path.resolve(__dirname, '../../dist/Noodle-Radio.html')).href
function launch() {
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  })
}
module.exports = { output, playerUrl, standaloneUrl, launch }
