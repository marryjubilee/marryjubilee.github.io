import { Clock, readBook, tubeId, numberAt, memoKeys, brief, isBond } from './sheet.js'
import { Duo, eye } from './duo.js'
import { camsOf, guess, isTall, isThree, SLOTS } from './find.js'
import { Crisp } from './crisp.js'

const PHONE = matchMedia('(max-width:559px),(max-width:1024px) and (orientation:portrait),(max-height:500px) and (orientation:landscape)') // web.css와 같은 조건
PHONE.onchange = () => { if (!sheet) return; const was = picked; pickSheet(sheets.indexOf(sheet)); picked = was; drawRows() }
const $ = id => document.getElementById(id)
const LEAD = 20 // 시각을 누르면 이만큼 앞에서 시작한다
const duo = new Duo($('video'), $('audio'))
/** clips: { id, name, sound, own, made, start, length, tube, w, h, cams } cams는 크게 볼 캠 자리. 아직 찾는 중이면 null */
let clips = [], index = 0, sheets = [], sheet = null, picked = null, shown = [], step = 5, turn = 0, colored = ''
const tube = { frame: null, time: 0, playing: false, goal: null, state: -1, moved: 0, back: null, dead: 0, deaths: [] }
const clip = () => clips[index]
const media = f => pc.url(f.id)
let full = false, woke = 0, mouse = '' // 전체화면인지, 마지막으로 마우스나 키를 쓴 때와 그때 마우스 자리
/** 전체화면에서는 오른쪽 칸이 안 보이니, 그동안 생긴 알림을 영상 위쪽에 보여 준다. */
const say = text => { $('message').textContent = text || ''; $('note').textContent = full ? text || '' : '' }
const hms = t => { t = Math.max(0, Math.floor(t)); return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }

// ---------- 재생: 파일이면 duo, 유튜브면 tube ----------
const position = () => clip()?.tube ? tube.time : duo.time || 0
const playing = () => clip()?.tube ? tube.playing : duo.want
function toTube (op, value) {
  // 꺼진 유튜브를 다시 여는 동안 누른 것은 기억해 뒀다가 열리면 그대로 한다.
  if (tube.back && op === 'seek') tube.back.time = value
  if (tube.back && (op === 'play' || op === 'pause')) tube.back.playing = op === 'play'
  tube.frame?.contentWindow.postMessage({ op, value }, location.origin)
}
const play = () => { if (clip()?.tube) { stopPick(); toTube('play') } else duo.play() }
const pause = () => clip()?.tube ? toTube('pause') : duo.pause()
function seek (t) {
  if (!clip()) return
  t = Math.min(Math.max(0, t), Math.max(0, clip().length - 0.05))
  if (clip().tube) { tube.time = t; tube.goal = { t, at: performance.now() }; toTube('seek', t) } else duo.seek(t)
  draw()
}
function toggle () {
  if (!clip()) return
  if (playing()) return pause()
  if (position() >= clip().length - 0.1) seek(0)
  play()
}
const back = () => seek(position() - step), ahead = () => seek(position() + step)

function closeTube () { tube.frame?.remove(); tube.frame = null; tube.playing = false; tube.time = 0; tube.goal = null; tube.state = -1; tube.back = null; tube.dead = 0; $('tube').hidden = true }
function openTube (id) {
  const f = tube.frame = document.createElement('iframe')
  f.allow = 'autoplay; encrypted-media'; f.title = '유튜브'; f.src = 'tube.html?2#' + id
  $('tube').append(f); $('tube').hidden = false
}
/** 유튜브 화면이 저절로 꺼지면 회색 화면으로 두지 않고, 보던 곳에서 다시 연다. */
async function watchTube () {
  const f = tube.frame, alive = !f || await pc.tubeAlive().catch(() => true)
  if (f !== tube.frame) return
  tube.dead = alive ? 0 : tube.dead + 1
  if (tube.dead < 2) return // 주소가 바뀌는 잠깐을 꺼진 것으로 보지 않게 두 번 확인한다
  const now = performance.now(), back = tube.back || { time: tube.goal?.t ?? tube.time, playing: tube.playing }
  tube.deaths = [...tube.deaths.filter(t => now - t < 60000), now]
  closeTube(); tube.time = back.time
  if (tube.deaths.length >= 3) return say('유튜브 화면이 자꾸 꺼져요. 창을 새로 고쳐 주세요.')
  tube.back = back; openTube(clip().tube)
}
setInterval(watchTube, 1000)
/** 녹화본이 여러 개일 때 하나를 골라 보여 준다. */
function show (i, at = 0) {
  if (!clips[i]) return
  const was = zoom !== null ? camsNow()[zoom]?.name : keep
  index = i; closeTube(); stopPick()
  const c = clip()
  zoom = same(was); keep = c.cams ? null : was
  if (c.tube) {
    duo.close()
    openTube(c.tube)
  } else duo.load(media(c), c.sound && media(c.sound), c.length, at)
  drawFiles(); draw(); if (!c.cams) findIn(c)
}
/** 영상 칸을 비운다. 파일은 그대로 있고, 열어 둔 장부도 남는다. */
function clearClips () {
  if (!clip()) return
  turn++; $('busy').hidden = true // 여는 중이던 파일도 버린다
  setFull(false); stopPick(); closeTube(); duo.close()
  clips = []; index = 0; zoom = null; keep = null; own = null; picked = null; hover = null; resetTune()
  say(''); drawFiles(); if (sheet) drawRows(); place(); draw()
}
/** 장부만 비운다. 보던 영상은 그대로 둔다. */
function clearBook () {
  if (picked) say('')
  sheets = []; sheet = null; picked = null; shown = []; $('search').value = ''; $('table').querySelector('tbody').replaceChildren()
  $('book').hidden = true; $('noBook').hidden = false
}
addEventListener('message', e => {
  if (e.origin !== location.origin || !tube.frame || e.source !== tube.frame.contentWindow || !clip()?.tube) return
  const m = e.data, c = clip()
  if (m.kind === 'ready') {
    c.name = m.title || '유튜브 영상'; drawFiles()
    toTube('volume', Number($('volume').value)); toTube('rate', Number($('rate').value)); draw()
    if (tube.back) { const { time, playing } = tube.back; tube.back = null; seek(time); toTube(playing ? 'play' : 'pause'); return }
    if (c.start === null) say('영상을 재생한 뒤, 아래쪽 ‘시계 맞추기’를 눌러 화면에 보이는 시각을 적어 주세요.')
  } else if (m.kind === 'error') {
    tube.playing = false
    say({ '-1': '유튜브에 연결할 수 없어요. 인터넷을 확인해 주세요.', 100: '영상을 찾을 수 없어요. 지워졌거나 ‘비공개’ 영상이에요. 유튜브 스튜디오에서 ‘일부 공개’로 바꿔 주세요.' }[m.code] ||
      ([101, 150].includes(m.code) ? '이 영상은 여기서 재생할 수 없어요. 주소가 맞는지, ‘비공개’ 영상은 아닌지, 유튜브 스튜디오에서 ‘삽입 허용’이 켜져 있는지 확인해 주세요.' : `유튜브 영상을 재생할 수 없어요. (오류 ${Number(m.code)})`))
  } else if (m.kind === 'tick' && m.time >= 0 && m.length >= 0) {
    if (Math.abs(c.length - m.length) > 0.5) c.length = m.length // 방송 중인 영상은 계속 늘어난다
    tube.state = m.state
    if (m.time !== tube.last) { tube.last = m.time; tube.moved = performance.now() }
    tube.playing = m.state === 1 || m.state === 3
    // 옮겨 가는 동안에는 옛 위치로 되돌아가 보이지 않게 한다.
    if (tube.goal && Math.abs(m.time - tube.goal.t) > 3 && performance.now() - tube.goal.at < 4000) return
    tube.goal = null; tube.time = m.time
  }
})
// 유튜브 화면을 누른 뒤에도 스페이스와 화살표가 듣게 한다.
addEventListener('blur', () => setTimeout(() => { if (document.activeElement === tube.frame && tube.frame) { tube.frame.blur(); window.focus() } }, 0))

// ---------- 파일 열기 ----------
async function open (got) {
  if (!got) return
  say(!got.videos.length && !got.sounds.length && !got.book ? '열 수 있는 파일이 없습니다. 영상(mp4), 녹음(m4a), 엑셀(xlsx)만 열 수 있어요.' : '')
  if (got.book) await openBook(got.book)
  if (got.videos.length) return load(got.videos, null)
  if (!got.sounds.length) return
  // 녹음 파일만 나중에 골랐을 때. 이름이 맞는 영상에, 없으면 지금 보는 영상에 붙인다.
  const now = clip()
  if (!now || now.tube) return say('영상 파일(mp4)을 먼저 열어 주세요.')
  const list = clips.map(c => ({ ...c }))
  for (const s of got.sounds) {
    const start = Clock.stamp(s.name), i = clips.findIndex(c => start !== null && Clock.stamp(c.name) === start)
    list[i < 0 ? index : i].sound = s
  }
  return load(list, { id: now.id, time: position() })
}
async function load (list, place) {
  const mine = ++turn, done = [], problems = []
  $('busy').hidden = false
  for (const f of list) {
    const c = { ...f, start: f.start ?? Clock.stamp(f.name), tube: null }
    try { const m = await Duo.measure(media(c), 'video'); c.length = m.length; c.w = m.w; c.h = m.h; c.cams = clips.find(x => x.id === c.id)?.cams ?? null } catch { problems.push(`${c.name} 파일을 열 수 없습니다.`); continue }
    if (c.sound) try { await Duo.measure(media(c.sound), 'audio') } catch { problems.push(`녹음 파일을 열 수 없어 영상만 엽니다: ${c.sound.name}`); c.sound = null }
    done.push(c)
  }
  if (mine !== turn) return
  $('busy').hidden = true
  if (problems.length) say(problems.join('\n'))
  if (!done.length) return
  clips = done.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || a.name.localeCompare(b.name)); picked = null; if (!place) { zoom = null; keep = null; own = null; resetTune() }
  show(Math.max(0, place ? clips.findIndex(c => c.id === place.id) : 0), place?.time ?? 0)
}
async function openBook (b) {
  try {
    if (b.error) throw new Error(b.error)
    const found = await readBook(new Uint8Array(b.data))
    if (!found.length) throw new Error('‘입력시각’이 있는 표를 찾지 못했습니다. 장부나 ‘메리쥬빌레 접수’에서 저장한 엑셀을 골라 주세요.')
    // 적어 둔 짧은 메모를 줄마다 찾아 붙인다.
    const keys = found.map(s => memoKeys(s, b.name)), old = await pc.memos(keys.flat()).catch(() => [])
    let n = 0
    found.forEach((s, i) => s.rows.forEach((r, j) => { r.key = keys[i][j]; r.memo = old[n++] || '' }))
    sheets = found; $('search').value = ''; $('bookName').textContent = b.name
    $('sheets').replaceChildren(...sheets.map((s, i) => new Option(s.name, i))); $('sheets').hidden = sheets.length < 2
    $('sheetName').textContent = sheets.length < 2 ? sheets[0].name : ''
    $('noBook').hidden = true; $('book').hidden = false
    pickSheet(0)
  } catch (e) { say('엑셀을 열 수 없습니다: ' + e.message) }
}
const choose = async kind => open(await pc.choose(kind))

// ---------- 장부 ----------
/** 긴 글자를 펼쳐 둔 칸과, 찾는 말이 있어 저절로 펼쳐진 것을 다시 접은 칸 */
const opened = new Set(), shut = new Set()
function pickSheet (i) {
  opened.clear(); shut.clear(); sheet = sheets[i]; picked = null; $('sheets').value = i
  const tr = document.createElement('tr')
  for (const t of sheet.columns) { const th = document.createElement('th'); th.textContent = t; if (isBond(t)) th.className = 'bond'; tr.append(th) }
  const at = numberAt(sheet.columns), no = tr.children[at], th = document.createElement('th'); th.textContent = '짧은 메모'; th.className = 'memo'; (PHONE.matches ? tr.lastChild : no).after(th) // 스마트폰에서는 이름과 금액이 먼저 보이게 메모를 맨 뒤에 둔다
  // 번호 칸은 숫자만큼만 좁게 둔다. 제목도 짧게 쓰고, 마우스를 올리면 원래 이름이 나온다.
  if (at) { no.className = 'no'; no.title = no.textContent; if (no.textContent.replace(/\s/g, '') === '봉투번호') no.textContent = '번호' }
  $('table').querySelector('thead').replaceChildren(tr)
  drawRows(); $('table').scrollTo(0, 0)
}
/** 번호 옆의 메모 칸. 쓰는 동안 조금씩, 다 쓰면 바로 저장한다. */
function memoCell (r) {
  const td = document.createElement('td'), i = document.createElement('input')
  let late = 0, old = r.memo
  const keep = () => {
    clearTimeout(late)
    const memo = i.value.trim(); if (memo === r.memo) return
    r.memo = memo; pc.setMemo(...r.key, memo).catch(() => false).then(ok => { if (!ok) say('메모를 저장하지 못했어요. 컴퓨터의 저장 공간을 확인해 주세요.') })
  }
  td.className = 'memo'; i.value = i.title = r.memo; i.placeholder = '메모'; i.maxLength = 100; i.spellcheck = false; i.setAttribute('aria-label', '짧은 메모')
  i.onfocus = () => { old = r.memo }
  i.oninput = () => { clearTimeout(late); late = setTimeout(keep, 400) }
  i.onblur = () => { keep(); i.value = i.title = r.memo; i.scrollLeft = 0 }
  i.onkeydown = e => { if (e.isComposing) return; if (e.key === 'Escape') i.value = old; if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); i.blur() } }
  td.append(i); return td
}
/** 장부가 모두 같은 날이면 그 날짜. 표에는 시각만 보여 주고 날짜는 시트 이름 왼쪽에 한 번만 적는다. 여러 날이 섞였거나 날짜가 없으면 '' */
const oneDay = rows => {
  const days = new Set(rows.filter(r => r.stamp).map(({ stamp: s }) => s.day === null ? '' : [s.year, s.month, s.day].filter(n => n !== null).map(n => String(n).padStart(2, '0')).join('-')))
  return days.size === 1 ? [...days][0] : ''
}
const timeOnly = text => text.replace(/^.*?(?=(?:오전|오후|AM|PM)?\s*\d{1,2}:\d{2})/i, '').trim()
/** 글자 칸. 다섯 글자가 넘으면 앞부분만 보여 주고, … 단추를 누르면 펼친다. 찾는 말이 감춰진 곳에 있으면 펼쳐서 보여 준다. */
function textCell (r, i, whole, word, clockOnly) {
  const td = document.createElement('td'), text = r.cells[i], bond = isBond(sheet.columns[i]), short = whole ? null : brief(text, bond ? 2 : undefined), id = r.id + '/' + i
  td.title = text; if (bond) td.className = 'bond'
  if (clockOnly) { td.textContent = timeOnly(text); return td }
  if (short === null) { td.textContent = text; return td }
  const hidden = word && text.toLowerCase().includes(word) && !short.toLowerCase().includes(word), b = document.createElement('button')
  b.type = 'button'; b.tabIndex = -1
  const draw = () => {
    const on = opened.has(id) || (hidden && !shut.has(id))
    td.className = (on ? 'more open' : 'more') + (bond ? ' bond' : ''); b.textContent = on ? '접기' : '…'; b.title = on ? '다시 줄이기' : '모두 보기'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-expanded', !!on)
    td.replaceChildren(on ? text : short, b)
  }
  b.onmousedown = e => e.preventDefault() // 화살표와 스페이스 키가 계속 장부와 영상에 쓰이게 한다
  b.onclick = () => { if (td.classList.contains('open')) { opened.delete(id); shut.add(id) } else { opened.add(id); shut.delete(id) } draw() }
  draw(); return td
}
addEventListener('beforeunload', () => document.activeElement?.blur()) // 쓰던 메모를 저장하고 닫는다
function drawRows () {
  const word = $('search').value.trim().toLowerCase()
  shown = word ? sheet.rows.filter(r => [r.memo, ...r.cells].some(c => c.toLowerCase().includes(word))) : sheet.rows
  const at = numberAt(sheet.columns), day = oneDay(sheet.rows)
  $('bookDay').textContent = day; $('bookDay').hidden = !day
  $('table').querySelector('tbody').replaceChildren(...shown.map(r => {
    const tr = document.createElement('tr')
    r.cells.forEach((_t, i) => tr.append(textCell(r, i, !i || i === at, word, !i && day && r.stamp)))
    if (at) tr.children[at].className = 'no'
    ;(PHONE.matches ? tr.lastChild : tr.children[at]).after(memoCell(r))
    tr.classList.toggle('picked', r === picked)
    return tr
  }))
  colored = ''; color()
}
/** 열어 둔 녹화본에 있는 시각만 파랗게 */
function color () {
  const state = JSON.stringify(clips.map(c => [c.start, Math.floor(c.length / 10)]))
  if (state === colored) return
  colored = state
  const known = clips.some(c => c.start !== null)
  ;[...$('table').querySelectorAll('tbody tr')].forEach((tr, i) => tr.classList.toggle('here', !!shown[i].stamp && (!known || !!placeOf(shown[i].stamp))))
}
/** 이 시각이 들어 있는 녹화본과, 그 안에서 LEAD만큼 앞의 위치 */
function placeOf (stamp) {
  for (const [i, c] of clips.entries()) {
    if (c.start === null) continue
    const at = stamp.near(c.start) - c.start
    if (at + stamp.length > 0 && at < c.length) return [i, Math.max(0, at - LEAD)]
  }
  return null
}
function jump (row) {
  picked = row; say('')
  ;[...$('table').querySelectorAll('tbody tr')].forEach((tr, i) => tr.classList.toggle('picked', shown[i] === row))
  if (!row.stamp) return say('이 줄에는 입력시각이 없어요.')
  if (!clips.length) return say('녹화본을 먼저 열어 주세요.')
  const place = placeOf(row.stamp)
  if (!place) {
    if (clips.every(c => c.start === null)) return say('녹화본이 시작된 시각을 몰라요. 아래 ‘시계 맞추기’를 눌러 주세요.')
    return say(`${row.stamp.text}은 녹화본에 없는 시각이에요.\n녹화본: ` + clips.filter(c => c.start !== null).map(c => `${Clock.full(c.start)} ~ ${Clock.time(c.start + c.length)}`).join(', '))
  }
  place[0] === index ? seek(place[1]) : show(...place)
  play()
}

// ---------- 시계 맞추기 ----------
const typed = () => Clock.typed($('clockText').value, $('clockDay').value)
function hint () {
  const text = $('clockText').value, digits = text.replace(/\D/g, '').length, t = typed()
  $('clockHint').textContent = t !== null ? Clock.full(t) + ' 시각으로 맞춰요.' : !digits ? '14시 5분 23초면 140523처럼 숫자만 적어도 돼요.'
    : digits < 6 && /^\d+$/.test(text) ? '초까지 여섯 자리로 적어 주세요. 9시 5분 3초는 090503이에요.' : '시각이나 날짜를 다시 확인해 주세요. 초까지 적어야 해요.'
  $('clockHint').className = t !== null ? 'ok' : ''
  $('clockOk').disabled = t === null
}
function askClock () {
  const c = clip()
  if (!c) return
  pause(); zoomTo(null) // 시계는 전체 화면에만 보인다
  // 다시 맞출 때는 지금 날짜를, 유튜브는 장부에 적힌 날짜를, 파일은 만들어진 날짜를 먼저 적어 준다.
  const today = new Date().toLocaleDateString('sv'), stamp = sheet?.rows.find(r => r.stamp)?.stamp
  $('clockDay').value = c.start !== null ? Clock.day(c.start + position()) : c.tube ? (stamp ? Clock.day(stamp.near(Date.parse(today + 'T00:00:00Z') / 1000)) : today) : c.made
  $('clockText').value = ''; hint(); $('clockBox').showModal(); $('clockText').focus()
}
$('clockBox').querySelector('form').onsubmit = e => {
  const t = typed()
  if (t === null || !clip()) return e.preventDefault()
  clip().start = t - Math.floor(position()); say(''); color(); draw()
}
$('clockText').oninput = $('clockDay').oninput = hint

// ---------- 유튜브 ----------
function tubeHint () { const bad = !tubeId($('tubeText').value); $('tubeOk').disabled = bad; $('tubeHint').textContent = bad && $('tubeText').value ? '유튜브 영상 주소가 아니에요.' : '' }
$('pickTube').onclick = async () => {
  const copied = await pc.copied().catch(() => '') // 유튜브 주소를 복사해 뒀으면 채워 준다
  $('tubeText').value = tubeId(copied) ? copied : ''; tubeHint(); const t = $('tubeText'), touch = matchMedia('(pointer:coarse)').matches; t.disabled = touch; $('tubeBox').showModal(); t.disabled = false; if (!touch) t.select() // 손으로 쓰는 화면에서는 주소 칸을 누르기 전까지 키보드를 띄우지 않는다
}
$('tubeText').oninput = tubeHint
$('tubeBox').querySelector('form').onsubmit = e => {
  const id = tubeId($('tubeText').value)
  if (!id) return e.preventDefault()
  turn++; $('busy').hidden = true; say(''); picked = null // 여는 중이던 파일은 버린다
  clips = [{ id: 'tube', name: '유튜브 영상 여는 중…', sound: null, own: false, start: null, length: 0, tube: id, w: 9, h: 16, cams: null }]; zoom = null; keep = null; own = null; resetTune()
  if (sheet) drawRows()
  show(0)
}

// ---------- 영상과 녹음 합치기·나누기 ----------
/** 창의 단계. 'ask' 묻는 중, 'run' 만드는 중, 'done' 끝. 창이 닫혀 있으면 null */
let mixing = null
const gb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'GB' : Math.max(1, Math.round(n / 1e6)) + 'MB'
function mixDraw (stage, { text = '', to = [], hint = '', bad = false, go = '', no = '취소' }) {
  mixing = { ...mixing, stage }
  $('mixText').textContent = text; $('mixHint').textContent = hint; $('mixHint').className = bad ? 'bad' : ''
  $('mixTo').replaceChildren(...to.map(t => { const li = document.createElement('li'); li.textContent = t; return li }))
  $('mixBar').hidden = stage !== 'run'; $('mixBar').value = 0
  $('mixGo').hidden = !go; $('mixGo').textContent = go; $('mixNo').textContent = no; $('mixNo').disabled = false
}
async function askMix (kind) {
  const c = clip(), merge = kind === 'merge'
  if (!c || c.tube || mixing) return
  if (merge && !c.sound) return say(c.own ? '이 영상에는 이미 소리가 들어 있어요. 합치지 않아도 돼요.' : '짝이 되는 녹음 파일(m4a)을 먼저 열어 주세요. ‘녹화본 열기’에서 고르면 돼요.')
  if (!merge && !c.own) return say('이 영상에는 소리가 들어 있지 않아요. 이미 영상과 녹음이 나뉘어 있는 녹화본이에요.')
  say(''); pause(); mixing = { kind, clip: c }
  const r = await pc.mixAsk(kind, c.id, c.sound?.id).catch(() => ({ error: '녹화본을 다시 열어 주세요.' }))
  $('mixTitle').textContent = merge ? '영상과 녹음 합치기' : '영상과 녹음 나누기'
  if (r.error) mixDraw('done', { text: r.error, no: '닫기' })
  else mixDraw('ask', { text: merge ? '소리가 들어 있는 영상 하나를 새로 만들어요.' : '소리 없는 영상과 녹음 파일, 둘을 새로 만들어요.', to: r.to, go: r.short ? '' : merge ? '합치기' : '나누기', no: r.short ? '닫기' : '취소', bad: r.short,
    hint: r.short ? `저장 공간이 부족해요. ${gb(r.size)}가 필요해요. 필요 없는 파일을 지운 뒤 다시 해 주세요.` : `다운로드 폴더에 저장해요. 지금 있는 파일은 그대로 남아요. (필요한 공간 ${gb(r.size)})` + (merge ? '' : ' 여러 파일을 받아도 되는지 물으면 ‘허용’을 눌러 주세요.') })
  if (!$('mixBox').open) $('mixBox').showModal()
  ;(r.error || r.short ? $('mixNo') : $('mixGo')).focus()
}
async function runMix () {
  const { kind, clip: c } = mixing, merge = kind === 'merge'
  mixDraw('run', { text: merge ? '합치는 중이에요. 잠시만 기다려 주세요.' : '나누는 중이에요. 잠시만 기다려 주세요.' })
  const r = await pc.mixRun(kind, c.id, c.sound?.id).catch(() => ({ error: '파일을 만들지 못했어요.' }))
  if (!r || r.stopped || !$('mixBox').open) return shutBox()
  if (r.error) mixDraw('done', { text: r.error, no: '닫기' })
  else mixDraw('done', { text: merge ? '다 합쳤어요. 다운로드 폴더에 저장돼요. 다 받을 때까지 이 창을 닫지 마세요.' : '다 나눴어요. 다운로드 폴더에 저장돼요. 다 받을 때까지 이 창을 닫지 마세요.', to: r.to, go: '다시 받기', no: '닫기' })
  ;($('mixGo').hidden ? $('mixNo') : $('mixGo')).focus()
}
const shutBox = () => { mixing = null; $('mixBox').close() }
const shutMix = () => { if (mixing?.stage !== 'run') return shutBox(); $('mixNo').disabled = true; pc.mixStop() }
pc.onMix(x => { if (mixing?.stage === 'run') $('mixBar').value = x })
$('mixGo').onclick = () => mixing?.stage === 'ask' ? runMix() : (pc.mixShow(), shutBox())
$('mixNo').onclick = shutMix
$('mixBox').oncancel = e => { e.preventDefault(); shutMix() } // Esc
// Esc를 거듭 누르면 막지 못하고 닫힐 수 있다. 만드는 중이었으면 그만둔다.
$('mixBox').onclose = () => { if ($('mixBox').open || !mixing) return; if (mixing.stage === 'run') pc.mixStop(); else mixing = null }
for (const kind of ['merge', 'split']) $(kind).onclick = e => { e.currentTarget.blur(); askMix(kind) }

// ---------- 캠 크게 보기 ----------
/** 여러 장면을 견주어 캠 자리를 찾는다. 그동안에도 영상은 그대로 볼 수 있다. */
async function findIn (c) {
  const here = () => clip() === c
  let cams = null
  try {
    if (c.tube) {
      const got = await pc.stills(c.tube), pics = got ? await Promise.all(got.all.map(b => createImageBitmap(new Blob([b], { type: 'image/jpeg' })))) : []
      if (!here()) return
      if (pics.length) {
        // 원래 비율 사진이 없으면, 가운데 세로 칸 양옆에 늘 경계가 있는지로 세로 영상인지 안다.
        let { width: w, height: h } = pics[0], part = null
        if (got.kind !== 'tall') {
          const bar = w / h < 1.5 ? h / 8 : 0, side = h * 9 / 16, left = (w - side) / 2, W = Math.round(w / h * 720), seen = pics.map(p => eye(W, 720)(p))
          const edge = at => { let n = 0; for (let v = 100; v < 620; v++) if (seen.every(f => [-1, 0, 1, 2].some(k => Math.abs(f[v * W + at + k] - f[v * W + at + k - 2]) > 8))) n++; return n / 520 }
          part = Math.min(edge(Math.round(left * 720 / h)), edge(Math.round((left + side) * 720 / h))) > 0.6 ? [left, 0, side, h] : [0, bar, w, h - bar * 2]
          w = part[2]; h = part[3]
        }
        c.w = w; c.h = h; c.still = { img: pics[pics.length >> 1], part: part || [0, 0, w, h] }
        const k = Math.min(1, 1280 / Math.max(w, h)), fw = Math.round(w * k), fh = Math.round(h * k), see = eye(fw, fh)
        cams = camsOf(pics.map(p => see(p, part)), fw, fh, null); c.sure = cams?.length ?? 0
      }
    } else { const s = await Duo.scenes(media(c), c.length, here); if (!s) return; cams = camsOf(s.frames, s.w, s.h) }
  } catch {}
  c.cams = cams || guess(isTall(c.w, c.h))
  if (!here()) return
  if (keep) { zoom = same(keep); keep = null }
  place()
}
/** 캠 자리를 더 찾지 않아도 되는지. 둘만 찾았으면 하나를 놓쳤을 수 있어, 2캠 스튜디오의 자리가 아니면 조금 더 본다. */
const settled = c => c.sure > 2 || (c.sure === 2 && c.cams.every(a => SLOTS.includes(a)))
/** 유튜브가 준 사진만으로 캠을 다 찾지 못했으면, 재생하는 동안 실제 장면을 모아 다시 찾는다.
 *  두 번 이어서 같은 자리가 나왔을 때만 바꾼다. 장면은 밝기만 쓰고 어디에도 저장하지 않는다. */
let look = null
async function lookAgain () {
  const c = clip(), now = performance.now()
  if (!c?.tube || !c.cams || settled(c)) { look = null; return }
  if (look?.c !== c) look = { c, frames: [], calm: now, pos: tube.time, at: null, tried: 0, high: 0, last: null, busy: false }
  const me = look, moved = Math.abs(tube.time - me.pos); me.pos = tube.time
  if (me.busy || me.tried >= (c.sure > 1 ? 10 : 30)) return
  const calm = () => look === me && clip() === c && tube.state === 1 && !tube.goal && performance.now() - tube.moved < 700 && zoom === null && !picking && !grabbing && !tuned() && !document.hidden && !document.querySelector('dialog[open]')
  // 재생을 시작하거나 옮긴 직후에는 유튜브가 제목을 띄우거나 앞 장면이 남아 있을 수 있어 4초 기다린다.
  if (!calm() || moved > 5 || now - resized < 1000) { me.calm = now; return }
  if (now - me.calm < 4000 || (me.at !== null && Math.abs(tube.time - me.at) < (me.tried < 10 ? 4 : 20))) return
  me.busy = true
  try {
    const at = tube.time, was = resized, wide = c.w, shot = await sceneNow(c)
    if (c.w !== wide) place() // 세로인 줄 알았던 가로 영상
    await new Promise(done => setTimeout(done, 800)) // 그사이 광고가 시작됐거나 화면이 바뀌었으면 버린다
    if (!shot || !calm() || was !== resized) { me.calm = performance.now(); return }
    me.at = at; me.tried++
    // 사진으로는 가로 영상인 줄 알았는데 위아래까지 장면이 차 있으면 세로 영상이다.
    if (c.w > c.h && shot.over) { if (++me.high < 3) return; tallNow(c); me.frames = []; me.high = 0; place(); return }
    me.high = 0
    const [,, w, h] = shot.part, k = Math.min(1, 960 / Math.max(w, h)), fw = Math.round(w * k), fh = Math.round(h * k)
    if (me.w !== fw || me.h !== fh) { me.w = fw; me.h = fh; me.frames = []; me.last = null }
    if (me.frames.length >= 10) { me.frames = []; me.last = null } // 엉뚱한 장면이 하나 섞이면 계속 방해가 되니, 열 장으로 못 찾으면 새로 모은다
    me.frames.push(eye(fw, fh)(shot.img, shot.part))
    if (me.frames.length < 4 && !isThree(me.frames, fw, fh)) return
    let cams = camsOf(me.frames, fw, fh, null); const last = me.last
    if (cams?.length === 1 && cams[0].w * cams[0].h > 0.6) cams = null // 화면을 거의 다 차지하는 하나는 나눈 것이 아니다
    me.last = cams; if (!cams || last?.length !== cams.length || !cams.every((a, i) => ['x', 'y', 'w', 'h'].every(v => Math.abs(a[v] - last[i][v]) < 0.015))) return
    if (cams.length <= (c.sure || 0)) return
    c.sure = cams.length
    if (c.cams === SLOTS && cams.every(a => SLOTS.includes(a))) return // 짐작한 자리가 맞았다
    c.cams = cams; hover = null; place()
  } catch {} finally { me.busy = false }
}
setInterval(lookAgain, 1000)
/** 가로로 알았던 영상을 세로 영상으로 바로잡는다. */
function tallNow (c) {
  if (c.still) { const [x, y, w, h] = c.still.part, side = h * 9 / 16; c.still.part = [x + (w - side) / 2, y, side, h] }
  c.w = 9; c.h = 16; c.cams = guess(true); c.sure = 0; hover = null
}
/** keep: 크게 보다가 다른 녹화본으로 넘어갔을 때, 그쪽 캠 자리를 찾는 대로 이어서 크게 볼 캠 이름
 *  own: 네모 올가미로 잡은 곳 { part, ratio }. 화면 비율이 같은 녹화본에서는 이어서 쓴다. picking: 고르는 중인지 */
let zoom = null, keep = null, sharp = true, hover = null, placed = '', own = null, picking = false
const OWN = '고른 곳'
/** 찾은 캠들과 직접 잡은 곳. 아직 찾는 중이면 빈 목록 */
function camsNow () {
  const c = clip()
  if (!c?.cams) return []
  return own && Math.abs(c.w / c.h / own.ratio - 1) < 0.01 ? [...c.cams, { name: OWN, ...own.part }] : c.cams
}
const same = name => { const i = name ? camsNow().findIndex(c => c.name === name) : -1; return i < 0 ? null : i }
const crisp = new Crisp($('crisp'), $('video'))
const fit = (ratio, w, h) => { const k = Math.min(w, h * ratio); return { x: (w - k) / 2, y: (h - k / ratio) / 2, w: k, h: k / ratio } }
/** 지금 화면에서 캠을 눌러 크게 볼 수 있는지. 유튜브가 준비 중이거나 광고가 나올 때는 누른 것을 유튜브에 넘긴다. */
const canZoom = () => !picking && !!camsNow().length && (!clip().tube || tubeShows())
/** 유튜브에 영상 장면이 보이는 중인지. 시작 전이거나 광고가 나올 때는 아니다. */
const tubeShows = () => tube.state === 2 || (tube.state === 1 && performance.now() - tube.moved < 1500)
/** 네모 올가미로 고르는 동안 보이는 부분(화면 전체를 1로 본 비율). 크게 본 채로 고르면 그 캠만 보인다. */
const inView = () => (zoom !== null && camsNow()[zoom]) || { x: 0, y: 0, w: 1, h: 1 }
/** 크게 볼 때 이 부분이 놓이는 자리 */
const LYING = matchMedia('(max-height:500px) and (orientation:landscape)'), pans = {}
const fills = () => full && zoom !== null && !!clip() && LYING.matches
let hushed = false, dragged = false, grip = null, pinch = null // 눌러서 단추를 숨겼는지, 방금 민 것인지, 미는 중인 손가락, 크기를 맞추는 중인 두 손가락
const SNUG = 0.35, touches = new Map() // 0이면 캠 전체가 보이고, 1이면 화면을 꽉 채운다
let snug = SNUG; try { const v = parseFloat(localStorage.getItem('snug')); if (v >= 0 && v <= 1) snug = v } catch {}
function cover (ratio, w, h) {
  const small = Math.min(w, h * ratio), k = small + (Math.max(w, h * ratio) - small) * snug, b = { w: k, h: k / ratio }, at = pans[camsNow()[zoom]?.name] || { x: 0.5, y: 0.5 }, low = document.body.classList.contains('idle') ? h : h - document.querySelector('footer').offsetHeight
  // at은 화면 가운데에 놓일 곳(캠 전체를 1로 본 비율). 단추가 보이는 동안에는 단추에 가린 아래쪽도 밀어 올려 볼 수 있다.
  const right = Math.max(0, (w - b.w) / 2), down = Math.max(0, (h - b.h) / 2)
  b.x = Math.min(right, Math.max(Math.min(right, w - b.w), w / 2 - at.x * b.w)); b.y = Math.min(down, Math.max(Math.min(down, low - b.h), h / 2 - at.y * b.h))
  return b
}
$('screen').addEventListener('pointerdown', e => {
  if (e.isPrimary) { dragged = false; touches.clear(); pinch = null } grip = null; if (!fills() || e.target.closest('button')) return
  touches.set(e.pointerId, e); if (touches.size === 2) { const [a, z] = [...touches.values()]; dragged = true; pinch = { far: Math.hypot(a.clientX - z.clientX, a.clientY - z.clientY) || 1, w: bigOf(camsNow()[zoom]).w } }
  if (!e.isPrimary) return
  const b = bigOf(camsNow()[zoom]); grip = { id: e.pointerId, x: e.clientX, y: e.clientY, b }
})
addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, e)
  if (pinch && touches.size === 2 && fills()) {
    const [a, z] = [...touches.values()], c = camsNow()[zoom], ratio = c.w * clip().w / (c.h * clip().h), w = $('screen').clientWidth, h = $('screen').clientHeight, small = Math.min(w, h * ratio), large = Math.max(w, h * ratio)
    snug = Math.min(1, Math.max(0, (pinch.w * Math.hypot(a.clientX - z.clientX, a.clientY - z.clientY) / pinch.far - small) / (large - small || 1))); return place()
  }
  if (!grip || e.pointerId !== grip.id || !fills()) return
  const x = e.clientX - grip.x, y = e.clientY - grip.y; if (!dragged && Math.hypot(x, y) < 8) return
  dragged = true; const { b } = grip, w = $('screen').clientWidth, h = $('screen').clientHeight
  pans[camsNow()[zoom].name] = { x: (w / 2 - b.x - x) / b.w, y: (h / 2 - b.y - y) / b.h }
  const now = bigOf(camsNow()[zoom]); pans[camsNow()[zoom].name] = { x: (w / 2 - now.x) / now.w, y: (h / 2 - now.y) / now.h }; put($('frame'), now)
})
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { if (grip?.id === e.pointerId) grip = null; if (touches.delete(e.pointerId) && pinch) { pinch = null; grip = null; resized = performance.now(); try { localStorage.setItem('snug', snug.toFixed(3)) } catch {} } })
function bigOf (p) { const b = (fills() ? cover : fit)(p.w * clip().w / (p.h * clip().h), $('screen').clientWidth, $('screen').clientHeight); for (const k of ['x', 'y', 'w', 'h']) b[k] = Math.round(b[k]); return b }
/** 지금 영상이 놓인 자리와, 전체 화면에서 이 캠이 놓이는 자리 */
function picture () {
  if (zoom !== null) return bigOf(inView())
  const r = $('screen'), side = clip().tube ? 34 : 0, p = fit(clip().w / clip().h, r.clientWidth - side * 2, r.clientHeight)
  return { ...p, x: p.x + side }
}
function boxOf (i) { const p = picture(), c = camsNow()[i]; return { x: p.x + c.x * p.w, y: p.y + c.y * p.h, w: c.w * p.w, h: c.h * p.h } }
function camAt (e) {
  if (zoom !== null || !canZoom()) return null
  const s = $('screen').getBoundingClientRect(), x = e.clientX - s.x, y = e.clientY - s.y
  // 겹쳐 있으면 더 작은 쪽
  const hit = camsNow().map((_c, i) => ({ i, ...boxOf(i) })).filter(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h).sort((a, b) => a.w * a.h - b.w * b.h)
  return hit.length ? hit[0].i : null
}
const put = (el, b) => Object.assign(el.style, b ? { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', right: 'auto', bottom: 'auto' } : { left: '', top: '', width: '', height: '', right: '', bottom: '' })
/** 크게 보기를 바꾼 때. 유튜브는 크기가 바뀌면 화면을 다시 맞추느라 잠깐 걸린다. */
let resized = -1e9
function zoomTo (i) { zoom = i; resized = performance.now(); keep = null; hover = null; stopPick(); place() }
// ---------- 밝기·대비·채도 ----------
// 보이는 화면만 바꾸고 파일은 건드리지 않는다. 다른 영상을 열면 처음대로 돌아온다. (맥 플레이어와 같은 계산)
let tuneOpen = false
const TUNE = ['light', 'contrast', 'color'], tuned = () => TUNE.some(k => Number($(k).value))
function drawTune () {
  const [b, c, s] = TUNE.map(k => Number($(k).value) / 100), look = tuned() ? `brightness(${2 ** b}) contrast(${2 ** c}) saturate(${1 + s})` : ''
  $('frame').style.filter = grabbing ? '' : look; $('still').style.filter = look // 유튜브 장면을 가져오는 잠깐은 원래 화면으로 둔다
  for (const k of TUNE) { const e = $(k), v = Number(e.value), x = (v + 100) / 2; e.style.setProperty('--a', Math.min(x, 50) + '%'); e.style.setProperty('--b', Math.max(x, 50) + '%'); e.nextElementSibling.textContent = v > 0 ? '+' + v : v }
  $('tuneOff').disabled = !tuned()
  for (const b of document.querySelectorAll('.tune')) { b.classList.toggle('on', tuned()); b.setAttribute('aria-expanded', tuneOpen) }
}
function resetTune () { for (const k of TUNE) $(k).value = 0; drawTune() }
for (const k of TUNE) $(k).oninput = drawTune
$('tuneOff').onclick = e => { e.currentTarget.blur(); resetTune() }
for (const b of document.querySelectorAll('.tune')) b.onclick = () => { b.blur(); tuneOpen = !tuneOpen; drawTune(); place() }
function place () {
  const c = clip(), on = zoom !== null && !!c, isTube = !!c?.tube
  document.body.classList.toggle('fill', fills()); document.body.style.setProperty('--foot', document.querySelector('footer').offsetHeight + 'px')
  $('left').classList.toggle('zoom', on); $('zoomBar').hidden = !on; $('camHint').hidden = !c || (on && !isTube && !picking)
  const cams = camsNow(), names = cams.map(x => x.name)
  $('camHint').classList.toggle('on', picking)
  $('pickArea').textContent = picking ? '네모 올가미 취소' : '네모 올가미로 고르기'; $('pickArea').disabled = !c?.cams
  $('camHint').textContent = picking ? '크게 볼 곳을 끌어서 네모로 잡아 주세요.' + (scene && !scene.now ? '\n고르는 동안에는 같은 영상의 사진이 보여요.' : '') : on ? '크게 보면 유튜브가 더 좋은 화질로 보내 줘요.' : !c?.cams ? '캠 자리를 찾고 있어요…' : `${names.join(', ')} 화면을 누르면 크게 볼 수 있어요.`
  if ($('cams').textContent !== names.join('')) $('cams').replaceChildren(...names.map((n, i) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => zoomTo(i); return b }))
  $('cams').hidden = names.length < 2
  $('cams').childNodes.forEach((b, i) => b.classList.toggle('on', i === zoom))
  // 유튜브 화면은 보안상 앱이 다듬을 수 없다. 대신 크게 보면 유튜브가 더 좋은 화질로 보내 준다.
  $('sharpBox').hidden = isTube; $('sharp').checked = sharp && crisp.ok; $('sharp').disabled = !crisp.ok; $('sharpBox').classList.toggle('off', !crisp.ok)
  // 조절 막대는 크게 볼 때는 ‘선명하게’ 아래에, 아닐 때는 오른쪽 칸에 나온다.
  const home = on ? $('left') : $('files'); if ($('tuneRow').parentNode !== home) home.append($('tuneRow'))
  $('tuneRow').hidden = !c || !tuneOpen
  if (on) {
    const p = cams[zoom], r = bigOf(p)
    const wide = r.w / p.w, tall = wide * c.h / c.w, x = -p.x * wide, y = -p.y * tall
    put($('frame'), r); put($('video'), { x, y, w: wide, h: tall })
    $('tube').style.padding = '0'; put($('tube'), { x, y: y - 60, w: wide, h: tall + 120 }) // 유튜브가 띄우는 제목과 버튼은 잘려 나간 바깥에 놓인다
    crisp.set(sharp && !isTube ? p : null, Math.round(r.w * devicePixelRatio), Math.round(r.h * devicePixelRatio))
  } else { for (const id of ['frame', 'video', 'tube']) put($(id), null); $('tube').style.padding = ''; crisp.set(null) }
  if (picking && c) {
    // 고르는 동안 유튜브 화면은 감추고 멈춰 둔 장면을 보여 준다. 유튜브 화면 위에는 아무것도 덮지 않는다.
    const p = picture(), s = inView(), kx = p.w / s.w, ky = p.h / s.h
    if (asked) put($('lasso'), { x: p.x + (asked.x - s.x) * kx, y: p.y + (asked.y - s.y) * ky, w: asked.w * kx, h: asked.h * ky })
    if (isTube) { const v = $('still'), k = devicePixelRatio; v.width = Math.round(p.w * k); v.height = Math.round(p.h * k); put(v, p); v.getContext('2d').drawImage(scene.img, ...scene.part, 0, 0, v.width, v.height) }
    $('still').hidden = !isTube
  }
  // 유튜브 화면 위에는 아무것도 덮지 않으므로, 크게 본 유튜브가 X 단추 자리까지 차지하면 감춘다.
  const big = on && isTube ? bigOf(cams[zoom]) : null
  $('shut').hidden = !c || picking || (!!big && big.x + big.w > $('screen').clientWidth - 32 && big.y < 36)
  $('shut').title = isTube ? '유튜브 지우기' : '녹화본 지우기 (화면에서만 치워요. 파일은 그대로 있어요)'
  $('frame').style.visibility = picking && isTube ? 'hidden' : ''
  drawMark()
}

// ---------- 네모 올가미 ----------
let from = null, justPicked = false, asked = null // asked: 잡아 놓고 확대할지 묻는 중인 곳
// 고르는 동안 유튜브 화면 대신 보여 줄 장면 { img, part, now }. now가 아니면 같은 영상의 사진
let scene = null, grabbing = false
const clearLasso = () => { from = null; asked = null; put($('lasso'), { x: 0, y: 0, w: 0, h: 0 }) }
async function startPick () {
  if ($('pickArea').disabled || grabbing) return
  const c = clip(), big = zoom, wide = full
  keep = null; hover = null; place()
  if (c.tube) {
    grabbing = true; say(''); drawTune()
    const same = () => clip() === c && zoom === big && full === wide && !document.querySelector('dialog[open]') // 그사이 화면을 바꾸거나 시계·주소 창을 열었으면 그만둔다
    try {
      await new Promise(done => setTimeout(done, Math.max(50, resized + 1000 - performance.now()))) // 캠 테두리가 지워지고 화면이 제자리를 잡을 때까지
      const now = same() && tubeShows() ? await sceneNow(c) : null
      if (!same()) return
      pause(); scene = now || stillOf(c)
    } catch { scene = same() ? stillOf(c) : null } finally { grabbing = false; drawTune() }
    if (!same()) return
    if (!scene) { place(); return say('유튜브 영상을 재생한 다음, ‘네모 올가미로 고르기’를 다시 눌러 주세요.') }
  }
  picking = true; clearLasso(); $('pick').hidden = false; place()
}
/** 같은 영상의 사진에서 지금 보이는 부분 */
function stillOf (c) {
  if (!c.still) return null
  const [x, y, w, h] = c.still.part, s = inView()
  return { img: c.still.img, part: [x + s.x * w, y + s.y * h, s.w * w, s.h * h], now: false }
}
/** 유튜브 화면에서 영상이 놓인 자리만 잘라 낸다. 장면이 안 보이면(온통 검으면) null */
async function sceneNow (c) {
  const s = (zoom === null ? $('screen') : $('frame')).getBoundingClientRect(), side = zoom === null ? 34 : 0, box = [s.x + side, s.y, s.width - side * 2, s.height], png = await pc.scene(box)
  if (!png) return null
  const img = await createImageBitmap(new Blob([png], { type: 'image/png' })), k = img.width / box[2]
  const on = ratio => { const f = fit(ratio, box[2], box[3]); return [f.x, f.y, f.w, f.h].map(v => v * k) }, dark = part => eye(64, 64)(img, part).every(v => v < 24)
  if (zoom !== null) { const part = [0, 0, img.width, img.height]; return dark(part) ? null : { img, part, now: true } } // 크게 본 채로 고를 때는 보이는 그대로
  let part = on(c.w / c.h)
  if (dark(part)) return null
  // 사진이 없어 비율을 몰랐던 영상: 세로 영상 자리의 아래쪽이 비어 있으면 가로 영상이다.
  const wide = on(16 / 9), low = wide[1] + wide[3] + 4, end = part[1] + part[3]
  if (!c.still && c.h > c.w && low < end - 8 && dark([part[0], low, part[2], end - low])) { c.w = 16; c.h = 9; c.cams = guess(false); part = wide }
  // 가로 영상 자리의 위와 아래에도 장면이 있는지
  const high = on(9 / 16), over = c.w > c.h && part[1] - high[1] > 16 && !dark([high[0], high[1], high[2], part[1] - high[1] - 4]) && !dark([high[0], part[1] + part[3] + 4, high[2], part[1] - high[1] - 4])
  return { img, part, now: true, over }
}
function stopPick () { if (!picking) return; picking = false; scene = null; clearLasso(); $('askBox').close(); $('pick').hidden = true; place() }
/** 마우스가 있는 곳. 영상 밖으로는 나가지 않는다. */
const spot = e => { const s = $('screen').getBoundingClientRect(), p = picture(); return { x: Math.min(Math.max(e.clientX - s.x, p.x), p.x + p.w), y: Math.min(Math.max(e.clientY - s.y, p.y), p.y + p.h) } }
const lasso = e => { const b = spot(e); return { x: Math.min(from.x, b.x), y: Math.min(from.y, b.y), w: Math.abs(from.x - b.x), h: Math.abs(from.y - b.y) } }
$('pick').onpointerdown = e => { if (e.button !== 0) return; from = spot(e); $('pick').setPointerCapture(e.pointerId) }
$('pick').onpointermove = e => { if (from) put($('lasso'), lasso(e)) }
$('pick').onpointercancel = clearLasso
$('pick').onpointerup = e => {
  if (!from) return
  const r = lasso(e), p = picture(), s = inView()
  clearLasso(); justPicked = true; setTimeout(() => { justPicked = false }, 0)
  if (r.w < 16 || r.h < 16) return // 너무 작으면 잘못 누른 것으로 보고 다시 기다린다
  asked = { x: s.x + (r.x - p.x) / p.w * s.w, y: s.y + (r.y - p.y) / p.h * s.h, w: r.w / p.w * s.w, h: r.h / p.h * s.h }
  put($('lasso'), r); $('askBox').returnValue = ''; $('askBox').showModal(); $('askOk').focus()
}
$('askBox').onclose = () => {
  if (!picking || !asked) return
  if ($('askBox').returnValue !== 'ok') return clearLasso() // 다시 잡기
  // 지나치게 좁게 잡으면 알아볼 수 없으니, 화면의 8%보다 작아지지 않게 넓혀 준다.
  const w = Math.max(asked.w, 0.08), h = Math.max(asked.h, 0.08), at = (v, len, size) => Math.min(Math.max(v + len / 2 - size / 2, 0), 1 - size)
  own = { part: { x: at(asked.x, asked.w, w), y: at(asked.y, asked.h, h), w, h }, ratio: clip().w / clip().h }
  zoomTo(camsNow().length - 1)
}
$('pickArea').onclick = e => { e.currentTarget.blur(); picking ? stopPick() : startPick() }

function drawMark () {
  const b = hover === null ? null : boxOf(hover)
  $('mark').hidden = !b; $('screen').classList.toggle('hand', !!b || zoom !== null)
  if (b) { $('mark').classList.toggle('outside', !!clip().tube); $('mark').style.setProperty('--w', b.w + 'px'); put($('mark'), b) }
}
$('screen').onmousemove = e => { const i = camAt(e); if (i !== hover) { hover = i; drawMark() } }
$('screen').onmouseleave = () => { hover = null; drawMark() }
$('screen').onclick = e => {
  if (e.target.closest('button') || !clip() || picking || justPicked) return
  if (fills()) { if (!dragged) { hushed = true; draw() } return }
  if (zoom !== null) return zoomTo(null)
  const i = camAt(e)
  i === null ? toggle() : zoomTo(i)
}
$('whole').onclick = () => zoomTo(null)
$('sharp').onchange = e => { sharp = e.target.checked; pc.setSharp(sharp); e.target.blur(); place() }
const sizes = new ResizeObserver(() => place()); sizes.observe($('screen')); sizes.observe(document.querySelector('footer'))

// ---------- 전체화면 ----------
/** 장부를 감추고 영상만 크게 본다. 재생 막대는 화면 속 시계를 가리지 않게 영상 아래에 따로 두고, 가만히 있으면 숨긴다. */
function setFull (on) {
  if (on === full || (on && !clip())) return
  if (on) place0 = { top: $('table').scrollTop, picked }
  full = on; stopPick(); hover = null; $('note').textContent = ''; resized = woke = performance.now()
  document.body.classList.toggle('full', on)
  on ? $('controls').querySelector('.right').prepend($('whole'), $('cams')) : $('zoomBar').prepend($('whole'), $('cams'))
  drawFull(); pc.setFull(on); place()
  if (!on) bookBack()
}
/** 화면이 커지면 장부 줄이 다 보여서 위치가 풀린다. 돌아올 때, 창이 줄어드는 동안에도 보던 줄을 지킨다. */
let place0 = null
function bookBack () {
  if (full || !place0 || performance.now() - resized > 2000) return
  $('table').scrollTop = place0.top
  if (picked !== place0.picked) $('table').querySelector('tr.picked')?.scrollIntoView({ block: 'nearest' })
}
addEventListener('resize', () => { bookBack(); requestAnimationFrame(bookBack) })
function drawFull () {
  $('full').title = full ? '장부가 있는 화면으로 돌아가기 (Esc)' : '영상을 화면 가득 크게 보기 (F)'
  $('full').querySelector('span').textContent = full ? '전체화면 끝내기' : '전체화면'
  $('full').querySelector('path').setAttribute('d', full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')
}
const wake = () => { woke = performance.now(); hushed = false; document.body.classList.remove('idle') }
addEventListener('pointermove', e => { const at = `${e.clientX} ${e.clientY}`; if (at !== mouse) { mouse = at; wake() } }, true)
addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true)
$('full').onclick = e => { e.currentTarget.blur(); setFull(!full) }
pc.onFullEnd(() => setFull(false))

// ---------- 화면 그리기 ----------
const set = (el, key, value) => { if (el[key] !== value) el[key] = value }
const fill = el => el.style.setProperty('--at', (el.value - el.min) / (el.max - el.min || 1) * 100 + '%')
function drawFiles () {
  const c = clip()
  $('files').hidden = !c; $('empty').hidden = !!c
  if (!c) return
  $('clips').hidden = clips.length < 2; $('name').hidden = clips.length > 1
  $('clips').replaceChildren(...clips.map((x, i) => new Option(`${i + 1}. ${x.name}`, i))); $('clips').value = index
  $('name').textContent = c.name
  $('sound').textContent = c.tube ? '유튜브 방송에는 마이크 소리가 없어요. 소리는 녹화본으로 확인해 주세요.' : c.sound ? c.sound.name
    : c.own ? '영상에 들어 있는 소리로 재생해요' : '녹음 파일이 없어 소리 없이 재생해요. ‘녹화본 열기’에서 녹음 파일(m4a)도 골라 주세요.'
  $('sound').className = !c.tube && !c.sound && !c.own ? 'warn' : ''
  $('merge').hidden = $('split').hidden = !!c.tube
}
function draw () {
  const c = clip(), t = position()
  // 유튜브 화면 위에 막을 덮지 않고, 누른 것만 앱이 받는다. 준비 중이거나 광고가 나올 때는 유튜브가 받는다.
  $('tube').classList.toggle('quiet', zoom !== null || (!!c?.tube && canZoom()))
  const now = `${zoom} ${index} ${c?.id} ${c?.cams?.length} ${c?.tube} ${document.body.matches('.fill.idle')}`
  if (now !== placed) { placed = now; place() }
  if (document.activeElement !== $('bar') || !$('bar').matches(':active')) { $('bar').max = Math.max(1, c?.length || 1); $('bar').value = t }
  fill($('bar'))
  set($('now'), 'textContent', hms(t)); set($('length'), 'textContent', hms(c?.length || 0))
  set($('clock'), 'textContent', c && c.start !== null ? Clock.full(c.start + t) : '')
  $('setClock').hidden = !c || (c.start !== null && !c.tube)
  set($('setClock'), 'textContent', c?.start == null ? '시계 맞추기' : '시계 다시 맞추기')
  const on = playing(), d = on ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4v16l13-8z', path = $('play').querySelector('path')
  if (path.getAttribute('d') !== d) { path.setAttribute('d', d); $('play').setAttribute('aria-label', on ? '멈춤' : '재생') }
  document.body.classList.toggle('idle', full && (hushed || (on && performance.now() - woke > 3000)) && !$('drop').checkVisibility())
  $('whole').hidden = zoom === null
  for (const id of ['bar', 'back', 'play', 'ahead', 'step', 'rate', 'volume', 'full']) set($(id), 'disabled', !c)
  if (sheet) color()
}
function drawStep () {
  $('step').value = step
  for (const [id, word] of [['back', '되감기 (←)'], ['ahead', '빨리 감기 (→)']]) { $(id).title = `${step}초 ${word}`; $(id).setAttribute('aria-label', $(id).title); $(id).querySelector('text').textContent = step }
}
setInterval(draw, 100)

// ---------- 누르기와 키 ----------
for (const b of document.querySelectorAll('.pickVideo')) b.onclick = () => choose('video')
$('pickBook').onclick = () => choose('book')
$('shut').onclick = e => { e.currentTarget.blur(); clearClips() }
$('shutBook').onclick = e => { e.currentTarget.blur(); clearBook() }
$('manual').onclick = () => pc.manual()
$('play').onclick = toggle
$('back').onclick = back; $('ahead').onclick = ahead
$('bar').oninput = () => seek(Number($('bar').value))
$('setClock').onclick = askClock
$('clips').onchange = e => { show(Number(e.target.value)); e.target.blur() }
$('sheets').onchange = e => { $('search').value = ''; pickSheet(Number(e.target.value)); e.target.blur() }
$('search').oninput = () => { shut.clear(); drawRows() }
$('step').onchange = e => { step = Number(e.target.value); pc.setStep(step); drawStep(); e.target.blur() }
$('rate').onchange = e => { const r = Number(e.target.value); duo.setRate(r); toTube('rate', r); e.target.blur() }
$('volume').oninput = e => { const x = Number(e.target.value); duo.setVolume(x); toTube('volume', x); fill(e.target) }
$('table').onclick = e => { const tr = e.target.closest('tbody tr'); if (tr && !e.target.closest('.memo,.more button')) jump(shown[tr.sectionRowIndex]) }
for (const b of document.querySelectorAll('.cancel')) b.onclick = () => b.closest('dialog').close()
$('shortcut').onclick = async () => { const ok = await pc.shortcut().catch(() => false); $('shortcut').textContent = ok ? '바탕화면에 바로가기를 만들었어요' : '바로가기를 만들지 못했어요' }
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.altKey || e.metaKey || e.target.matches('input:not([type=range])')) return
  if (e.code === 'Space') { if (!e.repeat) toggle() } else if (e.key === 'ArrowLeft') back(); else if (e.key === 'ArrowRight') ahead()
  else if (e.key === 'Escape' && picking) stopPick()
  else if (e.code === 'KeyF') { if (!e.repeat) setFull(!full) }
  else if (e.key === 'Escape' && full) setFull(false)
  else if (e.key === 'Escape' && zoom !== null) zoomTo(null)
  else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && sheet && !e.target.matches('select,input')) {
    const i = shown.indexOf(picked) + (e.key === 'ArrowDown' ? 1 : -1)
    if (shown[i]) { jump(shown[i]); $('table').querySelectorAll('tbody tr')[i].scrollIntoView({ block: 'nearest' }) }
  } else return
  e.preventDefault()
}, true)

// ---------- 끌어다 놓기 ----------
const hasFiles = e => [...e.dataTransfer?.types || []].includes('Files')
addEventListener('dragenter', e => { if (hasFiles(e)) $('drop').hidden = false })
addEventListener('dragover', e => e.preventDefault())
$('drop').addEventListener('dragleave', () => { $('drop').hidden = true })
addEventListener('drop', async e => { e.preventDefault(); $('drop').hidden = true; open(await pc.dropped(e.dataTransfer)) })

const info = await pc.info()
step = info.step; sharp = info.sharp; drawStep(); drawFull(); drawTune(); $('shortcut').hidden = !info.win; fill($('volume')); draw()
