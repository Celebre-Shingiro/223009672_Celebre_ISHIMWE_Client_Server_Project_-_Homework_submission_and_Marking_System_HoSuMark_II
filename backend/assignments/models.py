from django.contrib.auth.models import User
from django.core.validators import MinValueValidator
from django.db import models


YEAR_CHOICES = [
    (1, 'Year 1'),
    (2, 'Year 2'),
    (3, 'Year 3'),
    (4, 'Year 4'),
]


class Course(models.Model):
    name = models.CharField(max_length=150)

    course_code = models.CharField(
        max_length=20,
        unique=True
    )

    year_of_study = models.PositiveSmallIntegerField(
        choices=YEAR_CHOICES
    )

    # PROTECT: a lecturer who still has courses cannot be deleted by
    # accident, which would otherwise wipe every assignment, submission
    # and mark below them.
    lecturer = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name='teaching_courses'
    )

    def __str__(self):
        return f"{self.course_code} - {self.name}"


class Assignment(models.Model):
    course = models.ForeignKey(
        Course,
        on_delete=models.PROTECT,
        related_name='assignments'
    )

    lecturer = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name='created_assignments'
    )

    title = models.CharField(max_length=200)
    description = models.TextField()
    deadline = models.DateTimeField()

    # The highest score a student can be given for this assignment.
    max_score = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=100,
        validators=[MinValueValidator(1)]
    )

    pdf_file_path = models.CharField(
        max_length=500,
        blank=True,
        null=True
    )

    pdf_original_name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    is_archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title
