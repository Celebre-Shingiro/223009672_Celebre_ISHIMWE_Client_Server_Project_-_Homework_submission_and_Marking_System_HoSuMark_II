"""Small helpers that build test data."""

import datetime as dt

from django.contrib.auth.models import User
from django.utils import timezone

from academics.models import AcademicYear, CourseEnrolment, Department, Programme
from assignments.models import Assignment, Course
from users.models import Profile

PASSWORD = 'Sturdy-pass-2026!'


def make_user(username, role, **profile_extra):
    user = User.objects.create_user(
        username=username,
        password=PASSWORD,
        first_name=username.capitalize(),
        last_name='Tester',
    )

    defaults = {
        'role': role,
        'must_change_password': False,
        'academic_status': 'active',
    }

    if role == 'student':
        defaults['year_of_study'] = 4

    defaults.update(profile_extra)
    Profile.objects.create(user=user, **defaults)
    return user


def make_world():
    """One lecturer, one enrolled student, a course and an open assignment."""
    lecturer = make_user('lecturer', 'lecturer')
    student = make_user('student', 'student')

    course = Course.objects.create(
        name='Big Data', course_code='BT80733',
        year_of_study=4, lecturer=lecturer,
    )

    year = AcademicYear.objects.create(
        name='2026/2027',
        start_date=dt.date(2026, 9, 1),
        end_date=dt.date(2027, 7, 1),
        is_current=True,
    )

    CourseEnrolment.objects.create(
        student=student, course=course, academic_year=year,
    )

    assignment = Assignment.objects.create(
        course=course, lecturer=lecturer, title='Homework 1',
        description='Do it.', max_score=50,
        deadline=timezone.now() + dt.timedelta(days=3),
    )

    return lecturer, student, course, assignment
