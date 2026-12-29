/** The template's icons, 16 px, drawn in the current text color. */
const box = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true } as const;
const line = { stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const BubbleIcon = () => (
  <svg {...box}><path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5v-2.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z" {...line} /></svg>
);
export const CloseIcon = () => <svg {...box}><path d="M4 4l8 8M12 4l-8 8" {...line} /></svg>;
export const BackIcon = () => <svg {...box}><path d="M10 3L5 8l5 5" {...line} /></svg>;
export const AimIcon = () => (
  <svg {...box}><circle cx="8" cy="8" r="5" {...line} /><path d="M8 1v3M8 12v3M1 8h3M12 8h3" {...line} /></svg>
);
export const CheckIcon = () => <svg {...box} width={20} height={20}><path d="M3.5 8.5l3 3 6-7" {...line} strokeWidth={1.75} /></svg>;
export const SearchIcon = () => (
  <svg {...box}><circle cx="7" cy="7" r="4.25" {...line} /><path d="M10.5 10.5L14 14" {...line} /></svg>
);
