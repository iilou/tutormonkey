# TutorMonkey design system

Applies to `apps/web`. Palette and references: [ui_plan.md](ui_plan.md).
The component rules below were measured from the reference sites (business.x.com, linear.app, interfere.com), not guessed. Follow the numbers.

## What we are going for

- Components that are simple, bold, and calm to look at for hours.
- Flat structure. Hairlines divide space; cards do not float on the page.
- Hierarchy from text color and weight. Size changes rarely.
- Nothing decorates. Every border, fill and transition does a job.

## Colors

- Use only the tokens in `:root` from [ui_plan.md](ui_plan.md), defined once in the global stylesheet or Tailwind theme.
- Never hardcode hex, rgb, hsl or oklch values in components, inline styles or SVG.
- Dark mode is the designed theme. Light mode inverts the token values; do not hand-design a second palette.
- No accent color. White on near-black is the whole palette. Status colors (error, success) need approval before they are added as tokens.

## Typography

- Geist for UI and reading text. Geist Mono for code, IDs, page numbers and counts.
- Sizes: 11, 12, 14, 16, 20, 24. Nothing else.
- 14px for controls, labels, lists, metadata and chat answers. 16px for document text and panel tabs. 20 and 24 for page titles only.
- Weights: 400 for body, 500 for headings, buttons and active labels. Never 600 or 700. Bold headlines are not what makes the references feel bold; tight tracking and high contrast are.
- Headings at 20px and up: `letter-spacing: -0.02em`. 14 to 16px headings: `-0.01em`. Body text: normal.
- Text color carries hierarchy: `--text-primary` titles and active items, `--text-secondary` body, `--text-muted` metadata and inactive items, `--text-disabled` disabled only.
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
| Small | 28px | 8px | 14px, 500 |
| Default | 32px | 12px | 14px, 500 |
| Large | 40px | 16px | 14px, 500 |

- Radius 6px on every size.
- Primary: `--button-primary-bg` with `--button-primary-text`. One per view.
- Secondary: `--button-secondary-bg` fill and a 1px inset `--border-faint` ring. No visible outline border.
- Ghost: no fill, `--text-muted`; on hover `--hover-surface` and `--text-primary`. Use for toolbar actions and nav.
- Icon button: square, same height as its size, icon 16px, ghost style by default.
- A button may carry a trailing keyboard-hint chip: 16px square, radius 4px, `--surface-subtle` fill, 11px Geist Mono, `--text-muted`. Leading icons are 16px, 8px gap to the label.
- No outlined buttons, no pill buttons, no shadows on buttons.

### Tabs and numbered labels

- Tabs are a row of equal-width items, each with a number and a label: `01 Chat`, `02 Annotations`.
- Number in Geist Mono `--text-muted`, 8px gap, label in `--text-secondary`.
- Each tab has a 1px bottom line across its full width. Inactive: `--border-default` line. Active: label `--text-primary` and a 1px `--text-primary` line.
- No pill tabs, no filled tab backgrounds, no sliding highlight blob.
- The same `01 Label` pattern titles sections inside a panel, at 14px `--text-muted`.

### Grid cells (panels, library, lists)

- Structure is a flat grid of cells sharing 1px `--border-default` lines. No gap between cells; the line does the separating.
- Cells have 0 radius and no fill. Hover fills the whole cell with `--hover-surface`; selected uses `--active-surface`.
- The outer edge of a grid may have a 1px `--border-default` frame with 0 radius.
- Inside a cell: title in `--text-primary` 14px 500, one line of metadata below in `--text-muted` 14px.
- Rows in a list follow the same rule: full-width hairline between rows, no individual row boxes.

### Inputs

- Height 32px, horizontal padding 12px, radius 6px.
- Fill `--surface`, 1px `--border-default`. Focus: border `--border-strong`, no glow.
- Placeholder `--text-muted`. Label above at 14px `--text-secondary`, 8px gap.
- Underline-only input (from the Figma prototype) is allowed for inline titles: no fill, 1px `--border-default` bottom line, a leading `--text-muted` glyph such as `#`.

### Floating layers (menus, popovers, chat composer, dialogs)

- The only elements that sit above the grid. Radius 8px.
- Fill `--surface-elevated`, 1px `--border-strong`.
- One shadow is allowed here and only here: `0 4px 12px rgb(0 0 0 / 0.15)`, written once as a token.
- Menu items: 32px tall, 8px horizontal padding, ghost-button hover.

### Document reader

- The document page is a light surface inside the dark shell, as in the Figma prototype. It is the only light area in dark mode, and its colors are document tokens, not hardcoded.

## Radii

- 0: grid cells, panels, page structure.
- 4px: keyboard-hint chips, inline code.
- 6px: buttons, inputs, small controls.
- 8px: floating layers.
- Fully round: avatars and status dots only.

## Borders

- Always 1px. `--border-faint` inside a cell, `--border-default` between cells and around grids, `--border-strong` on floating layers and focused inputs.
- Borders mark structure, not decoration. Do not border an element that already sits inside a bordered cell.

## Motion

- Transition `color`, `background-color` and `border-color` only, 120ms to 150ms, `cubic-bezier(0, 0, 0.2, 1)`.
- Floating layers may fade in with `opacity` over 150ms. Nothing slides more than 4px.
- No bounce, spring, parallax, looping animation, scroll-triggered reveals or blur effects.
- Respect `prefers-reduced-motion`: disable all transitions.

## Icons

- Line icons, one stroke width, 16px in controls, 20px in navigation, colored with text tokens.
- No emoji as icons or decoration.

## Rough Prototype
I've made a rough prototype in Figma. It is incomplete and not final, but it should give you a good idea of the direction we want to go in. You may deviate or improve upon it, but for major changes, please ask me first. 

components:
![alt text](image.png)

/document/[id] page:
![alt text](image-1.png)

## Avoid

- Gradients of any kind, including gradient text, borders and glows. Some reference pages use them; we do not.
- Glow or colored shadows. Shadows anywhere except floating layers.
- Emoji icons or emoji in UI copy.
- Rounded floating cards for page content. Use grid cells.
- Pill buttons, pill tabs, pill inputs.
- Centered-everything hero sections. Left-align and use the width of the surface.
- Purple, blue-violet or any accent color.
- Soft pastel SaaS styling: heavy rounding, card stacks, a border on every element.
- Font weights above 500.
- Hardcoded color values and spacing values off the grid.

## When unsure

Choose the plainer option. A new color, radius, font size, shadow or motion pattern needs approval first.
