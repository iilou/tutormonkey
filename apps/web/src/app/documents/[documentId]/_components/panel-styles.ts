const PANEL_BELOW_HEADER = "pt-(--header-shown,0px) transition-[padding] duration-200 ease-out-soft ";

export const SHELF_ASIDE_STYLES =
  PANEL_BELOW_HEADER +
  "absolute inset-0 z-20 min-w-0 border-r border-line-faint bg-surface-elevated lg:relative lg:inset-auto lg:w-(--reader-shelf-width) lg:shrink-0";

export const CHAT_ASIDE_STYLES =
  PANEL_BELOW_HEADER +
  "absolute inset-0 z-10 min-w-0 border-l border-line-faint bg-surface-elevated lg:relative lg:inset-auto lg:w-(--reader-panel-width) lg:shrink-0";
