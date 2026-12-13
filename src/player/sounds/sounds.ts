import { Ambience } from '../../audio/ambience/mixer.js'
import type { Sound } from '../../audio/ambience/scenes.js'
import type { Transport } from '../../audio/transport.js'
import { $ } from '../../shared/dom.js'

export function soundControls(player: Transport) {
  const dialog = $<HTMLDialogElement>('#sounds')
  const opener = $('#sounds-open')
  const play = $('#sounds-play')
  const reset = $<HTMLButtonElement>('#sounds-reset')
  const help = $('#sounds-help')
  const hint = help.textContent
  const room = new Ambience((sound) => {
    controls[sound].set(0)
    help.textContent = 'Could not load this sound. Tap its icon to retry.'
  })

  function control(sound: Sound, initial: number) {
    const row = $('#' + sound)
    const button = $('button', row)
    const label = document.createElement('label')
    const input = document.createElement('input')
    const value = document.createElement('span')
    const name = button.getAttribute('aria-label')!
    button.title = 'Toggle ' + name
    input.type = 'range'
    input.value = '0'
    input.setAttribute('aria-label', name + ' volume')
    label.append(name, value, input)
    row.append(label)
    let previous = initial
    function set(level: number) {
      if (level) previous = level
      input.valueAsNumber = level
      input.setAttribute('aria-valuetext', level ? level + '%' : 'Off')
      input.style.setProperty('--fill', level + '%')
      value.textContent = level ? level + '%' : 'Off'
      button.setAttribute('aria-pressed', String(level > 0))
      help.textContent = hint
      const enabled = !!dialog.querySelector('[aria-pressed="true"]')
      reset.disabled = !enabled
      opener.classList.toggle('enabled', enabled)
      room.set(sound, level / 100)
    }
    input.oninput = () => set(input.valueAsNumber)
    button.onclick = () => set(input.valueAsNumber ? 0 : previous)
    set(0)
    return { set }
  }
  const controls = {
    rain: control('rain', 45),
    shop: control('shop', 45),
    train: control('train', 65),
    vinyl: control('vinyl', 55),
  }
  reset.onclick = () => {
    for (const layer of Object.values(controls)) layer.set(0)
  }
  play.onclick = () => player.toggle()
  opener.onclick = () => {
    dialog.showModal()
    update()
  }

  function update() {
    if (!player.audio || player.loaded) room.connect(player.audio?.mixer)
    if (!dialog.open) return
    $('#sounds-song').textContent = player.record.title
    play.classList.toggle('listening', player.active)
    play.setAttribute('aria-label', player.active ? 'Pause' : player.live ? 'Play live' : 'Play')
    $('#sounds-status').textContent = player.failed
      ? 'Tap Play to retry'
      : player.active && !player.loaded
        ? 'Tuning in…'
        : player.active
          ? player.live
            ? 'Live'
            : 'Playing'
          : 'Paused'
  }
  return update
}
