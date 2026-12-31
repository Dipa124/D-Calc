/**
 * The cabinet: every object in the site, modelled in code out of black lacquer,
 * smoked metal and brass. Each one fits a sphere of radius 1 and knows its own
 * trick, driven by a phase `t`.
 */
import {
  BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh,
  MeshPhysicalMaterial, Path, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export interface Toy { group: Group; tick(t: number): void }

const gloss = (color: string, roughness = 0.34) =>
  new MeshPhysicalMaterial({ color, roughness, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 })
const metal = (color: string, roughness = 0.24) => new MeshPhysicalMaterial({ color, roughness, metalness: 0.92, clearcoat: 0.4 })

const C = {
  orange: '#e2410f', blue: '#1d1822', pink: '#8f1238', green: '#6c9a3c', violet: '#2a1f38', teal: '#0c6b62',
  yellow: '#d59a3f', white: '#2c2630', ink: '#0d0a0f', card: '#211a22',
}
type P3 = [number, number, number]
const at = <T extends Mesh | Group>(o: T, p: P3 = [0, 0, 0], r: P3 = [0, 0, 0]): T => {
  o.position.set(...p)
  o.rotation.set(...r)
  return o
}
const mesh = (g: BufferGeometry, m: Material, p?: P3, r?: P3) => at(new Mesh(g, m), p, r)
const box = (w: number, h: number, d: number, r: number, m: Material, p?: P3, rot?: P3) =>
  mesh(new RoundedBoxGeometry(w, h, d, 4, r), m, p, rot)
const tube = (points: P3[], radius: number, m: Material, closed = false) =>
  mesh(new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed), points.length * 14, radius, 10, closed), m)
/** Flat outline turned into a chunky, soft-edged solid centred on z. */
const puff = (shape: Shape, depth: number, m: Material, bevel = 0.09) =>
  mesh(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 24 }).translate(0, 0, -depth / 2), m)
const outline = (points: [number, number][]) => new Shape(points.map(([x, y]) => new Vector2(x, y)))
const lathe = (points: [number, number][], m: Material) => mesh(new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 56), m)
const wave = (t: number, speed: number, size: number) => Math.sin(t * speed) * size

/** Where the residents are looking: set from the pointer, -1 to 1. */
export const gaze = { x: 0, y: 0 }
function makeEye(p: P3, r: number) {
  const ball = new MeshPhysicalMaterial({ color: '#f3ead8', roughness: 0.15, clearcoat: 1, emissive: '#c9a765', emissiveIntensity: 0.35 })
  return at(new Group().add(mesh(new SphereGeometry(r, 28, 20), ball), mesh(new SphereGeometry(r * 0.52, 20, 14), gloss('#080508', 0.1), [0, 0, r * 0.62])), p)
}
function look(eye: Group, t: number) {
  const pupil = eye.children[1]!
  const r = pupil.position.z / 0.62
  pupil.position.x += (gaze.x * r * 0.42 - pupil.position.x) * 0.2
  pupil.position.y += (-gaze.y * r * 0.42 - pupil.position.y) * 0.2
  // A slow blink every few seconds.
  eye.scale.y = (t * 0.31) % 1 > 0.96 ? 0.08 : 1
}

const TOYS = {
  spool() {
    const turn = new Group()
    const rim = new Shape().absarc(0, 0, 0.88, 0, Math.PI * 2)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      rim.holes.push(new Path().absarc(Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0.17, 0, Math.PI * 2, true))
    }
    rim.holes.push(new Path().absarc(0, 0, 0.17, 0, Math.PI * 2, true))
    const white = gloss(C.white)
    const plastic = gloss(C.orange)
    for (const z of [-0.36, 0.36]) turn.add(at(puff(rim, 0.05, white, 0.03), [0, 0, z]))
    for (let i = 0; i < 9; i++) turn.add(mesh(new TorusGeometry(0.66, 0.045, 12, 72), plastic, [0, 0, -0.28 + i * 0.07]))
    turn.add(mesh(new CylinderGeometry(0.65, 0.65, 0.58, 48), plastic, [0, 0, 0], [Math.PI / 2, 0, 0]))
    const tail = tube([[0.66, -0.1, 0.1], [0.75, -0.55, 0.12], [0.98, -0.78, 0.2], [0.82, -0.98, 0.34], [0.52, -0.9, 0.42]], 0.045, plastic)
    return { parts: [turn, tail], pose: [0.12, -0.62, 0], tick: (t: number) => { turn.rotation.z = -t * 1.6 } }
  },
  printer() {
    const body = gloss(C.blue)
    const steel = metal('#8f8896')
    const head = new Group().add(
      box(0.34, 0.28, 0.3, 0.07, gloss(C.white)), mesh(new ConeGeometry(0.08, 0.14, 20), metal('#d59a3f'), [0, -0.2, 0], [Math.PI, 0, 0]),
    )
    const bed = box(1.05, 0.07, 0.85, 0.03, gloss(C.ink), [0, -0.52, 0])
    const print = lathe([[0, 0], [0.2, 0], [0.26, 0.14], [0.15, 0.32], [0.2, 0.46], [0, 0.46]], gloss(C.orange))
    print.position.y = -0.48
    return {
      parts: [
        box(1.55, 0.3, 1.2, 0.12, body, [0, -0.74, 0]), box(0.18, 1.5, 0.22, 0.08, body, [-0.68, 0, -0.3]), box(0.18, 1.5, 0.22, 0.08, body, [0.68, 0, -0.3]),
        box(1.55, 0.22, 0.26, 0.09, body, [0, 0.76, -0.3]), mesh(new CylinderGeometry(0.035, 0.035, 1.3, 12), steel, [0, 0.3, -0.24], [0, 0, Math.PI / 2]),
        bed, print, head,
      ],
      pose: [0.22, -0.5, 0],
      tick(t: number) {
        const grown = 0.25 + 0.75 * ((t * 0.16 + 0.8) % 1)
        print.scale.y = grown
        head.position.set(wave(t, 5, 0.17), -0.18 + grown * 0.46, 0.02)
        bed.position.z = print.position.z = wave(t, 3.1, 0.06)
      },
    }
  },
  nozzle() {
    const brass = metal('#d59a3f', 0.2)
    const drop = tube([[0, -0.7, 0], [0.02, -0.86, 0], [0.2, -0.98, 0.05], [0.42, -0.92, 0.1], [0.5, -0.76, 0.1]], 0.085, gloss(C.pink))
    const hex = mesh(new CylinderGeometry(0.62, 0.62, 0.42, 6), brass, [0, 0.12, 0])
    const threads = Array.from({ length: 5 }, (_, i) => mesh(new TorusGeometry(0.37, 0.05, 10, 40), brass, [0, 0.42 + i * 0.12, 0], [Math.PI / 2, 0, 0]))
    const turn = new Group().add(hex, ...threads, mesh(new CylinderGeometry(0.36, 0.36, 0.62, 40), brass, [0, 0.64, 0]),
      lathe([[0, -0.68], [0.13, -0.68], [0.16, -0.62], [0.5, -0.14], [0.5, -0.08], [0, -0.08]], brass))
    return { parts: [turn, drop], pose: [0.2, 0.3, -0.22], tick: (t: number) => { turn.rotation.y = t * 1.2; drop.scale.setScalar(1 + wave(t, 3, 0.06)) } }
  },
  bolt() {
    const m = puff(outline([[0.18, 0.88], [-0.52, -0.1], [-0.08, -0.1], [-0.24, -0.88], [0.52, 0.18], [0.06, 0.18], [0.36, 0.88]]), 0.26, metal(C.yellow, 0.2), 0.1)
    return { parts: [m], pose: [0.1, -0.45, -0.05], tick: (t: number) => { m.scale.setScalar(1 + Math.max(0, Math.sin(t * 7)) * 0.07); m.rotation.y = wave(t, 1.7, 0.5) } }
  },
  wrench() {
    const s = new Shape()
    const a0 = Math.PI / 2 + 0.52
    s.absarc(0, 0.6, 0.38, a0, a0 + Math.PI * 2 - 1.04, false)
    s.lineTo(0.17, 0.62)
    s.lineTo(0, 0.5)
    s.lineTo(-0.17, 0.62)
    const m = metal('#8f8896')
    const g = new Group().add(puff(s, 0.12, m, 0.05), box(0.3, 1.1, 0.2, 0.09, gloss(C.pink), [0, -0.36, 0]), mesh(new TorusGeometry(0.15, 0.07, 14, 36), gloss(C.pink), [0, -0.92, 0]))
    return { parts: [g], pose: [0.1, -0.42, -0.6], tick: (t: number) => { g.rotation.z = wave(t, 3, 0.35) } }
  },
  spaghetti() {
    // A seeded tangle, so the accident is always the same one.
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const strands = [C.green, C.green, '#a9c77a'].map((color, i) => {
      const pts: P3[] = Array.from({ length: 22 }, (_, k) => {
        const a = k * 1.9 + i * 2
        const r = 0.22 + rnd() * 0.52
        return [Math.cos(a) * r, -0.5 + rnd() * 1.1 * (1 - r * 0.55), Math.sin(a) * r]
      })
      return tube(pts, 0.055, gloss(color), true)
    })
    const nest = new Group().add(...strands)
    const eyes = [-0.25, 0.27].map((x, i) => makeEye([x, 0.12 + i * 0.1, 0.66], 0.2 - i * 0.03))
    nest.add(...eyes)
    return { parts: [nest, box(1.7, 0.12, 1.3, 0.05, gloss(C.ink), [0, -0.68, 0])], pose: [0.4, -0.4, 0], tick: (t: number) => { nest.scale.set(1 + wave(t, 6, 0.04), 1 - wave(t, 6, 0.09), 1 + wave(t, 6, 0.04)); nest.rotation.y = wave(t, 2, 0.2); eyes.forEach((e) => look(e, t)) } }
  },
  pencil() {
    const g = new Group().add(
      mesh(new CylinderGeometry(0.23, 0.23, 1.1, 6), gloss(C.pink)), mesh(new ConeGeometry(0.23, 0.42, 6), metal('#d59a3f'), [0, -0.76, 0], [Math.PI, 0, 0]),
      mesh(new ConeGeometry(0.085, 0.155, 12), gloss(C.ink), [0, -0.9, 0], [Math.PI, 0, 0]), mesh(new CylinderGeometry(0.245, 0.245, 0.16, 32), metal('#8f8896'), [0, 0.62, 0]),
      mesh(new SphereGeometry(0.23, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), gloss(C.pink, 0.6), [0, 0.7, 0]),
    )
    const path = tube([[-0.92, -0.86, 0], [-0.6, -0.6, 0], [-0.4, -0.95, 0], [-0.1, -0.7, 0], [0.05, -0.9, 0]], 0.05, gloss(C.violet))
    at(g, [0.2, 0.12, 0], [0, 0, -0.55])
    return { parts: [g, path], pose: [0.1, -0.3, 0], tick: (t: number) => { g.position.x = 0.2 + wave(t, 5, 0.09); g.rotation.z = -0.55 + wave(t, 5, 0.1) } }
  },
  magnet() {
    const g = new Group()
    const red = gloss(C.violet)
    g.add(mesh(new TorusGeometry(0.5, 0.23, 24, 48, Math.PI), red, [0, 0.12, 0]))
    for (const x of [-0.5, 0.5]) g.add(mesh(new CylinderGeometry(0.23, 0.23, 0.4, 32), red, [x, -0.08, 0]), mesh(new CylinderGeometry(0.235, 0.235, 0.3, 32), metal(C.yellow), [x, -0.42, 0]))
    const nut = mesh(new CylinderGeometry(0.2, 0.2, 0.16, 6), metal('#d59a3f'), [0, -0.8, 0], [0.5, 0, 0])
    return { parts: [g, nut], pose: [0.12, -0.4, 0.2], tick: (t: number) => { nut.position.y = -0.76 + Math.abs(Math.sin(t * 3)) * 0.3; nut.rotation.y = t * 3 } }
  },
  parcel() {
    const card = gloss(C.card, 0.5)
    const flaps = [-1, 1].map((side) => {
      const hinge = new Group().add(box(0.66, 0.05, 1.2, 0.02, card, [-side * 0.33, 0, 0]))
      return at(hinge, [side * 0.66, 0.44, 0])
    })
    const eyes = [-0.17, 0.17].map((x) => makeEye([x, 0.12, 0.26], 0.14))
    const item = new Group().add(mesh(new SphereGeometry(0.36, 32, 20), gloss(C.teal)), ...eyes)
    return {
      parts: [box(1.34, 0.06, 1.22, 0.02, card, [0, -0.62, 0]), ...[-0.62, 0.62].map((x) => box(0.06, 1.06, 1.22, 0.02, card, [x, -0.1, 0])),
        ...[-0.58, 0.58].map((z) => box(1.28, 1.06, 0.06, 0.02, card, [0, -0.1, z])), box(0.24, 0.3, 0.02, 0.01, gloss(C.teal), [0, 0.28, 0.62]), item, ...flaps],
      pose: [0.42, -0.6, 0],
      tick(t: number) {
        const open = 0.5 - 0.5 * Math.cos(t * 1.8)
        flaps[0]!.rotation.z = open * 2.3
        flaps[1]!.rotation.z = -open * 2.3
        item.position.y = -0.15 + open * 0.75
        eyes.forEach((e) => look(e, t))
      },
    }
  },
  coins() {
    const gold = metal('#d59a3f', 0.2)
    const coin = () => new Group().add(mesh(new CylinderGeometry(0.46, 0.46, 0.13, 56), gold), mesh(new TorusGeometry(0.44, 0.045, 10, 56), gold, [0, 0.06, 0], [Math.PI / 2, 0, 0]),
      mesh(new TorusGeometry(0.44, 0.045, 10, 56), gold, [0, -0.06, 0], [Math.PI / 2, 0, 0]), box(0.13, 0.17, 0.42, 0.04, gold), box(0.36, 0.17, 0.12, 0.04, gold))
    const stack = [[-0.4, 4], [0.48, 2]].flatMap(([x, n]) => Array.from({ length: n! }, (_, i) => at(coin(), [x! + Math.sin(i * 4) * 0.05, -0.72 + i * 0.19, x! < 0 ? -0.1 : 0.22], [0, i, 0])))
    const flip = at(coin(), [0.42, 0.34, 0.1])
    return { parts: [...stack, flip], pose: [0.38, -0.3, 0], tick: (t: number) => { flip.position.y = 0.12 + Math.abs(Math.sin(t * 2)) * 0.5; flip.rotation.x = 1.1 + t * 4 } }
  },
  tag() {
    const s = outline([[-0.52, -0.82], [0.52, -0.82], [0.52, 0.36], [0.16, 0.8], [-0.16, 0.8], [-0.52, 0.36]])
    s.holes.push(new Path().absarc(0, 0.46, 0.12, 0, Math.PI * 2, true))
    const white = metal(C.yellow)
    const g = new Group().add(puff(s, 0.12, gloss(C.blue), 0.07), mesh(new TorusGeometry(0.13, 0.055, 12, 32), white, [0, -0.08, 0.13]), mesh(new TorusGeometry(0.13, 0.055, 12, 32), white, [0.12, -0.55, 0.13]),
      box(0.09, 0.78, 0.07, 0.03, white, [0.03, -0.32, 0.14], [0, 0, -0.65]))
    const swing = new Group().add(at(g, [0, -0.55, 0]))
    const string = tube([[0, -0.08, -0.1], [-0.16, 0.24, 0], [0, 0.42, 0.04], [0.16, 0.24, 0], [0, -0.08, 0.16]], 0.035, gloss(C.ink))
    return { parts: [at(new Group().add(swing, string), [0, 0.42, 0])], pose: [0.08, -0.4, 0.12], tick: (t: number) => { swing.rotation.z = wave(t, 3.4, 0.3) } }
  },
  stamp() {
    const top = new Group().add(lathe([[0, 0.82], [0.2, 0.8], [0.3, 0.62], [0.24, 0.44], [0.12, 0.3], [0.14, 0.02], [0.4, -0.12], [0.42, -0.2], [0, -0.2]], gloss(C.blue)), box(1.15, 0.22, 0.75, 0.07, gloss(C.blue), [0, -0.28, 0]), box(1.1, 0.1, 0.7, 0.03, gloss(C.pink), [0, -0.42, 0]))
    return { parts: [top, box(1.6, 0.06, 1.15, 0.03, gloss(C.white), [0, -0.8, 0])], pose: [0.35, -0.45, 0], tick: (t: number) => { top.position.y = Math.max(-0.3, wave(t, 3, 0.34)) } }
  },
} satisfies Record<string, () => { parts: (Mesh | Group)[]; pose: number[]; tick(t: number): void }>

export type ToyName = keyof typeof TOYS

export function makeToy(name: ToyName): Toy {
  const { parts, pose, tick } = TOYS[name]()
  const group = new Group().add(at(new Group().add(...parts), [0, 0, 0], pose as P3))
  tick(0)
  return { group, tick }
}

/** The person's own model, cast in the same glossy plastic. */
export function makeModel(geometry: BufferGeometry, color: string): Toy {
  geometry.computeBoundingSphere()
  const { center, radius } = geometry.boundingSphere!
  const material = gloss(color)
  material.flatShading = true
  const m = new Mesh(geometry, material)
  m.scale.setScalar(1 / radius)
  m.position.copy(center).multiplyScalar(-1 / radius)
  const spin = new Group().add(m)
  return { group: new Group().add(at(new Group().add(spin), [0, 0, 0], [0.42, 0, 0])), tick: (t) => { spin.rotation.y = 0.6 + t * 0.7 } }
}
