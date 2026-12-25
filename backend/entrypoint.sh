#!/bin/sh
set -eu

python -c "
import os, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()
from django.core.management import call_command
call_command('migrate', interactive=False)
if os.environ.get('SEED_DEMO_DATA', 'False') == 'True':
    call_command('seed_ems_data', force=True)
"

exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${GUNICORN_WORKERS:-1}" \
  --threads "${GUNICORN_THREADS:-4}" \
  --timeout 60 \
  --access-logfile - \
  --error-logfile -
