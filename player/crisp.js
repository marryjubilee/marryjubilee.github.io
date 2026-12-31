// 크게 보는 캠을 또렷하게 그린다. 녹화본에 없는 글자나 무늬를 지어내지 않고, 있는 선만 살린다. (맥 플레이어와 같은 계산)
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D img; uniform vec4 src; uniform vec2 size; out vec4 color;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`
// 1. 선의 방향을 따라 늘린다
const ENLARGE = HEAD + `void main() {
  vec2 g = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), p = g / size * src.zw - 0.5, f = fract(p);
  ivec2 o = ivec2(floor(p)), lo = ivec2(src.xy), hi = ivec2(src.xy + src.zw) - 1;
  vec3 c[16]; float l[16];
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    int i = y * 4 + x; c[i] = texelFetch(img, clamp(o + lo + ivec2(x - 1, y - 1), lo, hi), 0).rgb; l[i] = luma(c[i]);
  }
  float xx = 0.0, yy = 0.0, xy = 0.0;
  for (int y = 1; y < 3; y++) for (int x = 1; x < 3; x++) {
    int i = y * 4 + x; float w = (x == 1 ? 1.0 - f.x : f.x) * (y == 1 ? 1.0 - f.y : f.y);
    float dx = l[i + 1] - l[i - 1], dy = l[i + 4] - l[i - 4];
    xx += w * dx * dx; yy += w * dy * dy; xy += w * dx * dy;
  }
  float d = sqrt((xx - yy) * (xx - yy) + 4.0 * xy * xy), sum = xx + yy;
  vec2 across = vec2(1, 0);
  if (d >= 1e-6) across = normalize(abs(xx - yy + d) + abs(xy) < 1e-6 ? vec2(0, 1) : vec2(xx - yy + d, 2.0 * xy));
  float lean = (sum < 1e-6 ? 0.0 : d / sum) * smoothstep(0.0005, 0.01, sum);
  vec2 s = vec2(1.0 + 0.15 * lean, 1.0 - 0.45 * lean);
  vec3 total = vec3(0), low = vec3(1), high = vec3(0); float weight = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    int i = y * 4 + x; vec2 v = vec2(x - 1, y - 1) - f;
    vec2 r = vec2(dot(v, across), dot(v, vec2(-across.y, across.x))) * s; float q = min(dot(r, r), 4.0);
    float a = 0.4 * q - 1.0, k = 0.25 * q - 1.0, w = (25.0 / 16.0 * a * a - 9.0 / 16.0) * k * k;
    total += c[i] * w; weight += w;
    if (x > 0 && x < 3 && y > 0 && y < 3) { low = min(low, c[i]); high = max(high, c[i]); }
  }
  vec3 slack = (high - low) * 0.15;
  color = vec4(clamp(total / weight, low - slack, high + slack), 1);
}`
// 2. 흐린 경계만 살린다
const CRISP = HEAD + `vec3 at(int x, int y) { return texelFetch(img, clamp(ivec2(gl_FragCoord.xy) + ivec2(x, y), ivec2(0), ivec2(size) - 1), 0).rgb; }
void main() {
  int n = int(max(1.0, floor(size.x / src.z * 0.75 + 0.5)));
  vec3 e = at(0, 0), u = at(0, -n), l = at(-n, 0), r = at(n, 0), d = at(0, n);
  vec3 soft = (e * 4.0 + (u + l + r + d) * 2.0 + at(-n, -n) + at(n, -n) + at(-n, n) + at(n, n)) / 16.0;
  vec3 low = min(e, min(min(u, d), min(l, r))), high = max(e, max(max(u, d), max(l, r)));
  float gain = 1.2 * smoothstep(0.012, 0.06, luma(high - low));
  vec3 slack = (high - low) * 0.12;
  color = vec4(clamp(e + vec3(luma(e - soft)) * gain, low - slack, high + slack), 1);
}`

export class Crisp {
  constructor (canvas, video) { this.canvas = canvas; this.video = video; this.part = null; this.waiting = 0; this.open(); canvas.hidden = true
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; canvas.hidden = true })
    canvas.addEventListener('webglcontextrestored', () => { this.open(); this.draw() })
    video.addEventListener('emptied', () => { canvas.hidden = true })
  }
  /** 그래픽 칩을 쓸 수 없는 노트북이면 ok가 false다. 그때는 확대만 된다. */
  open () {
    this.ok = false
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, desynchronized: false, failIfMajorPerformanceCaveat: true, powerPreference: 'low-power' })
    if (!gl) return
    const make = text => {
      const p = gl.createProgram()
      for (const [kind, code] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0, 1); }'], [gl.FRAGMENT_SHADER, text]]) { const s = gl.createShader(kind); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s) }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null
      return { p, src: gl.getUniformLocation(p, 'src'), size: gl.getUniformLocation(p, 'size') }
    }
    const picture = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t }
    this.first = make(ENLARGE); this.second = make(CRISP)
    if (!this.first || !this.second) return
    this.from = picture(); this.middle = picture(); this.buffer = gl.createFramebuffer(); this.w = this.h = 0
    gl.bindVertexArray(gl.createVertexArray()); this.ok = true
  }
  /** part: 크게 볼 칸(화면 전체를 1로 본 비율). null이면 끈다. w, h: 화면에 놓일 크기(화소) */
  set (part, w, h) {
    this.part = part; this.tw = w; this.th = h
    if (!part) { this.canvas.hidden = true; return }
    this.draw(); this.next()
  }
  next () {
    if (this.waiting || !this.part) return
    this.waiting = this.video.requestVideoFrameCallback(() => { this.waiting = 0; this.draw(); this.next() })
  }
  draw () {
    const { gl, video: v, canvas, tw: w, th: h } = this
    if (!this.part || !this.ok || v.readyState < 2) return
    const vw = v.videoWidth, vh = v.videoHeight, [x, y, pw, ph] = [this.part.x * vw, this.part.y * vh, this.part.w * vw, this.part.h * vh]
    // 원본보다 작게 보일 때는 다듬을 것이 없으니 원래 화면을 그대로 보여 준다.
    if (w <= pw || w > gl.getParameter(gl.MAX_TEXTURE_SIZE) || h < 1) { canvas.hidden = true; return }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    gl.bindTexture(gl.TEXTURE_2D, this.from)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v)
    if (this.w !== w || this.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, this.middle); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.middle, 0); this.w = w; this.h = h
    }
    gl.viewport(0, 0, w, h)
    for (const [prog, picture, into] of [[this.first, this.from, this.buffer], [this.second, this.middle, null]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.bindTexture(gl.TEXTURE_2D, picture); gl.useProgram(prog.p)
      gl.uniform4f(prog.src, x, y, pw, ph); gl.uniform2f(prog.size, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    canvas.hidden = false
  }
}
