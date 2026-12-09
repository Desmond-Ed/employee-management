const TINTS = [
  "bg-teal-600/15 text-teal-800 ring-teal-600/20",
  "bg-amber-600/15 text-amber-800 ring-amber-600/20",
  "bg-slate-600/15 text-slate-800 ring-slate-600/20",
  "bg-emerald-600/15 text-emerald-800 ring-emerald-600/20",
  "bg-sky-600/15 text-sky-800 ring-sky-600/20",
];

const ROLE_TINTS = {
  admin: "bg-teal-500/20 text-teal-300 ring-teal-400/30",
  hr: "bg-amber-500/20 text-amber-300 ring-amber-400/30",
  employee: "bg-zinc-700 text-zinc-200 ring-zinc-600",
};

const SIZE_CLASSES = {
  sm: "h-7 w-7 text-xs",
  md: "h-8 w-8 text-xs",
  lg: "h-10 w-10 text-sm",
};

function getInitials(name, email) {
  const source = (name || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const mail = (email || "").trim();
  if (mail) return mail.slice(0, 2).toUpperCase();
  return "U";
}

function hashSeed(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) % 997;
  }
  return hash;
}

export default function Avatar({ name, email, role, size = "md", dark = false, className = "" }) {
  const initials = getInitials(name, email);
  const seed = (name || email || "ems").toLowerCase();
  const tint =
    dark && role && ROLE_TINTS[role]
      ? ROLE_TINTS[role]
      : TINTS[hashSeed(seed) % TINTS.length];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-semibold ring-1 ring-inset select-none ${
        SIZE_CLASSES[size] ?? SIZE_CLASSES.md
      } ${tint} ${className}`}
    >
      {initials}
    </span>
  );
}
