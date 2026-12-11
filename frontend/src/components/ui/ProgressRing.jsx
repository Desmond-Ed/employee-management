import { cn } from "../../lib/cn";

export default function ProgressRing({
  value,
  max,
  size = 64,
  strokeWidth = 6,
  colorClass = "text-indigo-600",
  className,
  label,
}) {
  const numericValue = Number(value) || 0;
  const numericMax = Number(max) || 0;
  const safeMax = numericMax > 0 ? numericMax : 1;
  const ratio = Math.min(Math.max(numericValue / safeMax, 0), 1);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);

  return (
    <div
      className={cn("relative inline-flex items-center justify-center shrink-0", className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={numericValue}
      aria-valuemin={0}
      aria-valuemax={numericMax}
      aria-label={label || `${numericValue} of ${numericMax}`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-100"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={cn("stroke-current transition-all duration-300", colorClass)}
        />
      </svg>
      <span className="absolute font-mono text-xs font-semibold tabular-nums text-slate-800">
        {value}/{max}
      </span>
    </div>
  );
}
