from django.contrib import admin

from .models import PerformanceReview


@admin.register(PerformanceReview)
class PerformanceReviewAdmin(admin.ModelAdmin):
    list_display = ("employee", "review_period", "review_date", "rating", "status", "reviewer")
    list_filter = ("status", "rating", "review_period")
    search_fields = ("employee__employee_code", "employee__name", "review_period")
