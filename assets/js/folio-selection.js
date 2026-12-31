// Keep the live selection separate from the text frozen for the proof.
function readSelection(article) {
  const selection = document.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  const node = range.commonAncestorContainer
  if (!article.contains(node)) return
  const parent = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement
  // Retain hard line breaks in verse, rendered block boundaries elsewhere.
  const text = node.nodeType === Node.TEXT_NODE && parent.closest('p')
    ? range.toString() : selection.toString()
  if (text.trim()) return {range, text, quoted: !!parent.closest('blockquote')}
}

function position(article, button, range, touch) {
  const viewport = window.visualViewport
  const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0
  const right = left + (viewport?.width || document.documentElement.clientWidth)
  const bottom = top + (viewport?.height || innerHeight)
  const rects = [...range.getClientRects()].filter(r =>
    r.width && r.height && r.bottom > top && r.top < bottom && r.right > left && r.left < right)
  if (!rects.length) return false
  const first = rects[0], last = rects[rects.length - 1]
  const body = article.getBoundingClientRect()
  const margin = !touch && body.left - left >= 175 && bottom - top > 240
  button.toggleAttribute('data-margin', margin)
  const w = button.offsetWidth, h = button.offsetHeight
  if (w + 16 > right - left || h + 16 > bottom - top) return false
  let x, y
  if (margin) {
    x = body.left - w - 24
    y = Math.max(top + 68, (first.top + last.bottom - h) / 2)
  } else if (touch) {
    x = (left + right - w) / 2
    y = bottom - h - 16 - parseFloat(getComputedStyle(button).marginBottom)
    if (last.bottom + 42 > y && first.top > top + h + 84) y = top + 56
  } else {
    const above = first.top >= top + h + 18
    const anchor = above ? first : last
    x = (anchor.left + anchor.right - w) / 2
    y = above ? first.top - h - 10 : last.bottom + 10
    // A selection can span the whole viewport. Use the margin when possible.
    if (y + h > bottom - 8) x = right - w - 12
  }
  button.style.left = Math.max(left + 8, Math.min(right - w - 8, x)) + 'px'
  button.style.top = Math.max(top + 8, Math.min(bottom - h - 8, y)) + 'px'
  return true
}

export function bindExcerpt(article, open, button, dialog, compose) {
  const excerpt = button.querySelector('[data-excerpt]')
  const mark = button.querySelector('[data-highlight]')
  const updateMarker = bindMarker(article, mark)
  const copy = button.querySelector('[data-copy-text]')
  const feedback = copy.querySelector('span')
  const original = feedback.textContent
  let reset
  copy.hidden = !navigator.clipboard?.writeText
  copy.onclick = async () => {
    const selected = current
    if (!selected) return
    let message
    try {
      await navigator.clipboard.writeText(selected.text)
      message = copy.dataset.ok
    } catch {
      message = copy.dataset.error
    }
    if (selected !== current || !visible()) return
    clearTimeout(reset)
    feedback.textContent = message
    reposition()
    reset = setTimeout(() => {
      feedback.textContent = original
      reposition()
    }, 1400)
  }
  button.addEventListener('mousedown', event => event.preventDefault())
  mark.addEventListener('click', dismiss)
  const native = typeof button.showPopover === 'function'
  const visible = () => native ? button.matches(':popover-open') : !button.hidden
  let pointer, touch = false, frame, current
  if (native) button.hidden = false

  function dismiss() {
    cancelAnimationFrame(frame)
    if (native) button.hidePopover()
    else button.hidden = true
    current = null
  }
  function refresh() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (dialog.open || pointer != null) return
      clearTimeout(reset)
      feedback.textContent = original
      current = readSelection(article)
      if (!current) return dismiss()
      updateMarker?.(current.range)
      button.toggleAttribute('data-touch', touch)
      if (!visible()) {
        if (native) button.showPopover()
        else button.hidden = false
      }
      if (!position(article, button, current.range, touch)) dismiss()
    })
  }
  function reposition() {
    if (!visible() || !current) return
    if (!position(article, button, current.range, touch)) dismiss()
  }
  document.addEventListener('pointerdown', event => {
    if (!event.isPrimary || button.contains(event.target)) return
    dismiss()
    if (!article.contains(event.target) || event.button !== 0) return
    touch = event.pointerType === 'touch'
    pointer = event.pointerId
  }, true)
  function release(event) {
    if (pointer !== event.pointerId) return
    pointer = null
    refresh()
  }
  document.addEventListener('pointerup', release, true)
  document.addEventListener('pointercancel', release, true)
  window.addEventListener('blur', () => { pointer = null; dismiss() })
  document.addEventListener('selectionchange', refresh)
  document.addEventListener('scroll', reposition, {capture:true, passive:true})
  window.addEventListener('resize', reposition)
  window.visualViewport?.addEventListener('resize', reposition)
  window.visualViewport?.addEventListener('scroll', reposition)
  document.addEventListener('keydown', event => {
    if (dialog.open) return
    if (event.shiftKey && event.key.startsWith('Arrow')) touch = false
    if (event.key === 'Escape' && (!native || !visible())) dismiss()
    if (event.key === 'Tab' && visible() && !event.shiftKey && !event.defaultPrevented &&
        (document.activeElement === document.body || article.contains(document.activeElement))) {
      event.preventDefault()
      const first = button.querySelector('button:not([hidden])')
      first.focus({preventScroll:true})
    }
  })
  for (const trigger of [open, excerpt]) {
    trigger.addEventListener('mousedown', event => event.preventDefault())
    trigger.addEventListener('click', () => {
      const selected = trigger === excerpt ? current : readSelection(article)
      dismiss()
      if (selected || trigger === open) compose(selected)
    })
  }
}

// Store text offsets and verify the original wording before restoring a mark.
// Highlight ranges leave the article DOM, clipboard and exported text intact.
function bindMarker(article, action) {
  if (!window.Highlight || !window.CSS?.highlights) return
  const key = 'folio:marks:' + location.pathname
  const layer = new Highlight()
  CSS.highlights.set('folio-marker', layer)
  const label = action.querySelector('span')
  let marks = [], target

  function render() {
    layer.clear()
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT)
    let offset = 0, node = walker.nextNode()
    function boundary(pos, start) {
      while (node && (start ? offset + node.length <= pos : offset + node.length < pos)) {
        offset += node.length
        node = walker.nextNode()
      }
      return node && [node, pos - offset]
    }
    for (const [a,b] of marks) {
      const from = boundary(a,true), to = boundary(b,false)
      if (!from || !to) break
      const range = new Range()
      range.setStart(...from)
      range.setEnd(...to)
      layer.add(range)
    }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]')
    const text = article.textContent
    let end = 0
    for (const [a,b,quote] of saved) {
      if (Number.isInteger(a) && Number.isInteger(b) && a >= end && b > a &&
          b <= text.length && text.slice(a,b) === quote) {
        marks.push([a,b])
        end = b
      }
    }
    render()
  } catch { /* Storage may be disabled. Keep in-memory marking available. */ }

  action.onclick = () => {
    if (!target) return
    let {start, end, remove} = target
    const next = []
    for (const [a,b] of marks) {
      if (b < start || a > end) next.push([a,b])
      else if (remove) {
        if (a < start) next.push([a,start])
        if (b > end) next.push([end,b])
      } else {
        start = Math.min(start,a)
        end = Math.max(end,b)
      }
    }
    if (!remove) next.push([start,end])
    marks = next.sort((a,b) => a[0]-b[0])
    render()
    try {
      const text = article.textContent
      if (marks.length) localStorage.setItem(key, JSON.stringify(marks.map(([a,b]) => [a,b,text.slice(a,b)])))
      else localStorage.removeItem(key)
    } catch { /* Session only. */ }
    document.getSelection().removeAllRanges()
  }
  return range => {
    const prefix = range.cloneRange()
    prefix.selectNodeContents(article)
    prefix.setEnd(range.startContainer,range.startOffset)
    const start = prefix.toString().length, end = start + range.toString().length
    const remove = marks.some(([a,b]) => a <= start && b >= end)
    target = {start,end,remove}
    label.textContent = remove ? action.dataset.remove : action.dataset.add
    action.hidden = start === end
  }
}
