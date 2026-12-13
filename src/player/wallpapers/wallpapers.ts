import { dailyLink } from '../collection/daily.js'
import { $ } from '../../shared/dom.js'

const scenes = [
  ['01-classic-day', 'Classic day', 'a pink sky over Tokyo'],
  ['02-classic-night', 'Classic night', 'stars above Tokyo Tower'],
  ['03-lo-fi', 'Lo-fi', 'sparrows on the morning wires'],
  ['04-vaporwave', 'Vaporwave', 'palm trees at sunset'],
  ['05-techno-funk', 'Techno Funk', 'spotlights over the skyline'],
  ['06-sunset-express', 'Sunset Express', 'the sun setting behind the bridge'],
  ['07-night-market', 'Night Market', 'rows of glowing lanterns'],
  ['08-last-train', 'Last Train', 'a train crossing Tokyo at night'],
]

function wallpapers() {
  const link = $('#wallpapers-open')
  const dialog = $<HTMLDialogElement>('#wallpapers')
  const preview = $<HTMLImageElement>('#wallpaper-preview')
  const retry = $('#wallpaper-retry')
  const strip = $('#wallpaper-scenes')
  const downloads = dialog.querySelectorAll<HTMLAnchorElement>('a[download]')
  const poster = $<HTMLInputElement>('input[value="poster"]', dialog)
  let returnTo = ''
  let index = 0

  const filename = (i: number) => scenes[i][0] + (poster.checked ? '-poster' : '')

  function selectScene() {
    const [, title, description] = scenes[index]
    const layout = poster.checked ? 'poster' : 'mascot'
    const file = filename(index)
    $('#wallpaper-name').textContent = title
    retry.hidden = true
    preview.hidden = false
    preview.alt =
      'Dancing ramen bowl with ' + description + (poster.checked ? ' and Noodle Radio lettering' : '')
    preview.src = 'wallpapers/previews/' + file + '.webp'
    for (const a of downloads) {
      const size = a.dataset.size
      a.href = `wallpapers/${size}/${layout}/${file}.png`
      a.download = `noodle-radio-${file}-${size}.png`
      a.setAttribute('aria-label', `Download ${title} ${layout}, ${size} PNG`)
    }
  }

  function changeLayout() {
    selectScene()
    strip.querySelectorAll('img').forEach((img, i) => {
      img.src = 'wallpapers/previews/' + filename(i) + '.webp'
    })
  }

  function syncGallery() {
    if (location.hash !== '#wallpapers') {
      dialog.close()
      return
    }
    openGallery()
  }
  function openGallery() {
    if (document.querySelector('dialog[open]')) return
    if (!strip.childElementCount) {
      if (document.documentElement.classList.contains('dark')) index = 1
      scenes.forEach(([, title], i) => {
        const label = document.createElement('label')
        label.title = title
        const input = document.createElement('input')
        input.type = 'radio'
        input.name = 'scene'
        input.checked = i === index
        input.setAttribute('aria-label', title)
        input.onchange = () => {
          index = i
          selectScene()
        }
        const image = new Image()
        image.alt = title
        label.append(input, image)
        strip.append(label)
      })
    }
    changeLayout()
    dialog.showModal()
  }

  link.hidden = false
  link.onclick = (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    // Keep the listening fragment in the address bar while browsing wallpapers.
    if (location.hash.startsWith('#tape=') || dailyLink(location.hash)) {
      event.preventDefault()
      openGallery()
    } else returnTo = location.href
  }
  $('.wallpaper-layout').onchange = changeLayout
  preview.onerror = () => {
    preview.hidden = true
    retry.hidden = false
  }
  retry.onclick = changeLayout
  dialog.onclose = () => {
    link.focus({ preventScroll: true })
    if (location.hash === '#wallpapers') {
      // Reuse the previous entry only when the listening link hasn't changed.
      // A shared gallery link may have no player entry to go back to.
      const radio = new URL(location.href)
      radio.hash = ''
      if (returnTo === radio.href) history.back()
      else history.replaceState(history.state, '', radio)
    }
    returnTo = ''
  }
  window.addEventListener('hashchange', syncGallery)
  if (location.hash === '#wallpapers') syncGallery()
}

// The standalone file has no companion images. Keep its player self-contained.
if (location.protocol === 'https:' || location.protocol === 'http:') wallpapers()
