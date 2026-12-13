import { useId } from "react";

/**
 * Sisflow logo. The mark is three stages climbing from blue to cyan, cut by one line that flows
 * through all of them; the wordmark is "sis" in the text colour and "flow" in cyan.
 * The same geometry is copied into public/favicon.svg and assets/sisflow-logo.svg (a test checks
 * both); favicon.png and favicon.ico are rasterised from it.
 */
export const FLOW_PATH = "M-10 141 H50 C64 141 64 103 78 103 H122 C136 103 136 67 150 67 H216";

const BARS = [
  { x: 2, y: 58, height: 154, fill: "#2c3fbf" },
  { x: 74, y: 30, height: 155, fill: "#1e88e5" },
  { x: 146, y: 2, height: 153, fill: "#1fb6d6" },
];

/** Width / height of the mark's box (viewBox 214 x 222 with a 4-unit margin). */
const MARK_RATIO = 214 / 222;

function LogoMark({ size }: { size: number }) {
  // One mask per instance: the logo can be on the page more than once.
  const mask = `sf-cut-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="-4 -4 214 222" width={Math.round(size * MARK_RATIO)} height={size} fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="-10" y="-10" width="226" height="234">
          <rect x="-10" y="-10" width="226" height="234" fill="#fff" />
          <path d={FLOW_PATH} stroke="#000" strokeWidth={7} fill="none" />
        </mask>
      </defs>
      <g mask={`url(#${mask})`}>
        {BARS.map((bar) => <rect key={bar.x} x={bar.x} y={bar.y} width={58} height={bar.height} rx={7} fill={bar.fill} />)}
      </g>
    </svg>
  );
}

/**
 * `wordScale` is the wordmark's font size as a share of the mark's height. The default matches the reference
 * lockup (word baseline on the foot of the tallest bar); a larger scale centres a bigger word on the mark, for
 * places that are wide but not tall, such as the sidebar header.
 */
export function Logo({ markOnly = false, height = 24, wordScale = 0.66, className = "" }: { markOnly?: boolean; height?: number; wordScale?: number; className?: string }) {
  const bigWord = wordScale > 0.8;
  return (
    <span role="img" aria-label="Sisflow" className={`inline-flex shrink-0 ${bigWord ? "items-center" : "items-end"} ${className}`} style={{ height, gap: Math.round(height * (bigWord ? 0.15 : 0.24)) }}>
      <LogoMark size={height} />
      {!markOnly && (
        <span aria-hidden="true" className="font-semibold" style={{ fontSize: Math.round(height * wordScale), lineHeight: bigWord ? 1 : 0.8, letterSpacing: "-0.02em", paddingBottom: bigWord ? Math.round(height * 0.06) : Math.round(height * 0.27) }}>
          sis<span className="text-[#0596c9] dark:text-[#22c3f0]">flow</span>
        </span>
      )}
    </span>
  );
}
