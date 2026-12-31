// Drives the built site in a real browser, served from a sub-folder like GitHub Pages.
// Usage: npm run build && npm run test:e2e   (BROWSER=msedge|chrome, SHOTS=folder)
import { AxeBuilder } from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { crc32 } from 'node:zlib'
import { chromium } from 'playwright'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname.replace(/^\/D-Calc\/?/, '').replace(/(^|\/)$/, '$1index.html'))
  try {
    const body = await readFile(join('dist', path))
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const URL_ = `http://127.0.0.1:${server.address().port}/D-Calc/`
const shots = process.env.SHOTS
const browser = await chromium.launch({ channel: process.env.BROWSER || undefined, args: process.env.SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-unsafe-swiftshader'] })

/** A 20 mm cube. */
function cube() {
  const v = (i) => [(i & 1) * 20, ((i >> 1) & 1) * 20, ((i >> 2) & 1) * 20]
  const f = [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]]
  const b = Buffer.alloc(84 + f.length * 50)
  b.writeUInt32LE(f.length, 80)
  f.forEach((t, i) => t.flatMap(v).forEach((n, j) => b.writeFloatLE(n, 84 + i * 50 + 12 + j * 4)))
  return b
}
const gcode = Buffer.from('G28\n; filament used [g] = 12.34\n; estimated printing time (normal mode) = 2h 5m 0s\n; filament_type = PETG\n')

/** A stored-only ZIP: enough for a small 3MF. */
function zip(files) {
  const parts = []
  const index = []
  let at = 0
  for (const [name, body] of Object.entries(files)) {
    const data = Buffer.from(body)
    const head = Buffer.alloc(26)
    head.writeUInt16LE(20, 0)
    head.writeUInt32LE(crc32(data), 10)
    head.writeUInt32LE(data.length, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt16LE(name.length, 22)
    const where = Buffer.alloc(14)
    where.writeUInt32LE(at, 10)
    index.push(Buffer.from('PK\x01\x02\x14\0'), head, where.subarray(0, 14), Buffer.from(name))
    const entry = Buffer.concat([Buffer.from('PK\x03\x04'), head, Buffer.from(name), data])
    parts.push(entry)
    at += entry.length
  }
  const list = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(parts.length, 8)
  end.writeUInt16LE(parts.length, 10)
  end.writeUInt32LE(list.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, list, end])
}
const corners = Array.from({ length: 8 }, (_, i) => `<vertex x="${(i & 1) * 20}" y="${((i >> 1) & 1) * 20}" z="${((i >> 2) & 1) * 20}"/>`).join('')
const faces = [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]]
  .map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')
const block = (id) => `<object id="${id}" type="model"><mesh><vertices>${corners}</vertices><triangles>${faces}</triangles></mesh></object>`
const project3mf = zip({
  '3D/3dmodel.model': `<model unit="millimeter"><resources>${block(1)}${block(2)}<object id="4"><components><component objectid="1"/><component objectid="2" transform="0.5 0 0 0 0.5 0 0 0 0.5 5 5 15"/></components></object></resources><build><item objectid="4"/></build></model>`,
  'Metadata/model_settings.config': '<config><object id="4"><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"/><part id="2" subtype="negative_part"/></object></config>',
  'Metadata/project_settings.config': '{"filament_type":["PETG"],"filament_colour":["#4AB4DA"],"filament_cost":["24.5"],"sparse_infill_density":"25%","wall_loops":"6","layer_height":"0.2"}',
})

async function open(options = {}, hash = '') {
  const context = await browser.newContext({ locale: 'es-ES', timezoneId: 'Europe/Madrid', viewport: { width: 1440, height: 900 }, ...options })
  context.setDefaultTimeout(12_000)
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|Automatic fallback/i.test(m.text()) && problems.push(m.text()))
  page.on('request', (r) => !r.url().startsWith(URL_) && !/^(blob|data):/.test(r.url()) && problems.push(`external request: ${r.url()}`))
  await page.goto(URL_ + hash)
  await page.locator('.top').waitFor().catch(async () => { throw new Error(`did not start: ${problems.join('; ')} ${await page.locator('body').innerText()}`) })
  return { context, page, problems }
}
const price = (page) => page.locator('.amount .sr').textContent()
const shoot = async (page, name, wait = 0) => {
  if (!shots) return
  await page.waitForTimeout(wait)
  await page.screenshot({ path: join(shots, `${name}.png`) })
}
const axe = async (page, name) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(' | ')}`), [], name)
}
const noSideScroll = async (page, name) =>
  // Phones widen the window to fit whatever overflows, so innerWidth would hide the problem.
  assert.deepEqual(await page.evaluate((w) => document.documentElement.scrollWidth <= w ? [] : [...document.querySelectorAll('body *')]
    .filter((e) => e.getBoundingClientRect().right > w + 0.5).map((e) => `${e.tagName}.${e.className}`).slice(0, 5), page.viewportSize().width), [], `${name} scrolls sideways`)

const tests = {
  async 'prices, reacts, remembers'() {
    const { page, problems } = await open()
    await page.waitForLoadState('networkidle')
    assert.match(await price(page), /5,09\s€/)
    await page.getByLabel('Peso', { exact: true }).fill('120,5')
    await page.getByLabel('Cantidad').fill('3')
    const after = await price(page)
    assert.notEqual(after, '5,09 €')
    await page.getByRole('radio', { name: /Lujo/ }).check({ force: true })
    assert.notEqual(await price(page), after)
    await shoot(page, 'desktop', 4500)
    await page.locator('.stage dl > div').nth(2).hover()
    assert.match(await page.locator('.stage dl > .on').innerText(), /Envío/)
    await page.locator('.figure g.on path[d^=M]').waitFor({ state: 'attached' })
    await shoot(page, 'desktop-hover', 900)
    await page.mouse.move(5, 5)
    // From a cost straight to the field that decides it.
    await page.getByRole('button', { name: 'Impuestos' }).click()
    assert.ok(await page.locator('[data-band=tax] :focus').count(), 'jumps to the tax field')
    const kept = await price(page)
    await page.waitForTimeout(400)
    await page.reload()
    assert.equal(await price(page), kept)
    await page.getByLabel(/precio al que quieres vender/).fill('2')
    await page.locator('.note.bad').waitFor()
    assert.match(await price(page), /^2,00\s€/)
    await shoot(page, 'loss', 900)
    // Scrolled halfway, the fixed header covers part of a field, as on any page.
    await page.evaluate(() => scrollTo(0, 0))
    await axe(page, 'calculator')
    assert.deepEqual(problems, [])
  },
  async 'opens models'() {
    const { page, problems } = await open()
    const input = page.locator('main > input[type=file]')
    await input.setInputFiles({ name: 'cubo.stl', mimeType: 'model/stl', buffer: cube() })
    await page.getByText('20 × 20 × 20 mm').waitFor()
    await page.getByText('Peso y tiempo estimados').waitFor()
    const weight = page.getByLabel('Peso', { exact: true })
    const at15 = await weight.inputValue()
    await page.getByLabel('Relleno').fill('100')
    assert.equal(await weight.inputValue(), '9,9')
    assert.notEqual(at15, '9,9')
    await shoot(page, 'stl', 4500)
    await input.setInputFiles({ name: 'x.gcode', mimeType: 'text/plain', buffer: gcode })
    await page.getByText('leídos del laminado').waitFor()
    assert.equal(await weight.inputValue(), '12,34')
    assert.equal(await page.getByLabel('Filamento').inputValue(), 'PETG')
    // A project from Bambu, Orca or Anycubic brings its own material, colour and settings.
    await input.setInputFiles({ name: 'M.3mf', mimeType: 'x', buffer: project3mf })
    await page.getByText('perfil guardado en el archivo').waitFor()
    for (const [label, value] of [['Filamento', 'PETG'], ['Precio de la bobina', '24,5'], ['Relleno', '25'], ['Paredes', '6'], ['Color', '#4ab4da']]) {
      assert.equal(await page.getByLabel(label, { exact: true }).inputValue(), value, label)
    }
    await input.setInputFiles({ name: 'roto.3mf', mimeType: 'x', buffer: Buffer.from('nope') })
    await page.getByText('El archivo está dañado').waitFor()
    assert.deepEqual(problems, [])
  },
  async 'customer link shows no costs and escapes text'() {
    const { page, context, problems } = await open()
    await page.getByLabel('Nombre del trabajo').fill('<img src=x onerror=alert(1)>')
    await page.getByRole('button', { name: 'Presupuesto para el cliente' }).click()
    await page.getByRole('button', { name: 'Copiar enlace' }).waitFor()
    await axe(page, 'quote')
    const other = await context.newPage()
    await other.goto(page.url())
    await other.getByText('<img src=x onerror=alert(1)>').waitFor()
    const text = await other.locator('main').innerText()
    assert.ok(!/Beneficio|margen|Amortización/i.test(text))
    assert.match(text, /5,09\s€/)
    await shoot(other, 'quote')
    await other.goto(`${URL_}#q=zzz`)
    await other.reload()
    await other.getByText('incompleto o dañado').waitFor()
    assert.deepEqual(problems, [])
  },
  async 'saves, sells, undoes'() {
    const { page, problems } = await open()
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await page.getByRole('button', { name: 'Registrar venta' }).click()
    await page.getByRole('link', { name: 'Ventas' }).click()
    await page.getByRole('row').nth(1).waitFor()
    await axe(page, 'sales')
    await shoot(page, 'sales', 300)
    await page.getByRole('link', { name: 'Proyectos' }).click()
    await page.getByRole('button', { name: 'Borrar' }).click()
    await page.getByText('Aún no has guardado').waitFor()
    await page.getByRole('button', { name: 'Deshacer' }).last().click()
    await page.getByRole('button', { name: 'Abrir' }).waitFor()
    await axe(page, 'projects')
    // Opening a job must not silently drop the one on the table.
    await page.getByRole('link', { name: 'Calculadora' }).click()
    await page.getByRole('button', { name: 'Nuevo', exact: true }).click()
    await page.getByLabel('Nombre del trabajo').fill('A medias')
    await page.getByRole('link', { name: 'Proyectos' }).click()
    const [copy] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar copia' }).click()])
    const backup = await readFile(await copy.path())
    await page.getByRole('button', { name: 'Abrir' }).click()
    assert.equal(await page.getByLabel('Nombre del trabajo').inputValue(), '')
    await page.getByRole('button', { name: 'Deshacer' }).last().click()
    assert.equal(await page.getByLabel('Nombre del trabajo').inputValue(), 'A medias')
    // On another computer the copy brings the unfinished job too.
    await page.evaluate(() => { addEventListener('pagehide', () => localStorage.clear()) })
    await page.goto(`${URL_}#/projects`)
    await page.reload()
    await page.getByText('Aún no has guardado').waitFor()
    await page.locator('.backup input').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: backup })
    await page.getByRole('heading', { name: 'A medias' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Abrir' }).count(), 2)
    await page.goto(`${URL_}#/costs`)
    await page.getByText('Documento interno').waitFor()
    await page.waitForTimeout(400) // the last notice fades in
    await axe(page, 'costs')
    await shoot(page, 'costs', 300)
    assert.deepEqual(problems, [])
  },
  async 'phone, dark, every language'() {
    const { page, problems } = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' })
    await shoot(page, 'phone', 4000)
    for (const lang of ['en', 'eu', 'zh', 'es']) {
      await page.locator('.prefs select').nth(1).selectOption(lang)
      await page.waitForURL(URL_ + (lang === 'es' ? '' : `${lang}/`))
      await page.locator('.bench').waitFor()
      await noSideScroll(page, lang)
      await page.setViewportSize({ width: 320, height: 700 })
      await noSideScroll(page, `${lang} at 320 px`)
      await page.setViewportSize({ width: 360, height: 740 })
    }
    // axe measures fields half hidden under the sticky bars as too small, although they scroll clear.
    await page.addStyleTag({ content: '.pricebar, .top, .steps { position: static !important }' })
    for (const step of ['Taller', 'Venta', 'Pieza']) {
      await page.getByRole('button', { name: step, exact: true }).click()
      await noSideScroll(page, step)
      // Half-faded text has no contrast to measure: let the entrance end.
      await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getTiming().iterations !== Infinity).map((x) => x.finished.catch(() => {}))))
      await axe(page, `phone ${step}`)
    }
    await page.getByRole('button', { name: 'Usar tema oscuro' }).click()
    await page.waitForTimeout(500) // the colours fade across
    await axe(page, 'phone dark')
    await page.locator('.job').scrollIntoViewIfNeeded()
    await shoot(page, 'phone-form', 500)
    // The worst case: the narrowest screen, a price in millions and a name without spaces.
    await page.setViewportSize({ width: 320, height: 700 })
    await page.getByLabel('Nombre del trabajo').fill('Lámpara'.repeat(12))
    await page.getByLabel('Peso', { exact: true }).fill('99999')
    await page.getByLabel('Cantidad').fill('987')
    await noSideScroll(page, 'millions at 320 px')
    for (const h of ['#/projects', '#/sales', '#/costs']) {
      await page.goto(URL_ + h)
      await noSideScroll(page, h)
    }
    assert.deepEqual(problems, [])
  },
  async 'search engines find a page per language'() {
    // Google's crawler asks in English and runs no earlier visit: each address must keep its own language.
    const heads = []
    for (const [lang, title] of [['es', '¿Cuánto cobrar por una impresión 3D?'], ['en', 'How much should you charge for a 3D print?'], ['eu', 'Zenbat kobratu 3D inprimaketa bategatik?'], ['zh', '3D 打印该收多少钱？']]) {
      const { page, context, problems } = await open({ locale: 'en-US' }, lang === 'es' ? '' : `${lang}/`)
      assert.equal(await page.locator('h1').innerText().then((s) => s.replace(/\s+/g, ' ')), title)
      const head = await page.evaluate(() => ({
        lang: document.documentElement.lang, title: document.title, canonical: document.querySelector('[rel=canonical]').href,
        alternates: [...document.querySelectorAll('link[hreflang]')].map((l) => `${l.hreflang} ${l.href}`),
        app: JSON.parse(document.querySelector('[type="application/ld+json"]').text)['@type'],
      }))
      assert.equal(head.lang, lang)
      assert.equal(head.canonical, `https://dipa124.github.io/D-Calc/${lang === 'es' ? '' : `${lang}/`}`)
      assert.equal(head.alternates.length, 5)
      assert.equal(head.app, 'WebApplication')
      heads.push(head)
      const raw = await (await page.request.get(page.url())).text()
      assert.ok(raw.includes(title) && raw.includes('class="faq"'), 'readable without running scripts')
      assert.ok(!/<!--(head|shell|guide)-->/.test(raw))
      assert.match(await page.locator('.guide .grand').innerText(), /5[.,]09/)
      await axe(page, `${lang} page`)
      assert.deepEqual(problems, [])
      await context.close()
    }
    assert.equal(new Set(heads.map((h) => h.title)).size, 4)
    // Whoever chose a language before keeps it at the bare address.
    const { page } = await open({}, 'en/')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.waitForTimeout(400)
    await page.goto(URL_)
    await page.waitForURL(`${URL_}en/`)
    await page.getByRole('link', { name: 'Español' }).click()
    await page.getByRole('button', { name: 'Guardar', exact: true }).waitFor()
    assert.equal(page.url(), URL_)
  },
  async 'opens without a connection'() {
    const { page, context } = await open()
    await page.evaluate(async () => {
      const kept = async () => (await (await caches.open('dcalc')).keys()).some((r) => r.url.includes('.wasm'))
      for (let i = 0; i < 40 && !(await kept()); i++) await new Promise((r) => setTimeout(r, 250))
    })
    await context.setOffline(true)
    await page.reload()
    assert.match(await price(page), /5,09\s€/)
  },
  async 'works without WebGL and with reduced motion'() {
    const { page } = await open({ reducedMotion: 'reduce' })
    await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null })
    await page.reload()
    await page.waitForTimeout(1500)
    assert.match(await price(page), /5,09\s€/)
    assert.ok(await page.locator('.flat .strip').isVisible(), 'a flat bar replaces the piece')
    assert.ok(await page.getByRole('button', { name: /Material/ }).first().isVisible())
  },
}

const only = process.argv[2]
const queue = Object.entries(tests).filter(([n]) => !only || n.includes(only))
let failed = 0
// Software WebGL is heavy, so only a few pages run at once.
await Promise.all([1, 2, 3].map(async () => {
  for (let job; (job = queue.shift());) {
    const [name, run] = job
    try {
      await run()
      console.log(`ok    ${name}`)
    } catch (e) {
      failed++
      console.log(`FAIL  ${name}\n${e.message}`)
    }
  }
}))
await browser.close()
process.exit(failed ? 1 : 0)
