import {
  AlwaysStencilFunc, BackSide, BufferAttribute, BufferGeometry, Color, DecrementWrapStencilOp, DirectionalLight, DoubleSide,
  ExtrudeGeometry, FrontSide, GreaterDepth, Group, HemisphereLight, IncrementWrapStencilOp, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NotEqualStencilFunc,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Shape, Vector3, WebGLRenderer, ZeroStencilOp, type Material,
} from 'three'

const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** Set when this machine cannot animate smoothly: the piece stays, the motion goes. */
let slow = false
const still = () => slow || calm.matches

/** Blurring what lies behind each pane is also work for the graphics card. */
const plainGlass = () => document.documentElement.classList.add('plain')

const HEIGHT = 2
const BINS = 96
const TURNS = 32

/** The house piece, shown until a model is opened: a vase as spiral printing makes them. */
function vase() {
  const rings = 120
  const around = 160
  const at: number[] = []
  const index: number[] = []
  for (let i = 0; i <= rings; i++) {
    const t = i / rings
    const belly = 0.5 + 0.2 * Math.sin(t * 4.1 + 0.35) + 0.07 * t
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2
      const r = belly * (1 + 0.075 * Math.cos(9 * (a + t * 1.25)))
      at.push(Math.cos(a) * r, t * HEIGHT, Math.sin(a) * r)
      if (i < rings) {
        const k = i * around + j
        const n = i * around + ((j + 1) % around)
        index.push(k, k + around, n, n, k + around, n + around)
      }
    }
  }
  for (const y of [0, HEIGHT]) {
    const c = at.length / 3
    const row = y ? rings * around : 0
    at.push(0, y, 0)
    for (let j = 0; j < around; j++) index.push(...(y ? [c, row + ((j + 1) % around), row + j] : [c, j, (j + 1) % around]))
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
  g.setIndex(index)
  return g
}

/** Stands the model up like an exhibit: longest side vertical, broadest face to the front. */
function pose(positions: Float32Array, solid: number) {
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < solid; i++) {
    const v = positions[i]!
    if (v < lo[i % 3]!) lo[i % 3] = v
    if (v > hi[i % 3]!) hi[i % 3] = v
  }
  const size = lo.map((v, i) => hi[i]! - v) as [number, number, number]
  const wide = size[0] >= size[2] ? 0 : 2
  const up = size[wide]! > size[1] * 1.3 ? wide : 1
  const rest = [0, 1, 2].filter((i) => i !== up) as [number, number]
  const [x, z] = size[rest[0]]! >= size[rest[1]]! ? rest : [rest[1], rest[0]]
  const axis = (i: number) => new Vector3(+(i === 0), +(i === 1), +(i === 2))
  const right = axis(x)
  const top = axis(up)
  const front = new Vector3().crossVectors(right, top)
  const scale = Math.min(HEIGHT / size[up]!, 1.7 / Math.hypot(size[x]!, size[z]! * 0.6))
  const middle = new Vector3(...lo.map((v, i) => (v + hi[i]!) / 2) as [number, number, number])
  const turn = new Matrix4().makeBasis(right, top, front).transpose()
  const m = new Matrix4().makeTranslation(0, (size[up]! * scale) / 2, 0).multiply(new Matrix4().makeScale(scale, scale, scale)).multiply(turn)
    .multiply(new Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z))
  return { m, height: size[up]! * scale, layers: new Vector3(0, 1, 0).transformDirection(turn) }
}

/** How far the piece reaches in every direction at every height, to know where its edge is. */
function outline(g: BufferGeometry, height: number) {
  const reach = new Float32Array(BINS * TURNS)
  const p = g.getAttribute('position')
  const index = g.getIndex()
  const count = index ? index.count : p.count
  const stride = Math.max(1, Math.ceil(count / 3 / 150_000)) * 3
  const cos = Array.from({ length: TURNS }, (_, k) => Math.cos((k / TURNS) * Math.PI * 2))
  const sin = Array.from({ length: TURNS }, (_, k) => Math.sin((k / TURNS) * Math.PI * 2))
  const bin = (y: number) => Math.min(BINS - 1, Math.max(0, Math.floor((y / height) * BINS)))
  for (let i = 0; i < count; i += stride) {
    for (let e = 0; e < 3; e++) {
      const a = index ? index.getX(i + e) : i + e
      const b = index ? index.getX(i + ((e + 1) % 3)) : i + ((e + 1) % 3)
      const from = bin(p.getY(a))
      const to = bin(p.getY(b))
      const steps = Math.abs(to - from)
      for (let s = 0; s <= steps; s++) {
        const k = steps ? s / steps : 0
        const x = p.getX(a) + (p.getX(b) - p.getX(a)) * k
        const z = p.getZ(a) + (p.getZ(b) - p.getZ(a)) * k
        const row = (from + Math.sign(to - from) * s) * TURNS
        for (let d = 0; d < TURNS; d++) reach[row + d] = Math.max(reach[row + d]!, x * cos[d]! + z * sin[d]!)
      }
    }
  }
  return reach
}

const PLATE = 1.9
/** The print bed: a slab with its grid. */
function bed() {
  const s = new Shape()
  const a = PLATE / 2
  const r = 0.12
  s.moveTo(-a + r, -a).lineTo(a - r, -a).quadraticCurveTo(a, -a, a, -a + r).lineTo(a, a - r).quadraticCurveTo(a, a, a - r, a)
    .lineTo(-a + r, a).quadraticCurveTo(-a, a, -a, a - r).lineTo(-a, -a + r).quadraticCurveTo(-a, -a, -a + r, -a)
  const slab = new ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 10 })
  slab.rotateX(-Math.PI / 2).translate(0, -0.058, 0)
  const lines: number[] = []
  const edge = a - 0.09
  for (let i = 0; i <= 10; i++) {
    const k = -edge + (i / 10) * edge * 2
    lines.push(k, 0.002, -edge, k, 0.002, edge, -edge, 0.002, k, edge, 0.002, k)
  }
  const grid = new BufferGeometry()
  grid.setAttribute('position', new BufferAttribute(new Float32Array(lines), 3))
  return { slab, grid }
}

export interface Spot { x: number; y: number; printed: boolean }

const REST = -0.55

export function mountStage(canvas: HTMLCanvasElement, colors: string[], theme: 'light' | 'dark', onLayout: (spots: Spot[]) => void) {
  const n = colors.length
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, stencil: true, powerPreference: 'low-power' })
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  if (/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) {
    slow = true
    plainGlass()
  }
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.setPixelRatio(slow ? 0.75 : Math.min(devicePixelRatio, 2))

  const scene = new Scene()
  const camera = new PerspectiveCamera(22, 1, 0.1, 40)
  const sky = new HemisphereLight('#ffffff', '#c4c6cb', 1.7)
  const key = new DirectionalLight('#fff6ec', 2.4)
  key.position.set(-3.2, 5.2, 4.2)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 5
  key.shadow.normalBias = 0.025
  Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.6, bottom: -2.4, near: 1, far: 14 })
  const rim = new DirectionalLight('#ffffff', 1.1)
  rim.position.set(4, 2.5, -3)
  const { slab, grid } = bed()
  const slabSkin = new MeshStandardMaterial({ roughness: 0.95, transparent: true })
  const plate = new Mesh(slab, slabSkin)
  plate.receiveShadow = plate.castShadow = true
  plate.renderOrder = -1
  const ruled = new LineSegments(grid, new LineBasicMaterial({ transparent: true }))
  const floor = new Mesh(new PlaneGeometry(14, 14), new ShadowMaterial({ opacity: 0.16 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.07
  floor.renderOrder = -3
  floor.receiveShadow = true
  scene.add(sky, key, rim, floor)

  // ─── The piece: one material that knows where each cost starts and ends ───
  const u = {
    uEdge: { value: new Float32Array(n + 1) },
    // The same hues as the list, quieter: a large surface needs less colour than an icon.
    uPaint: { value: colors.map((c) => {
      const quiet = new Color(c)
      const hsl = quiet.getHSL({ h: 0, s: 0, l: 0 })
      return quiet.setHSL(hsl.h, hsl.s * 0.62, hsl.l * 0.98)
    }) },
    uLit: { value: new Float32Array(n).fill(1) },
    uFade: { value: new Color() },
    uGap: { value: new Color() },
    uTop: { value: 0 },
    uTall: { value: HEIGHT },
    uLayers: { value: new Vector3(0, 1, 0) },
  }
  const paint = (options: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => {
    const m = new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide, ...options })
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nuniform vec3 uLayers;\nvarying vec3 vAlong;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;\nvAlong = normalMatrix * uLayers;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vAt; varying vec3 vAlong;
uniform vec3 uLayers; uniform vec3 uPaint[${n}]; uniform float uEdge[${n + 1}]; uniform float uLit[${n}];
uniform vec3 uFade; uniform vec3 uGap; uniform float uTop; uniform float uTall;`)
        .replace('#include <color_fragment>', `
float h = vAt.y / uTall;
if (h > uTop) discard;
float soft = max(fwidth(h), 1e-5);
vec3 tint = mix(uFade, uPaint[0], uLit[0]);
for (int i = 1; i < ${n}; i++) {
  tint = mix(tint, mix(uFade, uPaint[i], uLit[i]), smoothstep(-0.5, 0.5, (h - uEdge[i]) / soft));
  if (uEdge[i] > 0.004 && uEdge[i] < 0.996) tint = mix(uGap, tint, smoothstep(0.0, 1.0, (abs(h - uEdge[i]) - 0.0016) / soft));
}
diffuseColor.rgb = tint;`)
        // Fine layer lines along the real printing direction.
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float line = dot(vAt, uLayers) * 260.0;
normal = normalize(normal + vAlong * cos(line) * 0.12 * (1.0 - smoothstep(0.8, 2.2, fwidth(line))));`)
    }
    return m
  }
  const skin = paint()
  const body = new Mesh(new BufferGeometry(), skin)
  body.castShadow = body.receiveShadow = true
  // Parts that carve: where the surface falls inside one, its far wall is drawn instead.
  const count = { colorWrite: false, depthWrite: false, stencilWrite: true, stencilFunc: AlwaysStencilFunc }
  const carve = [
    new MeshBasicMaterial({ ...count, side: FrontSide, stencilZPass: IncrementWrapStencilOp }),
    new MeshBasicMaterial({ ...count, side: BackSide, stencilZPass: DecrementWrapStencilOp }),
    paint({ side: BackSide, depthFunc: GreaterDepth, stencilWrite: true, stencilRef: 0, stencilFunc: NotEqualStencilFunc, stencilZPass: ZeroStencilOp }),
  ].map((m, i) => {
    const mesh = new Mesh(new BufferGeometry(), m as Material)
    mesh.renderOrder = i + 1
    mesh.receiveShadow = i === 2
    return mesh
  })
  const piece = new Group().add(body, ...carve)
  const exhibit = new Group().add(plate, ruled, piece)
  scene.add(exhibit)

  let reach = new Float32Array(BINS * TURNS)
  let tall = HEIGHT
  const target = new Float32Array(n + 1)
  let hovered = -1
  let losing = false
  let yaw = REST
  let spin = 0
  let growing = false
  let held = false
  const lean = { x: 0, y: 0, toX: 0, toY: 0 }

  const paintRoom = (name: 'light' | 'dark') => {
    const dark = name === 'dark'
    slabSkin.color.set(dark ? '#2c2c2f' : '#ffffff')
    slabSkin.opacity = 0.9
    ruled.material.color.set(dark ? '#ffffff' : '#30343a')
    ruled.material.opacity = dark ? 0.13 : 0.12
    ;(floor.material as ShadowMaterial).opacity = dark ? 0.55 : 0.2
    sky.intensity = dark ? 1.35 : 1.8
    u.uFade.value.set(dark ? '#3a3a3e' : '#cfd0d4')
    u.uGap.value.set(dark ? '#0d0d0e' : '#fbfbfc')
  }
  paintRoom(theme)

  const eye = new Vector3()
  /** The viewpoint gives a little with the pointer, as when you lean to look at something. */
  const aim = () => {
    camera.position.set(eye.x + lean.x * eye.z * 0.05, eye.y - lean.y * eye.z * 0.035, eye.z)
    camera.lookAt(0, 0.92, 0)
  }

  const place = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setSize(w, h, false)
    // The list of costs covers the right side, except on phones (same breakpoint as the CSS).
    const free = innerWidth > 620 ? w - (innerWidth < 1080 || innerWidth > 1320 ? 294 : 262) : w
    camera.aspect = free / h
    camera.setViewOffset(free, h, 0, 0, w, h)
    // The plinth and the whole piece always fit, whatever the shape of the window.
    const half = Math.tan((camera.fov * Math.PI) / 360)
    const far = Math.max(1.5 / half, 1.3 / half / camera.aspect)
    eye.set(0, 0.9 + far * 0.24, far)
    aim()
    camera.updateProjectionMatrix()
    wake()
  }

  const spot = new Vector3()
  const layout = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    exhibit.updateMatrixWorld()
    const a = (((yaw / (Math.PI * 2)) % 1) + 1) % 1
    const turn = Math.round(a * TURNS) % TURNS
    onLayout(Array.from({ length: n }, (_, i) => {
      const mid = (u.uEdge.value[i]! + u.uEdge.value[i + 1]!) / 2
      const edge = Math.max(0, reach[Math.min(BINS - 1, Math.floor(mid * BINS)) * TURNS + turn]! - 0.03)
      // Back from "to the right of the screen" to the piece's own axes.
      spot.set(edge * Math.cos(yaw), mid * tall, edge * Math.sin(yaw)).applyMatrix4(piece.matrixWorld).project(camera)
      return { x: ((spot.x + 1) / 2) * w, y: ((1 - spot.y) / 2) * h, printed: mid <= u.uTop.value }
    }))
  }

  let running = false
  let onScreen = false
  let ready = false
  let gone = false
  let before = 0
  let frames = 0
  let spent = 0
  const pace = (ms: number) => {
    if (slow || ms <= 0 || ms > 1000) return
    spent += ms
    if (++frames < 14) return
    if (spent / frames > 45) {
      if (renderer.getPixelRatio() > 1) renderer.setPixelRatio(1)
      else {
        slow = true
        plainGlass()
      }
      place()
    }
    frames = spent = 0
  }
  const step = (now: number) => {
    const ms = now - before
    before = now
    pace(ms)
    const dt = Math.min(0.05, Math.max(0, ms / 1000))
    const jump = still()
    const ease = (rate: number) => (jump ? 1 : 1 - Math.exp(-dt * rate))
    let busy = dragging
    const go = (from: number, to: number, rate: number, near = 0.0008) => {
      if (Math.abs(to - from) < near) return to
      busy = true
      return from + (to - from) * ease(rate)
    }
    for (let i = 0; i <= n; i++) u.uEdge.value[i] = go(u.uEdge.value[i]!, target[i]!, 8, 0.0004)
    for (let i = 0; i < n; i++) u.uLit.value[i] = go(u.uLit.value[i]!, hovered < 0 || hovered === i || target[hovered + 1]! - target[hovered]! < 0.004 ? 1 : 0.12, 14, 0.01)
    if (growing) {
      // Printed from the plate up, once.
      u.uTop.value = jump ? 1.01 : Math.min(1.01, u.uTop.value + dt * 0.8)
      if (!held) yaw = REST - (jump ? 0 : 1.5 * (1.01 - u.uTop.value) ** 2.2)
      growing = u.uTop.value < 1.01
      busy = true
    }
    if (lean.x !== lean.toX || lean.y !== lean.toY) {
      lean.x = go(lean.x, lean.toX, 5, 0.002)
      lean.y = go(lean.y, lean.toY, 5, 0.002)
      aim()
    }
    if (!dragging && Math.abs(spin) > 0.02 && !jump) {
      yaw += spin * dt
      spin *= Math.exp(-dt * 4)
      busy = true
    }
    exhibit.rotation.y = yaw
    // A price below cost leaves the piece about to topple.
    piece.rotation.z = go(piece.rotation.z, losing ? -0.13 : 0, 5)
    for (const c of carve) c.visible = !growing && c.geometry.hasAttribute('position')
    renderer.render(scene, camera)
    layout()
    if (!busy) {
      running = false
      renderer.setAnimationLoop(null)
    }
  }
  function wake() {
    if (running || !onScreen || !ready) return
    running = true
    before = performance.now()
    renderer.setAnimationLoop(step)
  }

  const show = (positions: Float32Array | null, holes: number) => {
    for (const m of [body, ...carve]) m.geometry.dispose()
    held = false
    let g: BufferGeometry
    if (positions) {
      const solid = positions.length - holes * 9
      const { m, height, layers } = pose(positions, solid)
      const make = (from: number, to?: number) => {
        const part = new BufferGeometry()
        // A copy: the original stays in memory, as opened, for the next visit.
        part.setAttribute('position', new BufferAttribute(positions.slice(from, to), 3))
        part.applyMatrix4(m)
        part.computeVertexNormals()
        return part
      }
      g = make(0, solid)
      const cut = holes ? make(solid) : new BufferGeometry()
      for (const c of carve) c.geometry = cut
      tall = height
      u.uLayers.value.copy(layers)
    } else {
      g = vase()
      g.computeVertexNormals()
      for (const c of carve) c.geometry = new BufferGeometry()
      tall = HEIGHT
      u.uLayers.value.set(0, 1, 0)
    }
    g.computeBoundingSphere()
    body.geometry = g
    u.uTall.value = tall
    reach = outline(g, tall)
    yaw = REST
    spin = 0
    u.uTop.value = 0
    growing = true
    wake()
  }

  let dragging = false
  let last = 0
  const down = (e: PointerEvent) => { dragging = held = true; last = e.clientX; spin = 0; canvas.setPointerCapture(e.pointerId); wake() }
  const move = (e: PointerEvent) => {
    if (!dragging) return
    const by = (e.clientX - last) * 0.011
    last = e.clientX
    yaw += by
    spin = spin * 0.6 + by * 60 * 0.4
    wake()
  }
  const up = () => { dragging = false; wake() }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  const room = canvas.closest<HTMLElement>('.stage') ?? canvas
  const follow = (e: PointerEvent) => {
    if (still() || e.pointerType !== 'mouse') return
    const box = room.getBoundingClientRect()
    lean.toX = ((e.clientX - box.left) / box.width) * 2 - 1
    lean.toY = ((e.clientY - box.top) / box.height) * 2 - 1
    wake()
  }
  const settle = () => { lean.toX = lean.toY = 0; wake() }
  room.addEventListener('pointermove', follow)
  room.addEventListener('pointerleave', settle)

  const visible = new IntersectionObserver(([e]) => { onScreen = e!.isIntersecting; wake() })
  const sized = new ResizeObserver(place)
  visible.observe(canvas)
  sized.observe(canvas)
  place()
  // Shaders compile in the background instead of freezing the page.
  const prepared = renderer.extensions.has('KHR_parallel_shader_compile') ? renderer.compileAsync(scene, camera).catch(() => {}) : Promise.resolve()
  prepared.then(() => { ready = !gone; wake() })

  return {
    show,
    shares(list: number[]) {
      let sum = 0
      list.forEach((s, i) => { sum += s; target[i + 1] = sum })
      wake()
    },
    hover(i: number) { hovered = i; wake() },
    lose(on: boolean) { losing = on; wake() },
    theme(name: 'light' | 'dark') { paintRoom(name); wake() },
    dispose() {
      gone = true
      ready = false
      renderer.setAnimationLoop(null)
      room.removeEventListener('pointermove', follow)
      room.removeEventListener('pointerleave', settle)
      visible.disconnect()
      sized.disconnect()
      scene.traverse((o) => {
        if (!(o instanceof Mesh || o instanceof LineSegments)) return
        o.geometry.dispose()
        ;(o.material as Material).dispose()
      })
      renderer.dispose()
    },
  }
}
