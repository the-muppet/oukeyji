# Oukeyji

**Contextual keyboard shortcut suggestions for VS Code** - like a ouija board for your keyboard.

Oukeyji (attempts to) intelligently suggests relevant keyboard shortcuts based on your current editing context, then uses spaced repetition to help you actually remember them.

---

## Features

### Context-Aware Suggestions

Oukeyji analyzes your editor state and suggests shortcuts that are relevant *right now*:

- **Symbol context**: On a function call? See `F12` (Go to Definition). At a definition? See `Shift+F12` (Find References).
- **Selection context**: Word selected? See `Ctrl+D` (Add Next Occurrence). Text selected? See `Ctrl+H` (Find and Replace).
- **Diagnostic context**: On an error? See `Ctrl+.` (Quick Fix) and `F8` (Next Problem).
- **Diff context**: In a diff editor? See `Alt+F5` (Next Change).
- **Paste context**: Just pasted code? See `Shift+Alt+F` (Format Document).

### Spaced Repetition Learning

Built on the proven SM-2 algorithm (used by Anki and SuperMemo):

- Shortcuts you use frequently graduate out of suggestions
- Shortcuts you struggle with appear more often
- Quality is inferred automatically from *how* you execute commands:
  - Used the keybinding without hints? Perfect recall.
  - Used the keybinding with hints visible? Good, but some hesitation.
  - Used the command palette? Time to practice this one.

### Flexible Display System

Six display tiers from subtle to intensive:

| Tier | What You See |
| ------ | -------------- |
| **Off** | Nothing - disable completely |
| **Minimal** | Status bar only |
| **Subtle** | Status bar + fading tooltip (default) |
| **Standard** | Subtle + missed opportunity hints |
| **Learning** | All hints + CodeLens above current line |
| **Intensive** | Maximum feedback for dedicated practice |

### Keybinding Conflict Detection

Oukeyji scans your default, user, and extension keybindings to identify conflicts. See at a glance when a shortcut has multiple bindings.

### Personal Annotations

Mark shortcuts you want to learn with priority and notes. Annotated shortcuts get boosted in suggestions.

### Analytics Dashboard

Track your progress with a visual dashboard showing:

- Mastery levels and retention rate
- Shortcuts due for review
- Most-missed opportunities
- Keybinding conflicts

---

## Installation

### From VS Code Marketplace

Search for "Oukeyji" in the Extensions view (`Ctrl+Shift+X`).

### From Source

```bash
git clone https://github.com/the-muppet/oukeyji.git
cd oukeyji-board
bun install
bun run compile
```

Then press `F5` in VS Code to launch the extension development host.

---

## Usage

### Quick Start

1. Install the extension
2. Start coding - suggestions appear automatically
3. Use `Ctrl+Shift+K` to see all suggestions for current context
4. Press the suggested keybinding to execute and track usage

### Changing Display Tier

- Click the tier indicator in the status bar (shows current tier icon)
- Or run `Oukeyji: Select Display Tier` from the command palette
- Or use `Oukeyji: Cycle Display Tier` to step through tiers

### Viewing Your Progress

Run `Oukeyji: Show Learning Dashboard` to see:

- How many shortcuts you've mastered
- Which ones need review
- Commands you keep using via palette (learn these!)

---

## Commands

| Command | Description |
| --------- | ------------- |
| `Oukeyji: Toggle Suggestions` | Turn all suggestions on/off |
| `Oukeyji: Show All Suggestions` | Open full suggestion panel (`Ctrl+Shift+K`) |
| `Oukeyji: Cycle Hint Mode` | Switch between vertical/compact/ghost/none (`Ctrl+Shift+Alt+K`) |
| `Oukeyji: Select Display Tier` | Choose a display tier preset |
| `Oukeyji: Cycle Display Tier` | Step through tiers |
| `Oukeyji: Configure Display Components` | Toggle individual UI components |
| `Oukeyji: Toggle CodeLens Hints` | Enable/disable CodeLens hints |
| `Oukeyji: Show Learning Dashboard` | Open analytics dashboard |
| `Oukeyji: Reset Learning Progress` | Start fresh (clears all tracking) |
| `Oukeyji: Add Shortcut Annotation` | Mark a shortcut to learn |
| `Oukeyji: Open Annotations File` | Edit annotations manually |
| `Oukeyji: Check Keybinding Conflicts` | Analyze a specific keybinding |
| `Oukeyji: Toggle Missed Opportunity Hints` | Enable/disable "try this shortcut" notifications |

---

## Settings

### Display Settings

| Setting | Default | Description |
| --------- | --------- | ------------- |
| `oukeyji.hintMode` | `"tooltip"` | How to display hints: `ghost`, `tooltip`, or `none` |
| `oukeyji.statusBarMode` | `"compact"` | Status bar style: `compact` or `expanded` |
| `oukeyji.showStatusBar` | `true` | Show suggestions in status bar |
| `oukeyji.maxSuggestions` | `3` | Maximum shortcuts to show (1-5) |
| `oukeyji.showConflicts` | `true` | Show conflict indicators on shortcuts |
| `oukeyji.missedOpportunityNotifications` | `true` | Notify when using palette for commands with keybindings |

### Learning Settings

| Setting | Default | Description |
| --------- | --------- | ------------- |
| `oukeyji.graduateAfterUses` | `10` | Uses before a shortcut graduates |
| `oukeyji.rotateGraduated` | `true` | Stop showing mastered shortcuts |

### Context Settings

| Setting | Default | Description |
| --------- | --------- | ------------- |
| `oukeyji.enabledContexts` | `["symbol", "selection", "diagnostic", "search", "multicursor"]` | Which contexts to detect |

### Customization Settings

| Setting | Default | Description |
| --------- | --------- | ------------- |
| `oukeyji.customShortcuts` | `[]` | Add your own shortcut definitions |
| `oukeyji.priorityOverrides` | `{}` | Adjust priority of built-in shortcuts |
| `oukeyji.disabledShortcuts` | `[]` | Shortcut IDs to hide |
| `oukeyji.includeExtensions` | `[]` | Extension IDs to include shortcuts from |

---

## Custom Shortcuts

Add your own shortcuts in settings or a workspace file:

### Via Settings

```json
{
  "oukeyji.customShortcuts": [
    {
      "id": "my-custom-action",
      "keys": "Ctrl+Alt+M",
      "description": "My Custom Action",
      "command": "myExtension.customCommand",
      "contexts": ["symbol", "selection"],
      "priority": 80,
      "category": "editing"
    }
  ]
}
```

### Via Workspace File

Create `.vscode/oukeyji.json`:

```json
{
  "shortcuts": [
    {
      "id": "project-specific",
      "keys": "Ctrl+Shift+B",
      "description": "Build Project",
      "command": "workbench.action.tasks.build",
      "contexts": ["none"],
      "priority": 90
    }
  ],
  "priorityOverrides": {
    "goto-definition": 150
  },
  "disabledShortcuts": ["fold-all", "unfold-all"]
}
```

---

## Annotations

Mark shortcuts you want to focus on learning:

### Quick Add

Run `Oukeyji: Add Shortcut Annotation` and enter:

1. Command ID or keybinding
2. Optional learning note
3. Priority (high/medium/low)

### Manual Edit

Run `Oukeyji: Open Annotations File` to edit `.vscode/oukeyji-annotations.json`:

```json
{
  "version": 1,
  "annotations": [
    {
      "id": "learn-go-to-def",
      "command": "editor.action.revealDefinition",
      "keys": "F12",
      "description": "Go to Definition",
      "note": "Use instead of Ctrl+Click",
      "priority": "high",
      "tags": ["navigation", "this-week"]
    }
  ]
}
```

Annotated shortcuts get a priority boost in suggestions.

---

## How the Learning System Works

### Context Detection

When your cursor moves, Oukeyji detects:

1. **Symbol info** via LSP (definition vs reference, function vs class)
2. **Selection state** (none, word, multi-line, multi-cursor)
3. **Token type** via semantic tokens (in string, comment, regex)
4. **Diagnostics** on current line
5. **Editor state** (diff editor, recent paste)
6. **Language** for language-specific shortcuts

### Shortcut Scoring

Each shortcut gets a relevance score:

```lua
score = basePriority
      + (matchingContexts * 10)
      + contextBoosts (function: +25, class: +25, diagnostic: +20)
      + annotationBoost (high: +50, medium: +30, low: +10)
```

Category diversity ensures you see shortcuts from different categories (navigation, selection, editing, etc.).

### SM-2 Spaced Repetition

Quality is inferred from how you execute commands:

| How You Executed | Quality | Effect |
| ------------------ | --------- | -------- |
| Keybinding, no hints visible | 5 (Perfect) | Increase interval significantly |
| Keybinding, hints were visible | 4 (Good) | Increase interval |
| Clicked hint or CodeLens | 3 (Difficult) | Slight interval increase |
| Command palette, recent use | 2 (Hard) | Reset interval, show more |
| Command palette, long gap | 1 (Forgot) | Reset to beginning |

Intervals progress: 1 day -> 2 days -> 4 days -> 7 days -> (interval * easiness factor)

When a shortcut reaches a 30+ day interval and isn't due, it's considered **mastered**.

---

## Development

### Prerequisites

- Node.js 18+
- Bun (or npm)

### Setup

```bash
bun install
bun run compile
```

### Running

Press `F5` in VS Code to launch the Extension Development Host.

### Testing

```bash
bun run test
```

### Building

```bash
bun run vscode:prepublish
```

---

## Architecture

```lua
src/
  context/           # Editor state analysis
    context-detector.ts    # Main context detection
    conflict-detector.ts   # Keybinding conflict analysis
    symbol-analyzer.ts     # LSP symbol queries
    command-listener.ts    # Command execution tracking

  shortcuts/         # Shortcut definitions and discovery
    definitions.ts         # Built-in shortcuts, scoring
    keybinding-discovery.ts # User/extension keybinding loading

  learning/          # Spaced repetition system
    sm2.ts                 # SM-2 algorithm
    tracker.ts             # Progress persistence
    commands.ts            # Execution tracking
    annotations.ts         # User annotations

  ui/                # Display components
    hint-manager.ts        # Unified hint display
    tiers.ts               # Display tier presets
    codelens.ts            # CodeLens provider
    dashboard.ts           # Analytics webview
    hover-panel.ts         # QuickPick suggestions
    statusbar.ts           # Status bar item

  extension.ts       # Entry point
```

---

## Contributing

I created this as a tool to help me navigate around faster and through different contexts, and then extended it a bit - feel free to extend it further

1. Fork the repository
2. Create a feature branch
3. Write tests for new functionality
4. Submit a pull request

---

## License

MIT

---

## Credits

- SM-2 algorithm by Piotr Wozniak (SuperMemo)
- Built for the VS Code extension API
