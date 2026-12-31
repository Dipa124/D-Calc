export const es = {
  // Shell
  tagline: 'Calculadora de precios para impresión 3D',
  skip: 'Ir a los datos del trabajo',
  navCalculator: 'Calculadora', navProjects: 'Proyectos', navSales: 'Ventas',
  language: 'Idioma', currency: 'Moneda', themeDark: 'Usar tema oscuro', themeLight: 'Usar tema claro',
  privacy: 'Tus datos se guardan solo en este navegador.', source: 'Código en GitHub',
  cancel: 'Cancelar', undo: 'Deshacer', close: 'Cerrar', remove: 'Quitar', add: 'Añadir', back: 'Volver a la calculadora',
  loadError: 'La calculadora no ha podido arrancar. Recarga la página o prueba con un navegador actualizado.',
  saveError: 'El navegador no ha podido guardar los cambios. Descarga una copia desde Proyectos.',
  // Bands
  material: 'Material', machine: 'Máquina y luz', labour: 'Mano de obra', risk: 'Fallos',
  overhead: 'Gastos fijos y extras', delivery: 'Envío y comisiones', profit: 'Beneficio', tax: 'Impuestos',
  // Stage
  price: 'Precio de venta', breakEven: 'Coste cubierto desde {0}', keepOf: 'Te quedan {0} de cada {1} sin impuestos',
  loss: 'Con este precio pierdes {0}',
  whereItGoes: 'A dónde va el precio', viewCost: 'Ver costes', viewColor: 'Ver color real', reprint: 'Reimprimir',
  stageLabel: 'Pieza impresa en 3D cuyas capas de color muestran en qué se reparte el precio',
  size: '{0} × {1} × {2} mm', fits: 'Cabe en la cama', noFit: 'No cabe en la cama de {0} × {1} × {2} mm',
  dragHint: 'Arrastra la pieza para girarla',
  competitive: 'Ajustado', standard: 'Estándar', premium: 'Premium', luxury: 'Lujo', tier: 'Nivel de precio', markup: '+{0} %',
  // Project
  projectName: 'Nombre del trabajo', untitled: 'Trabajo sin nombre',
  save: 'Guardar', saved: 'Trabajo guardado', newProject: 'Nuevo', newDone: 'Trabajo nuevo. Se mantienen los ajustes del taller.',
  quoteButton: 'Presupuesto para el cliente', costSheet: 'Hoja de costes', recordSale: 'Registrar venta', saleDone: 'Venta registrada',
  // Pieces
  pieces: 'Piezas', piece: 'Pieza {0}', addPiece: 'Añadir pieza', duplicate: 'Duplicar', removePiece: 'Quitar pieza', pieceRemoved: 'Pieza quitada',
  openModel: 'Abrir STL, 3MF o G-code', dropHint: 'También puedes soltar el archivo en la página. No sale de tu equipo.', dropNow: 'Suelta el archivo para calcular su precio',
  reading: 'Leyendo {0}…',
  fromSlicer: 'Peso y tiempo leídos del laminado.', fromEstimate: 'Peso y tiempo estimados por la geometría. Para el dato exacto, abre el G-code o el 3MF laminado.',
  holes: 'La malla tiene agujeros: el volumen puede no ser fiable.',
  infill: 'Relleno', speed: 'Velocidad', speedSlow: 'Tranquila', speedNormal: 'Normal', speedFast: 'Rápida', forget: 'Quitar modelo',
  errUnsupported: 'Ese formato no se puede leer. Usa STL, 3MF o G-code.', errTooBig: 'El modelo es demasiado grande. Simplifícalo a menos de 3 millones de triángulos.',
  errBad: 'El archivo está dañado o no es un modelo válido. Vuelve a exportarlo.', errNoData: 'Este G-code no indica peso ni tiempo. Escríbelos a mano.', errEmpty: 'El archivo no contiene ninguna pieza.',
  name: 'Nombre', color: 'Color', quantity: 'Cantidad', filament: 'Filamento', spoolPrice: 'Precio de la bobina',
  weight: 'Peso', hours: 'Horas', minutes: 'Minutos', printTime: 'Tiempo de impresión', waste: 'Desperdicio', wasteHint: 'Purga, soportes y restos',
  postProcess: 'Postprocesado', step: 'Tarea', rate: 'Tarifa', addStep: 'Añadir tarea', support: 'Quitar soportes',
  design: 'Diseño', designHint: 'Se cobra una vez, no por copia', designTime: 'Tiempo', extras: 'Extras por copia', extrasHint: 'Imanes, tornillos, insertos…',
  concept: 'Concepto', amount: 'Importe', addExtra: 'Añadir extra', Custom: 'Otro', CarbonFiber: 'Fibra de carbono', WoodFill: 'Madera', MetalFill: 'Metal', Nylon: 'Nailon',
  // Workshop
  workshop: 'Impresora y taller', printer: 'Impresora', otherPrinter: 'Otra impresora', myPrinters: 'Mis impresoras',
  savePrinter: 'Guardar como mi impresora', printerSaved: 'Impresora guardada', removePrinter: 'Borrar esta impresora', printerRemoved: 'Impresora borrada', printerName: 'Nombre de la impresora',
  printerPrice: 'Precio de la impresora', accessories: 'Accesorios', payback: 'Se amortiza en', months: 'meses', dailyUse: 'Uso diario', maintenance: 'Mantenimiento',
  power: 'Consumo medio', electricity: 'Electricidad', failure: 'Impresiones fallidas', buffer: 'Margen para imprevistos', bufferHint: 'Multiplica el coste de los fallos',
  supervision: 'Supervisión', supervisionHint: 'Se aplica al 5 % del tiempo', monthly: 'Gastos fijos al mes', monthlyHint: 'Alquiler, programas, seguro…', addMonthly: 'Añadir gasto',
  // Selling
  selling: 'Venta', saleType: 'Tipo de venta', wholesale: 'Al por mayor', retail: 'Particular', rush: 'Urgente', custom: 'A medida', multiplier: 'Multiplicador del margen',
  taxRate: 'IVA', packaging: 'Embalaje', shipping: 'Envío', fee: 'Comisión de la plataforma', feeHint: 'Etsy, Amazon… sobre el precio final', feeFixed: 'Comisión fija',
  minimum: 'Pedido mínimo', rounding: 'Redondeo', roundNone: 'Sin redondeo', round99: 'Acabar en ,99', round50: 'De 0,50 en 0,50', round1: 'Sin céntimos', roundHint: 'Siempre hacia arriba',
  jobExtras: 'Extras del trabajo', maker: 'Tu nombre o el de tu taller', makerHint: 'Aparece en el presupuesto',
  // Projects & sales
  noProjects: 'Aún no has guardado ningún trabajo. Calcula uno y pulsa Guardar.', open: 'Abrir', delete: 'Borrar', projectRemoved: 'Trabajo borrado', updated: 'Guardado el {0}',
  backup: 'Copia de seguridad', backupHint: 'Los trabajos viven en este navegador. Descarga una copia para no perderlos o para llevarlos a otro equipo.',
  exportData: 'Descargar copia', importData: 'Restaurar copia', imported: 'Copia restaurada', importError: 'Ese archivo no es una copia de D-Calc.',
  noSales: 'Aún no hay ventas. Regístralas desde la calculadora cuando cierres un trabajo.', income: 'Ingresos', earned: 'Beneficio', salesCount: 'Ventas', lastMonths: 'Ingresos de los últimos 12 meses',
  date: 'Fecha', job: 'Trabajo', saleRemoved: 'Venta borrada', actions: 'Acciones',
  // Documents
  quoteTitle: 'Presupuesto', unit: 'Unidad', total: 'Total', subtotal: 'Base imponible', validFor: 'Válido durante 30 días desde el {0}.',
  copyLink: 'Copiar enlace', linkCopied: 'Enlace copiado', copyFailed: 'No se ha podido copiar. Copia la dirección de la barra del navegador.', print: 'Imprimir o guardar en PDF', quoteHint: 'El cliente solo ve esto: ni tus costes ni tu margen.',
  badLink: 'Este enlace está incompleto o dañado. Pide a quien te lo envió que lo copie de nuevo.',
  perUnit: 'Por copia', depreciation: 'Amortización', light: 'Electricidad', unitCost: 'Coste por copia', batchCost: 'Coste del lote', internalOnly: 'Documento interno: incluye tus costes y tu margen.',
}
export type Messages = Record<keyof typeof es, string>
