import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { last, limits, report, run, standard, type Charter, type Prices } from "firmion-desk";
import { STOCKS, prices } from "firmion-prices";
import { checkAll, type Charter as Limits, type Order, type State } from "firmion-risk";

type Args = Record<string, unknown>;
type Ask = { id?: string | number | null; method?: string; params?: { name?: string; arguments?: Args; protocolVersion?: string } };
const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"], names = Object.keys(STOCKS), days = [1, 90] as const;
const num = (description: string, [minimum, maximum]: readonly [number, number]) => ({ type: "number", description, minimum, maximum }), list = (description: string) => ({ type: "array", items: { type: "string", enum: names }, minItems: 1, description });
const tool = (name: string, title: string, description: string, properties: Args, required: string[], openWorldHint: boolean) => ({ name, title, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint } });
const position = num("Largest position in one asset, percent of the firm", limits.maxPosition), loss = num("Largest loss in one day, percent of the firm", limits.dayLoss), any = { type: "array", items: { type: "string" }, minItems: 1 };

export const tools = [
	tool("charter_test", "Test a charter", "Replay past hourly prices of stocks, crypto and gold with fixed rules and the limits of the owner. No money moves. The result shows the past, and it is not a promise or advice.", { stocks: list("The assets that the desk can buy"), maxPosition: position, dayLoss: loss, fireLoss: num("Loss that fires an analyst, percent of its first budget", limits.fireLoss), days: num("The last days to use", days), cost: num("Cost of each order, percent", [0, 10]) }, [], true),
	tool("stock_prices", "Read prices", "Read the newest hourly price of stocks, crypto and gold, and the change in 24 hours and 7 days. It uses closed hours only.", { stocks: list("Leave it out to read all assets") }, [], true),
	tool("check_order", "Check orders", "Check orders against the limits of the owner before you send them. The answer for each order is pass, cut or refuse. Never send a refused order, and send a cut order with the new size only. This tool sends nothing.", {
		charter: { type: "object", description: "The limits of the owner", properties: { stocks: any, maxPosition: { type: "number" }, dayLoss: { type: "number" } }, required: ["stocks", "maxPosition", "dayLoss"] },
		state: { type: "object", description: "The firm now, in USD", properties: { firm: { type: "number" }, dayStart: { type: "number", description: "The value when the day started" }, held: { type: "object", additionalProperties: { type: "number" }, description: "The value of each position" }, stopped: { type: "boolean" } }, required: ["firm", "dayStart", "held"] },
		orders: { type: "array", items: { type: "object", properties: { side: { enum: ["buy", "sell"] }, sym: { type: "string" }, usd: { type: "number" } }, required: ["side", "sym", "usd"] } },
	}, ["charter", "state", "orders"], false),
];

/** Mistakes of the caller. The text of other errors stays private. */
class Wrong extends Error {}
const number = (a: Args, key: string, or: number, [low, high]: readonly [number, number]) => { const v = a[key] ?? or; if (typeof v !== "number" || !(v >= low && v <= high)) throw new Wrong(`Use ${low} to ${high} for ${key}.`); return v; };
const stocks = (v: unknown, or: string[]) => { if (v === undefined) return or; if (!Array.isArray(v) || !v.length || !v.every((s) => names.includes(s))) throw new Wrong(`Use these assets: ${names.join(", ")}.`); return [...new Set(v as string[])]; };

/** `read` gets the prices. The result stays in memory for 10 minutes. */
export function desk(read: () => Promise<Prices> = prices) {
	let kept: { at: number; p: Promise<Prices> } | undefined;
	const now = () => { if (!kept || Date.now() - kept.at > 600_000) { const k = (kept = { at: Date.now(), p: read() }); k.p.catch(() => { if (kept === k) kept = undefined; }); } return kept.p; };
	return async (name: string, a: Args): Promise<string> => {
		const allowed = Object.keys(tools.find((t) => t.name === name)!.inputSchema.properties); for (const k of Object.keys(a)) if (!allowed.includes(k)) throw new Wrong(`There is no field ${k}.`);
		if (name === "check_order") {
			try { return checkAll(a.charter as Limits, a.state as State, a.orders as Order[]).map((x, i) => `${i + 1}. ${x.answer}: ${x.side} $${x.usd.toFixed(2)} of ${x.sym}. ${x.why}`).join("\n") || "There are no orders."; } catch (e) { throw new Wrong(`The check did not run, so do not send the orders. ${(e as Error).message}`); }
		}
		if (name === "stock_prices") {
			const want = stocks(a.stocks, names), p = await now(), change = (v: number[], h: number) => { const x = (v[v.length - 1] / v[v.length - 1 - h] - 1) * 100; return `${x < 0 ? "" : "+"}${x.toFixed(1)}%`; };
			return [`Price at the end of the hour that started ${new Date(p.times[p.times.length - 1] * 1000).toISOString()}`, ...want.map((s) => `${s} (${STOCKS[s].name}): $${p.close[s][p.close[s].length - 1]}, 24 hours ${change(p.close[s], 24)}, 7 days ${change(p.close[s], 168)}`)].join("\n");
		}
		const c: Charter = { stocks: stocks(a.stocks, standard.stocks), maxPosition: number(a, "maxPosition", standard.maxPosition, limits.maxPosition), dayLoss: number(a, "dayLoss", standard.dayLoss, limits.dayLoss), fireLoss: number(a, "fireLoss", standard.fireLoss, limits.fireLoss) }, d = number(a, "days", 90, days), cost = number(a, "cost", .3, [0, 10]);
		return report(run(last(await now(), Math.round(d)), c, cost / 100), c);
	};
}

/** An MCP server on standard input and output: one JSON message on each line. It reads only, and it cannot send an order. */
export async function serve(input: Readable, output: Writable, version: string, call = desk()): Promise<void> {
	const send = (m: object) => void output.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`), busy = new Set<Promise<void>>();
	const run = async (name: string, a: unknown) => {
		const say = (text: string, isError = false) => ({ content: [{ type: "text", text }], ...(isError ? { isError } : {}) });
		if (typeof a !== "object" || a === null || Array.isArray(a)) return say("The arguments are not an object.", true);
		try { return say(await call(name, a as Args)); } catch (e) { return say(e instanceof Wrong ? e.message : "The price source did not answer, so there is no result.", true); }
	};
	const answer = async ({ id, method, params }: Ask) => {
		if (method === "initialize") send({ id, result: { protocolVersion: versions.find((v) => v === params?.protocolVersion) ?? versions[0], capabilities: { tools: {} }, serverInfo: { name: "firmion-mcp", version }, instructions: "Call check_order before you send an order of a trading agent. Call charter_test to see how limits changed a past result. No tool sends an order or moves money. They are not advice." } });
		else if (method === "ping") send({ id, result: {} });
		else if (method === "tools/list") send({ id, result: { tools } });
		else if (method === "tools/call") { const name = params?.name; if (tools.some((t) => t.name === name)) send({ id, result: await run(name!, params!.arguments ?? {}) }); else send({ id, error: { code: -32602, message: "No such tool." } }); }
		else send({ id, error: { code: -32601, message: "No such method." } });
	};
	for await (const line of createInterface({ input })) {
		if (!line.trim()) continue;
		let m: Ask; try { m = JSON.parse(line) as Ask; } catch { send({ id: null, error: { code: -32700, message: "Not JSON." } }); continue; }
		if (typeof m !== "object" || m === null || typeof m.method !== "string") { send({ id: null, error: { code: -32600, message: "Not a request." } }); continue; }
		if (m.id === undefined) continue; // A notification gets no answer.
		const p = answer(m).finally(() => busy.delete(p)); busy.add(p);
	}
	await Promise.all(busy);
}
