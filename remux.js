// 영상과 소리를 다시 압축하지 않고 옮겨 담는다(맥 앱의 Remux.swift와 같은 방식). 화질과 음질이 그대로다.
// 녹화 중에 꺼진 파일(조각만 있는 MP4)도 읽는다. in: { size, read(위치, 길이) }, out: { write(바이트) }
const latin = s => Uint8Array.from(s, c => c.charCodeAt(0))
const r16 = (b, o) => b[o] * 256 + b[o + 1], r32 = (b, o) => b[o] * 0x1000000 + (b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]), r64 = (b, o) => r32(b, o) * 2 ** 32 + r32(b, o + 4)
const s32 = (b, o) => r32(b, o) | 0, name = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
const list = a => { const b = new Uint8Array(a.length * 4), d = new DataView(b.buffer); for (let i = 0; i < a.length; i++) d.setUint32(i * 4, a[i] >>> 0); return b }
const u32 = (...a) => list(a), u16 = (...a) => Uint8Array.from(a.flatMap(v => [v >> 8 & 255, v & 255])), u64 = v => u32(Math.floor(v / 2 ** 32), v % 2 ** 32)
function join (parts) { let n = 0; for (const p of parts) n += p.length; const out = new Uint8Array(n); n = 0; for (const p of parts) { out.set(p, n); n += p.length } return out }
const box = (type, ...c) => { const body = join(c); return join([u32(body.length + 8), latin(type), body]) }
const full = (type, version, flags, ...c) => box(type, u32(version * 0x1000000 + flags), ...c)
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
class RemuxError extends Error {}
const broken = () => new RemuxError('파일이 온전하지 않아 읽을 수 없어요.')

/** 상자 안의 상자들. at: 상자 처음, in: 내용 처음, end: 끝 */
function kids (b, from, to) {
  const out = []
  for (let at = from; at + 8 <= to;) {
    let n = r32(b, at), head = 8
    if (n === 1) { if (at + 16 > to) break; n = r64(b, at + 8); head = 16 } else if (n === 0) n = to - at
    if (n < head || at + n > to) throw broken()
    out.push({ type: name(b, at + 4), at, in: at + head, end: at + n }); at += n
  }
  return out
}

/** 파일의 목차를 읽어 트랙마다 샘플(화면 한 장, 소리 한 묶음)의 자리와 길이를 모은다. */
async function load (io) {
  let moov = null; const moofs = []
  for (let at = 0; at + 8 <= io.size;) {
    const h = await io.read(at, Math.min(16, io.size - at)); let n = r32(h, 0); const type = name(h, 4)
    if (n === 1 && h.length === 16) n = r64(h, 8); else if (n === 0) n = io.size - at
    if (n < 8) break
    if ((type === 'moov' && !moov) || (type === 'moof' && moov)) {
      if (at + n > io.size) break // 쓰다가 꺼져 잘린 조각
      if (n > 400e6) throw broken()
      const b = await io.read(at, n); if (type === 'moov') moov = b; else moofs.push({ at, b })
    }
    at += n
  }
  if (!moov) throw new RemuxError('MP4 형식이 아닌 파일이에요.')
  let scale = 1000; const trex = new Map(), tracks = []
  for (const k of kids(moov, 8, moov.length)) {
    if (k.type === 'mvhd') scale = r32(moov, k.in + (moov[k.in] === 1 ? 20 : 12)) || 1000
    if (k.type === 'mvex') for (const x of kids(moov, k.in, k.end)) if (x.type === 'trex') trex.set(r32(moov, x.in + 4), { sdi: r32(moov, x.in + 8), dur: r32(moov, x.in + 12), size: r32(moov, x.in + 16), flags: r32(moov, x.in + 20) })
    if (k.type === 'trak') tracks.push(track(moov, k, io))
  }
  for (const t of tracks) { t.movieScale = scale; if (moofs.length && !t.size.length) t.pieces = true }
  for (const { at, b } of moofs) for (const f of kids(b, 8, b.length)) if (f.type === 'traf') piece(b, f, at, tracks, trex, io.size)
  for (const t of tracks) for (let i = 0; i < t.size.length; i++) if (t.at[i] + t.size[i] > io.size) throw broken()
  return tracks
}

function track (b, trak, io) {
  const t = { io, id: 0, kind: '', scale: 0, lang: 0x55C4, tail: null, edits: [], hdlr: null, minf: [], stsd: null, extra: [], roll: null, ctsVersion: 0, lead: 0, end: 0, at: [], size: [], dur: [], cts: [], key: [], sdi: [] }
  const slice = k => b.slice(k.at, k.end); let table = null
  for (const k of kids(b, trak.in, trak.end)) {
    if (k.type === 'tkhd') { t.id = r32(b, k.in + (b[k.in] === 1 ? 20 : 12)); t.tail = b.slice(k.end - 60, k.end) }
    if (k.type === 'edts') for (const e of kids(b, k.in, k.end)) if (e.type === 'elst') {
      const big = b[e.in] === 1
      for (let i = 0, o = e.in + 8; i < r32(b, e.in + 4) && o + (big ? 20 : 12) <= e.end; i++, o += big ? 20 : 12) t.edits.push(big ? { dur: r64(b, o), time: s32(b, o + 8) * 2 ** 32 + r32(b, o + 12), rate: r32(b, o + 16) } : { dur: r32(b, o), time: s32(b, o + 4), rate: r32(b, o + 8) })
    }
    if (k.type === 'mdia') for (const m of kids(b, k.in, k.end)) {
      if (m.type === 'mdhd') { const o = m.in + (b[m.in] === 1 ? 20 : 12); t.scale = r32(b, o); t.lang = r16(b, o + (b[m.in] === 1 ? 12 : 8)) }
      if (m.type === 'hdlr') { t.kind = name(b, m.in + 8); t.hdlr = slice(m) }
      if (m.type === 'minf') for (const x of kids(b, m.in, m.end)) if (x.type === 'stbl') table = x; else t.minf.push(slice(x))
    }
  }
  if (!table || !t.scale || !t.tail || !t.hdlr) return t
  const s = {}
  for (const k of kids(b, table.in, table.end)) {
    s[k.type] = k
    if (k.type === 'stsd') t.stsd = slice(k)
    else if (!['stts', 'ctts', 'stss', 'stsc', 'stsz', 'stz2', 'stco', 'co64'].includes(k.type)) { t.extra.push(slice(k)); if (k.type === 'sgpd' && name(b, k.in + 4) === 'roll') t.roll = slice(k) }
  }
  const count = s.stsz ? r32(b, s.stsz.in + 8) : 0, place = s.co64 || s.stco
  if (s.stz2 || !t.stsd) throw broken()
  if (!count) return t
  if (!s.stts || !s.stsc || !place || (!r32(b, s.stsz.in + 4) && s.stsz.in + 12 + count * 4 > s.stsz.end)) throw broken()
  const same = r32(b, s.stsz.in + 4)
  for (let i = 0; i < count; i++) t.size.push(same || r32(b, s.stsz.in + 12 + i * 4))
  const spread = (k, out, read) => { for (let i = 0, n = r32(b, k.in + 4); i < n; i++) for (let c = r32(b, k.in + 8 + i * 8), v = read(b, k.in + 12 + i * 8); c > 0 && out.length < count; c--) out.push(v) }
  spread(s.stts, t.dur, r32); if (t.dur.length !== count) throw broken()
  if (s.ctts) { t.ctsVersion = b[s.ctts.in]; spread(s.ctts, t.cts, s32) }
  while (t.cts.length < count) t.cts.push(0)
  t.key = new Array(count).fill(!s.stss)
  if (s.stss) for (let i = 0, n = r32(b, s.stss.in + 4); i < n; i++) t.key[r32(b, s.stss.in + 8 + i * 4) - 1] = true
  const chunks = r32(b, place.in + 4), rows = r32(b, s.stsc.in + 4)
  for (let c = 0, row = 0, i = 0; c < chunks && i < count; c++) {
    while (row + 1 < rows && r32(b, s.stsc.in + 8 + (row + 1) * 12) <= c + 1) row++
    let at = s.co64 ? r64(b, place.in + 8 + c * 8) : r32(b, place.in + 8 + c * 4)
    for (let n = r32(b, s.stsc.in + 12 + row * 12); n > 0 && i < count; n--, i++) { t.at.push(at); t.sdi.push(r32(b, s.stsc.in + 16 + row * 12)); at += t.size[i] }
  }
  if (t.at.length !== count) throw broken()
  t.end = t.dur.reduce((a, d) => a + d, 0)
  return t
}

/** 녹화 중에 쓴 조각 하나. 쓰다가 꺼져 파일 밖으로 나간 샘플은 버린다. */
function piece (b, traf, moofAt, tracks, trex, size) {
  let t = null, base = moofAt, d = null, start = null, next = null
  for (const k of kids(b, traf.in, traf.end)) {
    const flags = r32(b, k.in) & 0xFFFFFF; let o = k.in + 4
    if (k.type === 'tfhd') {
      const id = r32(b, o); o += 4; t = tracks.find(x => x.id === id); d = { sdi: 1, dur: 0, size: 0, flags: 0, ...trex.get(id) }
      if (flags & 1) { base = r64(b, o); o += 8 } if (flags & 2) { d.sdi = r32(b, o); o += 4 } if (flags & 8) { d.dur = r32(b, o); o += 4 } if (flags & 16) { d.size = r32(b, o); o += 4 } if (flags & 32) d.flags = r32(b, o)
    }
    if (k.type === 'tfdt') start = b[k.in] === 1 ? r64(b, o) : r32(b, o)
    if (k.type !== 'trun' || !t?.pieces || t.cut) continue
    if (start !== null) {
      if (!t.size.length) { t.lead = start; t.end = start } else if (start > t.end) { t.dur[t.dur.length - 1] += start - t.end; t.end = start }
      start = null
    }
    const n = r32(b, o); o += 4
    let at = flags & 1 ? base + s32(b, o) : next ?? base; if (flags & 1) o += 4
    let firstFlags = null; if (flags & 4) { firstFlags = r32(b, o); o += 4 }
    if (flags & 0x800) t.ctsVersion = Math.max(t.ctsVersion, b[k.in])
    for (let i = 0; i < n; i++) {
      let { dur, size: len, flags: f } = d, cts = 0
      if (flags & 0x100) { dur = r32(b, o); o += 4 } if (flags & 0x200) { len = r32(b, o); o += 4 } if (flags & 0x400) { f = r32(b, o); o += 4 } else if (!i && firstFlags !== null) f = firstFlags
      if (flags & 0x800) { cts = s32(b, o); o += 4 }
      if (at + len > size) { t.cut = true; break }
      t.at.push(at); t.size.push(len); t.dur.push(dur); t.cts.push(cts); t.key.push(!(f & 0x10000)); t.sdi.push(d.sdi); at += len; t.end += dur
    }
    next = at
  }
}

const pick = (tracks, kind) => tracks.find(t => t.kind === kind && t.size.length && t.stsd)
const videoOf = async io => { const t = pick(await load(io), 'vide'); if (!t) throw new RemuxError('영상이 들어 있지 않은 파일이에요.'); return t }
async function soundOf (io) {
  const t = pick(await load(io), 'soun')
  if (!t) throw new RemuxError('소리가 들어 있지 않은 파일이에요.')
  // 다른 프로그램에서도 열리는 AAC 소리만 옮긴다.
  if (name(t.stsd, 20) !== 'mp4a' || r16(t.stsd, 32) !== 0) throw new RemuxError('이 소리 형식은 옮겨 담을 수 없어요. 메리쥬빌레 스튜디오로 만든 파일만 돼요.')
  return t
}

/** 새 파일의 머리글과, 이어서 쓸 자리들. 목차를 앞에 두어 다 받기 전에도 열린다. */
function plan (tracks, sound) {
  const chunks = [], walk = tracks.map(t => ({ t, i: 0, tick: t.lead, rows: [], offsets: [] })); let total = 0
  for (;;) {
    let w = null
    for (const x of walk) if (x.i < x.t.size.length && (!w || x.tick / x.t.scale < w.tick / w.t.scale)) w = x
    if (!w) break
    const { t } = w, c = { io: t.io, runs: [], size: 0 }, from = w.tick, first = w.i // 1초씩 번갈아 담는다
    while (w.i < t.size.length && w.tick - from < t.scale && t.sdi[w.i] === t.sdi[first]) {
      const last = c.runs.at(-1), at = t.at[w.i], n = t.size[w.i]
      if (last && last[0] + last[1] === at) last[1] += n; else c.runs.push([at, n])
      c.size += n; w.tick += t.dur[w.i]; w.i++
    }
    w.rows.push([w.i - first, t.sdi[first]]); w.offsets.push(total); total += c.size; chunks.push(c)
  }
  // 저마다 보이는 길이(ms). 소리가 영상보다 길면 끝을 맞춘다.
  const media = t => (t.end - t.lead) / t.scale * 1000
  const edits = tracks.map(t => {
    const e = t.edits.map(x => ({ ...x, dur: x.dur || !t.pieces ? x.dur * 1000 / t.movieScale : Math.max(0, media(t) - Math.max(0, x.time) / t.scale * 1000) }))
    if (t.lead > 0) { if (!e.length) e.push({ dur: media(t), time: 0, rate: 0x10000 }); e.unshift({ dur: t.lead / t.scale * 1000, time: -1, rate: 0x10000 }) }
    return e
  })
  const shown = tracks.map((t, i) => edits[i].length ? edits[i].reduce((n, x) => n + x.dur, 0) : media(t))
  if (tracks.length === 2 && edits[1].length === 1 && shown[1] > shown[0]) shown[1] = edits[1][0].dur = shown[0]
  const moov = base => box('moov', full('mvhd', 0, 0, u32(0, 0, 1000, Math.round(Math.max(...shown)), 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, tracks.length + 1)),
    ...walk.map((w, i) => trak(w, i + 1, edits[i], Math.round(shown[i]), base)))
  const ftyp = sound ? box('ftyp', latin('M4A '), u32(0x200), latin('M4A isomiso2mp42')) : box('ftyp', latin('isom'), u32(0x200), latin('isomiso2mp41'))
  const base = ftyp.length + moov(0).length + 16
  return { head: join([ftyp, moov(base), u32(1), latin('mdat'), u64(total + 16)]), chunks, size: base + total }
}
function runs (a) { const out = []; let n = 0; for (let i = 0; i < a.length; i++) { n++; if (a[i + 1] !== a[i]) { out.push(n, a[i]); n = 0 } } return out }
function trak ({ t, rows, offsets }, id, edits, ms, base) {
  const stts = runs(t.dur), keys = [], stsc = [], places = []
  t.key.forEach((k, i) => { if (k) keys.push(i + 1) })
  rows.forEach(([n, sdi], i) => { if (!i || rows[i - 1][0] !== n || rows[i - 1][1] !== sdi) stsc.push(i + 1, n, sdi) })
  for (const o of offsets) places.push(Math.floor((base + o) / 2 ** 32), (base + o) % 2 ** 32)
  const cts = t.cts.some(Boolean) ? runs(t.cts) : null, length = t.end - t.lead
  const stbl = [t.stsd, full('stts', 0, 0, u32(stts.length / 2), list(stts))]
  if (cts) stbl.push(full('ctts', t.ctsVersion, 0, u32(cts.length / 2), list(cts)))
  if (keys.length !== t.key.length) stbl.push(full('stss', 0, 0, u32(keys.length), list(keys)))
  stbl.push(full('stsc', 0, 0, u32(stsc.length / 3), list(stsc)), full('stsz', 0, 0, u32(0, t.size.length), list(t.size)))
  // 조각만 있던 파일은 ‘한 묶음 앞부터 풀기’ 표시를 새로 붙인다.
  if (!t.pieces) stbl.push(...t.extra); else if (t.roll) stbl.push(t.roll, full('sbgp', 0, 0, latin('roll'), u32(1, t.size.length, 1)))
  stbl.push(full('co64', 0, 0, u32(offsets.length), list(places)))
  const elst = edits.length ? [box('edts', full('elst', 0, 0, u32(edits.length), ...edits.map(e => u32(Math.round(e.dur), e.time, e.rate))))] : []
  return box('trak', full('tkhd', 0, 3, u32(0, 0, id, 0, ms), t.tail), ...elst,
    box('mdia', full('mdhd', 1, 0, u64(0), u64(0), u32(t.scale), u64(length), u16(t.lang, 0)), t.hdlr, box('minf', ...t.minf, box('stbl', ...stbl))))
}

/** step(쓴 바이트)이 거짓을 돌려주면 그만둔다. */
async function save (p, out, step) {
  await out.write(p.head); let done = p.head.length
  for (const c of p.chunks) for (const [at, n] of c.runs) for (let o = 0; o < n; o += 1 << 23) {
    if (step(done) === false) return false
    const b = await c.io.read(at + o, Math.min(n - o, 1 << 23)); await out.write(b); done += b.length
  }
  if (done !== p.size) throw broken()
  return true
}
const merge = async (video, sound) => plan([await videoOf(video), await soundOf(sound)], false)
const split = async file => { const v = await videoOf(file), s = await soundOf(file); return [plan([v], false), plan([s], true)] }
export { merge, split, RemuxError }
