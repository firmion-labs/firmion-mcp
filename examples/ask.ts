// Asks the server for prices without an MCP client. Run it with: node examples/ask.ts
import { desk } from "firmion-mcp";

const call = desk();
console.log(await call("stock_prices", {}));
console.log(await call("charter_test", { stocks: ["NVDAx", "SPYx"], maxPosition: 20, days: 30 }));
