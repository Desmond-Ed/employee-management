---
trigger: glob
globs: "frontend/src/**/*.jsx, frontend/src/**/*.js, frontend/src/**/*.css"
description: "Phase 20 SaaS UI/UX overhaul design system, layout tokens, and component standards for the EMS frontend."
---

# EMS Phase 20 UI/UX Design Rules

## Visual System (Tailwind CSS v4)
- Canvas background: `bg-slate-50` (`#F8FAFC`).
- Elevated surfaces (cards, tables, drawers): `bg-white` with `border border-slate-200` and `rounded-xl`. Avoid heavy drop shadows.
- Sidebar: Crisp light white (`bg-white border-r border-slate-200`) with Indigo active nav states (`bg-indigo-50 text-indigo-700`).
- Primary brand accent: Indigo (`indigo-600` / `indigo-50`) for primary CTAs and active nav states only.
- Semantic status pills:
  - Emerald (`emerald-50` / `emerald-700`): Active, Approved, Verified, CREATE.
  - Amber (`amber-50` / `amber-700`): Pending, Overtime Warning, Overlap Alert, HR badge.
  - Rose (`rose-50` / `rose-700`): Rejected, Absent, DELETE.
  - Indigo (`indigo-50` / `indigo-700`): UPDATE, In Review, Annual Leave, Admin badge.
- Numeric alignment: Always apply `tabular-nums` to salaries, hours, percentages, headcounts, and timestamps.

## Architecture & RBAC Constraints
- Never hardcode role checks on the client that contradict `request.user.role` from `AuthContext`; always reuse `useAuth()` and `ProtectedRoute`.
- Reuse existing `frontend/src/components/ui/` primitives (`Avatar`, `SlideOverDrawer`, `ConfirmDialog`, `ToastProvider`, `Skeleton`, `ProgressRing`, `CommandPalette`), `frontend/src/lib/cn.js`, `frontend/src/hooks/usePdfBlob.js`, and `DataState` for loading/empty/error states.
- Actual page filenames are `EmployeesPage.jsx`, `DepartmentsPage.jsx`, `AttendancePage.jsx`, `LeavesPage.jsx`, `PayrollPage.jsx`, `PerformancePage.jsx`, `NotificationsPage.jsx`, `AuditLogPage.jsx`, `ProfilePage.jsx`, `UsersPage.jsx`, and `LoginPage.jsx`.
- API env var is `VITE_API_URL` (never `VITE_API_BASE_URL`).
- Every new interactive view must include Vitest unit/integration tests and pass `npx oxlint`, `npm test`, and `npm run build` before completion.
