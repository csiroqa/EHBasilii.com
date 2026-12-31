import { bindExcerpt } from './folio-selection.js'

// A single canvas is both the proof and the exported page.
(() => {
  let typeset, paint, encodePage
  const host = document.querySelector('#folio')
  const article = document.querySelector('article #content')
  if (!host || !article) return
  const {title, summary, source, mark, author, rights} = host.dataset
  const lang = document.documentElement.lang
  const t = (zh, en) => lang.startsWith('zh') ? zh : en
  const open = host.querySelector('button')
  const dialog = document.createElement('dialog')
  dialog.id = 'folio-proof'
  dialog.setAttribute('aria-labelledby','folio-heading')
  dialog.innerHTML = `
    <header><strong id="folio-heading">${t('製箋','Share as image')}</strong>
      <button data-close aria-label="${t('關閉','Close')}">×</button></header>
    <div class="proof-grid">
      <div class="proof-paper"><canvas width="1440" height="1920"></canvas>
        <div class="proof-pages"><button data-prev aria-label="${t('上一頁','Previous')}">‹</button>
          <output></output><button data-next aria-label="${t('下一頁','Next')}">›</button></div>
      </div>
      <section>
        <label>${t('內容','Content')}<select id="folio-mode">
          <option value="selection">${t('選文','Selection')}</option>
          <option value="article">${t('全文文字','Article text')}</option>
          <option value="cover">${t('題簽 · 摘要','Cover · Summary')}</option>
        </select></label>
        <label>${t('畫幅','Format')}<select id="folio-format">
          <option value="auto">${t('自動','Automatic')}</option>
          <option value="1440">${t('方箋','Square')} · 1:1</option>
          <option value="1920">${t('書頁','Page')} · 3:4</option>
          <option value="2160">${t('長箋','Tall')} · 2:3</option>
          <option value="1280">${t('橫帖','Landscape')} · 3:2</option>
          <option value="1080">${t('寬幅','Wide')} · 16:9</option>
        </select></label>
        <label>${t('紙墨','Palette')}<select id="folio-theme">
          <option>${t('宣紙 · 花青','Paper · Indigo')}</option>
          <option>${t('硯石 · 泥金','Slate · Gold')}</option>
          <option>${t('素箋 · 朱砂','Ivory · Cinnabar')}</option>
        </select></label>
        <label>${t('疏密','Spacing')}<select id="folio-density">
          <option>${t('疏朗','Airy')}</option><option selected>${t('均衡','Balanced')}</option>
          <option>${t('緊湊','Compact')}</option>
        </select></label>
        <label>${t('風格','Style')}<select id="folio-style">
          <option value="quiet">${t('素雅','Quiet')}</option>
          <option value="bold">${t('醒目','Bold')}</option>
          <option value="classic">${t('古典','Classical')}</option>
        </select></label>
        <details><summary>${t('版面與輸出','Layout & export')}</summary>
          ${[['body',t('正文字重','Body weight')],['head',t('標題／出處','Title / credit')]].map(([role,label])=>
            `<label>${label}<select id="folio-${role}-weight">
              <option value="">${t('隨風格','From style')}</option>
              <option value="400">${t('常規','Regular')} · 400</option>
              <option value="700">${t('粗體','Bold')} · 700</option>
            </select></label>`).join('')}
          <fieldset class="folio-fonts"><legend>${t('本機字體','Local fonts')}</legend>
            ${[['han',t('中日文','CJK')],['latin',t('西文','Latin')],['greek',t('希臘文','Greek')]].map(([key,label])=>
              `<label>${label}<input type="text" id="folio-${key}" maxlength="100" autocomplete="off" placeholder="${t('跟隨風格','From style')}"></label>`).join('')}
            <small>${t('填入完整字體名稱或 PostScript 名稱，按 Enter 套用。留空恢復預設。','Enter a full or PostScript font name. Press Enter to apply. Clear to reset.')}</small>
            <small id="folio-font-note" aria-live="polite"></small>
          </fieldset>
          <label>${t('短對句直排','Vertical Han couplets')}<input type="checkbox" id="folio-vertical"></label>
          <label>${t('首字下沉','Drop cap')}<input type="checkbox" id="folio-drop"></label>
          <label>${t('對齊','Align')}<select id="folio-align">
            <option value="auto">${t('自動','Automatic')}</option>
            <option value="left">${t('靠左','Left')}</option>
            <option value="center">${t('居中','Center')}</option>
          </select></label>
          <label>${t('留白','Margins')}<select id="folio-inset">
            <option value="0">${t('標準','Standard')}</option>
            <option value="60">${t('寬裕','Generous')}</option>
            <option value="-40">${t('收窄','Narrow')}</option>
          </select></label>
          <label>${t('解析度','Scale')}<select id="folio-scale">
            <option value="0.75">75%</option><option selected value="1">100%</option><option value="1.5">150%</option>
          </select></label>
          <label>${t('智慧排版','Smart layout')}<input type="checkbox" id="folio-editorial" checked></label>
          <label>${t('山水小景','Landscape vignette')}<input type="checkbox" id="folio-view-on" checked></label>
          <label>${t('篇尾紋飾','Ornament')}<input type="checkbox" id="folio-stamp" checked></label>
          <label>${t('顯示來源','Show source')}<input type="checkbox" id="folio-source" checked></label>
          <label>${t('無損優化','Optimize PNG')}<input type="checkbox" id="folio-optimize" checked></label>
          <label>${t('嵌入 EXIF 與出處','Embed EXIF & credits')}<input type="checkbox" id="folio-meta" checked></label>
        </details>
        <small></small><div role="status"></div>
      </section>
    </div>
    <footer><button data-copy>${t('複製本頁','Copy page')}</button>
      <button data-share>${t('分享本頁','Share page')}</button>
      <button data-save>${t('保存本頁 PNG','Save page PNG')}</button></footer>`
  document.body.append(dialog)
  const get = selector => dialog.querySelector(selector)
  const [mode, format, theme, density] = dialog.querySelectorAll('select')
  const align = get('#folio-align'), inset = get('#folio-inset'), scale = get('#folio-scale')
  const stampOn = get('#folio-stamp'), sourceOn = get('#folio-source')
  const meta = get('#folio-meta'), optimize = get('#folio-optimize')
  if (!window.CompressionStream) {
    optimize.checked = false
    optimize.disabled = true
  }
  const canvas = get('canvas')
  const ctx = canvas.getContext('2d', {willReadFrequently:true})
  const status = get('[role=status]')
  const copy = get('[data-copy]'), save = get('[data-save]'), share = get('[data-share]')
  const prev = get('[data-prev]'), next = get('[data-next]')
  const ornament = new Image()
  const siteMark = new Image()
  const viewOn = get('#folio-view-on')
  const landscapes = new Map()
  async function landscape() {
    const dark = theme.selectedIndex === 1
    if (landscapes.has(dark)) return landscapes.get(dark)
    const svg = host.querySelector('template').content.querySelector('svg').cloneNode(true)
    svg.setAttribute('width',1920)
    svg.setAttribute('height',960)
    svg.style.color = dark ? '#a6c6ba' : '#344f4c'
    svg.style.setProperty('--book-seal', dark ? '#dc997c' : '#983f32')
    const image = new Image()
    const xml = new XMLSerializer().serializeToString(svg)
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
    await image.decode()
    landscapes.set(dark,image)
  }
  let quoted = false
  let markReady
  // Restrict local faces to their script so a CJK font's Latin glyphs never
  // displace a separately chosen Latin face. No font inventory is requested.
  const ranges = {
    han:'U+2E00-9FFF,U+F900-FAFF,U+FF01-FFEF,U+20000-323AF',
    latin:'U+0020-02FF,U+1E00-1EFF,U+2000-206F',
    greek:'U+0370-03FF,U+1F00-1FFF'
  }
  const localFaces = new Map()
  let serial = 0
  async function localFonts(needsBold) {
    const names = [], notes = []
    for (const [key,unicodeRange] of Object.entries(ranges)) {
      const input = get('#folio-'+key)
      const name = input.value.trim()
      const old = localFaces.get(key)
      if (old?.name!==name) {
        old?.faces.forEach(face=>document.fonts.delete(face))
        localFaces.delete(key)
      }
      if (!name) continue
      let entry = localFaces.get(key)
      if (!entry) {
        const alias = 'FolioLocal'+(++serial)
        entry = {name,alias,faces:[]}
        localFaces.set(key,entry)
        const regular = name.replace(/[- ]Regular$/i,'')
        entry.ready = Promise.all([['400',[name,regular+' Regular']],['700',[regular+' Bold',regular+'-Bold']]].map(async ([weight,variants])=>{
          const src = variants.map(v=>'local("'+CSS.escape(v)+'")').join(',')
          try {
            const face = await new FontFace(alias,src,{weight,unicodeRange}).load()
            if (localFaces.get(key)===entry) {
              entry.faces.push(face)
              document.fonts.add(face)
            }
          } catch { /* Missing or blocked local face. Keep the site stack. */ }
        }))
      }
      await entry.ready
      if (!entry.faces.some(face=>face.weight==='400')) {
        notes.push(name+t(' 未找到或無法存取，已用站內字體。',' unavailable. Using site fonts.'))
      } else {
        names.push(entry.alias)
        if (needsBold && entry.faces.length===1) notes.push(name+t(' 未找到獨立粗體。',' has no matching bold face.'))
      }
    }
    return {names,notes}
  }
  for (const input of dialog.querySelectorAll('.folio-fonts input')) {
    input.onkeydown = e => { if (e.key==='Enter' && !e.isComposing) { e.preventDefault(); input.blur() } }
  }
  let excerpt = '', pages = [], page = 0, revision = 0, file
  const tidy = text => text.replace(/\r/g,'').replace(/\n\s*\n/g,'\n\n').trim()
  bindExcerpt(article, open, document.querySelector('#folio-select'), dialog, selection => {
    excerpt = tidy(selection?.text || '')
    quoted = !!selection?.quoted
    mode.options[0].disabled = !excerpt
    mode.value = excerpt ? 'selection' : 'article'
    dialog.showModal()
    compose()
  })
  get('[data-close]').onclick = () => dialog.close()
  dialog.onclose = () => { revision++; file = null }
  let manualView = false
  dialog.onchange = event => {
    if (event.target===viewOn) manualView = true
    if (event.target===get('#folio-style') && !manualView) viewOn.checked = event.target.value==='quiet'
    if (pages.length && [meta,optimize].includes(event.target)) {
      busy()
      exportPage(++revision,page)
    } else if (pages.length && [stampOn,sourceOn,scale].includes(event.target)) draw(page)
    else compose(event.target === theme || event.target === viewOn)
  }
  prev.onclick = () => draw(--page)
  next.onclick = () => draw(++page)
  open.hidden = false

  let layout
  function busy() {
    file = null
    status.textContent = t('正在製箋…','Preparing image…')
    copy.disabled = save.disabled = share.disabled = true
  }
  async function compose(keepPage = false) {
    const current = ++revision
    busy()
    prev.disabled = next.disabled = true
    pages = []
    const cover = mode.value === 'cover'
    let text = mode.value === 'selection' ? excerpt : cover ? tidy(summary) : tidy(article.innerText)
    get('small').textContent = mode.value === 'article' ? t('純文字排版，圖表與原有格式不隨附。','Text only. Figures and formatting are omitted.') : ''
    try {
      if (!typeset) {
        const engine = await import(host.dataset.engine)
        if (current !== revision) return
        ;({typeset, paint, encodePage} = engine)
      }
      if (!markReady) {
        ornament.src = mark
        siteMark.src = new URL('site-mark.svg', ornament.src).href
        markReady = Promise.allSettled([ornament.decode(),siteMark.decode()])
      }
      const style = get('#folio-style').value
      const bold = style==='bold'
      const han = lang.startsWith('ja') ? '"Source Han Serif JP"' : bold ? '"Source Han Sans SC"' : '"Source Han Serif SC"'
      const latin = bold ? '"Source Sans 3"' : style==='quiet' && /^(zh|ja)/.test(lang) ? '"Source Serif 4"' : '"Gentium Book Plus"'
      const bodyWeight = Number(get('#folio-body-weight').value) || (bold && !cover ? 700 : 400)
      const headWeight = Number(get('#folio-head-weight').value) || (cover || style==='quiet' ? 700 : 400)
      const {names,notes} = await localFonts(bodyWeight===700 || headWeight===700)
      if (current!==revision) return
      get('#folio-font-note').textContent = notes.join(' ')
      const family = [...names,latin,'"Gentium Book Plus"','"Source Serif 4"',han,bold ? 'sans-serif' : 'serif']
        .filter((value,index,list)=>list.indexOf(value)===index).join(',')
      await Promise.all([document.fonts.load(bodyWeight+' 48px '+family, text),
        document.fonts.load(headWeight+' 48px '+family, title),
        document.fonts.load('italic '+bodyWeight+' 40px "Gentium Book Plus"',text.slice(0,140)),
        document.fonts.load(bodyWeight+' 40px "Gentium Book Plus"',text.slice(0,140)),
        viewOn.checked && landscape().catch(()=>{}),
        document.fonts.load('italic 40px "Gentium Book Plus"','Orchestration'+text.slice(0,140)),
        document.fonts.load('40px "Gentium Book Plus"','¶'+text.slice(0,140)),
        document.fonts.load('700 40px "Gentium Book Plus"','EHBasilii'),
        document.fonts.load('29px "Source Serif 4"', 'EHBASILII.COM'), markReady])
      if (revision !== current) return
      if (!text && !cover) throw Error('empty')
      const collect = selector => new Set([...article.querySelectorAll(selector)]
        .map(el=>el.innerText.trim().replaceAll('\u00ad','')))
      const headings = cover ? null : collect('h2')
      const quotes = cover ? null : collect('blockquote p')
      // Reuse the article's dictionary when the site loader has activated it.
      const engine = window.Hyphenopoly?.hyphenators?.[lang.split('-')[0]]
      if (engine && !text.includes('\u00ad')) {
        try {
          const hyphenate = await Promise.race([engine,new Promise(resolve=>setTimeout(resolve,300))])
          if (hyphenate) {
            const candidate = hyphenate(text,'.single .content p')
            const visible = s => s.replace(/[\u00ad\u200b]/g,'')
            if (typeof candidate === 'string' && visible(candidate) === visible(text)) text = candidate
          }
        } catch { /* Keep original break opportunities if the dictionary is unavailable. */ }
      }
      if (current !== revision) return
      layout = typeset(ctx, {family,style,bodyWeight,headWeight,upright:get('#folio-vertical').checked,drop:get('#folio-drop').checked,lang,title,text,cover,editorial:get('#folio-editorial').checked,illustrated:viewOn.checked && landscapes.has(theme.selectedIndex===1),headings,quotes,quoted:mode.value==='selection' && quoted,format:format.value,
        density:density.selectedIndex,inset:Number(inset.value),align:align.value})
      pages = layout.pages
      page = keepPage ? Math.min(page,pages.length-1) : 0
      draw(page)
    } catch {
      status.textContent = t('無法排版，請檢查字體或重新選文。','Check fonts or select text again.')
    }
  }

  function draw(index) {
    const current = ++revision
    busy()
    const [paper, ink, accent] = [
      ['#faf8f1','#2d2822','#425d70'],
      ['#1c1e1d','#eee7d8','#ceb47c'],
      ['#fdfcf9','#242321','#993f30']
    ][theme.selectedIndex]
    paint(ctx,layout,index,{colors:[paper,ink,accent],zoom:Number(scale.value),
      landscape:landscapes.get(theme.selectedIndex===1),siteMark,ornament:stampOn.checked ? ornament : null,source:sourceOn.checked})
    const pageNumber = (index+1)+' / '+pages.length
    const lines = pages[index].map(row=>row.line)
    if (!index && layout.initial) lines[0] = layout.initial.letter+lines[0]
    prev.disabled = index === 0
    next.disabled = index === pages.length-1
    get('output').textContent = pageNumber+'　'+canvas.width+' × '+canvas.height
    canvas.setAttribute('aria-label',title+' '+lines.join('\n'))
    exportPage(current,index)
  }

  function exportPage(current,index) {
    const pageNumber = (index+1)+' / '+pages.length
    const fields = meta.checked ? {
      Title:title, Author:author, Source:source, Copyright:rights,
      Software:'EHBasilii Folio', 'Creation Time':new Date().toISOString(), Description:pageNumber
    } : null
    encodePage(canvas,fields,optimize.checked,() => current === revision).then(blob => {
      if (current !== revision) return
      if (!blob) {
        status.textContent = t('無法生成圖片','Image creation failed')
        return
      }
      file = new File([blob], title.replace(/[\\/:*?"<>|]/g,'-')+'-'+String(index+1).padStart(2,'0')+'.png',{type:'image/png'})
      status.textContent = (file.size / 1024).toFixed(1)+' KiB'
      share.hidden = !navigator.canShare?.({files:[file]})
      copy.hidden = !navigator.clipboard?.write || !window.ClipboardItem
      copy.disabled = save.disabled = share.disabled = false
    }).catch(() => {
      if (current === revision) status.textContent = t('生成失敗，請降低解析度。','Try a lower resolution.')
    })
  }
  save.onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),30000)
  }
  copy.onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({'image/png':file})])
      status.textContent = t('已複製本頁','Page copied')
    } catch { status.textContent = t('無法複製，請保存圖片。','Could not copy. Save the PNG instead.') }
  }
  share.onclick = async () => {
    try { await navigator.share({title,files:[file]}) }
    catch (error) {
      if (error.name !== 'AbortError') status.textContent = t('請保存後分享。','Save the PNG to share it.')
    }
  }
})()
