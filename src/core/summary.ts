// The only thing Claude can see: totals, no single payments, account numbers, names of people or files.
import type { Money } from './compute.ts';
import { addMonths, monthOf } from './dates.ts';
const r = Math.round;
export function summary(m: Money) {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthOf(m.now), i - 11)).filter(x => m.firstTx && x >= monthOf(m.firstTx));
  const f = m.forecast(m.spendPlan);
  return {
    about: 'Aranea money summary. Read-only. All amounts are in Czech crowns (CZK) unless a currency is named. Own transfers and money sent to investments or pension savings are not counted as spending. Pension savings are run by the bank and are not part of the investments.',
    made: m.now, bankDataUpTo: m.todo.dataTo || null,
    netWorth: { now: r(m.net), history: m.series('y1').map(p => ({ date: p.date, amount: r(p.net), ...(p.guess ? { estimated: true } : {}) })) },
    places: m.sources.map(s => ({ name: s.name, kind: s.group === 'thing' ? 'owned things' : s.group === 'bank' ? 'bank' : s.group === 'pension' ? 'pension savings' : 'investment', amount: r(s.now) })),
    investments: { now: r(m.investNow), gain: m.gainKnown ? r(m.gain) : null, holdings: m.holds.map(h => ({ name: h.name, where: h.where, risk: h.risk ?? null, currency: h.cur, value: r(h.value * 100) / 100, crowns: r(h.czk), gainCrowns: h.gain === undefined ? null : r(h.gain) })),
      brokers: m.brokers.map(b => m.portfolio(b.id)).filter(p => !!p).map(p => ({ name: p.name, pies: p.pies.map(x => ({ name: x.name, crowns: r(x.czk), gainCrowns: r(x.gain), parts: x.items.map(i => ({ name: i.name, percent: r(i.share * 100) })) })), sinceStart: p.all ? { from: p.all.since, sentThere: r(p.all.put), takenOut: r(p.all.taken), dividendsAndInterest: r(p.all.dividends + p.all.interest), madeInTotal: r(p.all.gain) } : null })) },
    months: months.map(x => { const q = m.month(x); return { month: x, spent: r(q.spent), income: r(q.income), byCategory: Object.fromEntries(q.cats.map(c => [c.name, r(c.amt)])) }; }),
    subscriptions: { perMonth: r(m.subMonth), perYear: r(m.subYear), count: m.subs.length },
    forecast: { plannedSpendingPerMonth: m.spendPlan, cushion: m.cushion, bankNow: r(m.bankNow), monthEnds: f.next.map(n => ({ month: n.ym, bank: r(n.v), expectedIncome: r(n.inc) })) },
    goals: m.goals.map(g => ({ name: g.v.name, target: g.v.target, saved: g.v.saved, currency: g.v.cur, by: g.v.by ?? null })),
    rates: { date: m.rateDate ?? null, EUR: m.ratesNow.EUR, USD: m.ratesNow.USD },
  };
}
