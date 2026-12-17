from django.contrib import admin
from .models import (
    Department,
    Programme,
    AcademicYear,
    CourseEnrolment
)

admin.site.register(Department)
admin.site.register(Programme)
admin.site.register(AcademicYear)
admin.site.register(CourseEnrolment)