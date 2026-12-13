import { $ } from '../../shared/dom.js'

const dialog = $<HTMLDialogElement>('#settings')
const settingsTab = $('#settings-tab')
const creditsTab = $('#credits-tab')
const credits = $('#credits')

function activate(tab: HTMLElement) {
  for (const button of [settingsTab, creditsTab]) {
    const active = tab === button
    button.setAttribute('aria-selected', String(active))
    button.tabIndex = active ? 0 : -1
    $('#' + button.getAttribute('aria-controls'), dialog).hidden = !active
  }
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

$('pre', credits).textContent = $('#session-credits').textContent
