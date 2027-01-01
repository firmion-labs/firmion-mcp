import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";
import { STOCKS } from "firmion-prices";
import { desk, serve } from "../src/index.ts";

const T = 1_790_000_000 - (1_790_000_000 % 3600), names = Object.keys(STOCKS);
const market = () => ({ times: Array.from({ length: 900 }, (_, i) => T + i * 3600), close: Object.fromEntries(names.map((s, k) => [s, Array.from({ length: 900 }, (_, i) => 100 + k + Math.sin(i / (9 + k)) * 4)])) });
type Reply = { id: number | null; result?: { content?: { text: string }[]; isError?: boolean; protocolVersion?: string; tools?: { name: string; annotations: { readOnlyHint: boolean } }[] }; error?: { code: number } };
async function talk(lines: (object | string)[], call = desk(async () => market())) {
	const input = new PassThrough(), output = new PassThrough(); let text = ""; output.on("data", (d) => (text += d)); const done = serve(input, output, "0.0.0", call);
	input.end(lines.map((l) => (typeof l === "string" ? l : JSON.stringify({ jsonrpc: "2.0", ...l }))).join("\n")); await done; return text.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Reply);
}
const ask = async (name: string, a?: unknown, call?: ReturnType<typeof desk>) => { const r = (await talk([{ id: 1, method: "tools/call", params: { name, arguments: a } }], call))[0].result!; return { text: r.content![0].text, bad: r.isError === true }; };

test("the server says hello, lists read-only tools and ignores notifications", async () => {
	const r = await talk([{ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, { method: "notifications/initialized" }, { id: 2, method: "tools/list" }, { id: 3, method: "ping" }]);
	assert.equal(r.length, 3); assert.equal(r[0].result!.protocolVersion, "2025-06-18"); assert.deepEqual(r[1].result!.tools!.map((t) => t.name), ["charter_test", "stock_prices", "check_order"]); assert.ok(r[1].result!.tools!.every((t) => t.annotations.readOnlyHint));
});
test("damaged messages get an error and do not stop the server", async () => {
	const r = await talk(["{", "null", "[]", { id: 4, method: "none" }, { id: 5, method: "tools/call", params: { name: "buy" } }, { id: 6, method: "ping" }]);
	assert.deepEqual(r.map((x) => x.error?.code), [-32700, -32600, -32600, -32601, -32602, undefined]);
});
test("each tool gives an answer", async () => {
	assert.match((await ask("charter_test", { stocks: ["NVDAx"], days: 20 })).text, /^NVDAx · position 25%[\s\S]*Your firm +\$/); assert.match((await ask("charter_test")).text, /Newest decisions/);
	assert.equal((await ask("stock_prices", { stocks: ["SPYx"] })).text.split("\n").length, 2); assert.equal((await ask("stock_prices")).text.split("\n").length, 13);
	const base = { charter: { stocks: ["SPYx"], maxPosition: 25, dayLoss: 3 }, state: { firm: 10_000, dayStart: 10_000, held: {} } };
	assert.match((await ask("check_order", { ...base, orders: [{ side: "buy", sym: "SPYx", usd: 9000 }] })).text, /^1\. cut: buy \$2500\.00 of SPYx/);
});
test("wrong arguments are errors", async () => {
	for (const [n, a] of [["charter_test", { maxPosition: 90 }], ["charter_test", { maxPosition: "20" }], ["charter_test", { days: 0 }], ["charter_test", { max: 20 }], ["charter_test", { stocks: [] }], ["stock_prices", { stocks: ["ABC"] }], ["stock_prices", []], ["check_order", {}], ["check_order", { charter: {}, state: {}, orders: [] }]] as const) assert.equal((await ask(n, a)).bad, true, JSON.stringify([n, a]));
});
test("prices stay in memory, a failure does not, and its text stays private", async () => {
	let n = 0; const call = desk(async () => { if (++n === 1) throw new Error("secret address"); return market(); });
	const first = await ask("stock_prices", {}, call); assert.ok(first.bad && !first.text.includes("secret")); assert.equal((await ask("stock_prices", {}, call)).bad, false); await ask("charter_test", {}, call); assert.equal(n, 2);
});
