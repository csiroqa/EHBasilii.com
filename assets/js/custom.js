// Give exactly one visible heading a shared identity during home ↔ article navigation.
function shareTitle(event, url) {
  const transition = event.viewTransition
  if (!transition || !url || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return
  const other = new URL(url)
  if (other.origin !== location.origin || other.hash || location.hash) return

  const home = document.querySelector('.header-title-link')
  const title = home && new URL(home.href).pathname === other.pathname
    ? document.querySelector('article.page.single h1.single-title')
    : Array.from(document.querySelectorAll('.home .summary .single-title a'))
        .find(link => link.pathname === other.pathname)?.parentElement
  if (!title) return
  const box = title.getBoundingClientRect()
  if (!box.width || box.top < 0 || box.bottom > innerHeight) return
  title.style.viewTransitionName = 'folio-title'
  const done = event.type === 'pageswap' ? transition.finished : transition.ready
  const clear = () => title.style.removeProperty('view-transition-name')
  done.then(clear, clear)
}

window.addEventListener('pageswap', event => shareTitle(event, event.activation?.entry?.url))
window.addEventListener('pagereveal', event => shareTitle(event, window.navigation?.activation?.from?.url))

// Use FixIt's public API so its storage, events, icons and charts stay in sync.
const allowMotion = matchMedia('(prefers-reduced-motion: no-preference)')
const root = document.documentElement
let changingTheme = false
document.addEventListener('click', event => {
  const button = event.target.closest?.('button.theme-switch')
  const site = window.fixit
  if (!button || !allowMotion.matches || !document.startViewTransition ||
      !site?.setThemeMode || event.defaultPrevented) return
  if (changingTheme) {
    event.stopPropagation()
    return
  }
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[site.themeMode]
  const dark = next === 'dark' || (next === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  if (!next || dark === site.isDark) return
  const rect = button.getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  root.style.setProperty('--ink-origin', x + 'px ' + y + 'px')
  root.style.setProperty('--ink-radius', Math.ceil(radius) + 'px')
  root.classList.add('ink-switch')
  changingTheme = true
  const clear = () => {
    root.classList.remove('ink-switch')
    root.style.removeProperty('--ink-origin')
    root.style.removeProperty('--ink-radius')
    changingTheme = false
  }
  try {
    const transition = document.startViewTransition(() => site.setThemeMode(next))
    event.stopPropagation()
    transition.finished.then(clear, clear)
  } catch {
    clear() // Leave the original FixIt button listener in control.
  }
}, true)
