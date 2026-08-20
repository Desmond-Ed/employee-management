"""
Celery wiring — deferred to Phase 8 per the design doc's own build plan
(v2 doc, Section 11: "Redis + Celery added in Phase 8... deliberately
deferred rather than built on day one"; docker-compose.yml has carried
that same comment since Phase 1).

Scope for this phase: the app is wired up properly (broker/backend
config, autodiscovery, a worker service in docker-compose), but only
ONE real task is actually converted to run through it —
apps/payroll/tasks.py's payroll-processed notification fan-out. That's
deliberately narrow rather than converting every notification-sending
call site in the project to Celery tasks; it demonstrates the pattern
end-to-end (task defined, queued from a view, covered by a test) without
inflating this phase into a rewrite of every signal/notification path
that already works synchronously and doesn't have a latency problem.
"""

import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("employee_management")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
