export const sampleDrawings = {
  spike: <path d="M4 70H30C40 70 44 10 52 10S66 84 76 80S90 70 116 70" />,
  cell: (
    <>
      <ellipse cx="60" cy="45" rx="50" ry="36" />
      <circle cx="48" cy="42" r="13" />
      <circle cx="48" cy="42" r="4" />
      <path d="M76 34c10-6 14 4 8 8s0 12 10 8M70 64c6-6 12 4 20-2" />
    </>
  ),
  network: (
    <>
      <path d="M26 24 54 41M66 41 94 22M54 49 26 68M66 49 94 68" />
      <circle cx="20" cy="20" r="7" />
      <circle cx="20" cy="72" r="7" />
      <circle cx="60" cy="45" r="7" />
      <circle cx="100" cy="18" r="7" />
      <circle cx="100" cy="72" r="7" />
    </>
  ),
  molecule: <path d="m40 14 24 14v28L40 70 16 56V28ZM64 28l22-14 22 14M64 56l22 14" />,
  bars: <path d="M8 82H112M18 82V50H34V82M44 82V30H60V82M70 82V58H86V82M96 82V14H110V82" />,
  bell: <path d="M6 80H114M6 78C40 78 42 14 60 14S80 78 114 78M60 14V80" />,
};
