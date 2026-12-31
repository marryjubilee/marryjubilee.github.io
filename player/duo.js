// 영상 파일과 녹음 파일을 함께 재생한다. 녹음의 시계를 기준으로 삼고, 소리 없는 영상 쪽의 빠르기를 아주 조금씩 바꿔 맞춘다.
const READY = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 1 : 3
const until = (el, name) => new Promise((resolve, reject) => {
  const off = fn => () => { el.removeEventListener(name, ok); el.removeEventListener('error', no); fn() }, ok = off(resolve), no = off(() => reject(el.error || new Error('재생할 수 없음')))
  el.addEventListener(name, ok); el.addEventListener('error', no)
})

/** 그림을 w×h로 줄여 밝기만 꺼내는 함수를 만든다. part는 그림에서 쓸 칸(화소) */
export const eye = (w, h) => {
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })
  c.imageSmoothingQuality = 'high'
  return (img, part) => {
    part ? c.drawImage(img, ...part, 0, 0, w, h) : c.drawImage(img, 0, 0, w, h)
    const d = c.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h)
    for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8
    return g
  }
}

export class Duo {
  constructor (video, audio) {
    this.v = video; this.a = audio; this.length = 0; this.want = false; this.goal = null; this.rate = 1; this.turn = 0
    setInterval(() => this.keep(), 40)
  }
  /** 파일을 실제로 열어 길이와 화면 크기를 본다. 지금 보는 화면은 건드리지 않는다. */
  static async measure (url, kind) {
    const el = document.createElement(kind)
    el.preload = 'metadata'; el.muted = true; el.src = url
    try {
      await until(el, 'loadedmetadata')
      if (kind === 'video' && !el.videoWidth) throw new Error('영상이 없음')
      const size = { w: el.videoWidth, h: el.videoHeight }
      // 녹화 중에 꺼진 파일은 길이가 적혀 있지 않을 수 있어서, 끝으로 가 보고 잰다.
      if (!Number.isFinite(el.duration)) { const moved = until(el, 'seeked'); el.currentTime = 1e7; await moved; return { length: el.currentTime, ...size } }
      return { length: el.duration, ...size }
    } finally { el.removeAttribute('src'); el.load() }
  }
  /** 캠 자리를 찾을 때 견줄 장면 10장을 영상 처음부터 끝까지 고르게 뽑는다. 밝기만 쓴다. go가 거짓을 돌려주면 그만둔다. */
  static async scenes (url, length, go) {
    const el = document.createElement('video'), out = []
    el.preload = 'auto'; el.muted = true; el.src = url
    try {
      await until(el, 'loadeddata')
      const k = 960 / Math.max(el.videoWidth, el.videoHeight), w = Math.round(el.videoWidth * k), h = Math.round(el.videoHeight * k), see = eye(w, h)
      for (let i = 0; i < 10; i++) {
        const moved = until(el, 'seeked'); el.currentTime = length * (i + 0.5) / 10; await moved
        if (!go()) return null
        out.push(see(el))
      }
      return { frames: out, w, h }
    } finally { el.removeAttribute('src'); el.load() }
  }
  async load (url, soundUrl, length, at) {
    const turn = ++this.turn
    this.want = false; this.goal = null; this.length = length; this.sound = !!soundUrl
    this.v.pause(); this.a.pause()
    this.v.muted = this.sound
    this.v.src = url
    if (soundUrl) this.a.src = soundUrl; else this.a.removeAttribute('src')
    this.setRate(this.rate); this.goal = at; this.time = at
    await Promise.all([until(this.v, 'loadedmetadata'), soundUrl && until(this.a, 'loadedmetadata')]).catch(() => {})
    if (turn === this.turn) this.seek(this.goal ?? at)
  }
  close () { this.turn++; this.want = false; this.length = 0; this.time = 0; this.goal = null; for (const el of [this.v, this.a]) { el.pause(); el.removeAttribute('src'); el.load() } }
  setRate (r) { this.rate = r; for (const el of [this.v, this.a]) { el.defaultPlaybackRate = r; el.playbackRate = r } }
  setVolume (x) { this.v.volume = x; this.a.volume = x }
  play () { this.want = true; this.keep() }
  pause () { this.want = false; this.keep() }
  /** 정확한 위치로 옮긴다. 막대를 끄는 동안에는 마지막 위치만 따라간다. */
  seek (t) { this.goal = this.time = t; this.chase() }
  chase () {
    const { v, a } = this
    if (this.goal === null || v.readyState < 1 || v.seeking || (this.sound && (a.readyState < 1 || a.seeking))) return
    const t = this.goal
    this.goal = null
    v.currentTime = t
    if (this.sound) a.currentTime = Math.min(t, a.duration || t)
  }
  keep () {
    const { v, a } = this
    if (!this.length) return
    this.chase()
    const moving = this.goal !== null || v.seeking || (this.sound && a.seeking)
    if (!moving) this.time = Math.min(v.currentTime, this.length)
    if (this.want && !moving && (v.ended || this.time >= this.length - 0.02)) this.want = false
    const over = !this.sound || a.ended || (!moving && v.currentTime >= a.duration - 0.05) // 녹음이 영상보다 먼저 끝났을 때
    // 둘 다 준비됐을 때만 같이 간다. 한쪽이 늦으면 다른 쪽도 기다린다.
    const go = this.want && !moving && v.readyState >= READY && (over || a.readyState >= READY)
    // 소리는 조금 늦게 나오기 시작한다. 소리가 실제로 움직인 뒤에 영상을 출발시킨다.
    const lead = over || !v.paused || (!a.paused && a.currentTime > v.currentTime + 0.005)
    for (const [el, on] of [[a, go && !over], [v, go && lead]]) if (on === el.paused) on ? el.play().catch(() => {}) : el.pause()
    let r = this.rate
    if (go && !over && !a.paused && !v.paused) {
      const gap = v.currentTime - a.currentTime
      if (Math.abs(gap) > 0.4) { v.currentTime = a.currentTime + 0.05; return }
      // 빠르기를 바꾸면 소리의 위치가 한 번 튀기도 해서, 느리게 볼 때도 1초 안에 따라잡게 한다.
      if (Math.abs(gap) > 0.012) r -= Math.max(-0.3, Math.min(0.3, gap * 2))
    }
    if (Math.abs(v.playbackRate - r) > 0.002) v.playbackRate = r
  }
}
