import { breakLines, typeset, paint } from '../assets/js/folio-type.js'
import assert from 'node:assert/strict'

const segmenter = new Intl.Segmenter('zh',{granularity:'grapheme'})
const glyphs = s => Array.from(segmenter.segment(s), x => x.segment)
const words = new Intl.Segmenter('zh',{granularity:'word'})
const width = s => glyphs(s).length
const wrap = (text, max) => {
  const lines = breakLines(text,width,max,false,{words,glyphs})
  assert(lines.every(line => width(line)<=max))
  return lines
}

assert.deepEqual(wrap('com\u00adpose',5),['com-','pose'])
assert.deepEqual(wrap('com\u00adpose',7),['compose'])
assert.deepEqual(wrap('un mot\u00a0!',5),['un','mot\u00a0!'])
assert.deepEqual(wrap('aa\u200bbb',2),['aa','bb'])
assert.deepEqual(wrap('abc-def',4),['abc-','def'])
assert.deepEqual(wrap('ábcd',2),['áb','cd'])
const sample = '试读《一篇文章》，句末要收好。还有「两层『引文』」！'
for (let n=5;n<=14;n++) {
  const lines = wrap(sample,n)
  assert.equal(lines.join(''),sample)
  assert(lines.every(line=>!/[《「『]$|^[》，。』」！]/u.test(line)),lines.join('|'))
}

// The initial takes space on two lines only. The rest recovers the full measure.
const prose = '山川日月風霜雨雪'.repeat(6)
const indented = breakLines(prose,width,12,false,{words,glyphs},4)
assert.equal(indented.join(''),prose)
assert(indented.every((line,i)=>width(line)<=(i<2 ? 8 : 12)))
assert(indented.slice(2).some(line=>width(line)>8))
assert.deepEqual(breakLines('短句',width,12,false,{words,glyphs},4),[])

const ctx = {measureText(s) {
  const px = Number(this.font.match(/([\d.]+)px/)[1])
  return {width:width(s)*px*(this.font.startsWith('700 ') ? 1.1 : 1)}
}}
const options = {lang:'zh',family:'serif',title:'習作',text:'白日依山盡，黃河入海流。\n欲窮千里目，更上一層樓。',
  editorial:true,illustrated:true,format:1080,density:1,inset:0,align:'auto'}
const poem = typeset(ctx,options)
assert(poem.tablet)
assert.equal(poem.pages.length,1)
assert.deepEqual(poem.pages[0].map(row=>row.line),options.text.split('\n'))
assert(!typeset(ctx,{...options,editorial:false}).tablet)
assert(!typeset(ctx,{...options,align:'left'}).tablet)
const tallPoem = typeset(ctx,{...options,format:2160,text:options.text+'\n'+options.text})
assert.equal(tallPoem.pages.length,1)
assert.equal(tallPoem.pages[0].length,8)
assert.equal(tallPoem.pages[0].map(r=>r.line).join(''),options.text.replace('\n','').repeat(2))
assert(tallPoem.pages[0][2].before>tallPoem.pages[0][1].before)
const article = typeset(ctx,{...options,format:2160,text:prose.repeat(30)})
assert(article.size>=58 && article.pages.length>1)
assert(article.pages.every(page=>!page[0].before && page.length>1))
assert.equal(article.pages.flat().map(r=>r.line).join(''),prose.repeat(30))
const verseCard = {...options,text:'白日依山盡，黃河入海流。',style:'classic',format:1440,illustrated:false,upright:true}
const horizontal = typeset(ctx,{...verseCard,format:'auto',upright:false})
assert.equal(horizontal.h,1280)
assert(!horizontal.couple.vertical)
assert(typeset(ctx,verseCard).couple.vertical)
assert(!typeset(ctx,{...verseCard,align:'left'}).couple)
assert(!typeset(ctx,{...verseCard,format:1080}).couple.vertical)
assert(!typeset(ctx,{...verseCard,text:'白日依山盡，Hello。'}).couple)
for (const style of ['classic','bold','quiet']) {
  const layout = typeset(ctx,{...verseCard,style,upright:style==='classic'})
  const printed = []
  const brush = {...ctx,canvas:{},scale(){},fillRect(){},
    measureText(s) {return {...ctx.measureText.call(this,s),actualBoundingBoxAscent:40,actualBoundingBoxDescent:6}},
    fillText(s,x,y) {
      assert(x>=0 && x<layout.w && y>=0 && y<layout.h)
      if (s!==options.title && !options.title.includes(s)) printed.push(s)
    }}
  paint(brush,layout,0,{colors:['white','black','blue'],zoom:1})
  assert.equal(printed.join(''),verseCard.text)
}
const sampleCard = {...options,text:prose,format:1440,editorial:false}
for (const bodyWeight of [400,700]) {
  const layout = typeset(ctx,{...sampleCard,bodyWeight,headWeight:700})
  assert(!layout.initial)
  assert.equal(layout.pages.flat().map(row=>row.line).join(''),prose)
  ctx.font = bodyWeight+' '+layout.size+'px serif'
  assert(layout.pages.flat().every(row=>ctx.measureText(row.line).width<=layout.width))
}
