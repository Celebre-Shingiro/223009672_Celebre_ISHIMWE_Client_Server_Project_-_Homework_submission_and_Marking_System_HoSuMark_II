
from django.contrib import admin
from django.contrib.auth.models import User

from .models import Course, Assignment


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ('course_code', 'name', 'year_of_study', 'lecturer')
    list_filter = ('year_of_study',)
    search_fields = ('course_code', 'name', 'lecturer__username')

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == 'lecturer':
            kwargs['queryset'] = User.objects.filter(
                profile__role='lecturer'
            )

        return super().formfield_for_foreignkey(
            db_field, request, **kwargs
        )


@admin.register(Assignment)
class AssignmentAdmin(admin.ModelAdmin):
    list_display = ('title', 'course', 'lecturer', 'deadline', 'created_at')
    list_filter = ('course', 'created_at')
    search_fields = ('title', 'course__course_code')
