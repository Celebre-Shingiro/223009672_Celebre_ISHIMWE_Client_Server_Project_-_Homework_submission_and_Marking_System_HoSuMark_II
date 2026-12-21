from django.contrib import admin

from .models import Submission, Mark, MarkHistory


@admin.register(Submission)
class SubmissionAdmin(admin.ModelAdmin):
    list_display = ('student', 'assignment', 'submitted_at')
    search_fields = ('student__username', 'assignment__title')


@admin.register(Mark)
class MarkAdmin(admin.ModelAdmin):
    list_display = ('submission', 'score', 'lecturer', 'updated_at')


@admin.register(MarkHistory)
class MarkHistoryAdmin(admin.ModelAdmin):
    """Read-only: the history is an audit trail."""

    list_display = ('mark', 'previous_score', 'changed_by', 'changed_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
