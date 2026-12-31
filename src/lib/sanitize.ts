/**
 * Everything that enters from outside (saved data, imported files, shared
 * links) passes through here and comes out complete, typed and bounded.
 */
import { CURRENCIES, detectCurrency, type CurrencyCode } from './currency'
import {
  FILAMENTS, FILAMENT_IDS, ROUNDINGS, SALE_TYPES, TIERS,
  type Expense, type ModelInfo, type PostProcess, type PrinterProfile, type Project,
  type ProjectParams, type Sale, type SavedProject, type SubPiece,
} from './types'

type Raw = Record<string, unknown>
const MAX = 1e7

export const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Raw => (isObject(v) ? v : {})
export const list = <T,>(v: unknown, max: number, map: (x: unknown) => T): T[] =>
  Array.isArray(v) ? v.slice(0, max).map(map) : []
export const text = (v: unknown, fallback = '', max = 120) =>
  (typeof v === 'string' ? v : fallback).slice(0, max)
export const num = (v: unknown, fallback = 0, min = 0, max = MAX) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
export const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback
export const currencyOf = (v: unknown): CurrencyCode =>
  typeof v === 'string' && Object.hasOwn(CURRENCIES, v) ? (v as CurrencyCode) : detectCurrency()

export const newId = () => crypto.randomUUID()
const id = (v: unknown) => text(v, '', 64) || newId()

const expense = (v: unknown): Expense => {
  const o = obj(v)
  // Version 9 called the monthly ones "amount".
  return { id: id(o.id), description: text(o.description), price: num(o.price ?? o.amount) }
}
const postProcess = (v: unknown): PostProcess => {
  const o = obj(v)
  return { id: id(o.id), name: text(o.name), timeMinutes: num(o.timeMinutes), ratePerHour: num(o.ratePerHour, 15) }
}
const triple = (v: unknown): [number, number, number] => {
  const a = Array.isArray(v) ? v : []
  return [num(a[0]), num(a[1]), num(a[2])]
}
const model = (v: unknown): ModelInfo | null => {
  if (!isObject(v)) return null
  // Older copies kept the whole area in one figure.
  const area = num(v.area, 0, 0, 1e12)
  return {
    file: text(v.file), volume: num(v.volume, 0, 0, 1e12), flat: num(v.flat, area * 0.4, 0, 1e12), side: num(v.side, area * 0.6, 0, 1e12),
    size: triple(v.size), closed: v.closed !== false, infill: num(v.infill, 15, 0, 100), walls: num(v.walls, 2, 0, 100),
    layer: num(v.layer, 0.2, 0.04, 2), skin: num(v.skin, 0.8, 0, 50), flow: num(v.flow, 9, 0.5, 60), profile: num(v.profile, 0, 0, 60),
    sliced: v.sliced === true,
  }
}

export function sanitizePiece(v: unknown): SubPiece {
  const o = obj(v)
  const filamentType = oneOf(o.filamentType, FILAMENT_IDS, 'PLA')
  const color = text(o.color)
  return {
    id: id(o.id),
    name: text(o.name),
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#e76624',
    filamentType,
    filamentCostPerKg: num(o.filamentCostPerKg, FILAMENTS[filamentType][0]),
    printWeight: num(o.printWeight, 50),
    wastePercentage: num(o.wastePercentage, 8, 0, 500),
    printTimeHours: num(o.printTimeHours, 3),
    printTimeMinutes: num(o.printTimeMinutes, 30, 0, 59),
    quantity: Math.floor(num(o.quantity, 1, 1, 1e5)),
    postProcesses: list(o.postProcesses, 50, postProcess),
    designTimeMinutes: num(o.designTimeMinutes),
    designHourlyRate: num(o.designHourlyRate, 25),
    extraExpenses: list(o.extraExpenses, 50, expense),
    model: model(o.model),
  }
}

export function sanitizeParams(v: unknown): ProjectParams {
  const o = obj(v)
  return {
    printerProfileId: text(o.printerProfileId, 'custom', 64),
    printerCost: num(o.printerCost, 300),
    powerConsumptionWatts: num(o.powerConsumptionWatts, 200),
    electricityCostPerKWh: num(o.electricityCostPerKWh, 0.15),
    failureRate: num(o.failureRate, 5, 0, 100),
    supervisionCostPerHour: num(o.supervisionCostPerHour, 5),
    taxRate: num(o.taxRate, 21, 0, 100),
    packagingCostPerProject: num(o.packagingCostPerProject, 0.5),
    shippingCostPerProject: num(o.shippingCostPerProject),
    dailyUsageHours: num(o.dailyUsageHours, 8, 0.1, 24),
    amortizationMonths: num(o.amortizationMonths, 30, 1, 600),
    monthlyMaintenanceCost: num(o.monthlyMaintenanceCost),
    additionalInitialCost: num(o.additionalInitialCost),
    bufferFactor: num(o.bufferFactor, 1, 1, 10),
    commissionPercentage: num(o.commissionPercentage, 0, 0, 60),
    commissionFixed: num(o.commissionFixed),
    priceRounding: oneOf(o.priceRounding, ROUNDINGS, 'none'),
    minimumOrderPrice: num(o.minimumOrderPrice),
    extraExpenses: list(o.extraExpenses, 50, expense),
    monthlyExpenses: list(o.monthlyExpenses, 50, expense),
  }
}

export function sanitizeProject(v: unknown): Project {
  const o = obj(v)
  const subPieces = list(o.subPieces, 200, sanitizePiece)
  return {
    id: id(o.id),
    name: text(o.name),
    saleType: oneOf(o.saleType, SALE_TYPES, 'retail'),
    customMultiplier: num(o.customMultiplier, 1.4, 0, 100),
    selectedTier: oneOf(o.selectedTier, [...TIERS, 'own'], 'standard'),
    ownPrice: typeof o.ownPrice === 'number' ? num(o.ownPrice) : null,
    subPieces: subPieces.length ? subPieces : [sanitizePiece({})],
    params: sanitizeParams(o.params),
    currency: currencyOf(o.currency),
  }
}

const date = (v: unknown) => num(v, Date.now(), 0, 8.64e15)
export const sanitizeSaved = (v: unknown): SavedProject => {
  const o = obj(v)
  return { project: sanitizeProject(o.project), savedAt: date(o.savedAt), price: num(o.price) }
}
export const sanitizeSale = (v: unknown): Sale => {
  const o = obj(v)
  return {
    id: id(o.id), projectName: text(o.projectName), tier: oneOf(o.tier, [...TIERS, 'own'], 'standard'),
    currency: currencyOf(o.currency), price: num(o.price), profit: num(o.profit, 0, -MAX), soldAt: date(o.soldAt),
  }
}
export const sanitizePrinter = (v: unknown): PrinterProfile => {
  const o = obj(v)
  return {
    id: id(o.id), name: text(o.name), price: num(o.price), watts: num(o.watts),
    failureRate: num(o.failureRate, 5, 0, 100), bed: triple(o.bed),
  }
}
