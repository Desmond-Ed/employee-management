export function SkeletonLine({ className = "h-4 w-full" }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-zinc-200/80 ${className}`}
    />
  );
}

export function SkeletonRows({ rows = 4 }) {
  return (
    <div className="space-y-3 p-5" aria-hidden="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-3">
          <SkeletonLine className="h-8 w-8 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <SkeletonLine className="h-3.5 w-1/3" />
            <SkeletonLine className="h-3 w-1/2" />
          </div>
          <SkeletonLine className="h-6 w-16 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export default SkeletonLine;
