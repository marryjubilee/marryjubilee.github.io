// 장부 엑셀을 읽고 시각을 계산한다. 시각은 모두 '화면 속 시계에 적힌 숫자 그대로'를 UTC로 놓고 초로 센다.
const z = (n, w = 2) => String(n).padStart(w, '0')
const DAY = 86400

export const Clock = {
  make (y, mo, d, h = 0, mi = 0, s = 0) {
    const t = Date.UTC(y, mo - 1, d, h, mi, s) / 1000, x = new Date(t * 1000)
    return x.getUTCFullYear() === y && x.getUTCMonth() === mo - 1 && x.getUTCDate() === d && h < 24 && mi < 60 && s < 60 ? t : null
  },
  full: t => new Date(Math.floor(t) * 1000).toISOString().slice(0, 19).replace('T', ' '),
  time: t => Clock.full(t).slice(11),
  day: t => Clock.full(t).slice(0, 10),
  /** '2026-12-20 14-00-05.mp4' 같은 파일 이름에서 녹화를 시작한 시각을 찾는다. */
  stamp (name) {
    const m = name.match(/(\d{4})-(\d{2})-(\d{2})[ _T+](\d{2})[-:_.](\d{2})[-:_.](\d{2})/)
    return m ? Clock.make(...m.slice(1).map(Number)) : null
  },
  /** 손으로 적은 시각. '140523', '14:05:23', '14시 5분 23초', '오후 2:05:23'을 모두 받는다. 초가 빠졌거나 없는 시각이면 null */
  typed (time, day) {
    const groups = s => s.normalize('NFKC').match(/[0-9]+/g) || [], cut = (s, a, b) => [s.slice(0, a), s.slice(a, a + b), s.slice(a + b)]
    let n = groups(time), d = groups(day)
    if (n.length === 1 && n[0].length === 14) n = [n[0].slice(0, 8), n[0].slice(8)]
    if ((n.length === 2 || n.length === 4) && n[0].length === 8) d = [n.shift()]
    if (n.length === 6 || (n.length === 4 && n[3].length === 6)) d = n.splice(0, 3)
    if (n.length === 1 && n[0].length === 6) n = cut(n[0], 2, 2)
    if (d.length === 1 && d[0].length === 8) d = cut(d[0], 4, 2)
    if (n.length !== 3 || d.length !== 3 || d[0].length !== 4 || ![...n, ...d.slice(1)].every(x => x.length >= 1 && x.length <= 2)) return null
    const v = [...d, ...n].map(Number)
    if (/오후|pm/i.test(time) && v[3] < 12) v[3] += 12; else if (/오전|am/i.test(time) && v[3] === 12) v[3] = 0
    return Clock.make(...v)
  }
}

/** 엑셀에 적힌 시각. '12/20 13:54'처럼 초가 없으면 그 1분 전체를 뜻한다. */
export class Stamp {
  static read (raw) {
    const s = raw.trim()
    const m = s.match(/^(?:(?:(\d{4})\s*[-./년]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[일.]?\s*(?:\([월화수목금토일]\))?[\sT]\s*)?(오전|오후|AM|PM|am|pm)?\s*(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM|am|pm)?$/)
    if (!m) return null
    const half = (m[4] || m[8])?.toLowerCase()
    let hour = Number(m[5])
    if (half) hour = hour % 12 + (half === '오후' || half === 'pm' ? 12 : 0)
    const minute = Number(m[6]), second = m[7] === undefined ? null : Number(m[7]), num = x => x === undefined ? null : Number(x)
    if (hour > 23 || minute > 59 || second > 59) return null
    const t = new Stamp()
    Object.assign(t, { year: num(m[1]), month: num(m[2]), day: num(m[3]), seconds: hour * 3600 + minute * 60 + (second || 0), length: second === null ? 60 : 1, text: s })
    return t.month !== null && (t.month < 1 || t.month > 12 || t.day < 1 || t.day > 31) ? null : t
  }
  /** 날짜를 뺀 시각: '12/20 13:54' → '13:54', '2026-12-20 오후 1:54:07' → '오후 1:54:07' */
  get clock () { return this.month === null ? this.text : this.text.replace(/^.*?(?=\s*(?:(?:오전|오후|AM|PM|am|pm)\s*)?\d{1,2}:\d{2})/, '').trim() }
  /** 표 위에 적는 날짜: '12월 20일', 연도가 있으면 '2026년 12월 20일'. 날짜가 없으면 빈칸 */
  get date () { return this.month === null ? '' : (this.year === null ? '' : this.year + '년 ') + `${this.month}월 ${this.day}일` }
  /** 엑셀이 날짜를 숫자로 저장했을 때(1900년부터의 날 수)도 읽는다. shift: 1904년부터 세는 파일이면 더할 날 수 */
  static cell (c, shift = 0) {
    if (!c) return null
    const raw = Number(c.text), n = raw < 1 ? raw : raw + shift
    if (!c.isNumber) return Stamp.read(c.text)
    if (!(n > 0 && (n < 1 || (n >= 20000 && n < 80000)))) return null
    const total = Math.round(n * DAY), days = Math.floor(total / DAY), sec = total % DAY
    return Stamp.read((days > 0 ? Clock.day((days - 25569) * DAY) + ' ' : '') + `${z(Math.floor(sec / 3600))}:${z(Math.floor(sec / 60) % 60)}` + (sec % 60 ? ':' + z(sec % 60) : ''))
  }
  /** 녹화가 시작된 때를 기준으로 빠진 연도나 날짜를 채운다. */
  near (start) {
    const b = new Date(start * 1000), at = y => Date.UTC(y, (this.month ?? b.getUTCMonth() + 1) - 1, this.day ?? b.getUTCDate()) / 1000 + this.seconds
    const y = this.year ?? b.getUTCFullYear(), d = at(y)
    if (this.year === null && this.month !== null) { // 12월 31일 밤과 1월 1일 사이
      if (d - start > 180 * DAY) return at(y - 1)
      if (d - start < -180 * DAY) return at(y + 1)
    } else if (this.month === null && d - start < -12 * 3600) return d + DAY // 자정을 넘긴 녹화
    return d
  }
}

// ---------- xlsx는 zip 파일이라, 필요한 만큼만 직접 푼다 ----------
const broken = () => new Error('엑셀 파일이 손상됐습니다.')
class Zip {
  constructor (bytes) {
    this.b = bytes; this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.entries = new Map()
    const is = (...s) => s.every((x, i) => bytes[i] === x)
    if (is(0xD0, 0xCF, 0x11, 0xE0)) throw new Error('암호가 걸렸거나 옛날 형식(xls)인 엑셀입니다. 엑셀에서 암호 없이 xlsx로 다시 저장해 주세요.')
    let end = bytes.length - 22
    while (end >= 0 && this.v.getUint32(end, true) !== 0x06054b50) end--
    if (!is(0x50, 0x4B) || end < 0) throw new Error('엑셀 파일이 아니거나 덜 받아진 파일입니다.')
    try {
      let at = this.v.getUint32(end + 16, true)
      for (let i = this.v.getUint16(end + 10, true); i > 0; i--) {
        if (this.v.getUint32(at, true) !== 0x02014b50) throw broken()
        const n = this.v.getUint16(at + 28, true), name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + n))
        this.entries.set(name, { method: this.v.getUint16(at + 10, true), packed: this.v.getUint32(at + 20, true), size: this.v.getUint32(at + 24, true), at: this.v.getUint32(at + 42, true) })
        at += 46 + n + this.v.getUint16(at + 30, true) + this.v.getUint16(at + 32, true)
      }
    } catch { throw broken() }
  }
  async xml (name) {
    const e = this.entries.get(name)
    if (!e) return null
    if (e.size > 200e6) throw new Error('엑셀 파일이 너무 큽니다.')
    try {
      const from = e.at + 30 + this.v.getUint16(e.at + 26, true) + this.v.getUint16(e.at + 28, true), data = this.b.subarray(from, from + e.packed)
      let text
      if (e.method === 0) text = new TextDecoder().decode(data)
      else if (e.method === 8) {
        const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), dec = new TextDecoder()
        let total = 0
        for (text = ''; ;) {
          const { done, value } = await reader.read()
          if (done) break
          if ((total += value.length) > e.size) { reader.cancel(); throw broken() } // 적힌 크기보다 크게 풀리는 파일은 받지 않는다
          text += dec.decode(value, { stream: true })
        }
        text += dec.decode()
      } else throw broken()
      const doc = new DOMParser().parseFromString(text, 'text/xml')
      if (doc.getElementsByTagName('parsererror').length) throw broken()
      return doc
    } catch { throw broken() }
  }
}
const all = (node, name) => node ? [...node.getElementsByTagNameNS('*', name)] : []
const words = (node, names) => [...node.getElementsByTagNameNS('*', '*')].filter(e => names.includes(e.localName) && e.parentNode.localName !== 'rPh').map(e => e.textContent).join('')

// 엑셀 시트의 가장 큰 크기. 이보다 큰 번호가 적힌 칸은 깨진 것이라 읽지 않는다.
const MAX_ROW = 1048576, MAX_COLUMN = 16384
function readCells (doc, shared) {
  const rows = new Map()
  let r = 0
  for (const row of all(doc, 'row')) {
    r = Number(row.getAttribute('r')) || r + 1
    let column = 0
    const line = new Map()
    for (const c of row.children) {
      if (c.localName !== 'c') continue
      const letters = (c.getAttribute('r') || '').match(/^[A-Za-z]+/)?.[0].toUpperCase(), type = c.getAttribute('t') || ''
      column = letters ? [...letters].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) : column + 1
      let text = words(c, ['v', 't'])
      if (type === 's') text = (/^\s*\d+\s*$/.test(text) && shared[Number(text)]) || '' // 빈칸은 0번 글자가 아니다
      text = text.trim()
      if (type === 'e' || !text || !(r >= 1 && r <= MAX_ROW && column >= 1 && column <= MAX_COLUMN)) continue
      const isNumber = (type === '' || type === 'n') && Number.isFinite(Number(text))
      if (isNumber && Number.isSafeInteger(Number(text))) text = String(Number(text))
      line.set(column, { text, isNumber })
    }
    if (line.size) rows.set(r, line)
  }
  return rows
}

/** 제목 글자 → 칸 번호 */
const titles = header => { const m = new Map(); for (const [c, v] of header || []) { const t = v.text.replace(/\s/g, ''); if (!m.has(t) || m.get(t) > c) m.set(t, c) } return m }
const starting = (title, word) => [...title].find(([t]) => t.startsWith(word))?.[1]
const unit = t => { const m = t.match(/^(\d{1,6})(만|천)원권/); return m && { name: m[2] === '만' ? m[1] : m[1] + '천', size: m[1] * (m[2] === '만' ? 10 : 1) } }
const isBills = title => [...title.keys()].some(unit)

/** '권종 내역' 시트: 봉투마다 5만원권·1만원권이 몇 장인지. 봉투번호 → { person, note } */
function readBills (cells) {
  const head = [...cells.keys()].sort((a, b) => a - b).find(r => titles(cells.get(r)).has('봉투번호'))
  const title = titles(cells.get(head))
  if (!head || !isBills(title)) return null
  const units = [...title].map(([t, c]) => ({ ...unit(t), c })).filter(u => u.name).sort((a, b) => b.size - a.size), notes = new Map()
  const extra = [['수표', ''], ['기타', '원'], ['외화', '']].map(([w, tail]) => ({ w, tail, c: starting(title, w) }))
  for (const [r, line] of cells) {
    const key = r > head && line.get(title.get('봉투번호'))?.text
    if (!key) continue
    const value = c => { const v = line.get(c)?.text; return v && Number(v) !== 0 ? v : null }
    const parts = units.filter(u => value(u.c)).map(u => `${u.name}x${value(u.c)}`)
    for (const { w, tail, c } of extra) if (value(c)) parts.push(`${w} ${value(c)}${Number.isNaN(Number(value(c))) ? '' : tail}`)
    if (parts.length) notes.set(key, { person: line.get(title.get('성함'))?.text ?? '', note: parts.join(', ') })
  }
  return notes
}

/** 제목에 '입력시각'이 있는 칸. 없으면 시각처럼 생긴 글자가 가장 많은 칸. */
function findTime (cells) {
  for (const r of [...cells.keys()].sort((a, b) => a - b)) {
    for (const [c, v] of cells.get(r)) if (['입력시각', '입력시간', '타임스탬프', 'timestamp'].includes(v.text.replace(/\s/g, '').toLowerCase())) return [r, c]
  }
  const found = new Map()
  for (const [r, line] of cells) for (const [c, v] of line) if (!v.isNumber && Stamp.read(v.text)) found.set(c, [...(found.get(c) || []), r])
  const best = [...found].sort((a, b) => b[1].length - a[1].length)[0]
  return best && best[1].length > 1 ? [Math.min(...best[1]) - 1, best[0]] : null
}

/** ‘메리쥬빌레 접수’에서 저장한 표면 나뉘어 있는 날짜와 시간을 ‘입력시각’ 한 칸으로 합친다. */
function joinTime (cells, shift) {
  for (const [head, header] of cells) {
    const title = titles(header), [no, date, time, who] = ['번호', '날짜', '시간', '이름'].map(t => title.get(t))
    if (title.has('입력시각') || !no || !date || !time || !who) continue
    header.set(time, { text: '입력시각', isNumber: false }); header.delete(date)
    for (const [r, line] of cells) {
      if (r <= head) continue
      const d = line.get(date), t = line.get(time), n = line.get(no); line.delete(date)
      if (n) n.text = n.text.replace(/\s*번째$/, '')
      if (!d || !t) continue
      const day = d.isNumber ? Clock.day(Math.round((Math.floor(Number(d.text)) + shift - 25569) * DAY)) : d.text, sec = Math.round(Number(t.text) % 1 * DAY) % DAY
      line.set(time, { text: day + ' ' + (t.isNumber ? `${z(Math.floor(sec / 3600))}:${z(Math.floor(sec / 60) % 60)}:${z(sec % 60)}` : t.text), isNumber: false })
    }
    return
  }
}

function makeSheet (id, name, cells, bills, shift) {
  joinTime(cells, shift)
  const at = findTime(cells)
  if (!at) return null
  const [head, time] = at, header = cells.get(head) || new Map(), below = [...cells.keys()].filter(r => r > head).sort((a, b) => a - b)
  // 비어 있는 칸은 빼고, 누를 시각을 맨 앞에 둔다.
  const used = new Set(below.flatMap(r => [...cells.get(r).keys()])); used.delete(time)
  const order = [time, ...[...used].sort((a, b) => a - b)], title = titles(header), number = title.get('봉투번호')
  const money = number && !isBills(title) ? starting(title, '금액') : undefined
  const rows = []
  for (const r of below) {
    const line = cells.get(r), stamp = Stamp.cell(line.get(time), shift)
    const texts = order.map(c => (c === time && stamp?.text) || line.get(c)?.text || '')
    // 현금 장부의 금액 옆에 권종을 붙인다: 10 (5x2). 봉투번호가 같아도 성함이 다르면 붙이지 않는다.
    const i = order.indexOf(money), bill = bills?.get(line.get(number)?.text)
    if (money && i >= 0 && texts[i] && bill && bill.person === (line.get(title.get('성함'))?.text ?? '')) texts[i] += ` (${bill.note})`
    if (texts.some(Boolean)) rows.push({ id: r, cells: texts, stamp })
  }
  return rows.some(r => r.stamp) ? { id, name, columns: order.map(c => header.get(c)?.text || ''), rows, day: splitDay(rows) } : null
}
/** 가장 많이 나오는 날짜를 표 위에 한 번만 적게 돌려주고, 줄에는 시각만 남긴다(r.time). 날짜가 다른 줄은 그 날짜를 시각 앞에 남겨 둔다. (앱 플레이어와 같은 방법) */
function splitDay (rows) {
  const count = new Map()
  for (const { stamp } of rows) if (stamp?.date) count.set(stamp.date, (count.get(stamp.date) || 0) + 1)
  const day = [...count].reduce((a, b) => b[1] > a[1] ? b : a, ['', 0])[0]
  for (const r of rows) r.time = !r.stamp ? r.cells[0] : !r.stamp.date || r.stamp.date === day ? r.stamp.clock : r.stamp.text
  return day
}

/** 다섯 글자가 넘는 글자는 앞의 다섯 글자만 준다. 짧거나, 금액·날짜·전화번호처럼 숫자로 된 것이면 줄이지 않는다(null). */
const LONG = 5, NUMBER = /^[-+₩]?[0-9][0-9\s,.:~\/-]*(만\s*원|천\s*원|만|천|원|장|명)?(\s*\(.*\))?$/, letters = new Intl.Segmenter('ko', { granularity: 'grapheme' })
export function brief (text, long = LONG) {
  if (text.length <= long || NUMBER.test(text)) return null
  const all = [...letters.segment(text)].map(x => x.segment)
  if (all.length <= long) return null
  let short = all.slice(0, long).join('')
  // 숫자 가운데를 자르면 100만원이 10으로 보인다. 그 숫자는 통째로 감춘다.
  if (/^[0-9,.]/.test(all[long])) short = short.replace(/[0-9][0-9,.]*$/, '')
  return short.trimEnd() || null
}

/** 관계 칸(가족, 혼주, 지인…)인지. 두 글자만 보여 주고 폭도 그만큼만 둔다. */
export const isBond = title => title.replace(/\s/g, '').startsWith('관계')

/** 번호가 적힌 칸. 없으면 0(입력시각) */
export function numberAt (columns) {
  const t = columns.map(c => c.replace(/[\s.]/g, '').toLowerCase())
  const i = ['봉투번호', '번호', 'no', '순번', '연번'].map(n => t.indexOf(n, 1)).find(i => i > 0)
  return i ?? Math.max(0, t.findIndex((c, i) => i > 0 && c.endsWith('번호') && !/전화|휴대|연락|핸드폰|계좌|카드/.test(c)))
}
/** 메모를 줄마다 다시 찾을 수 있게 하는 표시: [시트·번호·성함·시각, 파일 이름·시트·번호·시각]. 똑같은 줄이 또 있으면 몇 번째인지도 붙인다. */
export function memoKeys (sheet, name) {
  const no = numberAt(sheet.columns), who = sheet.columns.findIndex(c => ['성함', '이름'].includes(c.replace(/\s/g, ''))), seen = new Map()
  const file = name.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '').normalize('NFC') // 다시 내려받아 붙은 (1)은 뺀다
  const nth = k => { const n = seen.get(k) || 0; seen.set(k, n + 1); return n ? `${k}\n${n}` : k }
  return sheet.rows.map(({ cells }) => {
    const id = no ? cells[no] : '', person = who > 0 ? cells[who] : cells.filter((_c, i) => i && i !== no).join('|')
    return [nth(['줄', sheet.name, id, person, cells[0]].join('\n')), nth(['파일', file, sheet.name, id, cells[0]].join('\n'))]
  })
}

/** 엑셀 파일에서 '입력시각'이 있는 표를 모두 읽는다. */
export async function readBook (bytes) {
  const zip = new Zip(bytes), book = await zip.xml('xl/workbook.xml')
  if (!book) throw new Error('엑셀 파일이 아닙니다. xlsx 파일을 골라 주세요.')
  const links = new Map(all(await zip.xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(e => [e.getAttribute('Id'), e.getAttribute('Target')]))
  const shared = all(await zip.xml('xl/sharedStrings.xml'), 'si').map(e => words(e, ['t'])), sheets = []
  for (const [i, e] of all(book, 'sheet').entries()) {
    const target = links.get([...e.attributes].find(a => a.localName === 'id')?.value)
    const doc = target && await zip.xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target)
    if (doc) sheets.push([i, e.getAttribute('name') || '', readCells(doc, shared)])
  }
  const bills = sheets.map(s => readBills(s[2])).find(Boolean)
  // 옛날 맥 엑셀은 날짜를 1900년이 아니라 1904년부터 센다.
  const shift = ['1', 'true'].includes(all(book, 'workbookPr')[0]?.getAttribute('date1904')) ? 1462 : 0
  return sheets.map(s => makeSheet(...s, bills, shift)).filter(Boolean)
}

/** 유튜브 주소에서 영상 번호(11자)를 찾는다. */
export function tubeId (text) {
  let u
  try { u = new URL(text.includes('://') ? text.trim() : 'https://' + text.trim()) } catch { return null }
  const parts = u.pathname.split('/').filter(Boolean), short = u.hostname === 'youtu.be'
  if (!/^https?:$/.test(u.protocol) || !(short || u.hostname === 'youtube.com' || u.hostname.endsWith('.youtube.com'))) return null
  const id = short ? parts[0] : u.searchParams.get('v') ?? (['live', 'embed', 'shorts', 'video', 'v'].includes(parts[0]) ? parts[1] : null)
  return /^[\w-]{11}$/.test(id || '') ? id : null
}
