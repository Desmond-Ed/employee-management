import { useId } from "react";

export default function BrandLogo({ size = 32, variant = "light", className = "" }) {
  const uid = useId().replace(/:/g, "");
  const grad1 = `${uid}-g1`;
  const grad2 = `${uid}-g2`;
  const isDarkSurface = variant === "dark";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <defs>
        <linearGradient id={grad1} x1="10" y1="14" x2="54" y2="50" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
        <linearGradient id={grad2} x1="14" y1="28" x2="46" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818CF8" />
          <stop offset="1" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <rect
        width="64"
        height="64"
        rx="16"
        fill={isDarkSurface ? "#1E293B" : "#0F172A"}
        stroke={isDarkSurface ? "#334155" : undefined}
        strokeWidth={isDarkSurface ? "2" : undefined}
      />
      <rect x="14" y="15" width="36" height="9" rx="4.5" fill={`url(#${grad1})`} />
      <rect x="14" y="27.5" width="26" height="9" rx="4.5" fill={`url(#${grad2})`} />
      <circle cx="46" cy="32" r="4.5" fill="#A5B4FC" />
      <rect x="14" y="40" width="36" height="9" rx="4.5" fill="#FFFFFF" />
    </svg>
  );
}
