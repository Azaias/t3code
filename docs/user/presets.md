# Presets

A preset is a named bundle you pick when starting a thread: account and model (with options such as effort), permission mode, extra instructions, and for Claude an output style. Picking one sets all of them at once.

## Create a preset

Open **Settings → Providers → Presets → Add preset**. Presets are stored per environment.

- **Instructions** are either added after the provider's own system prompt (**Append**) or used in its place (**Replace**). Write them in the preset or point at a file; a relative path starts at the thread's folder and `~` is your home folder.
- **Permissions** can be left as **Keep the thread's** so the preset does not change them.
- **Output style** (Claude only) takes a built-in style such as `Explanatory` or `Learning`, or the name of one in `~/.claude/output-styles`.
- **Tools** turn MCP servers and skills on or off for threads started on the preset. **Follow settings** leaves one as your settings have it.

Options the preset's provider cannot use are disabled, with the reason beside them:

| Provider    | Append                           | Replace | Output style |
| ----------- | -------------------------------- | ------- | ------------ |
| Claude      | Yes                              | Yes     | Yes          |
| Pi          | Yes                              | Yes     | No           |
| Antigravity | Yes, on runtimes that support it | No      | No           |
| Others      | No                               | No      | No           |

Replace keeps T3 Code's own tool instructions after your text, so agents can still use the browser, delegation and pull request tools. Antigravity cannot replace its prompt, so a Replace preset is appended there instead.

## Use a preset

Pick a preset from the **Preset** menu beside the model picker in the composer, or run **Switch preset** from the command palette. The menu appears once an environment has a preset.

Set the preset new threads start on in **Settings → Threads → Preset**, or per project in its settings. Threads started from the mobile app or by agents use it too.

## Good to know

- Instructions are read when a session starts. Editing a preset, or switching to another one mid-thread, changes the model and permission mode right away; the new instructions and output style apply the next time the session starts.
- If an instructions file is missing, the thread does not start and the error names the path.
- Picking a model directly keeps the thread's preset and its instructions. Choose **No preset** to drop them.
- A preset whose account is different from the thread's switches it with your next message, as picking that model would.
- Tool switches are copied into a thread when it starts on the preset. Switching the thread to another preset later keeps them.
- To see what a preset's instructions and tools cost in context, open the thread's [Context tab](./context.md).
