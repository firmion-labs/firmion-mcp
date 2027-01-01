<img src="logo.svg" alt="" width="96">

# firmion-mcp

An MCP server that lets an AI agent test a charter, read prices of stocks, crypto and gold, and check orders. Each tool is read only.

## Add it to your agent

You need Node.js 22.18 or newer. Put this in the MCP config of your client:

```json
{
  "mcpServers": {
    "firmion": { "command": "npx", "args": ["-y", "github:firmion-labs/firmion-mcp#v0.1.0"] }
  }
}
```

For Claude Code:

```sh
claude mcp add firmion -- npx -y github:firmion-labs/firmion-mcp#v0.1.0
```

## The tools

| Tool | What it does |
|---|---|
| `charter_test` | Replays past hourly prices with your limits and paper money |
| `stock_prices` | Reads the newest price, and the change in 24 hours and 7 days |
| `check_order` | Gives each order the answer pass, cut or refuse |

Ask your agent, for example: "Test a charter with NVDAx and SPYx and a largest position of 20%, for 30 days." The tool gave this answer on 2027-01-01:

```
NVDAx, SPYx · position 20% · day 3% · fire 8%
2026-12-02 00:00 to 2027-01-01 00:00 UTC, paper money

Your firm      $9,888 from $10,000, deepest fall 3.6%
Buy and hold   $9,169, deepest fall 15.8%
Orders         14, cost $83, refused 25
Trend          lost $100
Dip            made $10, holds $1,958 of NVDAx
Calm           lost $22, holds $2,044 of SPYx
```

The newest decisions come after these lines.

## What it sends and keeps

- It asks Jupiter and Gate for the prices of 12 assets. Your charter and your orders stay on your computer.
- It keeps the prices in memory for 10 minutes. It writes no file.
- It needs no key, no wallet and no account.

`check_order` tells an agent the limits. To enforce them, put [firmion-risk](https://github.com/firmion-labs/firmion-risk) in the code that sends the orders.

The results show the past. This server gives data, not advice.

## Related packages

| Package | Job |
|---|---|
| [firmion-desk](https://github.com/firmion-labs/firmion-desk) | Test the rules of a desk on past prices |
| [firmion-prices](https://github.com/firmion-labs/firmion-prices) | Read clean hourly prices of stocks, crypto and gold |
| [firmion-risk](https://github.com/firmion-labs/firmion-risk) | Check orders against fixed limits |
| [firmion-mcp](https://github.com/firmion-labs/firmion-mcp) | Use all three from an AI agent |

xStocks, Jupiter, Gate and X Layer are independent projects.

## License

Apache-2.0
