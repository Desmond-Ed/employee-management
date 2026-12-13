#!/bin/sh
set -eu

python manage.py migrate --noinput
if [ "${SEED_DEMO_DATA:-False}" = "True" ]; then
  python manage.py seed_ems_data --force
fi
exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${GUNICORN_WORKERS:-2}" \
  --timeout 60 \
  --access-logfile - \
  --error-logfile -
