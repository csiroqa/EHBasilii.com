// PNG chunks use network byte order. The embedded TIFF directory is little endian.
const utf8 = new TextEncoder()
function chunk(type, data) {
  const out = new Uint8Array(data.length + 12)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(utf8.encode(type), 4)
  out.set(data, 8)
  let crc = 0xffffffff
  for (let i = 4; i < out.length - 4; i++) {
    crc ^= out[i]
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  view.setUint32(out.length - 4, ~crc)
  return out
}

function exif(fields) {
  const entries = []
  function ascii(tag, value) {
    if (value && /^[\x20-\x7e]+$/.test(value)) entries.push([tag, 2, utf8.encode(value + '\0')])
  }
  function unicode(tag, value) {
    if (!value) return
    const bytes = new Uint8Array(2 * (value.length + 1))
    const view = new DataView(bytes.buffer)
    for (let i = 0; i < value.length; i++) view.setUint16(2*i, value.charCodeAt(i), true)
    entries.push([tag, 1, bytes])
  }
  ascii(0x010e, fields.Title)
  ascii(0x0131, fields.Software)
  ascii(0x0132, fields['Creation Time'].slice(0,19).replaceAll('-',':').replace('T',' '))
  ascii(0x013b, fields.Author)
  ascii(0x8298, fields.Copyright)
  unicode(0x9c9b, fields.Title)
  unicode(0x9c9c, fields.Source)
  unicode(0x9c9d, fields.Author)
  let offset = 14 + entries.length * 12
  const bytes = new Uint8Array(offset + entries.reduce((n,[,,data]) => n + (data.length > 4 ? data.length + data.length%2 : 0),0))
  const view = new DataView(bytes.buffer)
  bytes.set([73,73,42,0,8,0,0,0])
  view.setUint16(8, entries.length, true)
  entries.forEach(([tag, type, data], i) => {
    const entry = 10 + i*12
    view.setUint16(entry,tag,true)
    view.setUint16(entry+2,type,true)
    view.setUint32(entry+4,data.length,true)
    if (data.length <= 4) bytes.set(data,entry+8)
    else {
      view.setUint32(entry+8,offset,true)
      bytes.set(data,offset)
      offset += data.length + data.length%2
    }
  })
  return chunk('eXIf', bytes)
}

// Recompress opaque paper as RGB, retaining every antialiased pixel.
// Prefer the browser's encoder if it produces a smaller file.
async function compact(canvas, original) {
  const {width, height} = canvas
  const {data} = canvas.getContext('2d').getImageData(0,0,width,height)
  const rows = new Uint8Array((3*width+1)*height)
  let pos = 0
  for (let i = 0; i < data.length; i+=4) {
    if (data[i+3] !== 255) return original
    if (i % (4*width) === 0) rows[pos++] = 0
    rows[pos++] = data[i]
    rows[pos++] = data[i+1]
    rows[pos++] = data[i+2]
  }
  const stream = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0,width)
  view.setUint32(4,height)
  header.set([8,2],8)
  const result = new Blob([original.slice(0,8),chunk('IHDR',header),chunk('sRGB',[0]),
    chunk('IDAT',compressed),chunk('IEND',[])],{type:'image/png'})
  return result.size < original.size ? result : original
}

export async function encodePage(canvas, fields, optimize, current) {
  let png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!png || !current()) return null
  if (optimize && window.CompressionStream) {
    try { png = await compact(canvas,png) }
    catch { /* Native PNG remains available on memory-constrained devices. */ }
  }
  if (!fields) return png
  const chunks = [exif(fields)]
  for (const [key,value] of Object.entries(fields)) {
    if (value) chunks.push(chunk('iTXt',utf8.encode(key + '\0\0\0\0\0' + value)))
  }
  // The mandatory IHDR ends at byte 33.
  return new Blob([png.slice(0,33), ...chunks, png.slice(33)],{type:'image/png'})
}
