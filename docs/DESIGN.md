# TutorMonkey design system

Applies to `apps/web`. Palette and references: [ui_plan.md](ui_plan.md).
The component rules below were measured from the reference sites (business.x.com, linear.app, interfere.com), not guessed. Follow the numbers.

## What we are going for

- Components that are simple, bold, and calm to look at for hours.
- Flat structure. Hairlines divide space; cards do not float on the page.
- Hierarchy from text color and weight. Size changes rarely.
- Nothing decorates. Every border, fill and transition does a job.

## Colors

- Use only the tokens in the Tailwind theme.
- Never hardcode hex, rgb, hsl or oklch values in components, inline styles or SVG.
- Dark mode is the designed theme. Light mode inverts the token values; do not hand-design a second palette.
- No accent color. White on near-black is the whole palette. The only status colors are `--danger` / `--danger-surface` (saturated red) and `--success` / `--success-surface` (green). Any other status color needs approval before it is added as a token.
- Fills step up from the surface: `--hover-surface`, `--active-surface`, then `--raised-surface`. Use `--raised-surface` only for a small control that already rests on an active fill and needs to lift on hover, such as a chat context pill.

## Typography

- Geist only, for everything. No monospace font; use `tabular-nums` for numbers that line up.
- Math uses KaTeX's own fonts; nothing else may. Code in chat answers stays Geist on a `--surface-subtle` fill.
- Bold in Markdown answers is 500 in `--text-primary`, against `--text-secondary` body text.
- Sizes: 11, 12, 14, 16, 20, 24. Nothing else.
- 14px for controls, labels, lists, metadata and chat answers. 16px for document text and panel tabs. 20 and 24 for page titles only.
- Weights: 400 for body, 500 for headings, buttons and active labels. Never 600 or 700. Bold headlines are not what makes the references feel bold; tight tracking and high contrast are.
- Headings at 20px and up: `letter-spacing: -0.02em`. 14 to 16px headings: `-0.01em`. Body text: normal.
- Text color carries hierarchy: `--text-primary` titles and active items, `--text-secondary` body, `--text-muted` metadata and inactive items, `--text-hover` hovered nav items, `--text-disabled` disabled only.
- Greys are neutral, with no blue or warm tint.
- Tables, counts, prices, page numbers: `font-variant-numeric: tabular-nums`.
- Reading blocks: `max-width: 65ch`.
- All-caps only at 11 to 12px with `letter-spacing: 0.04em`, sparingly. Prefer numbered labels (below) over all-caps.

## Spacing

- 4px grid. Allowed values: 4, 8, 12, 16, 20, 24, 32, 48, 64.
- Inside a grid cell: 20px vertical, 24px horizontal.
- Between a label and its content: 8px. Between groups: 24px or 32px.

## Components

### Buttons

| Size | Height | Horizontal padding | Text |
|------|--------|--------------------|------|
| Small | 28px | 12px | 14px, 500 |
| Default | 32px | 16px | 14px, 500 |
| Large | 40px | 20px | 14px, 500 |

- Buttons are pills: fully round on every size, like business.x.com. A button sitting in the corner of a container may override the radius through `className` (for example `rounded-control`) to match it.
- Primary: `--button-primary-bg` with `--button-primary-text`. One per view.
- Secondary: `--button-secondary-bg` fill and a 1px inset `--border-faint` ring.
- Outline: no fill, `--text-primary`, 1px inset `--border-strong` ring; on hover `--hover-surface`. Like the business.x.com "Sign in" button. Use for quiet account actions such as Sign out.
- Ghost: no fill, `--text-muted`; on hover `--hover-surface` and `--text-primary`. Use for toolbar actions and nav.
- Raised: `--active-surface` fill, `--text-secondary`; on hover `--raised-surface` and `--text-primary`. Use for compact controls inside the chat composer, such as the model picker, so they match the context pills.
- Icon button: circular, same height as its size, icon 16px, ghost style by default.
- A button may carry a trailing keyboard-hint chip: 16px square, radius 4px, `--surface-subtle` fill, 11px Geist, `--text-muted`. Leading icons are 16px, 8px gap to the label.
- No shadows on buttons.

### Tabs and numbered labels

- Tabs are a row of equal-width items, each with a number and a label: `01 Chat`, `02 Annotations`.
- Number in `--text-muted` with `tabular-nums`, 8px gap, label in `--text-secondary`.
- Each tab has a 1px bottom line across its full width. Inactive: `--border-default` line. Active: label `--text-primary` and a 1px `--text-primary` line.
- No pill tabs, no filled tab backgrounds, no sliding highlight blob.
- The same `01 Label` pattern titles sections inside a panel, at 14px `--text-muted`.

### Navigation links

- Text only, never a fill or border, in any state.
- Inactive `--text-muted`, hover `--text-hover`, current page `--text-primary`.

### Status dots

- Index state is an 8px round dot: `--success` ready, `--danger` failed, `--text-muted` queued or processing. No animation.
- The dot carries its status as a hover tooltip and screen-reader text. In the library cell it stands alone; in the reader header a muted label sits beside it.
- An action next to a dot, such as re-index, is a small (28px) icon button with no text label.
- Errors stay as `--danger` text with their action.

### Grid cells (panels, library, lists)

- Structure is a flat grid of cells sharing 1px `--border-default` lines. No gap between cells; the line does the separating.
- Cells have 0 radius and no fill. Hover fills the whole cell with `--hover-surface`; selected uses `--active-surface`.
- The outer edge of a grid may have a 1px `--border-default` frame with 0 radius.
- Inside a cell: title in `--text-primary` 14px 500, cut to one line with the full text on hover, one line of metadata below in `--text-muted` 14px. A cell's action row sits 24px below that, under a `--border-faint` hairline.
- Rows in a list follow the same rule: full-width hairline between rows, no individual row boxes.

### Inputs

- Height 32px, horizontal padding 12px, radius 6px.
- Fill `--surface`, 1px `--border-default`. Focus: border `--border-strong`, no glow.
- Placeholder `--text-muted`. Label above at 14px `--text-secondary`, 8px gap.
- Toolbar fields (the library search and its sort/filter selects) are pills: fully round, transparent, 1px `--border-default`, and no change on focus. A search field with text shows a clear (x) button whether or not it has focus.
- Underline-only input (from the Figma prototype) is allowed for inline titles: no fill, 1px `--border-default` bottom line, a leading `--text-muted` glyph such as `#`.

### Floating layers (menus, popovers, chat composer, dialogs)

- The only elements that sit above the grid. Radius 2px, nearly square.
- Fill `--surface-elevated`, 1px `--border-strong`.
- One shadow is allowed here and only here: `0 4px 12px rgb(0 0 0 / 0.15)`, written once as a token.
- Menu items: 32px tall, 8px horizontal padding, radius 2px, ghost-button hover. Trailing detail text (such as a relative time) is 12px `--text-muted` at 70% opacity.
- A menu that switches between items (such as the conversation menu) may mark the current one with `--text-primary` at weight 500 instead of a checkmark.
- `--surface-elevated` sits just above `--bg`, darker than `--surface`; the border and shadow do the lifting.
- Dialogs: 20px vertical and 24px horizontal padding, 16px between rows, a 16px 500 `--text-primary` title, fields use the underline input with a leading `#` glyph (like the conversation title field), and small (28px) buttons right-aligned on the last row. Cancel is a secondary button.

### Document reader

- The document page is a light surface inside the dark shell, as in the Figma prototype. It is the only light area in dark mode, and its colors are document tokens, not hardcoded.

## Radii

- 0: grid cells, panels, page structure.
- 4px: keyboard-hint chips, inline code.
- 6px: inputs and small controls.
- 2px: floating layers and the items inside menus.
- Fully round: buttons, icon buttons, toolbar fields, status pills, avatars and status dots.

## Borders

- Always 1px. `--border-faint` inside a cell, `--border-default` between cells and around grids, `--border-strong` on floating layers and focused inputs.
- Borders mark structure, not decoration. Do not border an element that already sits inside a bordered cell.

## Motion

- Transition `color`, `background-color` and `border-color` only, 120ms to 150ms, `cubic-bezier(0, 0, 0.2, 1)`.
- Floating layers may fade in with `opacity` over 150ms. Nothing slides more than 4px.
- Chat messages fade out over the top 20px of their scroll area. No other edge fades.
- No bounce, spring, parallax, looping animation, scroll-triggered reveals or blur effects.
- Respect `prefers-reduced-motion`: disable all transitions.

## Icons

- Line icons, one stroke width, 16px in controls, 20px in navigation, colored with text tokens.
- No emoji as icons or decoration.

## Avoid

- Gradients of any kind, including gradient text, borders and glows. Some reference pages use them; we do not.
- Glow or colored shadows. Shadows anywhere except floating layers.
- Emoji icons or emoji in UI copy.
- Rounded floating cards for page content. Use grid cells.
- Pill tabs.
- Centered-everything hero sections. Left-align and use the width of the surface.
- Purple, blue-violet or any accent color.
- Soft pastel SaaS styling: heavy rounding, card stacks, a border on every element.
- Font weights above 500.
- Hardcoded color values and spacing values off the grid.

## UI Spec Checklist
**Qualifications before a grilling session is considered done**

- label text
- icon
- height and size
- states: rest, hover, active, disabled, removed
- which existing components it reuses
- **what must it not change**

## When unsure

Choose the plainer option. A new color, radius, font size, shadow or motion pattern needs approval first.
