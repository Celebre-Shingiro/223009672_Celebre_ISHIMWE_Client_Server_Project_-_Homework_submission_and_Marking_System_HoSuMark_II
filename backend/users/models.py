
from django.db import models
from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from academics.models import Department, Programme

class Profile(models.Model):
    ROLE_CHOICES = [
        ('student', 'Student'),
        ('lecturer', 'Lecturer'),
    ]

    STATUS_CHOICES = [
        ('active', 'Active'),
        ('suspended', 'Suspended'),
        ('graduated', 'Graduated'),
    ]

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE
    )

    role = models.CharField(
        max_length=10,
        choices=ROLE_CHOICES
    )

    student_id = models.CharField(
        max_length=30,
        unique=True,
        null=True,
        blank=True
    )

    staff_id = models.CharField(
        max_length=30,
        unique=True,
        null=True,
        blank=True
    )

    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        null=True,
        blank=True
    )

    programme = models.ForeignKey(
        Programme,
        on_delete=models.PROTECT,
        null=True,
        blank=True
    )

    year_of_study = models.PositiveSmallIntegerField(
        null=True,
        blank=True
    )

    academic_status = models.CharField(
        max_length=15,
        choices=STATUS_CHOICES,
        default='active'
    )

    must_change_password = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.user.username} - {self.role}"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)

        # A suspended or graduated account must not keep a working login
        # token. The permission classes also check the status on every
        # request, so this is a second layer of protection.
        if self.academic_status != 'active':
            Token.objects.filter(user=self.user).delete()
    