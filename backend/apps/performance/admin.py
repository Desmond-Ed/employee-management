from django.contrib import admin

from .models import PerformanceReview


@admin.register(PerformanceReview)
class PerformanceReviewAdmin(admin.ModelAdmin):
    list_display = ("employee", "reviewer", "rating", "review_date")
    list_filter = ("rating", "review_date")
    search_fields = ("employee__employee_code", "employee__name", "reviewer__employee_code")
    autocomplete_fields = ("employee", "reviewer")
