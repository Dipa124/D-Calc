import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, Fog, Group, HemisphereLight, Mesh, MeshDepthMaterial, MeshStandardMaterial, PerspectiveCamera,
  Raycaster, RGBADepthPacking, Scene, SRGBColorSpace, Timer, Vector2, WebGLRenderer, type WebGLProgramParametersWithUniforms,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const GROUND = '#0f2e36'
const PRINT_SECONDS = 2.6
/** Above this, exact picking costs more than a frame. */
const PICKABLE_VERTICES = 600_000

export interface Padding { right: number; bottom: number; top: number }

/**
 * The price as a print. One mesh, one shader: height decides which cost each
 * layer belongs to, so any model works. Renders only while something moves.
 */
export class PrintScene {
  onHover: (band: number) => void = () => {}
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(26, 1, 1, 8000)
  private controls: OrbitControls
  private timer = new Timer()
  private running = false
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')

  private edges = new Array<number>(8).fill(1)
  private edgeGoal = new Array<number>(8).fill(1)
  private uniforms = {
    uEdge: { value: this.edges },
    uColor: { value: [] as Color[] },
    uFilament: { value: new Color('#e76624') },
    uReal: { value: 0 },
    uHi: { value: -1 },
    uFade: { value: 0 },
    uPrint: { value: 0 },
    uTop: { value: 1 },
    uLayers: { value: 120 },
  }
  private realGoal = 0
  private fadeGoal = 0
  private filamentGoal = new Color('#e76624')
  private material: MeshStandardMaterial
  private part: Mesh
  private vase = makeVase()
  private nozzle = makeNozzle()
  private plate: Mesh<BoxGeometry, MeshStandardMaterial>
  private key = new DirectionalLight('#fff4e6', 3)

  /** Size in mm: width, height, depth. */
  private size = [40, 60, 40]
  private scaleGoal = 60
  private isVase = true
  private angle = 0
  private distance = 0
  private frame = { w: 1, h: 1 }
  private pad: Padding = { right: 0, bottom: 0, top: 0 }

  constructor(private canvas: HTMLCanvasElement, colors: string[]) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.uniforms.uColor.value = colors.map((c) => new Color(c))
    this.scene.background = new Color(GROUND)
    this.scene.fog = new Fog(GROUND, 1, 2)

    this.material = new MeshStandardMaterial({ roughness: 0.55, side: DoubleSide })
    this.material.onBeforeCompile = (s) => this.patch(s)
    this.part = new Mesh(this.vase, this.material)
    this.part.castShadow = this.part.receiveShadow = true
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide })
    depth.onBeforeCompile = (s) => this.clip(s)
    this.part.customDepthMaterial = depth

    this.plate = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.9, color: '#b4c4c8' }))
    this.plate.receiveShadow = true
    this.key.castShadow = true
    this.key.shadow.mapSize.set(1024, 1024)
    this.key.shadow.radius = 5
    this.key.shadow.normalBias = 0.6
    const rim = new DirectionalLight('#8fd3ff', 1.1)
    rim.position.set(-1, 0.6, -1.2)
    this.scene.add(new HemisphereLight('#dff3ff', '#3a5f68', 2.3), this.key, this.key.target, rim, this.part, this.plate, this.nozzle)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableZoom = this.controls.enablePan = false
    this.controls.minPolarAngle = 0.7
    this.controls.maxPolarAngle = 1.52
    // Vertical swipes keep scrolling the page.
    canvas.style.touchAction = 'pan-y'
    this.camera.position.set(0.75, 0.5, 1)
    this.controls.addEventListener('change', this.wake)
    canvas.addEventListener('pointermove', this.pick)
    canvas.addEventListener('pointerleave', this.unpick)
    this.timer.connect(document)
    this.setBed([220, 220, 250])
    if (this.reduced.matches) this.uniforms.uPrint.value = 1
    this.wake()
  }

  // ─── Inputs ───
  setBands(shares: number[]) {
    let sum = 0
    this.edgeGoal = shares.map((s) => (sum += s))
    this.edgeGoal[7] = 1.001
    this.wake()
  }
  setHighlight(band: number) {
    if (band >= 0) this.uniforms.uHi.value = band
    this.fadeGoal = band >= 0 ? 1 : 0
    this.wake()
  }
  setLook(real: boolean, color: string) {
    this.realGoal = real ? 1 : 0
    this.filamentGoal.set(color)
    this.wake()
  }
  setBed([w, d]: [number, number, number]) {
    this.plate.geometry.dispose()
    this.plate.geometry = new BoxGeometry(w, 3, d)
    this.plate.position.y = -1.5
    this.plate.material.map?.dispose()
    this.plate.material.map = gridTexture(w, d, this.renderer.capabilities.getMaxAnisotropy())
    this.plate.material.needsUpdate = true
    this.wake()
  }
  /** Stand-in part, sized by the weight that will be printed. */
  setVase(grams: number) {
    const height = 62 * Math.cbrt(Math.min(3000, Math.max(3, grams)) / 50)
    const first = !this.isVase
    this.scaleGoal = height
    this.size = [height * 0.8, height, height * 0.8]
    if (first) {
      this.swap(this.vase, false)
      this.isVase = true
      this.part.scale.setScalar(height)
      this.replay()
    }
    this.wake()
  }
  setModel(positions: Float32Array) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    const { min, max } = g.boundingBox!
    this.size = [max.x - min.x, Math.max(0.1, max.y), max.z - min.z]
    this.isVase = false
    this.part.scale.setScalar(1)
    this.scaleGoal = 1
    this.swap(g, true)
    this.replay()
  }
  replay = () => {
    this.uniforms.uPrint.value = this.reduced.matches ? 1 : 0
    this.wake()
  }
  resize(w: number, h: number, pad: Padding) {
    if (!w || !h) return
    this.frame = { w, h }
    this.pad = pad
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // Centres the part in the area that the overlays leave free.
    this.camera.setViewOffset(w, h, pad.right / 2, (pad.bottom - pad.top) / 2, w, h)
    this.render()
  }
  dispose() {
    this.renderer.setAnimationLoop(null)
    this.canvas.removeEventListener('pointermove', this.pick)
    this.canvas.removeEventListener('pointerleave', this.unpick)
    this.controls.dispose()
    this.timer.dispose()
    this.vase.dispose()
    this.part.geometry.dispose()
    this.material.dispose()
    this.plate.geometry.dispose()
    this.plate.material.map?.dispose()
    this.plate.material.dispose()
    this.renderer.dispose()
  }

  // ─── Shader ───
  private clip(s: WebGLProgramParametersWithUniforms) {
    Object.assign(s.uniforms, this.uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTop;\nvarying float vH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y / uTop;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPrint;\nvarying float vH;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vH > uPrint + 0.0005) discard;')
  }
  private patch(s: WebGLProgramParametersWithUniforms) {
    this.clip(s)
    s.fragmentShader = s.fragmentShader
      .replace('uniform float uPrint;', `uniform float uPrint;
        uniform float uEdge[8]; uniform vec3 uColor[8]; uniform vec3 uFilament;
        uniform float uReal; uniform int uHi; uniform float uFade; uniform float uLayers;`)
      .replace('#include <color_fragment>', `
        vec3 band = uColor[7]; int at = 7;
        for (int i = 0; i < 8; i++) { if (vH < uEdge[i]) { band = uColor[i]; at = i; break; } }
        float y = vH * uLayers;
        float line = abs(fract(y) - 0.5) * 2.0;
        // Fade the grooves before they get thinner than a pixel.
        float groove = mix(1.0 - 0.42 * line * line * line, 0.9, clamp(fwidth(y) * 2.5 - 0.5, 0.0, 1.0));
        vec3 dim = mix(vec3(dot(band, vec3(0.2, 0.7, 0.1))), vec3(0.035, 0.11, 0.135), 0.78);
        band = mix(band, dim, at == uHi ? 0.0 : uFade * 0.88);
        diffuseColor.rgb = mix(band, uFilament, uReal) * groove;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uPrint < 1.0) totalEmissiveRadiance += vec3(1.0, 0.45, 0.12) * smoothstep(0.03, 0.0, uPrint - vH);`)
  }

  // ─── Loop ───
  private wake = () => {
    if (this.running) return
    this.running = true
    this.timer.reset()
    this.renderer.setAnimationLoop(this.tick)
  }
  private tick = () => {
    this.timer.update()
    const dt = Math.min(0.05, this.timer.getDelta())
    const k = this.reduced.matches ? 1 : 1 - Math.exp(-dt * 9)
    const u = this.uniforms
    let moving = false
    const ease = (from: number, to: number) => {
      if (Math.abs(to - from) < 0.0004 * Math.max(1, Math.abs(to))) return to
      moving = true
      return from + (to - from) * k
    }
    for (let i = 0; i < 8; i++) this.edges[i] = ease(this.edges[i]!, this.edgeGoal[i]!)
    u.uReal.value = ease(u.uReal.value, this.realGoal)
    u.uFade.value = ease(u.uFade.value, this.fadeGoal)
    if (!this.fadeGoal && !u.uFade.value) u.uHi.value = -1
    const c = u.uFilament.value
    const g = this.filamentGoal
    c.setRGB(ease(c.r, g.r), ease(c.g, g.g), ease(c.b, g.b))
    this.part.scale.setScalar(ease(this.part.scale.x, this.scaleGoal))
    const height = this.isVase ? this.part.scale.x : this.size[1]!
    u.uTop.value = height / this.part.scale.x
    u.uLayers.value = Math.min(130, Math.max(12, height / 0.6))

    if (u.uPrint.value < 1) {
      moving = true
      u.uPrint.value = Math.min(1, u.uPrint.value + dt / PRINT_SECONDS)
    }
    this.frameCamera(ease)
    this.moveNozzle(height, dt)
    this.render()
    if (!moving) {
      this.running = false
      this.renderer.setAnimationLoop(null)
    }
  }
  private frameCamera(ease: (a: number, b: number) => number) {
    const [w, h, d] = this.size as [number, number, number]
    const radius = Math.hypot(w, h, d) / 2
    const half = Math.tan((this.camera.fov * Math.PI) / 360)
    const freeH = Math.max(0.25, (this.frame.h - this.pad.bottom - this.pad.top) / this.frame.h)
    const freeW = Math.max(0.25, (this.frame.w - this.pad.right) / this.frame.w)
    const goal = (radius * 1.12) / (half * Math.min(freeH, freeW * this.camera.aspect))
    this.distance = this.distance ? ease(this.distance, goal) : goal
    const t = this.controls.target
    // The viewing angle is the person's: move the target without tilting it.
    this.camera.position.sub(t).setLength(this.distance)
    t.set(0, ease(t.y, h * 0.48), 0)
    this.camera.position.add(t)
    this.camera.near = this.distance / 50
    this.camera.far = this.distance * 6
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(t)
    const fog = this.scene.fog as Fog
    fog.near = this.distance * 1.15
    fog.far = this.distance * 2.4
    this.key.position.set(radius * 1.6, h + radius * 2, radius * 1.4)
    this.key.target.position.set(0, h / 2, 0)
    const cam = this.key.shadow.camera
    cam.left = cam.bottom = -radius * 1.5
    cam.right = cam.top = radius * 1.5
    cam.near = radius * 0.2
    cam.far = radius * 6
    cam.updateProjectionMatrix()
  }
  private moveNozzle(height: number, dt: number) {
    const p = this.uniforms.uPrint.value
    this.nozzle.visible = p < 1
    if (p >= 1) return
    this.angle += dt * 11
    const r = Math.min(this.size[0]!, this.size[2]!) * 0.4
    this.nozzle.scale.setScalar(height / 60)
    this.nozzle.position.set(Math.cos(this.angle) * r, p * height, Math.sin(this.angle) * r)
  }
  private render() {
    this.renderer.render(this.scene, this.camera)
  }
  private swap(g: BufferGeometry, flat: boolean) {
    if (this.part.geometry !== this.vase) this.part.geometry.dispose()
    this.part.geometry = g
    this.material.flatShading = flat
    this.material.needsUpdate = true
  }

  // ─── Pointer ───
  private ray = new Raycaster()
  private point = new Vector2()
  private hovered = -1
  private pick = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.buttons || this.uniforms.uPrint.value < 1) return
    if (this.part.geometry.getAttribute('position').count > PICKABLE_VERTICES) return
    const box = this.canvas.getBoundingClientRect()
    this.point.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2)
    this.ray.setFromCamera(this.point, this.camera)
    const hit = this.ray.intersectObject(this.part)[0]
    this.hover(hit ? this.edgeGoal.findIndex((edge) => hit.point.y / this.size[1]! < edge) : -1)
  }
  private unpick = () => this.hover(-1)
  private hover(band: number) {
    if (band === this.hovered) return
    this.hovered = band
    this.onHover(band)
  }
}

/** Fluted, twisted vase, one unit tall. Nearly straight, so bands read as areas. */
function makeVase() {
  const around = 220
  const up = 120
  const pos = new Float32Array((around + 1) * (up + 1) * 3)
  const index: number[] = []
  for (let j = 0; j <= up; j++) {
    const v = j / up
    const body = 0.27 + 0.055 * Math.sin(v * 4.6 + 0.35) + 0.03 * v * v
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2
      const r = body * (1 + 0.09 * Math.cos(7 * a + v * 4.2))
      pos.set([Math.cos(a) * r, v, Math.sin(a) * r], (j * (around + 1) + i) * 3)
      if (i < around && j < up) {
        const p = j * (around + 1) + i
        const q = p + around + 1
        index.push(p, q, p + 1, q, q + 1, p + 1)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function makeNozzle() {
  const brass = new MeshStandardMaterial({ color: '#d9a441', metalness: 0.35, roughness: 0.35 })
  const steel = new MeshStandardMaterial({ color: '#b9c7cb', roughness: 0.5 })
  const cone = new Mesh(new CylinderGeometry(3.4, 0.6, 5, 24), brass)
  cone.position.y = 2.6
  const hex = new Mesh(new CylinderGeometry(4.2, 4.2, 3, 6), brass)
  hex.position.y = 6.6
  const block = new Mesh(new BoxGeometry(14, 8, 11), steel)
  block.position.y = 12
  const neck = new Mesh(new CylinderGeometry(3, 3, 14, 20), steel)
  neck.position.y = 22
  return new Group().add(cone, hex, block, neck)
}

/** Build plate with a line every 10 mm and a stronger one every 50. */
function gridTexture(w: number, d: number, anisotropy: number) {
  const c = document.createElement('canvas')
  const scale = Math.min(6, 2048 / Math.max(w, d))
  c.width = Math.round(w * scale)
  c.height = Math.round(d * scale)
  const g = c.getContext('2d')!
  g.fillStyle = '#123a44'
  g.fillRect(0, 0, c.width, c.height)
  const lines = (length: number, draw: (at: number) => void) => {
    for (let mm = -Math.floor(length / 20) * 10; mm <= length / 2; mm += 10) {
      g.fillStyle = mm % 50 ? '#1d4d58' : '#3b7682'
      draw((mm + length / 2) * scale)
    }
  }
  lines(w, (x) => g.fillRect(x - 1, 0, 2, c.height))
  lines(d, (y) => g.fillRect(0, y - 1, c.width, 2))
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = anisotropy
  return t
}
