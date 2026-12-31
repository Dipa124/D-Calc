import type { Locale } from '../lib/types'

/** What search engines read: written into the HTML at build time, one page per language. */
export const SITE = 'https://dipa124.github.io/D-Calc/'
export const LANGS = ['es', 'en', 'eu', 'zh'] as const satisfies Locale[]
export const pathOf = (l: Locale) => (l === 'es' ? '' : `${l}/`)
const NAMES: Record<Locale, string> = { es: 'Español', en: 'English', eu: 'Euskara', zh: '中文' }

interface Page {
  title: string; description: string; h1: string; lead: string; noscript: string
  guide: string; intro: string; caption: string; head: [string, string, string]
  /** The calculator's own starting job, so the page and the tool agree. */
  rows: [string, string, string][]; total: [string, string]
  faqTitle: string; faq: [string, string][]
  privacy: string; source: string; languages: string
}

export const PAGES: Record<Locale, Page> = {
  es: {
    title: 'Calculadora de precios de impresión 3D gratis | D-Calc',
    description: 'Calcula cuánto cobrar por una impresión 3D: material, máquina, luz, mano de obra, fallos, comisiones e IVA. Abre tu STL, 3MF o G-code. Gratis y sin cuenta.',
    h1: '¿Cuánto cobrar por una impresión 3D?',
    lead: 'Abre el archivo de tu laminador, o escribe el peso y el tiempo. El precio aparece al momento.',
    noscript: 'La calculadora necesita JavaScript para hacer las cuentas en tu navegador.',
    guide: 'Cómo calcular el precio de una impresión 3D',
    intro: 'Suma lo que te cuesta hacer la pieza, añade tu beneficio y después los impuestos. El filamento es solo una parte: en este ejemplo, una pieza de PLA de 50 g que tarda 3 h 30 min, es el 21 % del precio.',
    caption: 'Ejemplo: 50 g de PLA y 3 h 30 min de impresión',
    head: ['Concepto', 'De dónde sale', 'Importe'],
    rows: [
      ['Material', '50 g más un 8 % de desperdicio, a 20 €/kg', '1,08 €'],
      ['Máquina y luz', 'Amortización de una impresora de 300 € y 200 W de consumo', '0,25 €'],
      ['Mano de obra', 'Supervisar el 5 % del tiempo, a 5 €/h', '0,88 €'],
      ['Fallos', 'El 5 % de lo anterior, por las piezas que salen mal', '0,11 €'],
      ['Embalaje', 'Una caja sencilla', '0,50 €'],
      ['Beneficio', 'Lo que ganas con el nivel de precio Estándar', '1,39 €'],
      ['IVA', 'El 21 % sobre todo lo anterior', '0,88 €'],
    ],
    total: ['Precio de venta', '5,09 €'],
    faqTitle: 'Preguntas frecuentes',
    faq: [
      ['¿Cuánto cuesta una hora de impresión 3D?', 'Divide el precio de la impresora entre las horas que la usarás hasta amortizarla y suma la luz. Una de 300 € amortizada en 30 meses, a 8 horas al día, sale a unos 0,04 €/h, más 0,03 €/h de electricidad con 200 W a 0,15 €/kWh. Por eso suelen pesar más el material y tu tiempo.'],
      ['¿Cómo sé cuánto pesa y cuánto tarda mi pieza?', 'Abre en la calculadora el G-code o el 3MF ya laminado y leerá los datos exactos. Con un STL o un 3MF sin laminar los estima a partir de la forma, el relleno y las paredes.'],
      ['¿Qué laminadores reconoce?', 'Lee archivos de Bambu Studio, OrcaSlicer, Anycubic Slicer Next, PrusaSlicer y Cura. De un proyecto 3MF saca también el filamento, el color y el relleno.'],
      ['¿Cuánto margen debo añadir?', 'No hay una cifra que sirva para todos: depende de tu tiempo, de lo difícil que sea la pieza y de lo que cobren otros. D-Calc te propone cuatro niveles, o escribes tu precio y ves cuánto ganas o pierdes.'],
      ['¿Cómo incluyo las comisiones de Etsy o Amazon?', 'Escribe el porcentaje y la parte fija en la pestaña Venta. La comisión se calcula sobre el precio final, así que la calculadora sube el precio lo necesario para cubrirla.'],
      ['¿Se suben mis archivos a internet?', 'No. Todo se calcula en tu navegador: ni los modelos ni los precios salen de tu equipo. Tampoco hace falta una cuenta.'],
    ],
    privacy: 'Tus datos se guardan solo en este navegador.', source: 'Código en GitHub', languages: 'Idiomas',
  },
  en: {
    title: 'Free 3D Print Price Calculator: STL, 3MF, G-code | D-Calc',
    description: 'Work out what to charge for a 3D print: filament, machine, power, labour, failed prints, fees and VAT. Open your STL, 3MF or G-code. Free, no account.',
    h1: 'How much should you charge for a 3D print?',
    lead: 'Open the file from your slicer, or type the weight and time. The price shows up right away.',
    noscript: 'The calculator needs JavaScript to do the maths in your browser.',
    guide: 'How to price a 3D print',
    intro: 'Add up what the part costs you to make, then your profit, then tax. Filament is only a share of it: in this example, a 50 g PLA part that takes 3 h 30 min, it is 21% of the price.',
    caption: 'Example: 50 g of PLA and 3 h 30 min of printing',
    head: ['Item', 'Where it comes from', 'Amount'],
    rows: [
      ['Material', '50 g plus 8% waste, at €20/kg', '€1.08'],
      ['Machine and power', 'Depreciation of a €300 printer and 200 W of power', '€0.25'],
      ['Labour', 'Watching over 5% of the print time, at €5/h', '€0.88'],
      ['Failed prints', '5% of the above, for parts that go wrong', '€0.11'],
      ['Packaging', 'A simple box', '€0.50'],
      ['Profit', 'What you earn at the Standard price level', '€1.39'],
      ['VAT', '21% on everything above', '€0.88'],
    ],
    total: ['Selling price', '€5.09'],
    faqTitle: 'Common questions',
    faq: [
      ['How much does an hour of 3D printing cost?', 'Divide the price of the printer by the hours you will use it until it pays for itself, then add power. A €300 printer paid back over 30 months at 8 hours a day costs about €0.04 per hour, plus €0.03 of electricity at 200 W and €0.15/kWh. That is why material and your own time usually weigh more.'],
      ['How do I know the weight and print time?', 'Open the G-code or the sliced 3MF and the calculator reads the exact figures. With an STL or an unsliced 3MF it estimates them from the shape, infill and walls.'],
      ['Which slicers does it work with?', 'It reads files from Bambu Studio, OrcaSlicer, Anycubic Slicer Next, PrusaSlicer and Cura. From a 3MF project it also takes the filament, colour and infill.'],
      ['What margin should I add?', 'No single figure suits everyone: it depends on your time, how hard the part is and what others charge. D-Calc suggests four price levels, or you type your own price and see what you earn or lose.'],
      ['How do I include Etsy or Amazon fees?', 'Enter the percentage and the fixed part in the Sale tab. Fees are taken from the final price, so the calculator raises the price just enough to cover them.'],
      ['Are my files uploaded?', 'No. Everything is worked out in your browser: neither models nor prices leave your computer. You do not need an account either.'],
    ],
    privacy: 'Your data stays in this browser.', source: 'Source on GitHub', languages: 'Languages',
  },
  eu: {
    title: '3D inprimaketaren prezio-kalkulagailua, doan | D-Calc',
    description: 'Kalkulatu zenbat kobratu 3D inprimaketa bategatik: materiala, makina, argindarra, eskulana, hutsegiteak, komisioak eta BEZa. Ireki STL, 3MF edo G-code fitxategia.',
    h1: 'Zenbat kobratu 3D inprimaketa bategatik?',
    lead: 'Ireki zure laminatzailearen fitxategia, edo idatzi pisua eta denbora. Prezioa berehala agertzen da.',
    noscript: 'Kalkulagailuak JavaScript behar du kontuak zure nabigatzailean egiteko.',
    guide: 'Nola kalkulatu 3D inprimaketa baten prezioa',
    intro: 'Batu pieza egiteak kostatzen zaizuna, gehitu zure irabazia eta, azkenik, zergak. Harizpia zati bat baino ez da: adibide honetan, 3 h 30 min behar dituen 50 g-ko PLA pieza batean, prezioaren % 21 da.',
    caption: 'Adibidea: 50 g PLA eta 3 h 30 min inprimatzen',
    head: ['Kontzeptua', 'Nondik dator', 'Zenbatekoa'],
    rows: [
      ['Materiala', '50 g gehi % 8 hondakin, 20 €/kg', '1,08 €'],
      ['Makina eta argindarra', '300 €-ko inprimagailuaren amortizazioa eta 200 W', '0,25 €'],
      ['Eskulana', 'Denboraren % 5 gainbegiratzea, 5 €/h', '0,88 €'],
      ['Hutsegiteak', 'Aurrekoaren % 5, gaizki ateratzen diren piezengatik', '0,11 €'],
      ['Ontziratzea', 'Kutxa soil bat', '0,50 €'],
      ['Irabazia', 'Prezio-maila estandarrarekin irabazten duzuna', '1,39 €'],
      ['BEZa', 'Aurreko guztiaren % 21', '0,88 €'],
    ],
    total: ['Salmenta-prezioa', '5,09 €'],
    faqTitle: 'Ohiko galderak',
    faq: [
      ['Zenbat kostatzen da 3D inprimaketako ordu bat?', 'Zatitu inprimagailuaren prezioa amortizatu arte erabiliko dituzun orduen artean, eta gehitu argindarra. 300 €-ko inprimagailu bat, 30 hilabetean eta egunean 8 orduz amortizatuta, 0,04 €/h inguru da, gehi 0,03 €/h argindarrean (200 W, 0,15 €/kWh).'],
      ['Nola jakin nire piezaren pisua eta denbora?', 'Ireki G-code fitxategia edo laminatutako 3MFa, eta datu zehatzak irakurriko ditu. STL batekin edo laminatu gabeko 3MF batekin, formaren, betegarriaren eta hormen arabera estimatzen ditu.'],
      ['Zein laminatzaile ezagutzen ditu?', 'Bambu Studio, OrcaSlicer, Anycubic Slicer Next, PrusaSlicer eta Cura programen fitxategiak irakurtzen ditu.'],
      ['Zenbateko marjina gehitu behar dut?', 'Ez dago guztientzat balio duen zifrarik: zure denboraren, piezaren zailtasunaren eta besteek kobratzen dutenaren araberakoa da. D-Calcek lau maila proposatzen ditu, edo zure prezioa idatz dezakezu.'],
      ['Nire fitxategiak internetera igotzen dira?', 'Ez. Dena zure nabigatzailean kalkulatzen da: ez ereduak ez prezioak ez dira zure ekipotik ateratzen. Ez da konturik behar.'],
    ],
    privacy: 'Zure datuak nabigatzaile honetan bakarrik gordetzen dira.', source: 'Kodea GitHuben', languages: 'Hizkuntzak',
  },
  zh: {
    title: '免费 3D 打印报价计算器：支持 STL、3MF、G-code | D-Calc',
    description: '计算 3D 打印该收多少钱：材料、机器折旧、电费、人工、失败损耗、平台佣金和税费。直接打开 STL、3MF 或 G-code 文件，免费，无需注册。',
    h1: '3D 打印该收多少钱？',
    lead: '打开切片软件的文件，或输入重量和时间，价格立即显示。',
    noscript: '计算器需要 JavaScript 才能在浏览器中运算。',
    guide: '如何计算 3D 打印的价格',
    intro: '先把制作成本加起来，再加上利润，最后加税。耗材只是其中一部分：以一件 50 克、打印 3 小时 30 分钟的 PLA 零件为例，耗材只占售价的 21%。',
    caption: '示例：50 克 PLA，打印 3 小时 30 分钟',
    head: ['项目', '计算依据', '金额'],
    rows: [
      ['材料', '50 克加 8% 损耗，每公斤 20 欧元', '€1.08'],
      ['机器与电费', '300 欧元打印机的折旧与 200 瓦耗电', '€0.25'],
      ['人工', '照看 5% 的打印时间，每小时 5 欧元', '€0.88'],
      ['打印失败', '以上合计的 5%，用于弥补废件', '€0.11'],
      ['包装', '一个普通纸盒', '€0.50'],
      ['利润', '“标准”价格档位的收益', '€1.39'],
      ['增值税', '以上合计的 21%', '€0.88'],
    ],
    total: ['售价', '€5.09'],
    faqTitle: '常见问题',
    faq: [
      ['3D 打印一小时的成本是多少？', '用打印机价格除以回本前的使用小时数，再加上电费。一台 300 欧元的打印机，每天使用 8 小时、30 个月回本，约为每小时 0.04 欧元；按 200 瓦、每度电 0.15 欧元计算，电费约为每小时 0.03 欧元。'],
      ['怎样知道零件的重量和打印时间？', '打开 G-code 或已切片的 3MF，计算器会读取准确数据。对于 STL 或未切片的 3MF，会根据形状、填充和壁数进行估算。'],
      ['支持哪些切片软件？', '支持 Bambu Studio、OrcaSlicer、Anycubic Slicer Next、PrusaSlicer 和 Cura 的文件。'],
      ['应该加多少利润？', '没有适合所有人的数字，这取决于你的时间、零件难度和市场价格。D-Calc 提供四个价格档位，你也可以输入自己的价格，查看盈亏。'],
      ['我的文件会上传吗？', '不会。所有计算都在浏览器中完成，模型和价格都不会离开你的电脑，也无需注册账号。'],
    ],
    privacy: '数据只保存在此浏览器中。', source: 'GitHub 源代码', languages: '语言',
  },
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const alternates = (tag: (lang: string, url: string) => string) =>
  [...LANGS.map((l) => tag(l, SITE + pathOf(l))), tag('x-default', SITE)].join('\n')

export function headOf(l: Locale) {
  const p = PAGES[l]
  const url = SITE + pathOf(l)
  const app = {
    '@context': 'https://schema.org', '@type': 'WebApplication', name: 'D-Calc', url, description: p.description, inLanguage: l,
    applicationCategory: 'BusinessApplication', operatingSystem: 'Any', browserRequirements: 'JavaScript, WebAssembly',
    image: `${SITE}og.png`, isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  }
  return `<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="canonical" href="${url}" />
${alternates((lang, href) => `<link rel="alternate" hreflang="${lang}" href="${href}" />`)}
<meta property="og:type" content="website" />
<meta property="og:site_name" content="D-Calc" />
<meta property="og:locale" content="${{ es: 'es_ES', en: 'en_GB', eu: 'eu_ES', zh: 'zh_CN' }[l]}" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.description)}" />
<meta property="og:image" content="${SITE}og.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<script type="application/ld+json">${JSON.stringify(app).replaceAll('<', '\\u003c')}</script>`
}

/** Shown until the calculator starts. */
export const shellOf = (l: Locale) => `<main class="page"><h1>${esc(PAGES[l].h1)}</h1><p>${esc(PAGES[l].lead)}</p><noscript><p>${esc(PAGES[l].noscript)}</p></noscript></main>`

export function guideOf(l: Locale) {
  const p = PAGES[l]
  const home = l === 'es' ? './' : '../'
  return `<section class="guide no-print" aria-labelledby="guide">
<div class="priced">
<div><h2 id="guide">${esc(p.guide)}</h2><p>${esc(p.intro)}</p></div>
<table><caption>${esc(p.caption)}</caption>
<thead><tr>${p.head.map((h, i) => `<th scope="col"${i === 2 ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${p.rows.map(([a, b, c]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td><td class="n">${c}</td></tr>`).join('')}</tbody>
<tfoot><tr class="grand"><th scope="row" colspan="2">${esc(p.total[0])}</th><td class="n">${p.total[1]}</td></tr></tfoot>
</table>
</div>
<h2>${esc(p.faqTitle)}</h2>
<div class="faq">${p.faq.map(([q, a]) => `<div><h3>${esc(q)}</h3><p>${esc(a)}</p></div>`).join('')}</div>
</section>
<footer class="bottom no-print">
<p>${esc(p.privacy)}</p>
<nav aria-label="${esc(p.languages)}">${LANGS.map((x) => `<a href="${home}${pathOf(x)}" hreflang="${x}" lang="${x}"${x === l ? ' aria-current="page"' : ''}>${NAMES[x]}</a>`).join('')}</nav>
<a href="https://github.com/Dipa124/D-Calc" rel="noreferrer">${esc(p.source)}</a>
</footer>`
}

export const sitemap = (day: string) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${LANGS.map((l) => `<url><loc>${SITE}${pathOf(l)}</loc><lastmod>${day}</lastmod>
${alternates((lang, href) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`)}</url>`).join('\n')}
</urlset>
`
