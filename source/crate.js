// The SVG shares the player's typefaces in the document. An image decoded
// separately for download needs its own copy of those embedded font rules.
async function exportCover(record) {
  const fonts = Array.from(document.styleSheets)
    // All bundled faces are inline. A host's external stylesheet can be
    // cross-origin and throw when reading cssRules.
    .filter((sheet) => !sheet.href)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter(
      (rule) =>
        rule.type === CSSRule.FONT_FACE_RULE &&
        ['Bric', 'Shrikhand', 'Archivo'].includes(rule.style.fontFamily),
    )
    .map((rule) => rule.cssText)
    .join('')
  const art = sleeveArt(record)
    .replace('<svg ', '<svg width="1440" height="1440" ')
    .replace('</svg>', '<style>' + fonts + '</style></svg>')
  const image = new Image()
  image.src = URL.createObjectURL(new Blob([art], { type: 'image/svg+xml' }))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1440
  try {
    await image.decode()
    canvas.getContext('2d').drawImage(image, 0, 0)
  } finally {
    URL.revokeObjectURL(image.src)
  }
  const png = await new Promise((resolve) => canvas.toBlob(resolve))
  const link = document.createElement('a')
  link.download = `Noodle Radio - ${record.title} - ${route[record.channel]}-${record.seed}.png`
  link.href = URL.createObjectURL(png)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function recordCrate() {
  const storageKey = 'noodle-records-v1'
  const crate = $('#crate')
  const cover = $('.cover')
  const save = $('#save-record')
  const listen = $('#record-play')
  const shelf = $('#shelf')
  const note = $('#crate-note')
  const pageSize = 5
  const key = ({ channel, seed }) => route[channel] + '/' + seed
  let current,
    viewing,
    page = 0,
    temporary = false

  function read() {
    let raw
    try {
      raw = localStorage.getItem(storageKey)
    } catch {
      temporary = true
      return null
    }
    const records = new Map()
    let entries
    try {
      entries = JSON.parse(raw)
    } catch {
      // Bad data should not prevent the next save from repairing the crate.
      return records
    }
    if (!Array.isArray(entries)) return records
    for (const entry of entries) {
      const channel = route.indexOf(entry?.station)
      const seed = entry?.seed
      if (channel < 0 || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) continue
      records.set(key({ channel, seed }), { channel, seed })
    }
    return records
  }
  let saved = read() ?? new Map()

  function mark() {
    cover.classList.toggle('collected', saved.has(key(current)))
  }

  function buttons() {
    const playing = !live && active && key(viewing) === key(current)
    listen.classList.toggle('listening', playing)
    listen.querySelector('span').textContent = playing ? 'Pause' : 'Play'
    const kept = saved.has(key(viewing))
    save.setAttribute('aria-pressed', String(kept))
    save.title = kept ? 'Remove from saved records' : 'Save to this browser'
    save.querySelector('span').textContent = kept ? 'Saved' : 'Save'
    for (const item of shelf.children) {
      item.setAttribute('aria-current', String(item.dataset.record === key(viewing)))
    }
  }

  // Inspecting a jacket pins it. A song boundary should never switch the
  // target of a save or a download while the listener is looking at it.
  function inspect(record) {
    viewing = record
    const station = channels[record.channel]
    $('#print').innerHTML = sleeveArt(record)
    $('#record-name').textContent = record.title
    $('#record-station').textContent = (station.label || station.name) + ' · ' + record.tempo + ' BPM'
    buttons()
  }

  function list() {
    const count = saved.size
    page = Math.max(0, Math.min(page, Math.ceil(count / pageSize) - 1))
    $('#record-count').textContent = '(' + count + ')'
    $('#back-page').disabled = page === 0
    $('#next-page').disabled = (page + 1) * pageSize >= count
    $('.crate-heading .flex').hidden = count <= pageSize
    note.textContent = temporary
      ? 'Browser storage is unavailable. Changes last only in this tab.'
      : count
        ? ''
        : 'Save a record to keep its music and artwork in this browser.'
    shelf.replaceChildren()
    const offset = page * pageSize
    for (const item of [...saved.values()].slice(offset, offset + pageSize)) {
      const record = songInfo(item.channel, item.seed)
      const station = channels[item.channel]
      const button = document.createElement('button')
      button.dataset.record = key(item)
      button.title = record.title + ' · ' + (station.label || station.name)
      button.setAttribute('aria-label', button.title)
      button.innerHTML = sleeveArt(record)
      button.onclick = () => {
        inspect(record)
        if (crate.scrollTop > 0) {
          crate.scrollTop = 0
          listen.focus({ preventScroll: true })
        }
      }
      shelf.appendChild(button)
    }
    buttons()
  }

  cover.onclick = () => {
    page = 0
    inspect(current)
    list()
    crate.showModal()
    crate.scrollTop = 0
  }
  $('#back-page').onclick = () => {
    page--
    list()
  }
  $('#next-page').onclick = () => {
    page++
    list()
  }
  listen.onclick = () => {
    if (!live && key(viewing) === key(current)) toggle.click()
    else play(viewing.channel, 'record', viewing.seed)
    crate.close()
  }
  save.onclick = () => {
    const id = key(viewing)
    // Apply the action the listener saw to the latest list. A storage event
    // from another tab may still be waiting behind this click.
    const remove = saved.has(id)
    if (!temporary) saved = read() ?? saved
    if (remove) saved.delete(id)
    else {
      saved = new Map([[id, viewing], ...saved])
      page = 0
    }
    if (!temporary) {
      try {
        const entries = Array.from(saved.values(), ({ channel, seed }) => ({ station: route[channel], seed }))
        localStorage.setItem(storageKey, JSON.stringify(entries))
      } catch {
        temporary = true
      }
    }
    mark()
    list()
  }
  window.addEventListener('storage', (event) => {
    if (temporary || (event.key !== storageKey && event.key !== null)) return
    saved = read() ?? saved
    mark()
    if (crate.open) list()
  })
  $('#export-record').onclick = async (event) => {
    const button = event.currentTarget
    button.disabled = true
    try {
      await exportCover(viewing)
    } catch {
      note.textContent = 'Could not download this cover. Please try again.'
    } finally {
      button.disabled = false
    }
  }

  return (record) => {
    if (!current || key(current) !== key(record)) {
      current = record
      cover.dataset.record = key(record)
      $('.sleeve').innerHTML = sleeveArt(record)
      mark()
    }
    if (crate.open) buttons()
  }
}
