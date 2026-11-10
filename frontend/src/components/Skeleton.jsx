/**
 * Skeleton — loading placeholder shown before data arrives.
 */
export default function Skeleton() {
  return (
    <div className="mf-skeleton" role="status" aria-live="polite" aria-label="Loading matches">
      <span className="mf-sr-only">Loading matches…</span>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="mf-skel" aria-hidden="true" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}
