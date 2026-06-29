/**
 * Loader — Skeleton shimmer.
 */
export default function Loader() {
  return (
    <div className="loader" id="loader">
      <div className="skeleton skeleton--header" />
      {[1, 2, 3, 4].map(i => (
        <div key={i} className="skeleton skeleton--card" style={{ animationDelay: `${i * 100}ms` }} />
      ))}
    </div>
  );
}
