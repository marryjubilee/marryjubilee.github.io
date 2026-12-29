// 윈도우 플레이어의 화면(app.js)을 브라우저에서 그대로 쓰기 위한 다리. 데스크톱 앱에서는 main.js가 하던 일을 여기서 한다.
// 고른 파일은 이 컴퓨터의 브라우저 안에서만 읽는다. 어디에도 올리거나 보내지 않는다.
import { merge, split, RemuxError } from './remux.js'

// 홈 화면 앱(manifest.json)의 범위는 /index.html 하나뿐이다. 같은 사이트의 접수 페이지(/reception/)와 겹치지 않게 하려는 것이다.
// 안드로이드에서 주소 끝이 /이면 범위 안의 같은 화면인 index.html로 바꿔 적는다.
if (/Android/.test(navigator.userAgent) && location.pathname === '/') history.replaceState(null, '', '/index.html' + location.search)

// ---------- 설정: 화살표로 옮겨 갈 초와 ‘선명하게’만 기억한다 ----------
const STEPS = [5, 10, 15, 20]
const read = (key, or) => { try { return JSON.parse(localStorage.getItem(key)) ?? or } catch { return or } }
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false } }

// ---------- 파일 ----------
const VIDEO = ['mp4', 'mov', 'm4v'], SOUND = ['m4a', 'aac', 'wav', 'mp3'], BOOK = ['xlsx', 'xlsm']
const TYPE = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', mp3: 'audio/mpeg' }
const nameOf = f => f.name.normalize('NFC'), ext = f => f.name.match(/\.([^.]+)$/)?.[1].toLowerCase() || '', base = f => nameOf(f).replace(/\.[^.]+$/, '')
const stampOf = name => name.match(/(\d{4}-\d{2}-\d{2})[ _T+](\d{2})[-:_.](\d{2})[-:_.](\d{2})/)?.slice(1).join(' ')
/** id → { file, url }. url은 파일을 가리키기만 하고, 통째로 메모리에 올리지 않는다. */
const files = new Map()
function register (file) {
  const id = [file.name, file.size, file.lastModified].join('/')
  if (!files.has(id)) files.set(id, { file, url: URL.createObjectURL(file.slice(0, file.size, TYPE[ext(file)])) })
  return id
}
/** 같이 고른 파일 가운데 이 영상의 녹음 파일을 찾는다. (윈도우 플레이어의 findSound와 같은 규칙) */
function findSound (video, sounds) {
  const name = base(video), start = stampOf(name)
  return sounds.find(f => base(f) === name + ' 녹음') || sounds.find(f => name.endsWith(' 영상') && base(f) === name.slice(0, -3) + ' 녹음') || (start && sounds.find(f => stampOf(base(f)) === start)) || null
}
const bytes = async (file, at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer())
/** 영상 파일 안에 소리도 들어 있는지 목차만 읽어서 본다. */
async function hasOwnSound (file) {
  try {
    for (let at = 0; at + 8 <= file.size;) {
      const head = await bytes(file, at, 16), v = new DataView(head.buffer), type = String.fromCharCode(...head.subarray(4, 8))
      let n = v.getUint32(0)
      if (n === 1) n = Number(v.getBigUint64(8)); else if (n === 0) n = file.size - at
      if (n < 8) return false
      if (type === 'moov') {
        if (n > 100e6) return false
        const b = await bytes(file, at, n), is = (o, s) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0))
        for (let i = b.indexOf(104); i >= 0; i = b.indexOf(104, i + 1)) if (is(i, 'hdlr') && is(i + 12, 'soun')) return true
        return false
      }
      at += n
    }
  } catch {}
  return false
}
const soundInfo = f => f && { id: register(f), name: nameOf(f) }
/** 영상·녹음·엑셀을 섞어서 받아도 종류별로 나눈다. */
async function take (given) {
  const list = given.filter(f => !/^(~\$|\.)/.test(f.name)), of = kinds => list.filter(f => kinds.includes(ext(f)))
  const videos = of(VIDEO), sounds = of(SOUND), book = of(BOOK)[0], out = { videos: [], sounds: sounds.map(soundInfo), book: null }
  for (const v of videos) {
    const own = await hasOwnSound(v), sound = (own ? null : findSound(v, sounds)) || (videos.length === 1 && sounds.length === 1 ? sounds[0] : null)
    out.videos.push({ id: register(v), name: nameOf(v), sound: soundInfo(sound), own, made: new Date(v.lastModified).toLocaleDateString('sv') })
  }
  if (book) {
    out.book = { name: nameOf(book) }
    try {
      if (book.size > 100e6) throw new Error('파일이 너무 큽니다.')
      out.book.data = await book.arrayBuffer()
    } catch (e) { out.book.error = e.name === 'NotReadableError' ? '다른 프로그램이 쓰고 있거나 열 권한이 없습니다. 엑셀을 닫고 다시 열어 주세요.' : e.message }
  }
  return out
}
function choose (kind) {
  return new Promise(done => {
    const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true, accept: (kind === 'book' ? BOOK : [...VIDEO, ...SOUND]).map(x => '.' + x).join() })
    const end = got => { i.remove(); done(got) }
    i.onchange = () => end(take([...i.files])); i.oncancel = () => end(null)
    document.body.append(i); i.click()
  })
}
/** 끌어다 놓은 것. 폴더를 놓으면 그 안의 파일을 연다. */
async function dropped (data) {
  // 놓은 순간에만 읽을 수 있으므로 기다리기 전에 모두 꺼내 둔다.
  const items = [...data.items].filter(i => i.kind === 'file').map(i => [i.webkitGetAsEntry?.(), i.getAsFile()]), out = []
  for (const [entry, file] of items) {
    if (!entry?.isDirectory) { if (file) out.push(file); continue }
    const reader = entry.createReader()
    try {
      for (;;) {
        const some = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
        if (!some.length) break
        for (const e of some) if (e.isFile) out.push(await new Promise((resolve, reject) => e.file(resolve, reject)))
      }
    } catch {}
  }
  return out.length ? take(out.sort((a, b) => a.name.localeCompare(b.name))) : null
}

// ---------- 장부 번호 옆의 짧은 메모 ----------
// 엑셀 파일은 건드리지 않고 이 브라우저에만 둔다. 줄을 알아보는 값은 sha256으로 바꿔 두므로 하객 이름이 남지 않는다. (윈도우 플레이어의 memo.js와 같은 방법)
const MAX = 20000, LONG = 100, marks = new Map()
let here = new Set()
const mark = async text => {
  if (!marks.has(text)) marks.set(text, [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32))
  return marks.get(text)
}
/** 다른 탭에서 적은 메모를 덮어쓰지 않게 그때그때 새로 읽는다. */
function memoBook () {
  const all = new Map(), near = new Map()
  for (const [a, b, memo] of read('memos', [])) { all.set(a, { b, memo }); near.set(b, a) }
  const find = (a, b) => { if (all.has(a)) return a; const old = near.get(b); return old && all.has(old) && !here.has(old) ? old : null }
  return { all, find }
}
async function memos (rows) {
  const list = await Promise.all(rows.map(([a, b]) => Promise.all([mark(a), mark(b)]))), { all, find } = memoBook()
  here = new Set(list.map(m => m[0]))
  return list.map(([a, b]) => all.get(find(a, b))?.memo || '')
}
function putMemo (a, b, text) {
  const { all, find } = memoBook(), memo = String(text).replace(/\s+/g, ' ').trim().slice(0, LONG), old = find(a, b)
  if (old) all.delete(old)
  if (memo) all.set(a, { b, memo })
  while (all.size > MAX) all.delete(all.keys().next().value)
  return write('memos', [...all].map(([k, v]) => [k, v.b, v.memo]))
}
// 창을 닫는 순간에도 저장되도록, 장부를 열 때 구해 둔 표시가 있으면 기다리지 않고 바로 적는다.
const setMemo = (a, b, text) => marks.has(a) && marks.has(b) ? Promise.resolve(putMemo(marks.get(a), marks.get(b), text)) : Promise.all([mark(a), mark(b)]).then(([x, y]) => putMemo(x, y, text))

// ---------- 영상과 녹음 합치기·나누기 ----------
let results = [], stopped = false
const stem = f => base(f).replace(/ (합본|영상)$/, ''), get = id => files.get(id)?.file
const names = (kind, video) => kind === 'merge' ? [stem(video) + ' 합본.mp4'] : [stem(video) + ' 영상.mp4', stem(video) + ' 녹음.m4a']
const input = file => ({ file, size: file.size, read: async (at, n) => { const b = await bytes(file, at, n); if (b.length !== n) throw new RemuxError('파일을 끝까지 읽지 못했어요.'); return b } })
/** 원본의 조각을 가리키는 것만 이어 붙인다. 큰 녹화본도 메모리에 올리지 않고, 내려받을 때 브라우저가 디스크에서 바로 옮긴다. */
function assemble (plan, type) {
  const parts = [plan.head]; let last = null
  const flush = () => { if (last) parts.push(last.file.slice(last.at, last.end)); last = null }
  for (const c of plan.chunks) for (const [at, n] of c.runs) {
    if (at + n > c.io.size) throw new RemuxError('파일이 온전하지 않아요.')
    if (last && last.file === c.io.file && last.end === at) last.end += n; else { flush(); last = { file: c.io.file, at, end: at + n } }
  }
  flush()
  const made = new Blob(parts, { type })
  if (made.size !== plan.size) throw new RemuxError('파일이 온전하지 않아요.')
  return made
}
function save () {
  results.forEach(({ name, blob }, i) => setTimeout(() => {
    const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name })
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3600e3)
  }, i * 800))
}
async function mixAsk (kind, v, s) {
  const video = get(v), sound = get(s)
  if (!video || (kind === 'merge' && !sound)) return { error: '녹화본을 다시 열어 주세요.' }
  if (kind === 'merge' && !['m4a', 'mp4'].includes(ext(sound))) return { error: 'm4a 녹음 파일만 합칠 수 있어요.' }
  return { to: names(kind, video), size: video.size + (kind === 'merge' ? sound.size : 0), short: false }
}
async function mixRun (kind, v, s) {
  const video = get(v), sound = get(s); stopped = false
  try {
    const plans = kind === 'merge' ? [await merge(input(video), input(sound))] : await split(input(video)), to = names(kind, video)
    if (stopped) return { stopped: true }
    results = plans.map((p, i) => ({ name: to[i], blob: assemble(p, i ? 'audio/mp4' : 'video/mp4') })); save()
    return { to }
  } catch (e) { return { error: e instanceof RemuxError ? e.message : e.name === 'NotFoundError' || e.name === 'NotReadableError' ? '파일을 읽을 수 없어요. 옮기거나 지우지 않았는지 확인해 주세요.' : '파일을 만들지 못했어요.' } }
}

// ---------- 유튜브 ----------
/** 유튜브가 영상마다 공개해 두는 장면 사진. 캠 자리를 찾는 데만 쓴다. */
async function stills (id) {
  if (!/^[\w-]{11}$/.test(id)) return null
  const one = async name => { try { const r = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) }); return r.ok && r.headers.get('content-type') === 'image/jpeg' ? new Uint8Array(await r.arrayBuffer()) : null } catch { return null } }
  for (const [kind, list] of [['tall', ['oar1', 'oar2', 'oar3']], ['wide', ['maxres1', 'maxres2', 'maxres3']], ['wide', ['hq1', 'hq2', 'hq3']], ['live', ['maxresdefault_live']]]) {
    const all = await Promise.all(list.map(one))
    if (all.every(Boolean)) return { kind, all }
  }
  return null
}

// ---------- 전체화면 ----------
let fullEnd = () => {}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fullEnd() })
async function setFull (on) {
  try { if (on) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); else if (document.fullscreenElement) await document.exitFullscreen() } catch {} // 막혀 있으면 창 안에서만 크게 본다
}

window.pc = {
  info: async () => ({ step: STEPS.includes(read('step')) ? read('step') : 5, sharp: read('sharp', true) !== false, win: false }),
  setStep: async n => write('step', n), setSharp: async on => write('sharp', on),
  url: id => files.get(id).url, choose, dropped, memos, setMemo, mixAsk, mixRun, stills, setFull,
  mixStop: async () => { stopped = true }, mixShow: async () => save(), onMix: () => {},
  manual: async () => { window.open('manual.html', 'manual') },
  copied: async () => '',          // 복사해 둔 글을 읽으려면 브라우저가 허락을 물으므로, 직접 붙여 넣게 한다
  scene: async () => null,         // 브라우저에서는 유튜브 화면을 찍을 수 없어, 유튜브가 공개한 사진만 쓴다
  tubeAlive: async () => true, onFullEnd: fn => { fullEnd = fn }
}

// 사파리는 사람이 누른 순간에 한 번 재생해 본 것만 나중에 저절로 재생할 수 있게 해 준다.
const unlock = () => { for (const id of ['video', 'audio']) { const el = document.getElementById(id); if (el.paused && !el.getAttribute('src')) { el.play().catch(() => {}); el.pause() } } }
for (const type of ['click', 'keydown']) addEventListener(type, unlock, { once: true, capture: true })
// 키보드의 재생 키가 영상이나 녹음 한쪽만 멈추지 않게, 화면의 재생 단추와 똑같이 움직이게 한다.
for (const [key, id] of [['play', 'play'], ['pause', 'play'], ['seekbackward', 'back'], ['seekforward', 'ahead']]) try { navigator.mediaSession?.setActionHandler(key, () => document.getElementById(id).click()) } catch {}
// 처음 화면의 ‘유튜브 열기’
document.getElementById('pickTube2').onclick = () => document.getElementById('pickTube').click()
// 전체화면에서 숨은 재생 단추를 다시 보려고 화면을 건드렸을 때, 영상까지 멈추거나 커지지 않게 한다.
let wakeTap = false
addEventListener('pointerdown', e => { wakeTap = e.pointerType !== 'mouse' && document.body.classList.contains('idle') }, true)
addEventListener('click', e => { if (wakeTap) { wakeTap = false; e.preventDefault(); e.stopPropagation() } }, true)
