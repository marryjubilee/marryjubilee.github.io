// 유튜브의 공식 삽입 재생기(youtube.com/embed)를 띄우고, 유튜브가 정한 메시지로만 조종한다.
// 유튜브의 스크립트를 이 사이트 안에서 실행하지 않으므로, 유튜브 쪽에서는 장부나 녹화본을 볼 수 없다.
// 영상 번호는 # 뒤로 받는다. # 뒤는 서버로 보내지지 않는다. (?v=는 예전 화면이 저장된 브라우저를 위해 남겨 둔 것)
const YT = 'https://www.youtube.com', id = location.hash.slice(1) || new URLSearchParams(location.search).get('v')
const send = m => parent.postMessage(m, location.origin)
const now = { time: 0, length: 0, state: -1, title: '' }
let frame = null, ready = false
const tell = m => frame?.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: 'widget', ...m }), YT)
const command = (func, ...args) => tell({ event: 'command', func, args })
addEventListener('message', e => {
  if (e.source === parent && e.origin === location.origin) {
    if (!ready) return
    const { op, value } = e.data
    if (op === 'play') command('playVideo')
    else if (op === 'pause') command('pauseVideo')
    else if (op === 'seek') command('seekTo', Number(value), true)
    else if (op === 'rate') command('setPlaybackRate', Number(value))
    else if (op === 'volume') command('setVolume', Number(value) * 100)
    return
  }
  if (e.origin !== YT || e.source !== frame?.contentWindow) return
  let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
  if (!m?.event) return
  // 유튜브가 들을 준비가 됐다고 하면 바로 다시 알린다. 이 말만으로는 아직 연결된 것이 아니다.
  if (m.event === 'readyToListen') return tell({ event: 'listening' })
  if (m.event === 'onError') return send({ kind: 'error', code: Number(m.info?.errorCode ?? m.info) })
  if (m.event === 'onStateChange') now.state = Number(m.info?.playerState ?? m.info)
  if (m.info && typeof m.info === 'object') {
    if (Number.isFinite(m.info.currentTime)) now.time = m.info.currentTime
    if (Number.isFinite(m.info.duration)) now.length = m.info.duration
    if (Number.isFinite(m.info.playerState)) now.state = m.info.playerState
    if (m.info.videoData?.title) now.title = String(m.info.videoData.title).slice(0, 200)
  }
  if (!ready && (m.event === 'onReady' || m.event === 'initialDelivery')) {
    ready = true; for (const x of ['onStateChange', 'onError']) command('addEventListener', x)
    send({ kind: 'ready', title: now.title })
    setInterval(() => send({ kind: 'tick', ...now }), 200)
  }
})
if (/^[\w-]{11}$/.test(id || '')) {
  frame = document.createElement('iframe')
  frame.allow = 'autoplay; encrypted-media'; frame.title = '유튜브 영상'; frame.referrerPolicy = 'strict-origin-when-cross-origin'
  frame.src = `${YT}/embed/${id}?` + new URLSearchParams({ enablejsapi: 1, origin: location.origin, widgetid: 1, controls: 0, playsinline: 1, rel: 0, disablekb: 1 })
  document.body.append(frame)
  // 재생기가 준비될 때까지 듣고 있다고 알린다.
  const knock = setInterval(() => { if (ready) clearInterval(knock); else tell({ event: 'listening' }) }, 250)
  setTimeout(() => { if (!ready) { clearInterval(knock); send({ kind: 'error', code: -1 }) } }, 20000)
}
