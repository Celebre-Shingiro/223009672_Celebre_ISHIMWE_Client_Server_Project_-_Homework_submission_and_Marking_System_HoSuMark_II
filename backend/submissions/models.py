from django.contrib.auth.models import User
from django.core.validators import MinValueValidator
from django.db import models

from assignments.models import Assignment


class Submission(models.Model):
    # PROTECT: students' work cannot disappear because an assignment or
    # a user account was deleted.
    assignment = models.ForeignKey(
        Assignment,
        on_delete=models.PROTECT
    )

    student = models.ForeignKey(
        User,
        on_delete=models.PROTECT
    )

    file_path = models.CharField(max_length=500)

    original_file_name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            # One submission per student per assignment, enforced by the
            # database as well as the view (protects against double clicks).
            models.UniqueConstraint(
                fields=['assignment', 'student'],
                name='unique_submission_per_student_assignment'
            )
        ]

    def __str__(self):
        return f"{self.student.username} - {self.assignment.title}"


class Mark(models.Model):
    submission = models.OneToOneField(
        Submission,
        on_delete=models.PROTECT
    )

    lecturer = models.ForeignKey(
        User,
        on_delete=models.PROTECT
    )

    score = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        validators=[MinValueValidator(0)]
    )

    feedback = models.TextField(blank=True)
    marked_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Mark: {self.score}"


class MarkHistory(models.Model):
    """
    A record of what a mark used to be before a lecturer changed it.

    Marks cannot be deleted, and every correction leaves a trail here.
    """

    mark = models.ForeignKey(
        Mark,
        on_delete=models.PROTECT,
        related_name='history'
    )

    previous_score = models.DecimalField(max_digits=5, decimal_places=2)
    previous_feedback = models.TextField(blank=True)

    changed_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT
    )

    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-changed_at']
        verbose_name_plural = 'Mark history'

    def __str__(self):
        return f"Mark {self.mark_id} changed from {self.previous_score}"
