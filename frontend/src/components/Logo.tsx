/**
 * SisFlow logo. The artwork is used as a mask, so it takes the text colour of wherever it sits
 * and works on the light and the dark theme without a second file.
 */
export function Logo({ markOnly = false, height = 24, className = "" }: { markOnly?: boolean; height?: number; className?: string }) {
  const src = markOnly ? "/sisflow-mark.png" : "/sisflow-logo.png";
  const ratio = markOnly ? 249 / 258 : 779 / 292;
  const mask = `url(${src}) center / contain no-repeat`;
  return <span role="img" aria-label="SisFlow" className={`inline-block shrink-0 bg-current ${className}`} style={{ height, width: Math.round(height * ratio), WebkitMask: mask, mask }} />;
}
