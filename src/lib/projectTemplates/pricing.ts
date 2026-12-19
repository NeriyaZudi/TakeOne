import { PRICING_EFFECTS, PRICING_OPERATORS, PRICING_VARIABLES } from './constants'
import type {
  AdvancedPricingRule,
  PricingEffect,
  PricingOperator,
  PricingVariable,
  QuoteContext,
  SmartPricing,
} from './types'
import { roundMoney } from './money'

const VARIABLE_LABEL = Object.fromEntries(PRICING_VARIABLES.map((item) => [item.id, item.label]))
const OPERATOR_LABEL = Object.fromEntries(PRICING_OPERATORS.map((item) => [item.id, item.label]))
const EFFECT_LABEL = Object.fromEntries(PRICING_EFFECTS.map((item) => [item.id, item.label]))

function minutesOf(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value || '')
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

export function travelSurcharge(distanceKm: number, region: string | undefined, rule: SmartPricing['travel']) {
  if (!rule.enabled) return 0
  const blocked = rule.excludedRegions.some((item) => item.trim() && item.trim() === (region || '').trim())
  if (blocked) return 0
  const beyond = Number(rule.beyondKm) || 0
  const rate = Number(rule.amountPerKm) || 0
  return roundMoney(Math.max(0, distanceKm - beyond) * rate)
}

export function overtimeSurcharge(endTime: string | undefined, rule: SmartPricing['overtime']) {
  if (!rule.enabled || !endTime) return 0
  const end = minutesOf(endTime)
  const after = minutesOf(rule.afterTime)
  if (end == null || after == null || end <= after) return 0
  return roundMoney(((end - after) / 60) * (Number(rule.amountPerHour) || 0))
}

export function splitLocationSurcharge(minutes: number | undefined, rule: SmartPricing['splitLocation']) {
  if (!rule.enabled || minutes == null) return 0
  if (minutes <= (Number(rule.minutesThreshold) || 0)) return 0
  return roundMoney(Number(rule.amount) || 0)
}

export function customSmartAmount(rule: SmartPricing['custom'][number], ctx: QuoteContext) {
  if (!rule.enabled) return 0
  const amount = Number(rule.amount) || 0
  if (rule.unit === 'per_km') return roundMoney(amount * (ctx.distance_km || 0))
  if (rule.unit === 'per_hour') return roundMoney(amount * (ctx.shooting_hours || 0))
  if (rule.unit === 'per_guest') return roundMoney(amount * (ctx.guest_count || 0))
  return roundMoney(amount)
}

interface Interval {
  min: number
  minExclusive: boolean
  max: number
  maxExclusive: boolean
}

function intervalOf(operator: PricingOperator, threshold: number): Interval {
  if (operator === '>') return { min: threshold, minExclusive: true, max: Infinity, maxExclusive: false }
  if (operator === '<') return { min: -Infinity, minExclusive: false, max: threshold, maxExclusive: true }
  return { min: threshold, minExclusive: false, max: threshold, maxExclusive: false }
}

function intervalsOverlap(left: Interval, right: Interval) {
  const leftStartsFirst = left.min < right.min || (left.min === right.min && !left.minExclusive && right.minExclusive)
  const earlier = leftStartsFirst ? left : right
  const later = leftStartsFirst ? right : left
  if (earlier.max < later.min) return false
  if (earlier.max === later.min && (earlier.maxExclusive || later.minExclusive)) return false
  return true
}

export function conditionsOverlap(left: AdvancedPricingRule, right: AdvancedPricingRule) {
  if (left.variable !== right.variable) return false
  return intervalsOverlap(intervalOf(left.operator, left.threshold), intervalOf(right.operator, right.threshold))
}

export function sameCondition(left: AdvancedPricingRule, right: AdvancedPricingRule) {
  return (
    left.variable === right.variable &&
    left.operator === right.operator &&
    Number(left.threshold) === Number(right.threshold)
  )
}

export function findCycle(rules: AdvancedPricingRule[]) {
  const byId = new Map(rules.map((rule) => [rule.id, rule]))
  const visiting = new Set<string>()
  const visited = new Set<string>()

  function walk(id: string): boolean {
    if (visiting.has(id)) return true
    if (visited.has(id)) return false
    visiting.add(id)
    const rule = byId.get(id)
    for (const dependency of rule?.basedOnRuleIds ?? []) {
      if (!byId.has(dependency)) continue
      if (walk(dependency)) return true
    }
    visiting.delete(id)
    visited.add(id)
    return false
  }

  return rules.some((rule) => walk(rule.id))
}

export type RuleHealth = 'valid' | 'conflict' | 'cycle'

export function ruleHealth(rules: AdvancedPricingRule[]): Record<string, RuleHealth> {
  const cycled = findCycle(rules)
  const health: Record<string, RuleHealth> = {}
  rules.forEach((rule) => {
    const conflict = rules.some((other) => {
      if (other.id === rule.id) return false
      if (sameCondition(rule, other)) return true
      return rule.effect === 'override_minimum' && other.effect === 'override_minimum' && conditionsOverlap(rule, other)
    })
    health[rule.id] = cycled && ruleParticipatesInCycle(rules, rule.id) ? 'cycle' : conflict ? 'conflict' : 'valid'
  })
  return health
}

function ruleParticipatesInCycle(rules: AdvancedPricingRule[], id: string) {
  const byId = new Map(rules.map((rule) => [rule.id, rule]))
  const stack: string[] = []
  const inStack = new Set<string>()
  let found = false

  function walk(current: string) {
    if (found) return
    if (inStack.has(current)) {
      if (stack.includes(id) || current === id) found = true
      return
    }
    if (!byId.has(current)) return
    inStack.add(current)
    stack.push(current)
    for (const dependency of byId.get(current)?.basedOnRuleIds ?? []) walk(dependency)
    stack.pop()
    inStack.delete(current)
  }

  rules.forEach((rule) => walk(rule.id))
  return found
}

export function describeRule(rule: AdvancedPricingRule) {
  const variable = VARIABLE_LABEL[rule.variable] || rule.variable
  const operator = OPERATOR_LABEL[rule.operator] || rule.operator
  const effect = EFFECT_LABEL[rule.effect] || rule.effect
  const amount = rule.effect === 'add_percent' ? `${rule.amount}%` : `${rule.amount} ₪`
  return `אם ${variable} ${operator} ${rule.threshold} אז ${effect} (${amount})`
}

export function commitAdvancedRule(
  rules: AdvancedPricingRule[],
  draft: AdvancedPricingRule,
): { ok: true; rules: AdvancedPricingRule[] } | { ok: false; error: string } {
  if (!draft.variable || !draft.operator || !draft.effect) {
    return { ok: false, error: 'יש להשלים את תנאי הכלל' }
  }
  if (!Number.isFinite(Number(draft.threshold)) || !Number.isFinite(Number(draft.amount))) {
    return { ok: false, error: 'יש להזין מספרים תקינים בכלל' }
  }
  const nextRule: AdvancedPricingRule = {
    ...draft,
    threshold: Number(draft.threshold),
    amount: Number(draft.amount),
    basedOnRuleIds: draft.effect === 'add_percent' ? [...new Set(draft.basedOnRuleIds)].filter((id) => id !== draft.id) : [],
  }
  const others = rules.filter((rule) => rule.id !== nextRule.id)
  if (others.some((rule) => sameCondition(rule, nextRule))) {
    return { ok: false, error: 'כלל עם אותו תנאי כבר קיים' }
  }
  if (
    nextRule.effect === 'override_minimum' &&
    others.some((rule) => rule.effect === 'override_minimum' && conditionsOverlap(rule, nextRule))
  ) {
    return { ok: false, error: 'שני מחירי מינימום חלים על אותו טווח' }
  }
  const next = [...others, nextRule]
  if (findCycle(next)) return { ok: false, error: 'הכלל יוצר לולאה אינסופית' }
  return { ok: true, rules: next }
}

function ruleMatches(rule: AdvancedPricingRule, ctx: QuoteContext) {
  const value = ctx[rule.variable]
  if (value == null || !Number.isFinite(value)) return false
  if (rule.operator === '>') return value > rule.threshold
  if (rule.operator === '<') return value < rule.threshold
  return value === rule.threshold
}

export function evaluateAdvancedRules(rules: AdvancedPricingRule[], ctx: QuoteContext, basePrice: number) {
  const health = ruleHealth(rules)
  if (Object.values(health).some((value) => value !== 'valid')) {
    return { ok: false as const, error: 'יש כללי תמחור לא תקינים', total: basePrice }
  }
  const matching = rules.filter((rule) => ruleMatches(rule, ctx))
  const byId = new Map(rules.map((rule) => [rule.id, rule]))
  const memo = new Map<string, number>()
  const stack = new Set<string>()

  function contribution(rule: AdvancedPricingRule): number {
    if (memo.has(rule.id)) return memo.get(rule.id) || 0
    if (stack.has(rule.id)) throw new Error('cycle')
    stack.add(rule.id)
    let amount = 0
    if (rule.effect === 'add_fixed') amount = rule.amount
    else if (rule.effect === 'add_per_unit') amount = rule.amount * (ctx[rule.variable] || 0)
    else if (rule.effect === 'add_percent') {
      const dependencySum = rule.basedOnRuleIds.reduce((sum, id) => {
        const dependency = byId.get(id)
        return dependency && ruleMatches(dependency, ctx) ? sum + contribution(dependency) : sum
      }, 0)
      amount = ((basePrice + dependencySum) * rule.amount) / 100
    }
    stack.delete(rule.id)
    memo.set(rule.id, amount)
    return amount
  }

  try {
    const additives = matching
      .filter((rule) => rule.effect !== 'override_minimum')
      .reduce((sum, rule) => sum + contribution(rule), 0)
    const floors = matching.filter((rule) => rule.effect === 'override_minimum').map((rule) => rule.amount)
    const floor = floors.length ? Math.max(...floors) : 0
    return { ok: true as const, total: roundMoney(Math.max(floor, basePrice + additives)) }
  } catch {
    return { ok: false as const, error: 'לולאה אינסופית בכללי התמחור', total: basePrice }
  }
}

export function smartPricingTotal(pricing: SmartPricing, ctx: QuoteContext) {
  return roundMoney(
    travelSurcharge(ctx.distance_km || 0, ctx.region, pricing.travel) +
      overtimeSurcharge(ctx.endTime, pricing.overtime) +
      splitLocationSurcharge(ctx.travelMinutesBetweenVenues, pricing.splitLocation) +
      pricing.custom.reduce((sum, rule) => sum + customSmartAmount(rule, ctx), 0),
  )
}

export function quoteTotal(basePrice: number, pricing: SmartPricing, rules: AdvancedPricingRule[], ctx: QuoteContext) {
  const advanced = evaluateAdvancedRules(rules, ctx, basePrice)
  if (!advanced.ok) return advanced
  return { ok: true as const, total: roundMoney(advanced.total + smartPricingTotal(pricing, ctx)) }
}

export function emptyRule(id: string): AdvancedPricingRule {
  return {
    id,
    variable: 'guest_count' as PricingVariable,
    operator: '>' as PricingOperator,
    threshold: 0,
    effect: 'add_fixed' as PricingEffect,
    amount: 0,
    basedOnRuleIds: [],
  }
}
