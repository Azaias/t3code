# Context

The **Context** tab shows what fills a thread's context window, not only how full it is. Open it from the right panel's **+** menu, or click the context bar in thread details.

## What it shows

- **The breakdown.** Instructions, tools, skills and memory, attachments, and the conversation, as a bar and a table. Free space is the rest of the window.
- **Context by turn.** One bar per recent turn with how full the context was, a dashed line where the thread compacts automatically, and a dot under turns that compacted. Hover a bar for that turn's input, cache reads, output and reasoning.
- **Cache hit rate.** How much input recent turns read from the prompt cache.

Each row says where its number comes from:

| Label     | Meaning                                                                          |
| --------- | -------------------------------------------------------------------------------- |
| Reported  | The provider counted it.                                                         |
| Estimated | T3 Code measured text it sent, at about four characters per token.               |
| Remainder | The reported total less every other row, so the rows always add up to the total. |

## Which providers report a breakdown

Claude reports its own categories while the thread's session is running. T3 Code then splits its own instructions and your preset's out of the system prompt.

Other providers, and a Claude thread whose session has stopped, report only a total. The tab estimates T3 Code's instructions, your preset's, and attachments, and shows the rest as the conversation.

## Good to know

- Files you attach reach the agent as paths. They cost context only when the agent reads them, and that shows in the conversation. Images and context chips count as attachments.
- Some tool definitions load only when the agent searches for them. The tab lists those apart, since they aren't in context yet.
- The tab asks the server only while it is open, and again when a turn finishes. Use the refresh button to measure now.
- To shrink the tools row, turn MCP servers and skills off in a [preset](./presets.md) and start a new thread on it.
