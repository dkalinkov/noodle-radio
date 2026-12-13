import { $ } from '../../shared/dom.js'

const dialog = $<HTMLDialogElement>('#settings')
const settingsTab = $('#settings-tab')
const creditsTab = $('#credits-tab')
const credits = $('#credits')
const notice = $<HTMLSelectElement>('#notice')
const notices = $<HTMLDetailsElement>('#notices')

function placePicker() {
  if (!notices.open || credits.hidden) return
  notices.style.setProperty('--picker-top', $('summary', notices).offsetHeight + 'px')
}

function activate(tab: HTMLElement) {
  for (const button of [settingsTab, creditsTab]) {
    const active = tab === button
    button.setAttribute('aria-selected', String(active))
    button.tabIndex = active ? 0 : -1
    $('#' + button.getAttribute('aria-controls'), dialog).hidden = !active
  }
  placePicker()
  tab.focus()
}

for (const tab of [settingsTab, creditsTab]) {
  tab.onclick = () => activate(tab)
  tab.onkeydown = (event) => {
    if (event.key === 'Home') activate(settingsTab)
    else if (event.key === 'End') activate(creditsTab)
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      activate(tab === settingsTab ? creditsTab : settingsTab)
    } else return
    event.preventDefault()
  }
}

$('#info').onclick = () => {
  dialog.showModal()
  activate(settingsTab)
  $('#preferences').scrollTop = 0
}

for (const link of credits.querySelectorAll('a')) {
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
}

// Keep the full notices in the offline file. Only lay out the requested one.
function readNotice() {
  placePicker()
  $('pre', notices).textContent = $('#' + notice.value).textContent
  credits.scrollTop = notices.offsetTop
}
notice.onchange = readNotice
window.addEventListener('resize', placePicker)
for (const section of credits.querySelectorAll('details')) {
  section.ontoggle = () => {
    if (!section.open || credits.hidden) return
    if (section === notices) readNotice()
    else if (section.offsetTop + section.offsetHeight > credits.scrollTop + credits.clientHeight) {
      credits.scrollTop = section.offsetTop
    }
  }
}
