import { SearchModule as FixItSearch } from './search/index'

// Keep FixIt's dialog, keyboard handlers and engine. Only defer the two libraries.
export class SearchModule extends FixItSearch {
  setup() {
    const sources = Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="application/x-fixit-search"]'))
    if (!sources.length) return super.setup()

    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    const pending = new Map<string, Promise<void>>()
    const load = (source: HTMLScriptElement) => {
      if (!pending.has(source.src)) {
        pending.set(source.src, new Promise((resolve, reject) => {
          const script = document.createElement('script')
          script.src = source.src
          script.integrity = source.integrity
          script.onload = () => resolve()
          script.onerror = () => {
            pending.delete(source.src)
            script.remove()
            reject(new Error('Search library unavailable: ' + source.src))
          }
          document.head.append(script)
        }))
      }
      return pending.get(source.src)
    }
    let opening = false
    const open = async (trigger: HTMLElement) => {
      if (opening) return
      opening = true
      trigger.setAttribute('aria-busy', 'true')
      try {
        await Promise.all(sources.map(load))
        listeners.abort()
        super.setup()
        trigger.click()
      } catch (error) {
        console.error(error)
      } finally {
        opening = false
        trigger.removeAttribute('aria-busy')
      }
    }
    const triggers = document.querySelectorAll<HTMLElement>('.search-trigger')
    triggers.forEach(trigger => trigger.addEventListener('click', () => open(trigger), options))
    document.addEventListener('keydown', event => {
      if (triggers.length && (event.ctrlKey || event.metaKey) && event.key === 'k') {
        event.preventDefault()
        open(triggers[0])
      }
    }, options)
  }
}
