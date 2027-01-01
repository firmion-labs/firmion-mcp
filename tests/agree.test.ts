// firmion-desk and firmion-risk have the same limits in two places. These tests compare each decision.
import assert from "node:assert/strict";
import test from "node:test";
import { START, WARM, run, type Analyst, type Charter, type Prices } from "firmion-desk";
import { checkOrder, dayStop } from "firmion-risk";

const all = ["NVDAx", "TSLAx", "SPYx", "QQQx"]; let seed = 11; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const make = (hours: number, move: number): Prices => ({ times: Array.from({ length: hours }, (_, i) => 1_790_000_000 + i * 3600), close: Object.fromEntries(all.map((s) => { let x = 100; return [s, Array.from({ length: hours }, () => (x *= 1 + (random() - .5) * 2 * move))]; })) });

test("orders: the same pass, cut and refuse", () => {
	const seen = { buy: 0, cut: 0, refuse: 0 };
	for (let k = 0; k < 400; k++) {
		// Flat prices, no cost and less than one week, so each analyst always wants its full first budget.
		const team: Analyst[] = Array.from({ length: 2 + Math.floor(random() * 6) }, (_, i) => ({ name: `A${i}`, pitch: () => (random() < .2 ? null : { sym: all[Math.floor(random() * 4)], why: "a test" }) }));
		const charter: Charter = { stocks: all.slice(0, 1 + Math.floor(random() * 4)), maxPosition: 5 + Math.floor(random() * 46), dayLoss: 3, fireLoss: 8 }, held: Record<string, number> = {}, want = START / team.length;
		const log = run<string>(make(WARM + 1 + 24 * 6, 0), charter, 0, team).log;
		for (const e of log) {
			if (e.kind === "sell") { held[e.sym!] = Math.max(0, held[e.sym!] - e.usd!); continue; }
			if (e.kind === "buy" && log.some((x) => x.kind === "cut" && x.t === e.t && x.analyst === e.analyst)) { held[e.sym!] = (held[e.sym!] ?? 0) + e.usd!; continue; }
			assert.ok(e.kind === "buy" || e.kind === "cut" || e.kind === "refuse"); seen[e.kind]++;
			const r = checkOrder(charter, { firm: START, dayStart: START, held }, { side: "buy", sym: e.sym!, usd: want });
			if (e.kind === "refuse") assert.equal(r.answer, "refuse"); else assert.ok(r.answer !== "refuse" && Math.abs(r.usd - e.usd!) < 1e-6, `${r.answer} ${r.usd} ${e.text}`);
			if (e.kind === "cut") assert.equal(r.answer, "cut"); if (e.kind === "buy") held[e.sym!] = (held[e.sym!] ?? 0) + e.usd!;
		}
	}
	assert.ok(Object.values(seen).every((n) => n > 200), JSON.stringify(seen));
});
test("the daily limit: the same hour", () => {
	let stops = 0;
	for (let k = 0; k < 60; k++) {
		const charter: Charter = { stocks: all, maxPosition: 50, dayLoss: 1 + k % 5, fireLoss: 25 }, r = run(make(700, .02), charter), found: number[] = []; let start = START, stopped = false;
		r.firm.slice(0, -1).forEach((firm, i) => { if (i % 24 === 0) { start = firm; stopped = false; } if (!stopped && dayStop(charter, { firm, dayStart: start, held: {} })) { stopped = true; found.push(r.times[i]); } });
		assert.deepEqual(found, r.log.filter((e) => e.kind === "stop").map((e) => e.t)); stops += found.length;
	}
	assert.ok(stops > 100);
});
