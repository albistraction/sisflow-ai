/**
 * SisFlow logo. The mark is an "S" drawn as a lane that snakes through three stages, with the
 * card that went through it leaving at the bottom. Everything is painted in currentColor, so it
 * takes the text colour of wherever it sits and works on the light and the dark theme.
 * The same geometry is copied into public/favicon.svg and assets/sisflow-logo.svg (a test checks
 * both); favicon.png and favicon.ico are rasterised from it.
 */
export const MARK_PATH = "M18.3 5.5H9.8a3.25 3.25 0 0 0 0 6.5h6a3.25 3.25 0 0 1 0 6.5h-5";

function LogoMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={MARK_PATH} stroke="currentColor" strokeWidth={2.75} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={5.55} cy={18.5} r={2} fill="currentColor" />
    </svg>
  );
}

export function Logo({ markOnly = false, height = 24, className = "" }: { markOnly?: boolean; height?: number; className?: string }) {
  return (
    <span role="img" aria-label="SisFlow" className={`inline-flex shrink-0 items-center ${className}`} style={{ height, gap: Math.round(height * 0.22) }}>
      <LogoMark size={height} />
      {!markOnly && (
        <span aria-hidden="true" className="font-semibold leading-none" style={{ fontSize: Math.round(height * 0.74), letterSpacing: "-0.03em" }}>
          sisflow
        </span>
      )}
    </span>
  );
}
