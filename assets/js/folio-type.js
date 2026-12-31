// Measurements use design pixels. Device resolution changes only the final transform.
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const couplet = /^(\p{Script=Han}{5}|\p{Script=Han}{7})，(\p{Script=Han}{5}|\p{Script=Han}{7})[。！？]$/u
const total = rows => rows.reduce((n,r) => n + 1 + r.before, 0)

// Separate possible breaks from the glyphs that will actually be printed.
// Soft hyphens acquire ink only when that break wins.
export function breakLines(text, measure, width, balanced, segments, inset = 0) {
  const {glyphs,words} = segments
  const boundaries = new Set()
  if (words && cjk.test(text)) {
    for (const part of words.segment(text)) boundaries.add(part.index)
  }
  const units = []
  let previous = '', space = '', pending = '', offset = 0
  const glue = /[\u00a0\u202f\u2060\u2011\ufeff]/u
  const noStart = /^[、。，．！？：；％）］｝」』】〉》〕〗〙〛〟’”»…,.!?;:%\])}ーぁぃぅぇぉっゃゅょァィゥェォッャュョ]/u
  const noEnd = /^[（［｛「『【〈《〔〖〘〚〝‘“«([{￥$£€]/u
  for (const ch of glyphs(text)) {
    const at = offset
    offset += ch.length
    if (ch === '\u00ad' || ch === '\u200b') { pending = ch; continue }
    if (/^[ \t\r\n]+$/.test(ch)) { space = ' '; continue }
    const prev = units.at(-1)
    const east = cjk.test(ch) || cjk.test(previous)
    const allowed = space || pending || east || /[-‐/，。；：！？、）》」』】]/u.test(previous)
    const locked = (previous === '—' && !space) || glue.test(previous+ch) || noEnd.test(previous) || noStart.test(ch) ||
      (previous === '—' && ch === '—') || (previous === '…' && ch === '…')
    if (prev && (!allowed || locked)) {
      prev.text += space+ch
    } else {
      if (prev) {
        prev.hyphen = pending === '\u00ad'
        prev.penalty = prev.hyphen ? .055 : !space && east && boundaries.size && !boundaries.has(at) ? .024 : 0
      }
      units.push({text:ch,space,penalty:0})
    }
    previous = ch
    pending = space = ''
  }
  const parts = []
  for (const unit of units) {
    if (measure(unit.text) <= width) { parts.push(unit); continue }
    // Emergency breaks are confined to a single over-wide word or URL.
    const chars = glyphs(unit.text)
    chars.forEach((ch,i) => parts.push({...unit,text:ch,space:i ? '' : unit.space,
      hyphen:i===chars.length-1 && unit.hyphen,penalty:i===chars.length-1 ? unit.penalty : .9}))
  }
  const n = parts.length
  const best = Array(n+1).fill(Infinity), next = [], lines = []
  best[n] = 0
  const blank = measure(' '), dash = measure('-')
  for (const part of parts) part.advance = measure(part.text)
  for (let i=n-1;i>=0;i--) {
    let advance = 0, line = ''
    for (let j=i;j<n;j++) {
      const part = parts[j]
      advance += part.advance + (j>i && part.space ? blank : 0)
      line += (j>i ? part.space : '') + part.text
      if (advance>width*1.05 && j>i) break
      const last = j===n-1
      const hyphen = !last && part.hyphen
      const candidate = line + (hyphen ? '-' : '')
      const estimate = advance + (hyphen ? dash : 0)
      const actual = estimate > width*.9 ? measure(candidate) : estimate
      if (actual > width && j>i) continue
      const fraction = actual/width
      const slack = last && !balanced ? Math.max(0,.46-fraction)*1.9 : 1-fraction
      const phrase = /[，。、；：！？,;:.!?]$/u.test(part.text)
      const penalty = last ? 0 : part.penalty + (hyphen && lines[j+1]?.endsWith('-') ? .12 : 0)
      const cost = .18 + slack*slack + best[j+1] + penalty - (phrase ? .022 : 0)
      if (cost >= best[i] || (j>i && measure(candidate)>width)) continue
      best[i] = cost
      next[i] = j+1
      lines[i] = candidate
    }
  }
  // The initial occupies exactly two baselines. Use the full-width solution
  // for the remaining lines, then optimise only the two indented lines.
  const result = []
  let first = 0
  if (inset) {
    const limit = width-inset
    let score = Infinity
    function candidates(start,visit) {
      let line = ''
      for (let j=start;j<n;j++) {
        line += (j===start ? '' : parts[j].space) + parts[j].text
        const candidate = line + (parts[j].hyphen ? '-' : '')
        const length = measure(candidate)
        if (length>limit) break
        if (length>limit*.5) visit(j+1,candidate,(1-length/limit)**2+parts[j].penalty)
      }
    }
    candidates(0,(second,a,c1) => {
      candidates(second,(rest,b,c2) => {
        const cost = c1+c2+best[rest] + (a.endsWith('-') && b.endsWith('-') ? .4 : 0)
          + (b.endsWith('-') && lines[rest]?.endsWith('-') ? .35 : 0)
        if (cost>=score || rest===n) return
        score = cost
        result.splice(0,2,a,b)
        first = rest
      })
    })
    if (!first) return []
  }
  for (let i=first;i<n;i=next[i]) result.push(lines[i])
  return result
}

// Penalise a lone line at either side of a page turn. A paragraph space
// belongs between paragraphs, never at the top of the next page.
function paginate(rows, capacity) {
  const n = rows.length
  const cost = Array(n+1).fill(Infinity), next = []
  cost[n] = 0
  for (let i=n-1;i>=0;i--) {
    let used = 0
    for (let j=i;j<n;j++) {
      used += 1 + (j===i ? 0 : rows[j].before)
      if (used > capacity+.001) break
      const last = j===n-1
      const split = !last && !rows[j+1].before
      const orphan = split && (i===j || rows[j].before || j+2===n || rows[j+2]?.before)
      const score = cost[j+1] + (!last && rows[j].heading ? 8 : 0) + 10 + (capacity-used)**2 / capacity *
        (last ? .32 : 1) + (orphan ? 4 : split ? .45 : 0) + (last && i===j ? 5 : 0)
      if (score < cost[i]) { cost[i] = score; next[i] = j+1 }
    }
  }
  const pages = []
  for (let i=0;i<n;i=next[i]) {
    if (!next[i]) throw Error('No room for text')
    const page = rows.slice(i,next[i])
    page[0] = {...page[0],before:0}
    pages.push(page)
  }
  return pages.length ? pages : [[]]
}

export function typeset(ctx, {family,style="quiet",bodyWeight=400,headWeight=400,upright=false,drop=false,lang,title,text,cover,editorial,illustrated,format,density,inset,align,headings,quotes,quoted}) {
  const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter(lang,{granularity:'grapheme'})
  const glyphs = s => segmenter ? Array.from(segmenter.segment(s),x=>x.segment) : Array.from(s)
  const segments = {glyphs, words:segmenter && new Intl.Segmenter(lang,{granularity:'word'})}
  const blocks = text.replace(/(\p{Script=Han}{5,7}，\p{Script=Han}{5,7}[。！？]) +(?=\p{Script=Han}{5,7}，\p{Script=Han}{5,7}[。！？])/gu,'$1\n')
    .split(/(\n+)/).map((s,i,a)=>({text:s.trim(),before:i && a[i-1].length>1 ? .48 : 0})).filter(b=>b.text)
  for (const block of blocks) {
    const plain = block.text.replaceAll('\u00ad','')
    block.heading = headings?.has(plain)
    block.quote = quoted || quotes?.has(plain)
  }
  const verse = blocks.length>0 && blocks.every(b=>couplet.test(b.text))
  const eastern = cjk.test(text || title)
  const factor = [1.12,1,.9][density]
  const measure = s => ctx.measureText(s).width
  const body = bodyWeight+' '
  const head = headWeight+' '
  const font = (size,weight=body) => { ctx.font = weight+size+'px '+family }
  font(60)
  const volume = blocks.reduce((n,b)=>n+Math.max(.6,measure(b.text)/1100)+b.before,0)
  const short = !cover && editorial && !upright && blocks.length===1 && volume<=2.2
  const h = Number(format) || (cover ? 1920 : short ? 1280 : volume <= 6 ? 1440 : volume <= 13 || volume>20 ? 1920 : 2160)
  const wide = h<1440, w = wide ? 1920 : 1440
  const tall = h>=1920 && editorial && !cover
  const paired = tall && verse && blocks.length>=2 && blocks.length<=4 && align==='auto'
  const poster = style==='bold' && editorial && align==='auto'
  const margin = (poster ? wide ? 168 : 123 : wide ? 182 : 144) + inset
  const width = w-2*margin
  const display = !cover && volume <= (wide ? 7 : 8)
  const tablet = !poster && editorial && display && verse && align==='auto' && blocks.length>=2 &&
    blocks.length<=5 && /^\p{Script=Han}{1,5}$/u.test(title)
  const verseWidth = tablet ? width-(paired ? 114 : wide ? 204 : 165) : width
  const small = display && volume <= (wide ? 2.8 : 2.1)
  const centerAuto = (!poster && verse && (blocks.length>1 || style!=='quiet')) || (style==='classic' && (display || cover)) ||
    (style==='quiet' && !illustrated && (cover || small))
  const centered = align==='center' || (align==='auto' && centerAuto)
  // Favour intact words at thumbnail scale. Preserve discretionary breaks
  // for words that cannot fit on a line even at the minimum display size.
  if (display || cover) {
    font(Math.round((eastern ? 48 : 54)*factor))
    for (const block of blocks) {
      if (!block.text.includes('\u00ad')) continue
      block.text = block.text.replace(/\S+/gu,word=>{
        const intact = word.replaceAll('\u00ad','')
        return measure(intact)<=width ? intact : word
      })
    }
  }
  const lineHeight = (style==='bold' && display && !verse ? (eastern ? 1.38 : 1.17) : eastern ? (verse ? (paired ? 1.51 : tablet ? 1.82 : 1.61) : 1.57) : (display && centered ? 1.25 : 1.39)) + (factor-1)*.35
  const headingParts = editorial && cover && title.match(/^(.+?)\s*([（(][^()（）]+[）)])$/u)
  const mainTitle = headingParts ? headingParts[1] : title
  const subTitle = headingParts ? headingParts[2] : ''
  const headWidth = width*(cover ? 1 : .96)
  let titleSize = cover ? (poster ? 191 : editorial ? 158 : wide ? 120 : 116) : poster ? 64 : illustrated ? (wide ? 59 : 51) : (wide ? 55 : 46)
  let heading, secondary, subSize
  do {
    font(titleSize,head)
    heading = breakLines(mainTitle,measure,headWidth,true,segments)
    subSize = Math.max(34,Math.round(titleSize*.44))
    font(subSize,head)
    secondary = subTitle ? breakLines(subTitle,measure,headWidth,true,segments) : []
    if ((heading.length*titleSize+secondary.length*subSize)*1.3 <= h*(cover ? .37 : .14) || titleSize<=30) break
    titleSize -= 2
  } while (true)
  const step = titleSize*(cjk.test(title) ? 1.35 : 1.22)
  const headHeight = heading.length*step + secondary.length*subSize*1.5
  const top = tall ? h*.078 : poster ? margin*.8 : wide ? 96 : h*.09
  const foot = illustrated ? (wide ? 268 : 316) : (wide ? 122 : 155)
  const separation = poster ? (wide ? 84 : 106) : illustrated ? (wide ? 90 : 105) : cover ? (wide ? 124 : 166) : display ? (wide ? 119 : 154) : 116
  const available = h-top-foot-(tablet ? 0 : headHeight+separation)
  const opening = drop && editorial && !cover && !verse && !centered && volume>2.3 &&
    !blocks[0]?.quote && !blocks[0]?.heading && blocks[0]?.text.match(/^(\p{Lu}\p{M}*|\p{Script=Han})(?=\p{L})/u)?.[0]
  const min = Math.round((tall && !display ? eastern ? 58 : 64 : eastern ? 48 : 54)*factor)
  // A square of prose should read as a paragraph even when more ink would fit.
  const displayLimit = paired ? 122 : verse ? 110 : poster && small ? 264 : style==='bold' && volume<2.8 ? 196 : volume < 1 ? 186 : centered || volume < 1.8 ? 132 :
    (eastern ? 80 : 93) * (wide ? 1.14 : 1)
  const max = Math.round((cover ? (poster ? 83 : 72) : display ? displayLimit : 72)*factor)
  const fit = px => {
    font(px)
    const cache = new Map()
    function advance(s) {
      if (!cache.has(s)) cache.set(s,measure(s))
      return cache.get(s)
    }
    const leading = px*lineHeight
    let initial = null
    const rows = blocks.flatMap((b,k)=>{
      let lines
      if (paired) {
        const cut = b.text.indexOf('，')+1
        lines = [b.text.slice(0,cut),b.text.slice(cut)]
      }
      if (k===0 && opening && advance(b.text)>width*2.25) {
        const roman = !cjk.test(opening)
        const normal = ctx.measureText(roman ? 'H' : '田')
        const face = family
        ctx.font = body+'100px '+face
        const cap = ctx.measureText(opening)
        const height = leading+normal.actualBoundingBoxAscent+normal.actualBoundingBoxDescent
        const pts = 100*height/Math.max(1,cap.actualBoundingBoxAscent+cap.actualBoundingBoxDescent)
        ctx.font = body+pts+'px '+face
        const metrics = ctx.measureText(opening)
        const indent = metrics.actualBoundingBoxRight+metrics.actualBoundingBoxLeft+px*.32
        font(px)
        if (indent<width*.36) {
          lines = breakLines(b.text.slice(opening.length),advance,width,false,segments,indent)
          if (lines.length) initial = {letter:opening,face,pts,indent,
            left:metrics.actualBoundingBoxLeft,ascent:metrics.actualBoundingBoxAscent,height}
        }
      }
      if (!lines?.length) lines = breakLines(b.text,advance,width,cover || centered || (display && !initial && volume<4),segments)
      return lines.map((line,i)=>({line,before:i ? 0 : paired && k ? Math.max(.26,b.before) : b.before,heading:!i && b.heading,quote:b.quote,
        indent:k===0 && i<2 && initial ? initial.indent : 0, last:i===lines.length-1}))
    })
    return {rows,initial,leading,size:px,extent:total(rows)*leading}
  }
  let result = fit(tablet ? Math.min(min, Math.floor(verseWidth/16)) : min)
  if (result.extent <= available) {
    let lo = min+1, hi = max
    if (verse) {
      font(100)
      hi = Math.min(hi,Math.floor(100*verseWidth/Math.max(...blocks.flatMap(b=>paired ? b.text.split(/(?<=，)/u).map(measure) : [measure(b.text)]))))
    }
    while (lo<=hi) {
      const mid = Math.floor((lo+hi)/2)
      const trial = fit(mid)
      if (trial.extent <= available) { result = trial; lo = mid+1 }
      else hi = mid-1
    }
  }
  const {rows,leading,size,initial} = result
  // Keep the author's punctuation. Only paired, short Han clauses are
  // candidates for vertical setting; mixed scripts stay horizontal.
  let couple = null
  if (editorial && display && align==='auto' && blocks.length===1 && !blocks[0].quote && !initial) {
    const plain = blocks[0].text.replace(/[\u00ad\u200b]/g,'')
    const han = plain.match(/^(\p{Script=Han}{2,7}[，、；])(\p{Script=Han}{2,7}[。！？])$/u)
    const pair = han || (!eastern && !poster && plain.match(/^(.{5,52}?[,;:!?—.])\s+(.{5,55})$/u))
    if (pair) {
      const [,a,b] = pair
      font(100)
      const one = measure(a), two = measure(b)
      const vertical = han && upright && !wide && /^[\p{Script=Han}]{1,8}$/u.test(title) &&
        a.endsWith('，') && b.endsWith('。') && Math.abs(glyphs(a).length-glyphs(b).length)<=1
      if (vertical) {
        const count = Math.max(glyphs(a).length,glyphs(b).length)-1
        const em = Math.min(209*factor,width/3.95,(h-top-foot)/(count*1.14+1.08))
        couple = {a,b,em,vertical:true,count}
      } else {
        const stagger = !han && style==='quiet' && !centered
        const pitch = han ? (poster ? 1.32 : 1.46) : 1.16
        const em = Math.min((han ? poster ? 242 : 199 : 183)*factor,available/(pitch*2),
          width*(stagger ? 94 : han ? 94 : 98)/one,width*(stagger ? 93 : han ? 94 : 98)/two)
        if ((han || em>=size*.84) && two/one>.48 && two/one<1.8) {
          font(em)
          ctx.textAlign = 'left'
          const offset = line => {
            const metrics = ctx.measureText(line)
            const left = metrics.actualBoundingBoxLeft ?? 0
            const right = metrics.actualBoundingBoxRight ?? metrics.width
            return centered ? (metrics.width+left-right)/2 : left
          }
          couple = {a,b,em,pitch,stagger,first:offset(a),second:offset(b)}
        }
      }
    }
  }
  const pages = couple ? [[{line:couple.a},{line:couple.b}]] : paginate(rows,available/leading)
  return {poster,family,body,head,editorial,initial:couple ? null : initial,couple,tablet,verseWidth,secondary,subSize,w,h,wide,illustrated,margin,width,top,foot,heading,step,headHeight,titleSize,separation,
    pages,leading,size,centered,display,cover,available}
}

export function paint(ctx, layout, index, {colors,ornament,source,siteMark,landscape,zoom}) {
  const {poster,family,body,head,editorial,initial,couple,tablet,verseWidth,secondary,subSize,w,h,wide,illustrated,margin,width,top,foot,heading,step,headHeight,titleSize,separation,
    pages,leading,size,centered,display,cover,available} = layout
  const [paper,ink,accent] = colors
  const seal = paper === '#1c1e1d' ? '#dc997c' : '#983f32'
  const rows = pages[index]
  const mid = w/2
  const running = !display && !cover
  const extent = couple ? couple.em*(couple.vertical ? couple.count*1.14+1.08 : couple.pitch*2) : total(rows)*leading
  const slack = Math.max(0,available-extent)
  const vignette = h>=1920 && illustrated && display && !couple?.vertical && slack>h*.35
  const start = top + (pages.length>1 ? 0 : slack*(vignette ? .35 : poster ? .52 : display ? .5 : .43))
  ctx.canvas.width = w*zoom
  ctx.canvas.height = h*zoom
  ctx.scale(zoom,zoom)
  ctx.fillStyle = paper
  ctx.fillRect(0,0,w,h)
  ctx.textBaseline = 'alphabetic'
  function print(text,x,y,px,color,align='center',face=family,weight=body) {
    ctx.font = weight+px+'px '+face
    ctx.textAlign = align
    ctx.fillStyle = color
    const sample = ctx.measureText(cjk.test(text) ? '田' : 'Hg')
    const shift = (sample.actualBoundingBoxAscent-sample.actualBoundingBoxDescent)*.5
    ctx.fillText(text,x,y+shift)
  }
  function rule(x,y,length) {
    ctx.fillStyle = accent
    ctx.globalAlpha = .56
    ctx.fillRect(x,y,length,2)
    ctx.globalAlpha = 1
  }
  function emblem(image,x,y,length,ratio) {
    if (!image?.naturalWidth) return
    const stamp = document.createElement('canvas')
    stamp.width = Math.round(length*zoom)
    stamp.height = Math.round(stamp.width*ratio)
    const brush = stamp.getContext('2d')
    brush.drawImage(image,0,0,stamp.width,stamp.height)
    brush.globalCompositeOperation = 'source-in'
    brush.fillStyle = illustrated ? seal : accent
    brush.fillRect(0,0,stamp.width,stamp.height)
    ctx.drawImage(stamp,x-length/2,y-stamp.height/zoom/2,length,stamp.height/zoom)
  }
  // A short extract ends with its attribution. On reading pages the same
  // title becomes a running head, leaving a fixed baseline across page turns.
  const headTop = tablet || couple?.vertical ? start : display ? start+extent+separation : start
  const headCenter = centered || (!poster && !illustrated && !display)
  const headX = headCenter ? mid : margin
  const headAlign = headCenter ? 'center' : 'left'
  const byline = editorial && display && heading.length===1 && !centered
  ctx.font = head+titleSize+'px '+family
  const sign = !couple?.vertical && byline && ornament && ctx.measureText(heading[0]).width<width-190
  const creditWidth = byline ? ctx.measureText(heading[0]).width+(sign ? 186 : 0) : 0
  const signatureY = headTop+step*.5-separation*(poster ? .05 : .22)
  if (sign) {
    if (poster) rule(margin,signatureY,125)
    else emblem(ornament,margin+72,signatureY,144,20/129.08)
  }
  if (couple?.vertical) {
    const {a,b,em,count} = couple
    const blockTop = top+(h-top-foot-extent)*.45
    for (const [column,line] of [a,b].entries()) {
      const x = mid+(column ? -.38 : 1.04)*em
      const y = blockTop+em*(.54+column*.74)
      const chars = Array.from(line)
      const mark = chars.pop()
      chars.forEach((ch,i)=>print(ch,x,y+i*em*1.14,em,ink))
      print(mark,x+em*.55,y+(chars.length-1)*em*1.14+em*.46,em*.71,ink)
    }
    const label = Array.from(heading[0])
    const px = Math.min(54,em*count/(label.length*1.28))
    const x = mid-1.62*em
    const end = blockTop+extent-em*.63
    label.forEach((ch,i)=>print(ch,x,end-(label.length-i)*px*1.28,px,seal,'center',family,head))
    if (ornament) emblem(siteMark,x,end,px*.94,1)
  } else if (tablet) {
    const chars = Array.from(heading[0])
    const px = Math.min(wide ? 58 : 48,extent/(chars.length*1.34+.8))
    const x = w-margin-px*.85
    const y = start+leading*.5-size*.47
    ctx.strokeStyle = seal
    ctx.lineWidth = 2.8
    const height = px*(chars.length*1.34+.57)
    ctx.strokeRect(x-.86*px,y,1.72*px,height)
    ctx.lineWidth = 1.2
    ctx.strokeRect(x-.86*px+6,y+6,1.72*px-12,height-12)
    chars.forEach((char,i)=>print(char,x,y+px*(.96+i*1.34),px,seal,'center',family,head))
  } else heading.forEach((line,i) => {
    const y = byline ? signatureY : headTop+(i+.5)*step
    const x = sign ? margin+(poster ? 161 : 186) : headX
    print(line,x,y,titleSize,cover ? ink : illustrated ? seal : accent,headAlign,family,head)
  })
  secondary.forEach((line,i) => {
    print(line,headX,headTop+heading.length*step+(i+.5)*subSize*1.5,subSize,seal,headAlign,family,head)
  })
  const divider = display ? start+extent+separation*.5 : start+headHeight+separation*.5
  if (poster && !display) {
    const y = divider
    if (ornament) {
      rule(margin,y,width)
      ctx.fillStyle = accent
      ctx.fillRect(margin,y-4,width*.115,10)
    }
  } else if (!couple?.vertical && !byline && illustrated && !headCenter && ornament) {
    ctx.fillStyle = seal
    ctx.fillRect(margin,divider,77,5)
    if (running) rule(margin+98,divider+1,width-98)
    else emblem(ornament,margin+162,divider+2,140,20/129.08)
  } else if (!couple?.vertical && !byline && !tablet) {
    if (running && ornament) {
      rule(margin,divider,width/2-122)
      rule(mid+122,divider,width/2-122)
    }
    emblem(ornament,mid,divider,running ? 200 : wide ? 236 : 270,20/129.08)
  }
  let y = display ? start : start+headHeight+separation
  if (couple && !couple.vertical) {
    const {a,b,em,pitch,stagger,first,second} = couple
    const x = centered ? mid : margin
    const align = centered ? 'center' : 'left'
    print(a,x+first,y+em*pitch*.5,em,ink,align)
    print(b,x+second+(stagger ? em*.55 : 0),y+em*pitch*1.5,em,ink,align)
    y += extent
  } else if (couple?.vertical) y = h-foot
  if (initial && index===0) {
    ctx.font = body+initial.pts+'px '+initial.face
    ctx.fillStyle = seal
    ctx.textAlign = 'left'
    ctx.fillText(initial.letter,margin+initial.left,y+leading-initial.height/2+initial.ascent)
  }
  for (const row of couple ? [] : rows) {
    y += leading*row.before
    if (row.heading && ornament) {
      print('¶',margin-size*.33,y+leading*.5,size*.85,accent,'right','"Gentium Book Plus",serif')
    } else if (row.quote) {
      ctx.fillStyle = accent
      ctx.fillRect(margin-size*.46,y,Math.max(3,size*.055),leading+.25)
    }
    const hang = centered && /[。！？、，]$/u.test(row.line) ? size*.22 : 0
    const x = tablet ? margin+verseWidth/2+hang : centered ? mid+hang : margin+row.indent
    if (editorial && !centered && !row.last && !row.heading) {
      ctx.font = body+size+'px '+family
      const gap = width-row.indent-ctx.measureText(row.line).width
      const spaces = row.line.split(' ').length-1
      const chars = Array.from(row.line).length
      if (gap>0 && spaces>1 && gap/spaces < size*.18) ctx.wordSpacing = gap/spaces+'px'
      else if (gap>0 && cjk.test(row.line) && gap/chars<size*.072) ctx.letterSpacing = gap/chars+'px'
    }
    print(row.line,x,y+leading*.5,size,row.heading ? accent : ink,centered ? 'center':'left')
    ctx.wordSpacing = ctx.letterSpacing = '0px'
    y += leading
  }
  if (illustrated && landscape) {
    // Keep the moon gate entirely below the last line, even at maximum density.
    const free = h - Math.max(y,headTop+headHeight)
    const art = vignette ? Math.min(width*1.07,(free-220)*1.88) :
      Math.min(wide ? 865 : 780,(free-40)*1.94,pages.length>1 ? width*.58 : width*.72)
    const right = w-margin+art*.11
    ctx.drawImage(landscape,right-art,h-art*.52-(vignette ? 156 : 0),art,art/2)
    const baseline = h-(wide ? 123 : 150)
    if (source) {
      const x = margin + (ornament ? 108 : 0)
      if (ornament) emblem(siteMark,margin+42,baseline,84,1)
      ctx.fillStyle = ink
      ctx.textAlign = 'left'
      ctx.font = '700 46px "Gentium Book Plus",serif'
      ctx.fillText('EHBasilii',x,baseline-4)
      ctx.font = 'italic 40px "Gentium Book Plus",serif'
      ctx.fillText('Orchestration',x,baseline+41)
    }
    if (pages.length>1) print((index+1)+'  /  '+pages.length,margin+(source ? 425 : 0),baseline,40,accent,'left')
    return
  }
  let baseline = h-(wide ? 79 : 89)
  if (source) {
    const name = 'EHBASILII.COM'
    ctx.letterSpacing = '5px'
    const px = wide ? 42 : 37
    ctx.font = px+'px "Source Serif 4",serif'
    const badge = !couple?.vertical && ornament && siteMark?.naturalWidth ? 64 : 0
    const credit = ctx.measureText(name).width+badge
    const inline = poster && byline && pages.length===1 && creditWidth+credit+titleSize*2 < width
    if (inline) baseline = signatureY
    const left = inline ? w-margin-credit : poster || pages.length>1 ? margin : mid-credit/2
    if (badge) emblem(siteMark,left+21,baseline,42,1)
    print(name,left+badge,baseline,px,accent,'left','"Source Serif 4",serif','400 ')
    ctx.letterSpacing = '0px'
  }
  if (pages.length>1) print((index+1)+'  /  '+pages.length,w-margin,baseline,34,accent,'right')
}
