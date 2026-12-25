#!/bin/sh
set -eu

python -c "
import os, sys, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()
from django.contrib.auth import get_user_model
from django.core.management import call_command

call_command('migrate', interactive=False)
if os.environ.get('SEED_DEMO_DATA', 'False') == 'True':
    User = get_user_model()
    if not User.objects.filter(email='admin@ems.local').exists():
        try:
            call_command('seed_ems_data', force=True)
        except Exception as exc:
            print(f'Warning: seed_ems_data skipped due to error: {exc}', file=sys.stderr, flush=True)
"

exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${GUNICORN_WORKERS:-1}" \
  --threads "${GUNICORN_THREADS:-4}" \
  --timeout 60 \
  --access-logfile - \
  --error-logfile -
