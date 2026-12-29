// 영상 여러 장면을 견주어 캠이 놓인 자리를 찾는다. (맥 플레이어와 같은 계산)
// 배경과 글자는 늘 그대로이고 캠 화면만 달라지는 것, 캠 둘레에 곧은 경계선이 늘 같은 자리에 있는 것을 이용한다.
const CELL = 8, SHAPES = [[16 / 9, 0.8], [4 / 3, 0.6], [9 / 16, 0.4], [3 / 4, 0.4]]
const near = (a, b, by) => Math.abs(a / b - 1) < by, shaped = (w, h, by) => SHAPES.some(q => near(w / h, q[0], by))

/** frames: 밝기만 담은 같은 크기(w×h)의 장면들. 돌려주는 자리는 화면 전체를 1로 본 비율 { x, y, w, h } */
export function findCams (frames, w, h) {
  const n = frames.length
  if (n < 2 || w < 64 || h < 64) return []
  // 1. 장면마다 달라지는 칸
  const cw = Math.floor(w / CELL), ch = Math.floor(h / CELL), change = new Float32Array(cw * ch)
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    let sum = 0
    for (let y = j * CELL; y < (j + 1) * CELL; y++) for (let x = i * CELL; x < (i + 1) * CELL; x++) {
      let low = 255, high = 0
      for (let k = 0; k < n; k++) { const v = frames[k][y * w + x]; if (v < low) low = v; if (v > high) high = v }
      sum += high - low
    }
    change[j * cw + i] = sum / CELL / CELL
  }
  // 2. 여러 장면에 되풀이해 나오는 경계선. 줄을 따라 더해 두어 어느 구간이든 바로 센다.
  const rows = new Uint8Array(w * h), cols = new Uint8Array(w * h)
  for (const f of frames) for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    if (y && Math.abs(f[p] - f[p - w]) > 5) rows[p]++
    if (x && Math.abs(f[p] - f[p - 1]) > 5) cols[p]++
  }
  const across = new Uint16Array((h + 1) * (w + 1)), down = new Uint16Array((w + 1) * (h + 1))
  /** 장면 가운데 share만큼에 나오면 경계선으로 친다 */
  const drawLines = share => {
    const need = Math.ceil(n * share)
    for (let y = 1; y < h; y++) for (let x = 0, o = y * (w + 1); x < w; x++) across[o + x + 1] = across[o + x] + (rows[y * w + x] >= need ? 1 : 0)
    for (let x = 1; x < w; x++) for (let y = 0, o = x * (h + 1); y < h; y++) down[o + y + 1] = down[o + y] + (cols[y * w + x] >= need ? 1 : 0)
  }
  /** 가로선 y가 x0~x1 사이에서 얼마나 이어지는지(0~1). 흐릿한 경계는 이웃 줄에 걸치므로 둘 중 나은 쪽을 본다. 화면 끝은 늘 경계다. */
  const part = (table, size, at, a, b) => (table[at * (size + 1) + b] - table[at * (size + 1) + a]) / (b - a)
  const edge = (table, size, end, at, a, b) => at <= 0 || at >= end ? 0.75 : part(table, size, at, a, b)
  const H = (y, a, b) => edge(across, w, h, y, a, b), V = (x, a, b) => edge(down, h, w, x, a, b)

  /** 밝기가 least보다 많이 달라진 칸을 움직인 것으로 보고 캠을 찾는다 */
  const search = least => {
    // 3. 이어진 칸끼리 묶는다
    const moving = change.map(v => v > least ? 1 : 0)
    const group = new Int32Array(cw * ch), blobs = []
    for (let s = 0; s < moving.length; s++) {
      if (!moving[s] || group[s]) continue
      const b = { n: 0, x0: cw, y0: ch, x1: 0, y1: 0 }, list = [s]; blobs.push(b); group[s] = blobs.length
      while (list.length) {
        const q = list.pop(), x = q % cw, y = (q - x) / cw
        b.n++; b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x + 1); b.y1 = Math.max(b.y1, y + 1)
        for (let v = Math.max(0, y - 1); v <= Math.min(ch - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(cw - 1, x + 1); u++) { const t = v * cw + u; if (moving[t] && !group[t]) { group[t] = blobs.length; list.push(t) } }
      }
    }
    // 4. 큰 덩어리부터, 그것을 감싸는 가장 그럴듯한 네모를 고른다
    const count = new Uint32Array((cw + 1) * (ch + 1))
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) count[(j + 1) * (cw + 1) + i + 1] = moving[j * cw + i] + count[j * (cw + 1) + i + 1] + count[(j + 1) * (cw + 1) + i] - count[j * (cw + 1) + i]
    /** 이 네모 안에서 달라지는 칸의 비율 */
    const alive = r => {
      const a = Math.round(r.x0 / CELL), b = Math.round(r.y0 / CELL), c = Math.min(cw, Math.round(r.x1 / CELL)), d = Math.min(ch, Math.round(r.y1 / CELL)), k = cw + 1
      return (count[d * k + c] - count[b * k + c] - count[d * k + a] + count[b * k + a]) / Math.max(1, (c - a) * (d - b))
    }
    /** 글자 언저리의 잡티처럼 드문드문 붙은 가장자리는 덜어 낸다 */
    const trim = b => {
      const few = (x0, y0, x1, y1) => alive({ x0: x0 * CELL, y0: y0 * CELL, x1: x1 * CELL, y1: y1 * CELL }) < 0.15
      while (b.y1 - b.y0 > 4 && few(b.x0, b.y0, b.x1, b.y0 + 1)) b.y0++
      while (b.y1 - b.y0 > 4 && few(b.x0, b.y1 - 1, b.x1, b.y1)) b.y1--
      while (b.x1 - b.x0 > 4 && few(b.x0, b.y0, b.x0 + 1, b.y1)) b.x0++
      while (b.x1 - b.x0 > 4 && few(b.x1 - 1, b.y0, b.x1, b.y1)) b.x1--
    }
    const lines = (score, end, from, to) => {
      const all = []
      for (let at = 1; at < end; at++) { const s = score(at); if (s >= 0.3 && s >= score(at - 1) && s >= score(at + 1)) all.push([s, at]) }
      const best = all.sort((a, b) => b[0] - a[0]).slice(0, 14).map(a => a[1])
      return [...new Set([0, end, Math.max(0, from), Math.min(end, to), ...best])]
    }
    const found = []
    /** 이 칸(x0~x1, y0~y1)을 담는 네모 중 가장 그럴듯한 것. sure면 네 변이 뚜렷하고 카메라 비율이어야 한다. */
    const frame = (x0, y0, x1, y1, sure, whole) => {
      const ys = lines(y => whole ? H(y, 0, w) : H(y, x0, x1), h, y0, y1), xs = lines(x => whole ? V(x, 0, h) : V(x, y0, y1), w, x0, x1), slip = CELL * 1.5
      let best = null
      for (const l of xs) { if (l > x0 + slip) continue; for (const r of xs) {
        if (r < x1 - slip || r - l < w * 0.2) continue
        for (const t of ys) { if (t > y0 + slip) continue; for (const d of ys) {
          if (d < y1 - slip) continue
          const shape = (r - l) / (d - t)
          if (shape < 0.45 || shape > 2.6 || (r - l) * (d - t) < w * h * 0.05) continue
          if (found.some(f => Math.min(r, f.x1) - Math.max(l, f.x0) > slip && Math.min(d, f.y1) - Math.max(t, f.y0) > slip)) continue
          // 화면 끝에 닿은 변은, 이웃한 두 변이 뚜렷하거나 바로 안쪽까지 움직일 때만 경계로 친다.
          const T = t <= 0 ? -1 : H(t, l, r), D = d >= h ? -1 : H(d, l, r), L = l <= 0 ? -1 : V(l, t, d), R = r >= w ? -1 : V(r, t, d), pad = CELL * 2
          const rim = (p, q, x, y, u, v) => p + q >= 1.2 || alive({ x0: x, y0: y, x1: u, y1: v }) > 0.05 ? 0.75 : 0.3
          const four = [T < 0 ? rim(L, R, l, 0, r, pad) : T, D < 0 ? rim(L, R, l, h - pad, r, h) : D, L < 0 ? rim(T, D, 0, t, pad, d) : L, R < 0 ? rim(T, D, w - pad, t, w, d) : R], sides = four[0] + four[1] + four[2] + four[3], bonus = SHAPES.find(q => near(shape, q[0], 0.015))?.[1] || 0, box = { x0: l, y0: t, x1: r, y1: d }
          if (sure && (!bonus || Math.min(...four) < (whole ? 0.75 : 0.6) || ys.some(y => y > t + slip && y < d - slip && H(y, l, r) > 0.9) || xs.some(x => x > l + slip && x < r - slip && V(x, t, d) > 0.9))) continue
          const s = sides + bonus + alive(box)
          if (!best || s > best.s) best = { ...box, s }
        } }
      } }
      return best
    }
    for (const b of blobs.sort((a, b) => b.n - a.n)) {
      trim(b)
      const x0 = b.x0 * CELL, y0 = b.y0 * CELL, x1 = b.x1 >= cw ? w : b.x1 * CELL, y1 = b.y1 >= ch ? h : b.y1 * CELL
      // 손만 조금 움직인 캠은 덩어리가 작다. 시계 글자와 헷갈리지 않게, 이때는 네 변이 뚜렷하고 카메라 비율이어야 한다.
      const small = b.n < cw * ch * 0.012
      if (b.n < Math.max(4, cw * ch * 0.001)) break
      if (found.some(r => Math.min(x1, r.x1) - Math.max(x0, r.x0) > (x1 - x0) * 0.5 && Math.min(y1, r.y1) - Math.max(y0, r.y0) > (y1 - y0) * 0.5)) continue
      const best = frame(x0, y0, x1, y1, small, false)
      if (best && best.s > 2.2) found.push(best)
    }
    // 5. 아무도 움직이지 않은 캠은 네 변과, 안에 찍힌 것이 있는지로 찾는다
    for (let i = 0; i < 2 && found.length < 2; i++) {
      const best = frame(w, h, 0, 0, true, true)
      if (!best || !busy(frames[n >> 1], w, h, { x: best.x0 / w, y: best.y0 / h, w: (best.x1 - best.x0) / w, h: (best.y1 - best.y0) / h })) break
      found.push(best)
    }
    return found
  }
  // 압축 얼룩이 캠 사이 빈 곳까지 번지면 두 캠이 한 덩어리로 보이고, 중간부터 나온 캠은 경계선이 모자란다.
  // 카메라 비율이 아닌 것이 나오면, 더 크게 달라진 칸만으로 보거나 경계선 기준을 낮춰 다시 본다.
  const odd = list => list.filter(r => !SHAPES.some(q => near((r.x1 - r.x0) / (r.y1 - r.y0), q[0], 0.015))).length
  let found = null, best = -99
  for (const [share, least] of [[0.6, 4], [0.6, 10], [0.4, 4], [0.4, 10]]) {
    drawLines(share)
    const list = search(least), score = list.length - 2 * odd(list)
    if (score > best) { best = score; found = list }
    if (!odd(list)) break
  }
  drawLines(0.6)
  // 캠 두 개는 보통 크기가 같고 위아래나 옆으로 나란하다. 하나만 찾았으면 같은 크기의 짝이 있는지 본다.
  if (found.length === 1) {
    const f = found[0], fw = f.x1 - f.x0, fh = f.y1 - f.y0, by = (F, at, a, b) => Math.max(F(at - 1, a, b), F(at, a, b), F(at + 1, a, b)), few = Math.round(Math.max(w, h) / 200)
    let twin = null
    const test = (l, t) => {
      if (l < 0 || t < 0 || l + fw > w || t + fh > h || (Math.abs(l - f.x0) < fw - few && Math.abs(t - f.y0) < fh - few)) return
      const four = [by(H, t, l, l + fw), by(H, t + fh, l, l + fw), by(V, l, t, t + fh), by(V, l + fw, t, t + fh)], s = four[0] + four[1] + four[2] + four[3]
      if (Math.min(...four) > 0.25 && s > 2.7 && (!twin || s > twin.s)) twin = { x0: l, y0: t, x1: l + fw, y1: t + fh, s }
    }
    for (let t = 0; t <= h - fh; t++) for (let l = f.x0 - few; l <= f.x0 + few; l++) test(l, t)
    for (let l = 0; l <= w - fw; l++) for (let t = f.y0 - few; t <= f.y0 + few; t++) test(l, t)
    if (twin && busy(frames[n >> 1], w, h, { x: twin.x0 / w, y: twin.y0 / h, w: fw / w, h: fh / h })) found.push(twin)
  }
  // 6. 캠 두 개가 틈 없이 붙어 있으면 이음매에서 나눈다
  const split = (r, deep) => {
    const rw = r.x1 - r.x0, rh = r.y1 - r.y0
    // 둘 다 카메라 비율이면 이음매로 보고, 반으로 잘린 화면이면 선이 거의 끝까지 이어질 때만 나눈다.
    const good = (s, a, b, c, d) => [[a, b], [c, d]].every(([u, v]) => SHAPES.some(q => near(u / v, q[0], 0.02))) ? s > 0.5 : s > 0.85 && near(a, c, 0.015) && near(b, d, 0.015) && a / b > 0.45 && a / b < 2.6
    let best = null
    for (let x = r.x0 + Math.ceil(rw * 0.2); x < r.x1 - rw * 0.2; x++) { const s = V(x, r.y0, r.y1); if ((!best || s > best.s) && good(s, x - r.x0, rh, r.x1 - x, rh)) best = { s, a: { ...r, x1: x }, b: { ...r, x0: x } } }
    for (let y = r.y0 + Math.ceil(rh * 0.2); y < r.y1 - rh * 0.2; y++) { const s = H(y, r.x0, r.x1); if ((!best || s > best.s) && good(s, rw, y - r.y0, rw, r.y1 - y)) best = { s, a: { ...r, y1: y }, b: { ...r, y0: y } } }
    return best && deep ? [...split(best.a, deep - 1), ...split(best.b, deep - 1)] : [r]
  }
  return found.flatMap(r => split(r, 2)).map(r => {
    // 가장자리 번짐을 피해 조금 덜어 낸다. 화면 끝은 그대로 둔다.
    const a = r.x0 > 0 ? r.x0 + 1 : 0, b = r.y0 > 0 ? r.y0 + 1 : 0, c = r.x1 < w ? r.x1 - 1 : w, d = r.y1 < h ? r.y1 - 1 : h
    return { x: a / w, y: b / h, w: (c - a) / w, h: (d - b) / h }
  }).sort((a, b) => (Math.abs(a.y - b.y) > 0.1 ? a.y - b.y : a.x - b.x)).slice(0, 4)
}

/** 스튜디오가 화면에 캠을 놓는 자리. 가장자리 번짐을 피해 위아래 2화소씩 덜어 냈다. */
export const SLOTS = ['A cam', 'B cam'].map((name, i) => ({ name, x: 0, y: ([339, 1091][i] + 2) / 1920, w: 1, h: 604 / 1920 }))
/** 3캠 스튜디오가 캠을 놓는 자리. 위에서부터 608화소씩, 사이에 8화소 틈이 있다. 화면 끝이 아닌 변만 2화소씩 덜어 냈다. */
export const SLOTS3 = [['A cam', 0, 606], ['B cam', 618, 1222], ['C cam', 1234, 1838]].map(([name, a, b]) => ({ name, x: 0, y: a / 1920, w: 1, h: (b - a) / 1920 }))
const ALL = { name: '캠', x: 0, y: 0, w: 1, h: 1 }
export const isTall = (w, h) => Math.abs(w / h - 9 / 16) < 0.01
/** 장면을 볼 수 없을 때: 세로 화면이면 스튜디오 자리, 아니면 화면 전체 */
export const guess = tall => tall ? SLOTS : [ALL]

/** 3캠 스튜디오 화면인지. 캠 사이의 밝은 가로 틈 둘과 캠 왼쪽 위의 어두운 이름표가 늘 같은 자리에 있어, 캠이 움직이지 않아도 한 장면만으로 안다.
 *  다른 장면이 조금 섞여도 되도록 절반 넘는 장면에서 보이면 맞는 것으로 친다.
 *  가장 작은 창(배율 100%)에서는 영상 높이가 375화소쯤이라 틈이 흐려진다. 밝기 기준은 거기에 맞췄다. */
export function isThree (frames, w, h) {
  if (!isTall(w, h) || h < 340) return false
  const k = h / 1920
  const gap = (f, at) => [-2, -1, 0, 1, 2].some(d => {
    const y = Math.floor(at * k) + d, row = f.subarray(y * w, (y + 1) * w), mean = row.reduce((a, b) => a + b, 0) / w
    return mean >= 195 && row.reduce((n, v) => n + (Math.abs(v - mean) <= 20 ? 1 : 0), 0) >= w * 0.95
  })
  /** 이름표의 글자 왼쪽 빈 곳(x 20~32, y 26~78) */
  const tag = (f, top) => {
    for (let y = Math.ceil((top + 26) * k); y <= (top + 78) * k; y++) for (let x = Math.ceil(20 * k); x <= 32 * k; x++) if (f[y * w + x] > 140) return false
    return true
  }
  return frames.filter(f => gap(f, 612) && gap(f, 1228) && [0, 616, 1232].filter(t => tag(f, t)).length >= 2).length * 2 > frames.length
}

/** 이 자리에 무언가 찍혀 있는지. ‘No signal’ 글자만 있거나 빈 배경이면 아니다.
 *  물건이 적거나 어두운 책상은 무늬 있는 칸이 적어도 여기저기 퍼져 있고, 글자는 가운데와 구석에만 있다. 그래서 가로세로 넷으로 나눈 열여섯 조각 가운데 몇 조각에 있는지도 본다. 캠 테두리가 걸릴 수 있는 가장자리 칸은 뺀다. */
function busy (f, w, h, r) {
  let all = 0, rich = 0, inner = 0
  const spots = new Set(), L = r.x * w + CELL, R = (r.x + r.w) * w - CELL, T = r.y * h + CELL, D = (r.y + r.h) * h - CELL
  for (let y = Math.ceil(r.y * h); y + CELL <= (r.y + r.h) * h; y += CELL) for (let x = Math.ceil(r.x * w); x + CELL <= (r.x + r.w) * w; x += CELL) {
    let low = 255, high = 0
    for (let v = y; v < y + CELL; v++) for (let u = x; u < x + CELL; u++) { const c = f[v * w + u]; if (c < low) low = c; if (c > high) high = c }
    all++; if (high - low > 12) { rich++; if (x >= L && y >= T && x + CELL <= R && y + CELL <= D) { inner++; spots.add(Math.min(3, Math.floor((y + 4 - r.y * h) * 4 / (r.h * h))) * 4 + Math.min(3, Math.floor((x + 4 - r.x * w) * 4 / (r.w * w)))) } }
  }
  return rich > all * 0.12 || (inner > all * 0.04 && spots.size >= 10)
}
/** 캠 many개(셋이나 둘)를 한꺼번에 찾는다. 하나씩 찾으면 붙어 있는 캠은 한 덩어리로, 움직이지 않은 캠은 빈 곳으로 보이기 쉽다.
 *  캠이 나란하거나 크기가 맞물린다는 점을 이용해, 경계선이 가장 잘 맞는 자리들을 고른다. 없으면 null */
export function findSet (frames, w, h, many) {
  const n = frames.length
  if (n < 2 || w < 64 || h < 64) return null
  const rows = new Uint8Array(w * h), cols = new Uint8Array(w * h), W = w + 1, moved = new Uint32Array(W * (h + 1))
  for (const f of frames) for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    if (y && Math.abs(f[p] - f[p - w]) > 5) rows[p]++
    if (x && Math.abs(f[p] - f[p - 1]) > 5) cols[p]++
  }
  for (let y = 0, p = 0; y < h; y++) for (let x = 0, sum = 0; x < w; x++, p++) {
    let low = 255, high = 0
    for (let k = 0; k < n; k++) { const v = frames[k][p]; if (v < low) low = v; if (v > high) high = v }
    if (high - low > 12) sum++
    moved[(y + 1) * W + x + 1] = moved[y * W + x + 1] + sum
  }
  /** 이 네모에서 밝기가 달라진 화소의 비율 */
  const alive = r => (moved[r.y1 * W + r.x1] - moved[r.y0 * W + r.x1] - moved[r.y1 * W + r.x0] + moved[r.y0 * W + r.x0]) / ((r.x1 - r.x0) * (r.y1 - r.y0))
  const full = busy.bind(null, frames[n >> 1], w, h), seen = r => full({ x: r.x0 / w, y: r.y0 / h, w: (r.x1 - r.x0) / w, h: (r.y1 - r.y0) / h })
  const across = new Uint16Array((h + 1) * W), down = new Uint16Array(W * (h + 1)), slip = CELL * 1.5, total = alive({ x0: 0, y0: 0, x1: w, y1: h }) * w * h
  /** 선은 화소가 조금 번져도 되도록 위아래(양옆) 한 줄까지 본다. 화면 끝이면 -1 */
  const line = (table, size, end, at, a, b) => {
    if (at <= 0 || at >= end) return -1
    let s = 0
    for (let k = Math.max(1, at - 1); k <= Math.min(end - 1, at + 1); k++) s = Math.max(s, table[k * (size + 1) + b] - table[k * (size + 1) + a])
    return s / (b - a)
  }
  const H = (y, a, b) => line(across, w, h, y, a, b), V = (x, a, b) => line(down, h, w, x, a, b)
  const sides = r => [H(r.y0, r.x0, r.x1), H(r.y1, r.x0, r.x1), V(r.x0, r.y0, r.y1), V(r.x1, r.y0, r.y1)]
  /** 네모 안을 끝에서 끝까지 가르는 선이 있으면 캠 하나가 아니다 */
  const cut = r => {
    for (let y = Math.ceil(r.y0 + slip); y < r.y1 - slip; y++) if (H(y, r.x0, r.x1) > 0.92) return true
    for (let x = Math.ceil(r.x0 + slip); x < r.x1 - slip; x++) if (V(x, r.y0, r.y1) > 0.92) return true
    return false
  }
  /** 자리마다 정말 무언가 찍혀 있는지(least곳 이상), 움직인 곳을 거의 다 담는지 */
  const real = (list, least) => list.filter(r => alive(r) > 0.02 || seen(r)).length >= least && !list.some(cut) && list.some(r => alive(r) > 0.02) && list.reduce((a, r) => a + alive(r) * (r.x1 - r.x0) * (r.y1 - r.y0), 0) > total * 0.85
  /** 선이 뚜렷한 곳을 여러 구간에서 고른다 */
  const peaks = (score, size, end) => {
    const all = new Map()
    for (const [a, b] of [[0, 1], [0, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1], [0, 1 / 2], [1 / 2, 1]]) {
      const got = []
      for (let at = 1; at < end; at++) { const s = score(at, Math.round(a * size), Math.round(b * size)); if (s >= 0.45) got.push([s, at]) }
      const kept = []
      for (const [s, at] of got.sort((a, b) => b[0] - a[0])) { if (kept.length === 8) break; if (kept.every(k => Math.abs(k - at) > 1)) { kept.push(at); all.set(at, Math.max(all.get(at) || 0, s)) } }
    }
    return [0, end, ...[...all].sort((a, b) => b[1] - a[1]).slice(0, 22).map(a => a[0])].sort((a, b) => a - b)
  }
  let best = null
  const offer = (list, s) => { if (!best || s > best.s) best = { list, s } }
  for (const share of [0.6, 0.4]) {
    const need = Math.ceil(n * share)
    for (let y = 1; y < h; y++) for (let x = 0, o = y * W; x < w; x++) across[o + x + 1] = across[o + x] + (rows[y * w + x] >= need ? 1 : 0)
    for (let x = 1; x < w; x++) for (let y = 0, o = x * (h + 1); y < h; y++) down[o + y + 1] = down[o + y] + (cols[y * w + x] >= need ? 1 : 0)
    const xs = peaks(V, h, w), ys = peaks(H, w, h)
    // 1. 크기가 같은 캠들이 같은 간격으로 위아래나 옆으로 나란한 것. 둘이면 맞춰 볼 선이 적으니 더 뚜렷해야 한다.
    const lane = (flip) => {
      const [len, side, cross, F, G] = flip ? [w, h, ys, V, H] : [h, w, xs, H, V]
      const box = (a, b, c, d) => flip ? { x0: a, x1: b, y0: c, y1: d } : { x0: c, x1: d, y0: a, y1: b }
      const tries = []
      for (const c of cross) for (const d of cross) {
        const wide = d - c
        if (wide < side * 0.2) continue
        const e = new Float32Array(len + 1); for (let at = 0; at <= len; at++) e[at] = F(at, c, d)
        const sizes = new Set(SHAPES.flatMap(q => { const v = flip ? wide * q[0] : wide / q[0], all = []; for (let k = Math.floor(v * 0.98); k <= v * 1.02; k++) all.push(k); return all })), even = Math.round(len / many)
        for (const size of [...sizes, even]) {
          if (size < len * 0.12 || size * many > len + 2) continue
          const free = !sizes.has(size), two = many < 3, floor = free ? (two ? 0.85 : 0.6) : two ? 0.4 : 0.35, room = Math.max(0, len - size * many)
          /** 이 자리의 선. 화면 끝이면 -1, 모자라면 null */
          const at = v => v <= 0 || v >= len - 1 ? -1 : e[v] >= floor ? e[v] : null
          for (let top = 0; top <= (free ? 0 : room); top++) {
            const a = at(top), b = at(top + size)
            if (a === null || b === null) continue
            for (let gap = 0; top + size * many + gap * (many - 1) <= Math.max(len, size * many) && gap <= (free ? 0 : size * 0.5); gap++) {
              const step = size + gap, all = [a, b, at(top + step), at(top + step + size)]
              if (!two) all.push(at(top + step * 2), at(top + step * 2 + size))
              if (all.includes(null)) continue
              const lines = all.filter(v => v >= 0), mean = lines.reduce((p, q) => p + q, 0) / lines.length
              if (lines.length >= (two ? 2 : 4) && mean >= (free ? 0.8 : two ? 0.65 : 0.6)) tries.push([mean, top, size, gap, c, d])
            }
          }
        }
      }
      let left = 60
      for (const [s, top, size, gap, c, d] of tries.sort((a, b) => b[0] - a[0])) {
        if (!left-- || (best && s + 0.75 <= best.s)) break
        const list = [0, 1, 2].slice(0, many).map(i => box(top + i * (size + gap), Math.min(len, top + i * (size + gap) + size), c, d))
        const edges = list.flatMap(r => [G(c, flip ? r.x0 : r.y0, flip ? r.x1 : r.y1), G(d, flip ? r.x0 : r.y0, flip ? r.x1 : r.y1)]).filter(v => v >= 0)
        if (edges.length && Math.min(...edges) < 0.35) continue
        const mean = edges.length ? edges.reduce((a, b) => a + b, 0) / edges.length : 0.75
        if (many < 3 && edges.length < 2 && s < 0.7) continue
        if (mean >= 0.55 && real(list, 2)) offer(list, s + mean)
      }
    }
    lane(false); lane(true)
    // 2. 위에 둘 아래에 하나, 큰 것 하나에 작은 것 둘처럼 섞인 것. 네 변이 뚜렷하고 카메라 비율인 네모들 가운데서 고른다.
    if (!best && many > 2) {
      const all = []
      for (const l of xs) for (const r of xs) { if (r - l < w * 0.2) continue; for (const t of ys) for (const d of ys) {
        if (d - t < h * 0.12 || !shaped(r - l, d - t, 0.02)) continue
        const box = { x0: l, y0: t, x1: r, y1: d }, four = sides(box).map(v => v < 0 ? 0.75 : v)
        if (Math.min(...four) < 0.6) continue
        all.push({ ...box, s: (four[0] + four[1] + four[2] + four[3]) / 4 })
      } }
      const list = all.sort((a, b) => b.s - a.s).slice(0, 60).filter(r => (alive(r) > 0.02 || seen(r)) && !cut(r)), apart = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) <= 2 || Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) <= 2
      const like = (a, b) => near(a.x1 - a.x0, b.x1 - b.x0, 0.03) && near(a.y1 - a.y0, b.y1 - b.y0, 0.03)
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { if (!apart(list[i], list[j])) continue; for (let k = j + 1; k < list.length; k++) {
        const three = [list[i], list[j], list[k]], [a, b, c] = three
        if (!apart(a, c) || !apart(b, c) || !(like(a, b) || like(a, c) || like(b, c))) continue
        // 움직이지 않은 캠은 움직인 캠과 크기가 같을 때만 믿는다. 벽에 걸린 그림이나 로고일 수 있다.
        if (!three.every(r => alive(r) > 0.02 || three.some(q => q !== r && alive(q) > 0.02 && like(q, r)))) continue
        const s = (a.s + b.s + c.s) / 3 * 2
        if ((!best || s > best.s) && real(three, 3)) offer(three, s)
      } }
    }
    if (best) break
  }
  return best && best.list.map(r => {
    const a = r.x0 > 0 ? r.x0 + 1 : 0, b = r.y0 > 0 ? r.y0 + 1 : 0, c = r.x1 < w ? r.x1 - 1 : w, d = r.y1 < h ? r.y1 - 1 : h
    return { x: a / w, y: b / h, w: (c - a) / w, h: (d - b) / h }
  }).sort((a, b) => (Math.abs(a.y - b.y) > 0.1 ? a.y - b.y : a.x - b.x))
}

/** 2캠 스튜디오 화면인지. 두 캠의 위아래 선 넷이 스튜디오 자리에 있고, 캠 둘에 모두 무언가 찍혀 있고, 캠 위와 사이의 배경은 그대로인지 본다.
 *  자리를 미리 알고 보는 것이라, 캠이 움직이지 않거나 그 안에 책상 모서리 같은 긴 선이 있어도 헷갈리지 않는다. */
export function isTwo (frames, w, h) {
  if (!isTall(w, h) || h < 200 || frames.length < 2) return false
  const k = h / 1920, n = frames.length, need = Math.ceil(n * 0.6)
  /** 이 높이의 앞뒤 한 줄 안에서, 경계가 늘 보이는 화소의 비율 */
  const edge = at => {
    let best = 0
    for (let y = Math.round(at * k) - 1; y <= Math.round(at * k) + 1; y++) {
      let sum = 0
      for (let x = 0; x < w; x++) { let seen = 0; for (const f of frames) if (Math.abs(f[y * w + x] - f[(y - 1) * w + x]) > 5) seen++; if (seen >= need) sum++ }
      best = Math.max(best, sum / w)
    }
    return best
  }
  // 캠 가장자리가 배경과 색이 같으면 선 하나는 안 보일 수 있다. 그때는 나머지 셋이 아주 뚜렷해야 한다.
  const four = [339, 947, 1091, 1699].map(edge).sort((a, b) => a - b)
  if (four[1] < 0.8 && (four[0] < 0.45 || four[0] + four[1] + four[2] + four[3] < 2.6)) return false
  /** 배경에서 밝기가 달라진 화소의 비율 */
  const stir = (from, to) => {
    let sum = 0, all = 0
    for (let y = Math.ceil(from * k) + 2; y < Math.floor(to * k) - 2; y++) for (let x = 0; x < w; x++) {
      let low = 255, high = 0
      for (const f of frames) { const v = f[y * w + x]; if (v < low) low = v; if (v > high) high = v }
      all++; if (high - low > 24) sum++
    }
    return sum / Math.max(1, all)
  }
  return stir(0, 339) < 0.03 && stir(947, 1091) < 0.03 && SLOTS.every((s, i) => busy(frames[n >> 1], w, h, s) || stir([339, 1091][i], [947, 1699][i]) > 0.03)
}

/** 크게 볼 캠들과 이름 */
export function camsOf (frames, w, h, none = guess(isTall(w, h))) {
  if (isThree(frames, w, h)) return SLOTS3
  if (isTwo(frames, w, h)) return SLOTS
  const tall = isTall(w, h), close = Math.max(0.006, 3.5 / h), odd = list => list.some(r => !shaped(r.w * w, r.h * h, 0.03))
  /** 스튜디오의 자리와 같은지. 같으면 이름까지 맞춘다. */
  const same = (list, slots) => tall && list?.length === slots.length && list.every((r, i) => r.w > 0.98 && Math.abs(r.y - slots[i].y) < close && Math.abs(r.y + r.h - slots[i].y - slots[i].h) < close)
  let found = findCams(frames, w, h)
  if (same(found, SLOTS3)) return SLOTS3
  if (same(found, SLOTS)) return SLOTS
  // 셋을 다 찾지 못했거나 카메라 비율이 아닌 것이 섞였으면, 캠이 셋이나 둘이라고 보고 한 번 더 찾는다.
  const three = found.length < 3 || odd(found) ? findSet(frames, w, h, 3) : null
  if (same(three, SLOTS3)) return SLOTS3
  // 화면을 꽉 채운 캠 하나는 그대로 둔다. 책상 모서리나 문틀을 캠 사이로 잘못 볼 수 있다.
  const whole = found.length === 1 && found[0].w > 0.98 && found[0].h > 0.98 && !odd(found)
  const two = whole ? null : tall || found.length < 2 || odd(found) ? findSet(frames, w, h, 2) : null
  if (same(two, SLOTS)) return SLOTS
  found = three || ((found.length < 2 || odd(found)) && two) || found
  if (!found.length) return none
  const near = Math.max(0.004, 2.5 / h) // 작은 창에서 가져온 장면은 한 화소가 더 크다
  const slot = r => tall && r.w > 0.98 ? SLOTS.find(s => Math.abs(r.y - s.y) < near && Math.abs(r.y + r.h - s.y - s.h) < near) : undefined
  const out = found.map(r => slot(r) || r)
  // 한쪽만 찾았을 때, 다른 쪽에도 움직이지 않는 장면이 찍혀 있으면 함께 보여 준다.
  if (out.length === 1 && SLOTS.includes(out[0])) {
    const other = SLOTS[1 - SLOTS.indexOf(out[0])]
    return busy(frames[frames.length >> 1], w, h, other) ? SLOTS : out
  }
  if (out.every(r => SLOTS.includes(r))) return out
  return out.map(({ x, y, w, h }, i) => ({ name: out.length > 1 ? `캠 ${i + 1}` : '캠', x, y, w, h }))
}
