# Presets

A preset is a named bundle you pick when starting a thread: account and model (with options such as effort), permission mode, extra instructions, and for Claude an output style. Picking one sets all of them at once.

## Create a preset

Open **Settings → Presets → Add preset**. Presets are stored per environment.

- **Instructions** are either added after the provider's own system prompt (**Append**) or used in its place (**Replace**). Write them inline or point at a file; a relative path resolves against the thread's folder and `~` is your home folder.
- **Output style** (Claude only) takes a built-in style such as `Explanatory` or `Learning`, or the name of one in `~/.claude/output-styles`.

Fields the preset's provider cannot use are disabled, with the reason beside them:

| Provider    | Append                           | Replace | Output style |
| ----------- | -------------------------------- | ------- | ------------ |
| Claude      | Yes                              | Yes     | Yes          |
| Pi          | Yes                              | Yes     | No           |
| Antigravity | Yes, on runtimes that support it | No      | No           |
| Others      | No                               | No      | No           |

Replace keeps T3 Code's own tool instructions after your text, so agents can still use the browser, delegation and pull request tools. Antigravity cannot replace its prompt, so a Replace preset is appended there instead.

## Use a preset

Pick a preset at the top of the model picker in the composer, or run **Switch preset** from the command palette. Set a default for new threads in **Settings → Presets**, or per project in its settings.

## Good to know

- Instructions are read when a session starts. Editing a preset, or switching to another one mid-thread, changes the model and permission mode right away; the new instructions and output style apply the next time the session restarts.
- If an instructions file is missing, the thread does not start and the error names the path.
- Picking a model directly in the picker clears the thread's preset.
