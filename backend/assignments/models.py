
from django.db import models
from django.contrib.auth.models import User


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

    lecturer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='teaching_courses'
    )

    def __str__(self):
        return f"{self.course_code} - {self.name}"


class Assignment(models.Model):
    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name='assignments'
    )

    lecturer = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='created_assignments'
    )

    title = models.CharField(max_length=200)

    description = models.TextField()

    deadline = models.DateTimeField()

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


