from datetime import date, time, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.attendance.models import Attendance
from apps.employees.models import Department, Employee
from apps.leaves.models import Leave, LeaveBalance
from apps.payroll.models import Payroll, PayrollPeriod
from apps.performance.models import PerformanceReview

User = get_user_model()


class Command(BaseCommand):
    help = "Seed idempotent demo/development data across all EMS modules."

    def add_arguments(self, parser):
        parser.add_argument(
            "--password",
            default="DemoPassword#2026",
            help="Password assigned to newly created demo accounts.",
        )
        parser.add_argument(
            "--force",
            action="store_true",
            help="Allow seeding even when DEBUG=False.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG and not options["force"]:
            raise CommandError("Refusing to seed demo data with DEBUG=False (pass --force to override).")

        password = options["password"]
        today = timezone.localdate()
        current_year = today.year

        eng, _ = Department.objects.get_or_create(
            name="Engineering", defaults={"budget": Decimal("450000.00")}
        )
        hr_dept, _ = Department.objects.get_or_create(
            name="Human Resources", defaults={"budget": Decimal("180000.00")}
        )
        fin, _ = Department.objects.get_or_create(
            name="Finance", defaults={"budget": Decimal("220000.00")}
        )

        emp_admin, _ = Employee.objects.get_or_create(
            employee_code="EMP-001",
            defaults={
                "name": "Ada Lovelace",
                "email": "admin@ems.local",
                "phone": "+1-555-0101",
                "department": eng,
                "designation": "VP of Engineering",
                "date_of_joining": date(current_year - 2, 1, 15),
                "salary": Decimal("9500.00"),
                "status": Employee.Status.ACTIVE,
            },
        )
        emp_hr, _ = Employee.objects.get_or_create(
            employee_code="EMP-002",
            defaults={
                "name": "Grace Hopper",
                "email": "hr@ems.local",
                "phone": "+1-555-0102",
                "department": hr_dept,
                "designation": "People Operations Lead",
                "date_of_joining": date(current_year - 1, 3, 1),
                "salary": Decimal("7200.00"),
                "status": Employee.Status.ACTIVE,
            },
        )
        emp_staff, _ = Employee.objects.get_or_create(
            employee_code="EMP-003",
            defaults={
                "name": "Alan Turing",
                "email": "employee@ems.local",
                "phone": "+1-555-0103",
                "department": fin,
                "designation": "Financial Analyst",
                "date_of_joining": date(current_year - 1, 6, 10),
                "salary": Decimal("6400.00"),
                "status": Employee.Status.ACTIVE,
            },
        )

        if eng.manager is None:
            eng.manager = emp_admin
            eng.save(update_fields=["manager"])
        if hr_dept.manager is None:
            hr_dept.manager = emp_hr
            hr_dept.save(update_fields=["manager"])

        admin_user, admin_created = User.objects.get_or_create(
            email="admin@ems.local",
            defaults={
                "username": "ems_admin",
                "first_name": "Ada",
                "last_name": "Lovelace",
                "role": User.Role.ADMIN,
                "employee": emp_admin,
                "is_staff": True,
                "is_superuser": True,
            },
        )
        if admin_created:
            admin_user.set_password(password)
            admin_user.save(update_fields=["password"])

        hr_user, hr_created = User.objects.get_or_create(
            email="hr@ems.local",
            defaults={
                "username": "ems_hr",
                "first_name": "Grace",
                "last_name": "Hopper",
                "role": User.Role.HR,
                "employee": emp_hr,
            },
        )
        if hr_created:
            hr_user.set_password(password)
            hr_user.save(update_fields=["password"])

        staff_user, staff_created = User.objects.get_or_create(
            email="employee@ems.local",
            defaults={
                "username": "ems_employee",
                "first_name": "Alan",
                "last_name": "Turing",
                "role": User.Role.EMPLOYEE,
                "employee": emp_staff,
            },
        )
        if staff_created:
            staff_user.set_password(password)
            staff_user.save(update_fields=["password"])

        for emp in (emp_admin, emp_hr, emp_staff):
            for leave_type, alloc in (
                (Leave.LeaveType.CASUAL, Decimal("10.0")),
                (Leave.LeaveType.SICK, Decimal("8.0")),
                (Leave.LeaveType.PAID, Decimal("15.0")),
            ):
                LeaveBalance.objects.get_or_create(
                    employee=emp,
                    leave_type=leave_type,
                    year=current_year,
                    defaults={"allocated_days": alloc, "used_days": Decimal("0.0")},
                )

        yesterday = today - timedelta(days=1)
        for emp in (emp_admin, emp_hr, emp_staff):
            Attendance.objects.get_or_create(
                employee=emp,
                date=yesterday,
                defaults={
                    "check_in": time(9, 0),
                    "check_out": time(17, 30),
                    "status": Attendance.Status.PRESENT,
                    "location": "HQ",
                },
            )

        leave_start = today + timedelta(days=14)
        leave_end = leave_start + timedelta(days=2)
        has_overlapping_leave = Leave.objects.filter(
            employee=emp_staff,
            status__in=[Leave.Status.PENDING, Leave.Status.APPROVED],
            start_date__lte=leave_end,
            end_date__gte=leave_start,
        ).exists()
        if not has_overlapping_leave:
            Leave.objects.create(
                employee=emp_staff,
                leave_type=Leave.LeaveType.PAID,
                start_date=leave_start,
                end_date=leave_end,
                reason="Planned annual leave",
                status=Leave.Status.PENDING,
            )

        prev_month = today.month - 1 if today.month > 1 else 12
        prev_year = current_year if today.month > 1 else current_year - 1
        period, _ = PayrollPeriod.objects.get_or_create(
            month=prev_month,
            year=prev_year,
            defaults={
                "start_date": date(prev_year, prev_month, 1),
                "end_date": date(prev_year, prev_month, 28),
                "status": PayrollPeriod.Status.PROCESSED,
                "processed_by": hr_user,
                "processed_at": timezone.now(),
            },
        )
        for emp in (emp_admin, emp_hr, emp_staff):
            Payroll.objects.get_or_create(
                employee=emp,
                period=period,
                defaults={
                    "basic_salary": emp.salary,
                    "housing_allowance": Decimal("500.00"),
                    "transport_allowance": Decimal("200.00"),
                    "medical_allowance": Decimal("150.00"),
                    "tax": (emp.salary * Decimal("0.10")).quantize(Decimal("0.01")),
                    "pension": (emp.salary * Decimal("0.05")).quantize(Decimal("0.01")),
                },
            )

        PerformanceReview.objects.get_or_create(
            employee=emp_staff,
            review_period=f"{current_year}-H1",
            defaults={
                "reviewer": hr_user,
                "review_date": today,
                "rating": 4,
                "goals": "Automate monthly variance reporting.",
                "strengths": "Strong analytical rigor and cross-team clarity.",
                "areas_for_improvement": "Share interim milestones earlier.",
                "comments": "Consistent high impact across Q1–Q2.",
                "status": PerformanceReview.Status.SUBMITTED,
            },
        )

        self.stdout.write(
            self.style.SUCCESS(
                "Seeded demo EMS data (accounts: admin@ems.local, hr@ems.local, employee@ems.local)."
            )
        )
