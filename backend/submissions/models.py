
from django.db import models
from django.contrib.auth.models import User
from assignments.models import Assignment


class Submission(models.Model):
    assignment = models.ForeignKey(
        Assignment, on_delete=models.CASCADE
    )

    student = models.ForeignKey(
        User, on_delete=models.CASCADE
    )

    file_path = models.CharField(max_length=500)

    original_file_name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    submitted_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.student.username} - {self.assignment.title}"


class Mark(models.Model):
    submission = models.OneToOneField(
        Submission, on_delete=models.CASCADE
    )

    lecturer = models.ForeignKey(
        User, on_delete=models.CASCADE
    )

    score = models.DecimalField(max_digits=5, decimal_places=2)

    feedback = models.TextField(blank=True)

    marked_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Mark: {self.score}"
