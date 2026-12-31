import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, Plane, PMREMGenerator, PointLight, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, type Group, type Material } from 'three'
import { gaze, makeModel, makeToy, type Toy, type ToyName } from './objects'

const calm = matchMedia('(prefers-reduced-motion: reduce)')

/** A dark studio with a few strip lights: what makes black metal readable. */
function softboxes() {
  const room = new Scene()
  const lamp = (color: string, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new Mesh(new BoxGeometry(w, h, 0.1), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: BackSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    room.add(m)
  }
  room.background = new Color('#171118')
  lamp('#fff1de', 16, 5, 1.2, 0, 6, 2)
  lamp('#ffd9b0', 11, 0.7, 7, -6, 0.5, 2.5)
  lamp('#c9b6ff', 7, 0.5, 7, 6, 1, 0.5)
  lamp('#fff1de', 5, 3, 0.35, 1.5, 1.2, 6)
  lamp('#ff5b2e', 6, 5, 0.6, 1, -5, -2)
  return room
}

function studio(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.toneMapping = NeutralToneMapping
  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(softboxes(), 0.012).texture
  scene.environmentIntensity = 1.25
  pmrem.dispose()
  const key = new DirectionalLight('#ffe9cf', 1.8)
  key.position.set(-2, 4, 4)
  scene.add(key)
  return { renderer, scene }
}
export function disposeTree(root: Group) {
  root.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose()
      ;(o.material as Material).dispose()
    }
  })
}

// ─── Icons: one WebGL context draws them all and copies each to its canvas ───
const SIZE = 288
interface Slot { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D; toy: Toy; t: number; energy: number; hold: boolean; seen: boolean; dirty: boolean }
let shop: ReturnType<typeof studio> | undefined
const lens = new PerspectiveCamera(28, 1, 0.1, 20)
lens.position.set(0, 0, 5)
const slots = new Map<HTMLCanvasElement, Slot>()
const tilt = { x: 0, y: 0, gx: 0, gy: 0 }
let frame = 0
let last = 0

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const s = slots.get(e.target as HTMLCanvasElement)
    if (!s) continue
    if (e.isIntersecting && !s.seen) s.energy = 1.4
    s.seen = e.isIntersecting
    s.dirty = true
  }
  wake()
})
addEventListener('pointermove', (e) => {
  gaze.x = (e.clientX / innerWidth) * 2 - 1
  gaze.y = (e.clientY / innerHeight) * 2 - 1
  if (e.pointerType === 'touch' || !slots.size) return
  tilt.gx = (e.clientY / innerHeight - 0.5) * 0.45
  tilt.gy = (e.clientX / innerWidth - 0.5) * 0.8
  wake()
}, { passive: true })

function wake() {
  if (!frame) {
    last = performance.now()
    frame = requestAnimationFrame(draw)
  }
}
function draw(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  frame = 0
  const { renderer, scene } = shop!
  if (calm.matches) tilt.gx = tilt.gy = 0
  const turning = Math.abs(tilt.gx - tilt.x) + Math.abs(tilt.gy - tilt.y) > 0.002
  tilt.x += (tilt.gx - tilt.x) * Math.min(1, dt * 7)
  tilt.y += (tilt.gy - tilt.y) * Math.min(1, dt * 7)
  let again = turning
  for (const s of slots.values()) {
    if (!s.seen) continue
    const live = !calm.matches && (s.hold || s.energy > 0.01)
    if (!live && !turning && !s.dirty) continue
    if (live) {
      s.energy = s.hold ? Math.max(1, s.energy - dt) : Math.max(0, s.energy - dt * 0.8)
      s.t += dt * Math.min(1, s.energy)
      s.toy.tick(s.t)
      again = true
    }
    const e = Math.min(1, s.energy)
    s.toy.group.rotation.set(tilt.x, tilt.y + Math.sin(s.t * 2.2) * 0.12 * e, 0)
    s.toy.group.scale.setScalar(1 + 0.09 * e)
    scene.add(s.toy.group)
    renderer.render(scene, lens)
    scene.remove(s.toy.group)
    s.pen.clearRect(0, 0, SIZE, SIZE)
    s.pen.drawImage(renderer.domElement, 0, 0)
    s.dirty = false
  }
  if (again) wake()
}

export function mountIcon(canvas: HTMLCanvasElement, what: ToyName | { positions: Float32Array; color: string }) {
  if (!shop) {
    shop = studio(document.createElement('canvas'))
    shop.renderer.setSize(SIZE, SIZE, false)
  }
  canvas.width = canvas.height = SIZE
  let toy: Toy
  if (typeof what === 'string') toy = makeToy(what)
  else {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(what.positions, 3))
    toy = makeModel(g, what.color)
    toy.tick(0)
  }
  const slot: Slot = { canvas, pen: canvas.getContext('2d')!, toy, t: 0, energy: 0, hold: false, seen: false, dirty: true }
  slots.set(canvas, slot)
  seen.observe(canvas)
  return {
    poke() { slot.energy = 1.3; wake() },
    hold(on: boolean) { slot.hold = on; if (on) slot.energy = Math.max(1, slot.energy); wake() },
    dispose() { seen.unobserve(canvas); slots.delete(canvas); disposeTree(toy.group) },
  }
}

// ─── Hero: a dark workshop. The pointer is the torch, and pieces can be thrown ───
interface Body { toy: Toy; pos: Vector3; vel: Vector3; home: Vector3; spin: Vector3; rot: Vector3; size: number; born: number; phase: number }
/** Name, position as a share of the free area, size, depth. Phones keep the first eight. */
const CAST: [ToyName, number, number, number, number][] = [
  ['spool', 0.7, 0.36, 1.35, 0], ['nozzle', -0.86, -0.62, 0.95, 0.4], ['printer', 0.34, -0.5, 1.25, 0.2], ['coins', 0.86, -0.62, 0.95, 0.5],
  ['bolt', 0.33, 0.72, 0.62, -0.4], ['spaghetti', -0.4, -0.86, 0.72, 0.3], ['magnet', 0.98, 0.86, 0.6, 0], ['pencil', -0.96, 0.84, 0.6, -0.3],
  ['parcel', 0.62, -0.98, 0.62, 0.6], ['tag', 0.99, 0.08, 0.55, 0.2], ['wrench', -0.12, 0.98, 0.5, -0.5],
]

export function mountHero(host: HTMLElement, canvas: HTMLCanvasElement) {
  const { renderer, scene } = studio(canvas)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  const camera = new PerspectiveCamera(30, 1, 0.1, 60)
  camera.position.z = 14
  scene.environmentIntensity = 0.75
  const torch = new PointLight('#ffb27a', 0, 14, 1.4)
  torch.position.set(3, 1, 4)
  scene.add(torch)
  const half = { x: 1, y: 1 }
  let bodies: Body[] = []
  let small: boolean | null = null
  const cursor = new Vector3(99, 99, 0)
  const start = performance.now()

  const place = () => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    half.y = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z
    half.x = half.y * camera.aspect
    const phone = w < 720
    if (phone !== small) {
      small = phone
      bodies.forEach((b) => { scene.remove(b.toy.group); disposeTree(b.toy.group) })
      bodies = CAST.slice(0, phone ? 8 : CAST.length).map(([name, , , size], i) => {
        const toy = makeToy(name)
        scene.add(toy.group)
        return { toy, size, pos: new Vector3(), vel: new Vector3(), home: new Vector3(), spin: new Vector3(), rot: new Vector3(), born: i * 0.09, phase: i * 1.7 }
      })
    }
    bodies.forEach((b, i) => {
      const [, x, y, size, z] = CAST[i]!
      // On phones the pieces live under the text instead of beside it.
      if (phone) b.home.set((((i % 4) / 3) * 2 - 1) * half.x * 0.74, half.y * (i < 4 ? -0.42 : -0.8), z)
      else b.home.set(x * (half.x - 0.7), y * (half.y - 0.6), z)
      b.size = size * (phone ? Math.min(0.62, half.x * 0.24) / Math.max(0.8, size) : Math.min(1.15, half.x / 6.2))
      if (now0) b.pos.copy(b.home).setY(calm.matches ? b.home.y : half.y + 2.5)
    })
    now0 = false
    if (calm.matches) paint(0)
  }
  let now0 = true

  // Pointer
  const ray = new Raycaster()
  const plane = new Plane(new Vector3(0, 0, 1), 0)
  const spot = new Vector2()
  let held: Body | null = null
  const project = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    spot.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
    ray.setFromCamera(spot, camera)
    ray.ray.intersectPlane(plane, cursor)
  }
  const hit = () => bodies.filter((b) => ray.ray.distanceToPoint(b.pos) < b.size * 0.95).sort((a, b) => b.pos.z - a.pos.z)[0] ?? null
  const interactive = (e: Event) => (e.target as Element).closest('a, button, input, select, label')
  const down = (e: PointerEvent) => {
    if (e.button || interactive(e)) return
    project(e)
    held = hit()
    if (!held) return
    e.preventDefault()
    host.setPointerCapture(e.pointerId)
    host.classList.add('grabbing')
  }
  const move = (e: PointerEvent) => {
    project(e)
    if (!held && e.pointerType === 'mouse') host.classList.toggle('grab', !interactive(e) && !!hit())
  }
  const up = () => {
    if (held) {
      held.vel.clampLength(0, 26)
      held.spin.set(held.vel.y * 0.5, held.vel.x * 0.5, 0)
    }
    held = null
    host.classList.remove('grabbing')
  }
  const leave = () => { if (!held) cursor.set(99, 99, 0) }

  const gap = new Vector3()
  function paint(dt: number) {
    const age = (performance.now() - start) / 1000
    // Left alone, the torch wanders on its own.
    if (cursor.x < 90) gap.copy(cursor)
    else gap.set(Math.sin(age * 0.5) * half.x * 0.6 + half.x * 0.2, Math.cos(age * 0.37) * half.y * 0.6, 0)
    torch.position.lerp(gap.setZ(3.4), dt ? Math.min(1, dt * 6) : 1)
    torch.intensity = Math.min(1, age / 1.6 + (dt ? 0 : 1)) * 95
    for (const b of bodies) {
      if (dt && age > b.born) {
        if (b === held) {
          gap.copy(cursor).setZ(b.home.z + 0.8).sub(b.pos)
          b.vel.lerp(gap.multiplyScalar(14), Math.min(1, dt * 18))
        } else {
          gap.copy(b.home).sub(b.pos)
          b.vel.addScaledVector(gap, dt * 16).multiplyScalar(Math.exp(-dt * 2.6))
          gap.copy(b.pos).sub(cursor).setZ(0)
          const d = gap.length()
          if (d < 1.7 && !held) b.vel.addScaledVector(gap.normalize(), (1.7 - d) * dt * 22)
        }
        for (const o of bodies) {
          if (o === b || age < o.born) continue
          gap.copy(b.pos).sub(o.pos).setZ(0)
          const reach = (b.size + o.size) * 0.86
          const d = gap.length()
          if (d > 0.001 && d < reach) b.vel.addScaledVector(gap.divideScalar(d), (reach - d) * dt * 60)
        }
        b.pos.addScaledVector(b.vel, dt)
        b.spin.multiplyScalar(Math.exp(-dt * 1.8))
        b.rot.addScaledVector(b.spin, dt)
        // Unwinds to its pose instead of stopping at a random angle.
        b.rot.multiplyScalar(Math.exp(-dt * (b.spin.length() < 1 ? 2.2 : 0.2)))
        b.toy.tick(age + b.phase)
      }
      const g = b.toy.group
      g.visible = age > b.born || !dt
      g.position.copy(b.pos)
      g.position.y += Math.sin(age * 1.1 + b.phase) * 0.07
      g.rotation.set(b.rot.x + Math.sin(age * 0.7 + b.phase) * 0.12, b.rot.y + Math.cos(age * 0.6 + b.phase) * 0.2, -b.vel.x * 0.025)
      g.scale.setScalar(b.size)
    }
    renderer.render(scene, camera)
  }

  let before = 0
  const loop = (now: number) => {
    paint(Math.min(0.033, (now - before) / 1000 || 0.016))
    before = now
  }
  const visible = new IntersectionObserver(([e]) => renderer.setAnimationLoop(e!.isIntersecting && !calm.matches ? loop : null))
  const sized = new ResizeObserver(place)
  place()
  sized.observe(host)
  visible.observe(host)
  // Vertical swipes scroll the page; the browser cancels the grab by itself.
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: leave } as const
  for (const [k, fn] of Object.entries(events)) host.addEventListener(k, fn as EventListener)
  return () => {
    renderer.setAnimationLoop(null)
    visible.disconnect()
    sized.disconnect()
    for (const [k, fn] of Object.entries(events)) host.removeEventListener(k, fn as EventListener)
    bodies.forEach((b) => disposeTree(b.toy.group))
    renderer.dispose()
  }
}
