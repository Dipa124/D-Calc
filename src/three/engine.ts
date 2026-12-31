import {
  BufferAttribute, BufferGeometry, CircleGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Shape, ShapeGeometry, SpotLight, Vector3, WebGLRenderer, type Material,
} from 'three'
import { makeModel, makeToy, type Toy, type ToyName } from './objects'

const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** Set when this machine cannot animate smoothly: the pieces stay, the motion goes. */
let slow = false
const COARSE = devicePixelRatio > 1 ? 1 : 0.75
const still = () => slow || calm.matches

function studio(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const device = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  if (/swiftshader|llvmpipe|software|basic render/i.test(device)) slow = true
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  scene.add(new HemisphereLight('#f4f8ff', '#e8e6da', 1.75))
  return { renderer, scene }
}
/** Without the parallel extension this would only block earlier, so it is skipped. */
const compile = async (renderer: WebGLRenderer, what: Scene, camera: PerspectiveCamera, lights: Scene) => {
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(what, camera, lights).catch(() => {})
}
function disposeTree(root: Group) {
  root.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose()
      ;(o.material as Material).dispose()
    }
  })
}

// ─── Icons: one WebGL context draws them all and copies each to its canvas ───
const SIZE = 256
interface Slot { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D; toy: Toy; t: number; energy: number; seen: boolean; dirty: boolean }
let shop: ReturnType<typeof studio> | undefined
let warm: Promise<unknown> | true | undefined
const lens = new PerspectiveCamera(30, 1, 0.1, 20)
lens.position.set(0.34, -0.3, 5.6)
const slots = new Map<HTMLCanvasElement, Slot>()
let frame = 0
let last = 0

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const s = slots.get(e.target as HTMLCanvasElement)
    if (s) s.seen = e.isIntersecting
  }
  wake()
})
function wake() {
  if (frame || warm !== true) return
  last = performance.now()
  frame = requestAnimationFrame(draw)
}
/** Only what is on screen and moving gets drawn; otherwise nothing runs. */
function draw(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  frame = 0
  let again = false
  const { renderer, scene } = shop!
  for (const s of slots.values()) {
    const live = !still() && s.energy > 0
    if (!s.seen || (!live && !s.dirty)) continue
    if (live) {
      s.energy = Math.max(0, s.energy - dt * 0.8)
      s.t += dt * Math.min(1, s.energy)
      s.toy.tick(s.t)
      again = true
    }
    const e = Math.min(1, s.energy)
    s.toy.group.rotation.y = Math.sin(s.t * 2.2) * 0.16 * e
    s.toy.group.position.z = 0.3 * e
    scene.add(s.toy.group)
    renderer.render(scene, lens)
    scene.remove(s.toy.group)
    s.pen.clearRect(0, 0, SIZE, SIZE)
    s.pen.drawImage(renderer.domElement, 0, 0)
    s.dirty = false
  }
  if (again) wake()
}

export function mountIcon(canvas: HTMLCanvasElement, what: ToyName | Float32Array, color: string) {
  if (!shop) {
    shop = studio(document.createElement('canvas'))
    shop.renderer.setSize(SIZE, SIZE, false)
    const sun = new DirectionalLight('#fff0d8', 2.1)
    sun.position.set(-2.4, 2.6, 4.4)
    sun.castShadow = true
    sun.shadow.mapSize.set(512, 512)
    sun.shadow.radius = 2.5
    sun.shadow.normalBias = 0.03
    Object.assign(sun.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 12 })
    const table = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ color: '#0d2a22', opacity: 0.3 }))
    table.position.z = -0.8
    table.receiveShadow = true
    shop.scene.add(sun, table)
  }
  canvas.width = canvas.height = SIZE
  let toy: Toy
  if (typeof what === 'string') toy = makeToy(what, color)
  else {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(what, 3))
    toy = makeModel(g, color)
    toy.tick(0)
  }
  const slot: Slot = { canvas, pen: canvas.getContext('2d')!, toy, t: 0, energy: 0, seen: false, dirty: true }
  slots.set(canvas, slot)
  seen.observe(canvas)
  if (!warm) {
    // Shaders compile in the background instead of freezing the first frame.
    const { renderer, scene } = shop
    const sample = new Scene().add(toy.group)
    warm = compile(renderer, sample, lens, scene).then(() => { warm = true; wake() })
  }
  return {
    poke() { slot.energy = Math.max(slot.energy, 1.2); wake() },
    /** A few seconds of motion, then rest: nothing spins for ever. */
    hold(on: boolean) { slot.energy = on ? 4 : Math.min(slot.energy, 1); wake() },
    dispose() { seen.unobserve(canvas); slots.delete(canvas); disposeTree(toy.group) },
  }
}

// ─── The table: one piece per cost, and the pointer is the lamp that casts their shadows ───
const WALLS = { light: ['#d6e0d8', '#fbfdf6', '#3d5a50'], dark: ['#33463e', '#cfe0cf', '#0f1b17'] } as const

/** Printed plaster: a first layer laid at 45°, plus the unevenness of a hand. */
function plaster(s: { vertexShader: string; fragmentShader: string }) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xy;')
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vAt;
float grain(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float relief(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x), mix(grain(i + vec2(0, 1)), grain(i + 1.0), f.x), f.y); }
float height(vec2 p) { return relief(p * 0.9) + relief(p * 3.1) * 0.3; }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float line = (vAt.x + vAt.y) * 78.0;
vec2 slope = vec2(height(vAt + vec2(0.05, 0.0)), height(vAt + vec2(0.0, 0.05))) - height(vAt);
normal = normalize(normal - vec3(slope * 0.7, 0.0) + vec3(0.7, 0.7, 0.0) * cos(line) * 0.07 * (1.0 - smoothstep(0.8, 2.2, fwidth(line))));`)
}

interface Piece { el: HTMLElement; toy: Toy | null; name: ToyName; color: string; x: number; y: number; size: number; z: number; share: number; t: number }
export interface Cell { el: HTMLElement; name: ToyName; color: string }

export function mountHero(host: HTMLElement, canvas: HTMLCanvasElement, cells: Cell[], theme: 'light' | 'dark') {
  const { renderer, scene } = studio(canvas)
  renderer.setPixelRatio(slow ? COARSE : Math.min(devicePixelRatio, 1.5))
  const camera = new PerspectiveCamera(22, 1, 0.1, 80)
  camera.position.z = 20
  const wallpaint = new MeshStandardMaterial({ roughness: 1 })
  wallpaint.onBeforeCompile = plaster
  const wall = new Mesh(new PlaneGeometry(60, 40), wallpaint)
  wall.receiveShadow = true
  const lamp = new SpotLight('#fff6e6', 2.3, 0, 1.4, 0.2, 0)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(innerWidth < 720 ? 1024 : 2048, innerWidth < 720 ? 1024 : 2048)
  lamp.shadow.radius = 3
  lamp.shadow.normalBias = 0.04
  lamp.shadow.camera.near = 1
  scene.add(wall, lamp, lamp.target)

  // Somebody lives in the shadows.
  const lid = new Shape()
  lid.moveTo(-1, 0)
  lid.quadraticCurveTo(0, 1.05, 1, 0)
  lid.quadraticCurveTo(0, -0.75, -1, 0)
  const white = new MeshBasicMaterial()
  const dark = new MeshBasicMaterial()
  const eyes = [-1, 1].map((side) => {
    const eye = new Group().add(new Mesh(new ShapeGeometry(lid, 16), white), new Mesh(new CircleGeometry(0.4, 24), dark))
    eye.children[1]!.position.z = 0.01
    eye.rotation.z = side * 0.16
    scene.add(eye)
    return eye
  })
  const haunt = { who: 3, height: 0.2, open: 0, until: 0 }

  const paintWalls = (name: 'light' | 'dark') => {
    const [paint, light, shade] = WALLS[name]
    wallpaint.color.set(paint)
    white.color.set(light)
    dark.color.set(shade)
  }
  paintWalls(theme)

  const half = { x: 1, y: 1 }
  const pieces: Piece[] = cells.map((c) => ({ ...c, toy: null, x: 0, y: 0, size: 1, z: 0, share: 0, t: 0 }))
  let hovered = -1
  const aim = new Vector3()
  const pointer = new Vector3()
  let start = performance.now()
  let next = 0
  let before = 0
  let timer = 0

  const place = () => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // Constant scale: a hundred pixels are one unit whatever the window.
    half.y = h / 200
    half.x = w / 200
    camera.position.z = half.y / Math.tan((camera.fov * Math.PI) / 360)
    camera.far = camera.position.z + 5
    camera.updateProjectionMatrix()
    const base = host.getBoundingClientRect()
    for (const p of pieces) {
      const r = p.el.getBoundingClientRect()
      p.x = (r.left + r.width / 2 - base.left) / 100 - half.x
      p.y = half.y - (r.top + r.height / 2 - base.top) / 100
      p.size = Math.min(r.width, r.height) / 200
    }
    lamp.shadow.camera.far = half.x * 3 + 12
    if (!pointer.z) rest()
    wakeUp()
  }
  /** Late afternoon: low sun, long shadows. */
  const rest = () => { aim.set(half.x * 0.15, half.y * 1.5, 3.1) }
  const spot = new Vector3()
  /** Where a given height of a piece casts its shadow on the wall. */
  const shadowOf = (p: Piece, height: number) => {
    const crown = p.z + p.size * height
    const reach = crown / Math.max(0.5, lamp.position.z - crown)
    return spot.set(p.x + (p.x - lamp.position.x) * reach, p.y + (p.y - lamp.position.y) * reach, 0)
  }
  /** Eyes need bare wall: no piece or label on top, and inside the frame. */
  const free = () => Math.abs(spot.x) < half.x - 0.3 && Math.abs(spot.y) < half.y - 0.2 && pieces.every((o) => {
    const dx = Math.abs(spot.x - o.x) / o.size
    const dy = (spot.y - o.y) / o.size
    return Math.hypot(dx, dy) > 0.98 && !(dx < 1 && dy < -0.75 && dy > -1.75)
  })

  function step(now: number) {
    const dt = Math.min(0.04, (now - before) / 1000)
    before = now
    let busy = false
    // One piece per frame, so building them never blocks a click.
    if (next < pieces.length) {
      const p = pieces[next++]!
      p.toy = makeToy(p.name, p.color)
      scene.add(p.toy.group)
      p.t = next
      busy = true
      if (still() && next < pieces.length) return true
    }
    const k = still() ? 1 : 1 - Math.exp(-dt * 7)
    if (lamp.position.distanceTo(aim) > 0.01) {
      lamp.position.lerp(aim, k)
      lamp.target.position.set(lamp.position.x * 0.25, lamp.position.y * 0.25, 0)
      busy = true
    }
    pieces.forEach((p, i) => {
      if (!p.toy) return
      const up = 0.55 * p.size + 0.1 + Math.sqrt(p.share) * 1.1 * p.size + (hovered === i ? 0.7 : 0)
      if (Math.abs(up - p.z) > 0.002) busy = true
      p.z += (up - p.z) * k
      if (!still() && (hovered === i || now - start < 2600)) {
        p.t += dt
        p.toy.tick(p.t)
        busy = true
      }
      // Undo the perspective shift: pieces rise towards the eye, not sideways.
      const fit = 1 - p.z / camera.position.z
      p.toy.group.position.set(p.x * fit, p.y * fit, p.z)
      p.toy.group.scale.setScalar(p.size * fit)
    })
    const p = pieces[haunt.who]!
    const long = shadowOf(p, haunt.height) && free()
    const want = long && next >= pieces.length && (now < haunt.until || still()) ? 1 : 0
    if (Math.abs(want - haunt.open) > 0.01) busy = true
    haunt.open += (want - haunt.open) * (still() ? 1 : 1 - Math.exp(-dt * 14))
    const s = p.size * 0.22
    eyes.forEach((eye, i) => {
      eye.visible = haunt.open > 0.03
      eye.position.set(spot.x + (i ? 1 : -1) * s * 1.35, spot.y + s * 0.4, 0.02)
      eye.scale.set(s, s * haunt.open, 1)
      const pupil = eye.children[1]!
      const dx = lamp.position.x - spot.x
      const dy = lamp.position.y - spot.y
      const d = Math.hypot(dx, dy) || 1
      pupil.position.set((dx / d) * 0.42, (dy / d) * 0.12, 0.01)
    })
    renderer.render(scene, camera)
    return busy
  }

  let running = false
  let onScreen = false
  let ready = false
  // Watches its own pace: first fewer pixels, then no motion at all.
  let frames = 0
  let spent = 0
  let lowered = false
  const pace = (ms: number) => {
    if (slow || next < pieces.length || !ms) return
    spent += ms
    if (++frames < 12 && spent < 900) return
    const mean = spent / frames
    frames = spent = 0
    if (mean < 40) return
    if (lowered) slow = true
    lowered = true
    lamp.shadow.mapSize.set(1024, 1024)
    lamp.shadow.map?.dispose()
    lamp.shadow.map = null
    renderer.setPixelRatio(COARSE)
  }
  const loop = (now: number) => {
    pace(Math.max(0, now - before))
    if (!step(now)) sleep()
  }
  function wakeUp() {
    if (running || !onScreen || !ready) return
    running = true
    before = performance.now()
    renderer.setAnimationLoop(loop)
  }
  function sleep() {
    running = false
    renderer.setAnimationLoop(null)
  }
  // Every few seconds they look out from another shadow, then hide again.
  const stir = () => {
    if (still() || !onScreen || document.hidden) return
    const now = performance.now()
    if (now < haunt.until) return
    if (haunt.open < 0.05) {
      const dens = pieces.flatMap((p, i) => [-0.4, -0.1, 0.2, 0.5].filter((h) => shadowOf(p, h) && free()).map((h) => [i, h] as const))
      const den = dens[Math.floor(Math.random() * dens.length)]
      if (!den) return
      ;[haunt.who, haunt.height] = den
      haunt.until = now + 3200
    }
    wakeUp()
  }
  timer = window.setInterval(stir, 1700)

  const move = (e: PointerEvent) => {
    if (still() || !onScreen) return
    const r = host.getBoundingClientRect()
    pointer.set((e.clientX - r.left) / 100 - half.x, half.y - (e.clientY - r.top) / 100, 1)
    aim.set(pointer.x, Math.max(-half.y * 1.4, pointer.y), 3.1)
    wakeUp()
  }
  const visible = new IntersectionObserver(([e]) => {
    onScreen = e!.isIntersecting
    if (onScreen) wakeUp()
    else sleep()
  })
  const sized = new ResizeObserver(place)
  place()
  lamp.position.set(half.x * 0.6, half.y * 0.4, 9)
  const first = pieces[next++]!
  first.toy = makeToy(first.name, first.color)
  scene.add(first.toy.group)
  compile(renderer, scene, camera, scene).then(() => { ready = true; start = performance.now(); wakeUp() })
  sized.observe(host)
  visible.observe(host)
  addEventListener('pointermove', move, { passive: true })
  return {
    shares(list: number[]) { pieces.forEach((p, i) => { p.share = list[i]! }); wakeUp() },
    hover(i: number) { hovered = i; wakeUp() },
    theme(name: 'light' | 'dark') { paintWalls(name); wakeUp() },
    dispose() {
      onScreen = false
      sleep()
      clearInterval(timer)
      visible.disconnect()
      sized.disconnect()
      removeEventListener('pointermove', move)
      pieces.forEach((p) => p.toy && disposeTree(p.toy.group))
      wall.geometry.dispose()
      wallpaint.dispose()
      renderer.dispose()
    },
  }
}
