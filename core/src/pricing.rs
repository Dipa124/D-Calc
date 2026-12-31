//! Pricing engine.
//!
//! Every quote satisfies one invariant: the bands add up to the price the
//! customer pays. Rounding, minimum order and platform fees are absorbed by the
//! profit band, so nothing is charged twice and nothing disappears.

use serde::{Deserialize, Serialize};

const DAYS_PER_MONTH: f64 = 30.0;
/// Share of print time someone is actually watching the machine.
const SUPERVISION_SHARE: f64 = 0.05;
/// Fees above this share of net income cannot be recovered by raising the price.
const MIN_KEEP: f64 = 0.05;
const TIERS: [(&str, f64); 4] = [
    ("competitive", 0.25),
    ("standard", 0.60),
    ("premium", 1.20),
    ("luxury", 2.00),
];

#[derive(Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct PostProcess {
    pub time_minutes: f64,
    pub rate_per_hour: f64,
}

#[derive(Deserialize, Default, Clone, Debug)]
#[serde(default)]
pub struct Expense {
    #[serde(alias = "amount")]
    pub price: f64,
}

#[derive(Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Piece {
    pub id: String,
    pub filament_cost_per_kg: f64,
    pub print_weight: f64,
    pub waste_percentage: f64,
    pub print_time_hours: f64,
    pub print_time_minutes: f64,
    pub quantity: f64,
    pub post_processes: Vec<PostProcess>,
    pub design_time_minutes: f64,
    pub design_hourly_rate: f64,
    pub extra_expenses: Vec<Expense>,
}

#[derive(Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Params {
    pub printer_cost: f64,
    pub power_consumption_watts: f64,
    // serde would derive "electricityCostPerKwh"; saved projects use "KWh".
    #[serde(rename = "electricityCostPerKWh")]
    pub electricity_cost_per_kwh: f64,
    pub failure_rate: f64,
    pub supervision_cost_per_hour: f64,
    pub tax_rate: f64,
    pub packaging_cost_per_project: f64,
    pub shipping_cost_per_project: f64,
    pub daily_usage_hours: f64,
    pub amortization_months: f64,
    pub monthly_maintenance_cost: f64,
    pub additional_initial_cost: f64,
    pub buffer_factor: f64,
    pub commission_percentage: f64,
    pub commission_fixed: f64,
    pub price_rounding: String,
    pub minimum_order_price: f64,
    pub extra_expenses: Vec<Expense>,
    pub monthly_expenses: Vec<Expense>,
}

#[derive(Deserialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Request {
    pub sub_pieces: Vec<Piece>,
    pub params: Params,
    pub sale_type: String,
    pub custom_multiplier: f64,
    /// A price typed by hand, quoted as one more tier.
    pub own_price: Option<f64>,
    /// Decimals of the currency (2 for euro, 0 for yen).
    pub decimals: u32,
}

/// Where each unit of the price goes, in print order (bottom to top).
#[derive(Serialize, Default, Clone, Debug)]
pub struct Bands {
    pub material: f64,
    pub machine: f64,
    pub labour: f64,
    pub risk: f64,
    pub overhead: f64,
    pub delivery: f64,
    pub profit: f64,
    pub tax: f64,
}

impl Bands {
    pub fn sum(&self) -> f64 {
        self.material + self.machine + self.labour + self.risk + self.overhead
            + self.delivery + self.profit + self.tax
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PieceCost {
    pub id: String,
    pub quantity: f64,
    pub material: f64,
    pub depreciation: f64,
    pub electricity: f64,
    pub supervision: f64,
    pub post_process: f64,
    pub extras: f64,
    pub risk: f64,
    pub overhead: f64,
    /// Everything that repeats with each copy.
    pub unit_cost: f64,
    /// Paid once, however many copies are printed.
    pub design: f64,
    pub total_cost: f64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Tier {
    pub tier: &'static str,
    pub markup: f64,
    pub price: f64,
    pub net: f64,
    pub tax: f64,
    pub shipping: f64,
    pub commission: f64,
    pub profit: f64,
    pub bands: Bands,
    /// Net price of each line; with `shipping` they add up to `net`.
    pub line_nets: Vec<f64>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Quote {
    pub pieces: Vec<PieceCost>,
    pub tiers: Vec<Tier>,
    /// Price at which the job makes exactly nothing.
    pub break_even: f64,
    pub weight: f64,
    pub hours: f64,
}

/// Finite and non-negative, whatever came in.
fn nn(v: f64) -> f64 {
    if v.is_finite() { v.clamp(0.0, 1e9) } else { 0.0 }
}
fn or(v: f64, fallback: f64) -> f64 {
    let v = nn(v);
    if v > 0.0 { v } else { fallback }
}
fn sum(list: &[Expense]) -> f64 {
    list.iter().map(|e| nn(e.price)).sum()
}

fn multiplier(sale_type: &str, custom: f64) -> f64 {
    match sale_type {
        "wholesale" => 0.6,
        "rush" => 1.8,
        "custom" => nn(custom),
        _ => 1.0,
    }
}

fn round_to(v: f64, decimals: u32) -> f64 {
    let f = 10f64.powi(decimals.min(4) as i32);
    (v * f).round() / f
}

/// Always rounds up: a "pretty" price must never cost the maker money.
fn pretty(price: f64, mode: &str) -> f64 {
    const EPS: f64 = 1e-9;
    if price <= 0.0 {
        return 0.0;
    }
    match mode {
        "0.99" => (price - 0.99 - EPS).ceil().max(0.0) + 0.99,
        "0.50" => (price * 2.0 - EPS).ceil() / 2.0,
        "1.00" => (price - EPS).ceil(),
        _ => price,
    }
}

fn piece_cost(p: &Piece, params: &Params) -> PieceCost {
    let hours = nn(p.print_time_hours) + nn(p.print_time_minutes) / 60.0;
    let hours_per_month = or(params.daily_usage_hours, 8.0) * DAYS_PER_MONTH;
    let monthly_machine = (nn(params.printer_cost) + nn(params.additional_initial_cost))
        / or(params.amortization_months, 30.0)
        + nn(params.monthly_maintenance_cost);

    let material = nn(p.print_weight) * (1.0 + nn(p.waste_percentage) / 100.0) / 1000.0
        * nn(p.filament_cost_per_kg);
    let depreciation = monthly_machine / hours_per_month * hours;
    let electricity =
        nn(params.power_consumption_watts) / 1000.0 * hours * nn(params.electricity_cost_per_kwh);
    let supervision = nn(params.supervision_cost_per_hour) * hours * SUPERVISION_SHARE;
    let post_process: f64 = p
        .post_processes
        .iter()
        .map(|s| nn(s.rate_per_hour) * nn(s.time_minutes) / 60.0)
        .sum();
    let extras = sum(&p.extra_expenses);
    let risk = (material + depreciation + electricity + supervision + post_process)
        * nn(params.failure_rate).min(100.0) / 100.0
        * or(params.buffer_factor, 1.0);
    let overhead = sum(&params.monthly_expenses) / hours_per_month * hours;
    let unit_cost =
        material + depreciation + electricity + supervision + post_process + extras + risk + overhead;
    let quantity = nn(p.quantity).floor().max(1.0);
    let design = nn(p.design_time_minutes) / 60.0 * nn(p.design_hourly_rate);

    PieceCost {
        id: p.id.clone(),
        quantity,
        material,
        depreciation,
        electricity,
        supervision,
        post_process,
        extras,
        risk,
        overhead,
        unit_cost,
        design,
        total_cost: unit_cost * quantity + design,
    }
}

/// Splits `total` in proportion to `weights`, rounded, with no cent lost.
fn allocate(total: f64, weights: &[f64], decimals: u32) -> Vec<f64> {
    let sum: f64 = weights.iter().sum();
    let mut done_weight = 0.0;
    let mut done = 0.0;
    weights
        .iter()
        .enumerate()
        .map(|(i, w)| {
            done_weight += w;
            let share = if sum > 0.0 {
                done_weight / sum
            } else {
                (i + 1) as f64 / weights.len() as f64
            };
            let upto = round_to(total * share, decimals);
            let part = round_to(upto - done, decimals);
            done = upto;
            part
        })
        .collect()
}

pub fn quote(req: &Request) -> Quote {
    let p = &req.params;
    let d = req.decimals;
    let pieces: Vec<PieceCost> = req.sub_pieces.iter().map(|sp| piece_cost(sp, p)).collect();
    let total = |f: fn(&PieceCost) -> f64| -> f64 { pieces.iter().map(|c| f(c) * c.quantity).sum() };

    let goods: f64 = pieces.iter().map(|c| c.total_cost).sum();
    let shipping = nn(p.shipping_cost_per_project);
    let packaging = nn(p.packaging_cost_per_project);
    let project_extras = sum(&p.extra_expenses);
    let at_cost = shipping + packaging + project_extras;

    let tax = nn(p.tax_rate).min(100.0) / 100.0;
    let fee = nn(p.commission_percentage).min(100.0) / 100.0;
    let fixed = nn(p.commission_fixed);
    // The platform takes its cut of the final price, tax included, so the net
    // price has to be grossed up; adding the percentage on top falls short.
    let keep = (1.0 - fee * (1.0 + tax)).max(MIN_KEEP);
    let empty = pieces.is_empty();
    let price_for = |profit: f64| {
        if empty { 0.0 } else { (goods + at_cost + profit + fixed) / keep * (1.0 + tax) }
    };

    let mult = multiplier(&req.sale_type, req.custom_multiplier);
    let settle = |tier: &'static str, markup: f64, price: f64| {
            let price = round_to(price, d);
            let tax_amount = round_to(price - price / (1.0 + tax), d);
            let net = round_to(price - tax_amount, d);
            let commission = if empty { 0.0 } else { price * fee + fixed };
            let costs = if empty { 0.0 } else { goods + at_cost };
            let profit = net - costs - commission;
            let shipping_net = round_to(shipping.min(net), d);
            let weights: Vec<f64> = pieces.iter().map(|c| c.total_cost).collect();
            Tier {
                tier,
                markup,
                price,
                net,
                tax: tax_amount,
                shipping: if empty { 0.0 } else { shipping_net },
                commission,
                profit,
                bands: Bands {
                    material: total(|c| c.material),
                    machine: total(|c| c.depreciation + c.electricity),
                    labour: total(|c| c.supervision + c.post_process)
                        + pieces.iter().map(|c| c.design).sum::<f64>(),
                    risk: total(|c| c.risk),
                    overhead: total(|c| c.overhead + c.extras)
                        + if empty { 0.0 } else { project_extras },
                    delivery: if empty { 0.0 } else { shipping + packaging } + commission,
                    profit,
                    tax: tax_amount,
                },
                line_nets: allocate(net - shipping_net, &weights, d),
            }
    };
    let mut tiers: Vec<Tier> = TIERS
        .iter()
        .map(|&(tier, base)| {
            let markup = base * mult;
            let wanted = if empty { 0.0 } else {
                price_for(goods * markup).max(nn(p.minimum_order_price))
            };
            settle(tier, markup, pretty(wanted, &p.price_rounding))
        })
        .collect();
    if let Some(own) = req.own_price {
        // Taken as typed: no rounding rule and no minimum order.
        let mut t = settle("own", 0.0, if empty { 0.0 } else { nn(own) });
        t.markup = if goods > 0.0 { t.profit / goods } else { 0.0 };
        tiers.push(t);
    }

    let weight = req.sub_pieces.iter().zip(&pieces).map(|(s, c)| nn(s.print_weight) * c.quantity).sum();
    let hours = req
        .sub_pieces
        .iter()
        .zip(&pieces)
        .map(|(s, c)| (nn(s.print_time_hours) + nn(s.print_time_minutes) / 60.0) * c.quantity)
        .sum();
    Quote { pieces, tiers, break_even: price_for(0.0), weight, hours }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn piece() -> Piece {
        Piece {
            filament_cost_per_kg: 20.0, print_weight: 50.0, waste_percentage: 8.0,
            print_time_hours: 3.0, print_time_minutes: 30.0, quantity: 1.0,
            ..Default::default()
        }
    }
    fn req() -> Request {
        Request {
            sub_pieces: vec![piece()],
            params: Params {
                printer_cost: 300.0, power_consumption_watts: 200.0, electricity_cost_per_kwh: 0.15,
                failure_rate: 5.0, supervision_cost_per_hour: 5.0, tax_rate: 21.0,
                packaging_cost_per_project: 0.5, daily_usage_hours: 8.0, amortization_months: 30.0,
                buffer_factor: 1.0, price_rounding: "none".into(), ..Default::default()
            },
            sale_type: "retail".into(),
            custom_multiplier: 1.4,
            own_price: None,
            decimals: 2,
        }
    }
    fn close(a: f64, b: f64) { assert!((a - b).abs() < 1e-6, "{a} != {b}"); }

    #[test]
    fn default_project_by_hand() {
        let q = quote(&req());
        let c = &q.pieces[0];
        close(c.material, 1.08);
        close(c.depreciation, 300.0 / 30.0 / 240.0 * 3.5);
        close(c.electricity, 0.105);
        close(c.supervision, 0.875);
        let core = 1.08 + 0.1458333333 + 0.105 + 0.875;
        close(c.unit_cost, core * 1.05);
        // (cost × 1.6 + 0.50 packaging) × 1.21, to the cent
        close(q.tiers[1].price, 5.09);
    }
    #[test]
    fn piece_extras_are_charged_once() {
        let mut r = req();
        let before = quote(&r).break_even;
        r.sub_pieces[0].extra_expenses = vec![Expense { price: 10.0 }];
        close(quote(&r).break_even - before, 12.1);
    }
    #[test]
    fn design_is_paid_once_per_batch() {
        let mut r = req();
        r.sub_pieces[0].design_time_minutes = 60.0;
        r.sub_pieces[0].design_hourly_rate = 25.0;
        r.sub_pieces[0].quantity = 10.0;
        let c = &quote(&r).pieces[0];
        close(c.total_cost, c.unit_cost * 10.0 + 25.0);
    }
    #[test]
    fn platform_fee_does_not_eat_the_profit() {
        let mut r = req();
        let without = quote(&r).tiers[1].profit;
        r.params.commission_percentage = 15.0;
        r.params.commission_fixed = 0.3;
        assert!((quote(&r).tiers[1].profit - without).abs() < 0.02);
    }
    #[test]
    fn own_price_is_taken_as_typed() {
        let mut r = req();
        r.params.price_rounding = "0.99".into();
        r.own_price = Some(2.0);
        let q = quote(&r);
        let t = &q.tiers[4];
        close(t.price, 2.0);
        assert!(t.profit < 0.0);
        r.own_price = Some(q.break_even);
        assert!(quote(&r).tiers[4].profit.abs() < 0.01);
    }
    #[test]
    fn pretty_prices_never_go_down() {
        close(pretty(10.995, "0.99"), 11.99);
        close(pretty(10.99, "0.99"), 10.99);
        close(pretty(0.2, "0.99"), 0.99);
        close(pretty(10.2, "0.50"), 10.5);
        close(pretty(10.0, "1.00"), 10.0);
    }
    #[test]
    fn empty_project_is_free() {
        let mut r = req();
        r.sub_pieces.clear();
        r.params.minimum_order_price = 10.0;
        let q = quote(&r);
        close(q.tiers[1].price, 0.0);
        close(q.tiers[1].bands.sum(), 0.0);
    }
    #[test]
    fn reads_saved_project_json() {
        let r: Request = serde_json::from_str(
            r#"{"subPieces":[{"id":"a","printWeight":50,"quantity":1,"name":"x"}],
                "params":{"electricityCostPerKWh":0.15,"monthlyExpenses":[{"id":"m","amount":30}]}}"#,
        ).unwrap();
        close(r.params.electricity_cost_per_kwh, 0.15);
        close(r.params.monthly_expenses[0].price, 30.0);
    }

    fn money() -> impl Strategy<Value = f64> { 0.0..500.0f64 }
    prop_compose! {
        fn any_piece()(w in 0.0..5000.0f64, kg in money(), h in 0.0..200.0f64, q in 1u32..50,
                       post in money(), design in money(), extra in money()) -> Piece {
            Piece { print_weight: w, filament_cost_per_kg: kg, print_time_hours: h, quantity: q as f64,
                waste_percentage: 5.0,
                post_processes: vec![PostProcess { time_minutes: 30.0, rate_per_hour: post }],
                design_time_minutes: 60.0, design_hourly_rate: design,
                extra_expenses: vec![Expense { price: extra }], ..Default::default() }
        }
    }
    prop_compose! {
        fn any_req()(pieces in prop::collection::vec(any_piece(), 0..5), printer in 0.0..5000.0f64,
                     fail in 0.0..100.0f64, tax in 0.0..30.0f64, fee in 0.0..30.0f64, fixed in 0.0..5.0f64,
                     ship in 0.0..40.0f64, own in prop::option::of(0.0..900.0f64), min in 0.0..50.0f64, decimals in prop::sample::select(vec![0u32, 2]),
                     rounding in prop::sample::select(vec!["none", "0.99", "0.50", "1.00"])) -> Request {
            // Fractional pretty prices make no sense without decimals; the UI hides them.
            let rounding = if decimals == 0 { "none" } else { rounding };
            Request { sub_pieces: pieces, decimals, own_price: own, params: Params { printer_cost: printer, failure_rate: fail,
                tax_rate: tax, commission_percentage: fee, commission_fixed: fixed,
                shipping_cost_per_project: ship, minimum_order_price: min,
                price_rounding: rounding.into(), ..Default::default() }, ..Default::default() }
        }
    }
    proptest! {
        #[test]
        fn bands_and_lines_add_up(r in any_req()) {
            for t in quote(&r).tiers {
                prop_assert!((t.bands.sum() - t.price).abs() < 1e-6);
                prop_assert!((t.net + t.tax - t.price).abs() < 1e-6);
                if !r.sub_pieces.is_empty() {
                    let lines: f64 = t.line_nets.iter().sum();
                    prop_assert!((lines + t.shipping - t.net).abs() < 1e-6);
                }
            }
        }
        #[test]
        fn never_sells_below_break_even(r in any_req()) {
            let q = quote(&r);
            let step = if r.decimals == 0 { 0.51 } else { 0.0051 };
            for t in q.tiers.iter().take(4) {
                prop_assert!(t.price >= q.break_even - step);
                prop_assert!(t.profit >= -2.0 * step, "profit {}", t.profit);
            }
            prop_assert!(q.tiers[..4].windows(2).all(|w| w[1].price >= w[0].price));
        }
    }
}
