/**
 * SisFlow logo. The mark is an "S" drawn as a lane that snakes through three stages, with the
 * card that went through it leaving at the bottom. It sits in a rounded tile (the same shape as the
 * favicon) so it reads as an app icon and not as a letter glued to the wordmark. The tile is painted in
 * currentColor and the mark in the page background, so it follows the light and the dark theme.
 * The same geometry is copied into public/favicon.svg and assets/sisflow-logo.svg (a test checks
 * both); favicon.png and favicon.ico are rasterised from it.
 */
/** The mark is cut out of the tile in the page background colour. */
const INK = "hsl(var(--background))";

export const MARK_PATH = "M18.3 5.5H9.8a3.25 3.25 0 0 0 0 6.5h6a3.25 3.25 0 0 1 0 6.5h-5";

function LogoMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width={32} height={32} rx={7} fill="currentColor" />
      <g transform="translate(4 4)" stroke={INK} fill={INK}>
        <path d={MARK_PATH} fill="none" strokeWidth={2.75} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={5.55} cy={18.5} r={2} stroke="none" />
      </g>
    </svg>
  );
}

export function Logo({ markOnly = false, height = 24, className = "" }: { markOnly?: boolean; height?: number; className?: string }) {
  return (
    <span role="img" aria-label="SisFlow" className={`inline-flex shrink-0 items-center ${className}`} style={{ height, gap: Math.round(height * 0.3) }}>
      <LogoMark size={height} />
      {!markOnly && (
        <span aria-hidden="true" className="font-bold leading-none" style={{ fontSize: Math.round(height * 0.6), letterSpacing: "-0.02em" }}>
          SisFlow
        </span>
      )}
    </span>
  );
}
