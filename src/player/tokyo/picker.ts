import { $ } from '../../shared/dom.js'

export function lightingMenu(initial: string, change: (value: string) => void) {
  const menu = $('#sky-menu')
  const choices = [...menu.querySelectorAll('button')]
  const triggers = [$<HTMLButtonElement>('#lighting'), $<HTMLButtonElement>('#settings-lighting')]
  let opener: HTMLButtonElement | undefined
  let selected = 0

  function choose(index: number) {
    selected = index
    const choice = choices[index]
    for (const button of choices) button.setAttribute('aria-checked', String(button === choice))
    for (const trigger of triggers) trigger.value = choice.value
    $('#lighting-choice').textContent = choice.textContent.trim()
    change(choice.value)
  }

  function close(restoreFocus = false) {
    if (!opener) return
    const trigger = opener
    opener = undefined
    prefix = ''
    menu.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (restoreFocus) trigger.focus({ preventScroll: true })
  }

  function open(trigger: HTMLButtonElement) {
    if (trigger === opener) return close(true)
    if (opener) close()
    opener = trigger
    trigger.setAttribute('aria-expanded', 'true')
    // Escape the scaled poster, but stay inside the modal's focus boundary.
    const dialog = trigger.closest('dialog')
    const host = dialog ?? document.body
    const bounds = trigger.getBoundingClientRect()
    host.append(menu)
    menu.style.width = dialog ? bounds.width + 'px' : ''
    menu.hidden = false
    const { offsetWidth: width, offsetHeight: height } = menu
    const top = dialog ? bounds.top - height + 10 : bounds.bottom + 4
    menu.style.left = Math.max(12, Math.min(bounds.right - width, innerWidth - width - 12)) + 'px'
    menu.style.top =
      (dialog && innerHeight <= 520
        ? (innerHeight - height) / 2
        : Math.max(8, Math.min(top, innerHeight - height - 12))) + 'px'
    choices[selected].focus()
  }

  let prefix = ''
  let lastTyped = -Infinity
  function navigate(event: KeyboardEvent, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const last = choices.length - 1
    let next = index
    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = last
    else if (event.key === 'ArrowUp') next = index === 0 && opener ? last : Math.max(0, index - 1)
    else if (event.key === 'ArrowDown') next = index === last && opener ? 0 : Math.min(last, index + 1)
    else if (event.key === 'Escape' || event.key === 'Tab') {
      if (opener && event.key === 'Escape') event.preventDefault()
      return close(true)
    } else if (/^[a-z]$/i.test(event.key)) {
      const key = event.key.toLowerCase()
      prefix = event.timeStamp - lastTyped > 600 || prefix === key ? key : prefix + key
      lastTyped = event.timeStamp
      const start = prefix.length === 1 ? 1 : 0
      for (let step = start; step < start + choices.length; step++) {
        const i = (index + step) % choices.length
        if (choices[i].textContent.trim().toLowerCase().startsWith(prefix)) {
          next = i
          break
        }
      }
    } else return
    event.preventDefault()
    if (opener) choices[next].focus()
    else if (next !== selected) choose(next)
  }

  for (const trigger of triggers) {
    trigger.onclick = () => open(trigger)
    trigger.onkeydown = (event) => {
      if (event.key === 'ArrowDown' && event.altKey) {
        event.preventDefault()
        open(trigger)
      } else navigate(event, selected)
    }
  }
  choices.forEach((choice, index) => {
    choice.onclick = () => {
      choose(index)
      close(true)
    }
    choice.onkeydown = (event) => navigate(event, index)
  })
  // Keep keyboard focus on a choice when clicking the divider or padding.
  menu.onmousedown = (event) => {
    if (event.target === menu || event.target instanceof HTMLHRElement) event.preventDefault()
  }
  function dismiss(event: Event) {
    if (!opener || !(event.target instanceof Node)) return
    if (!menu.contains(event.target) && !opener.contains(event.target)) close()
  }
  document.addEventListener('pointerdown', dismiss, true)
  document.addEventListener('focusin', dismiss)
  window.addEventListener('resize', () => close())
  $('#settings').addEventListener('close', () => close())
  choose(choices.findIndex((choice) => choice.value === initial))

  function openFromLink() {
    if (location.hash === '#lighting' && !opener && !document.querySelector('dialog[open]')) {
      open(triggers[0])
    }
  }
  window.addEventListener('hashchange', openFromLink)
  // Let the browser finish focusing the fragment before focusing the chosen item.
  if (location.hash === '#lighting') {
    window.addEventListener('pageshow', openFromLink, { once: true })
  }
}
