import type { CurrencyCode } from './currency'

export type Locale = 'es' | 'en' | 'eu' | 'zh'
export type TierId = 'competitive' | 'standard' | 'premium' | 'luxury' | 'own'
export type SaleType = 'wholesale' | 'retail' | 'custom' | 'rush'
export type Rounding = 'none' | '0.99' | '0.50' | '1.00'
export type BandId = 'material' | 'machine' | 'labour' | 'risk' | 'overhead' | 'delivery' | 'profit' | 'tax'

/**
 * One colour per kind of cost, the same everywhere in the site. What the job
 * costs you runs from dark to light blue, what others take is sand, and what
 * you keep is the only warm red.
 */
export const BANDS: readonly { id: BandId; color: string }[] = [
  { id: 'material', color: '#1b3a5c' },
  { id: 'machine', color: '#2f6291' },
  { id: 'labour', color: '#5a8dba' },
  { id: 'risk', color: '#8db3d3' },
  { id: 'overhead', color: '#bfd5e6' },
  { id: 'delivery', color: '#e3cfa6' },
  { id: 'tax', color: '#bd9f68' },
  { id: 'profit', color: '#a3264c' },
]
export const TIERS: readonly TierId[] = ['competitive', 'standard', 'premium', 'luxury']
export const SALE_TYPES: readonly SaleType[] = ['wholesale', 'retail', 'rush', 'custom']
export const ROUNDINGS: readonly Rounding[] = ['none', '0.99', '0.50', '1.00']

/** Typical spool price per kg and density in g/cm³. */
export const FILAMENTS = {
  PLA: [20, 1.24], 'PLA+': [25, 1.24], PETG: [25, 1.27], ABS: [22, 1.04], ASA: [28, 1.07],
  TPU: [35, 1.21], Nylon: [45, 1.14], PC: [50, 1.2], CarbonFiber: [60, 1.3], WoodFill: [30, 1.15],
  MetalFill: [55, 2.3], HIPS: [22, 1.04], PVA: [50, 1.23], Custom: [20, 1.24],
} as const satisfies Record<string, readonly [number, number]>
export type FilamentType = keyof typeof FILAMENTS
export const FILAMENT_IDS = Object.keys(FILAMENTS) as FilamentType[]

const FAMILIES: [RegExp, FilamentType][] = [
  [/CF|GF|CARBON|FIBRA/, 'CarbonFiber'], [/WOOD/, 'WoodFill'], [/METAL/, 'MetalFill'], [/^PLA ?(\+|PLUS|PRO)/, 'PLA+'],
  [/^PLA/, 'PLA'], [/^PET|^PCTG/, 'PETG'], [/^ASA/, 'ASA'], [/^ABS/, 'ABS'], [/^TP[UE]|FLEX/, 'TPU'], [/^PA|NYLON/, 'Nylon'],
  [/^PC/, 'PC'], [/^HIPS/, 'HIPS'], [/^PVA|^BVOH/, 'PVA'],
]
/** "PETG-CF", "PLA Silk"… to the closest material in the list. */
export const familyOf = (name: string): FilamentType => FAMILIES.find(([re]) => re.test(name.trim().toUpperCase()))?.[1] ?? 'Custom'

export interface Expense { id: string; description: string; price: number }
export interface PostProcess { id: string; name: string; timeMinutes: number; ratePerHour: number }

/** Geometry of an opened model, kept so weight and time can be re-estimated. */
export interface ModelInfo {
  file: string
  volume: number
  /** Area facing up or down, and facing sideways, in mm². */
  flat: number
  side: number
  size: [number, number, number]
  closed: boolean
  infill: number
  walls: number
  /** Layer height and thickness of the solid top and bottom, in mm. */
  layer: number
  skin: number
  /** Plastic the print settings ask for, in mm³/s. */
  flow: number
  /** The flow of the profile saved in the file; 0 when it has none. */
  profile: number
  /** True when weight and time came from the slicer, not from an estimate. */
  sliced: boolean
}

export interface SubPiece {
  id: string
  name: string
  color: string
  filamentType: FilamentType
  filamentCostPerKg: number
  printWeight: number
  wastePercentage: number
  printTimeHours: number
  printTimeMinutes: number
  quantity: number
  postProcesses: PostProcess[]
  designTimeMinutes: number
  designHourlyRate: number
  extraExpenses: Expense[]
  model: ModelInfo | null
}

export interface ProjectParams {
  printerProfileId: string
  printerCost: number
  powerConsumptionWatts: number
  electricityCostPerKWh: number
  failureRate: number
  supervisionCostPerHour: number
  taxRate: number
  packagingCostPerProject: number
  shippingCostPerProject: number
  dailyUsageHours: number
  amortizationMonths: number
  monthlyMaintenanceCost: number
  additionalInitialCost: number
  bufferFactor: number
  commissionPercentage: number
  commissionFixed: number
  priceRounding: Rounding
  minimumOrderPrice: number
  extraExpenses: Expense[]
  monthlyExpenses: Expense[]
}

export interface Project {
  id: string
  name: string
  saleType: SaleType
  customMultiplier: number
  selectedTier: TierId
  /** Typed by hand; used when the tier is 'own'. */
  ownPrice: number | null
  subPieces: SubPiece[]
  params: ProjectParams
  currency: CurrencyCode
}
export interface SavedProject { project: Project; savedAt: number; price: number }
export interface Sale {
  id: string
  projectName: string
  tier: TierId
  currency: CurrencyCode
  price: number
  profit: number
  soldAt: number
}
export interface PrinterProfile {
  id: string
  name: string
  price: number
  watts: number
  failureRate: number
  bed: [number, number, number]
}

// ─── What the Rust core returns ───
export interface PieceCost {
  id: string
  quantity: number
  material: number
  depreciation: number
  electricity: number
  supervision: number
  postProcess: number
  extras: number
  risk: number
  overhead: number
  unitCost: number
  design: number
  totalCost: number
}
export interface TierQuote {
  tier: TierId
  markup: number
  price: number
  net: number
  tax: number
  shipping: number
  commission: number
  profit: number
  bands: Record<BandId, number>
  lineNets: number[]
}
export interface Quote {
  pieces: PieceCost[]
  tiers: TierQuote[]
  breakEven: number
  weight: number
  hours: number
}
