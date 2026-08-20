"""Shared CSV rendering for the ?format=csv option the design doc calls
for on every reports endpoint. One helper instead of repeating
csv.writer boilerplate per view."""

import csv

from django.http import HttpResponse


def render_csv(filename, fieldnames, rows):
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    writer = csv.DictWriter(response, fieldnames=fieldnames)
    writer.writeheader()
    for row in rows:
        writer.writerow(row)
    return response
