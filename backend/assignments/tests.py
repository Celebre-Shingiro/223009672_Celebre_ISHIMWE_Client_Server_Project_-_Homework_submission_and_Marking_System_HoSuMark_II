import datetime as dt

from django.contrib.auth.models import User
from django.db.models import ProtectedError
from django.test import TestCase
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from assignments.models import Assignment, Course
from config.factories import make_user, make_world
from submissions.models import Submission


def client_for(user):
    client = APIClient()
    token, _ = Token.objects.get_or_create(user=user)
    client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
    return client


class ProtectedRecordsTests(TestCase):
    """Fix 1: academic records must survive account and course deletion."""

    def setUp(self):
        self.lecturer, self.student, self.course, self.assignment = make_world()
        Submission.objects.create(
            assignment=self.assignment, student=self.student,
            file_path='submissions/1/1/x.pdf',
        )

    def test_deleting_a_lecturer_with_courses_is_blocked(self):
        with self.assertRaises(ProtectedError):
            self.lecturer.delete()

        self.assertTrue(Course.objects.exists())
        self.assertTrue(Assignment.objects.exists())
        self.assertTrue(Submission.objects.exists())

    def test_deleting_a_student_with_work_is_blocked(self):
        with self.assertRaises(ProtectedError):
            self.student.delete()

        self.assertEqual(Submission.objects.count(), 1)

    def test_deleting_a_course_with_assignments_is_blocked(self):
        with self.assertRaises(ProtectedError):
            self.course.delete()

    def test_api_answers_409_instead_of_crashing(self):
        admin = User.objects.create_superuser('boss', 'b@example.com', 'x-Pass-12345')

        response = client_for(admin).delete(f'/api/courses/{self.course.id}/')

        self.assertEqual(response.status_code, 409)
        self.assertIn('cannot be deleted', response.data['detail'])
        self.assertTrue(Course.objects.exists())


class AssignmentRulesTests(TestCase):
    def setUp(self):
        self.lecturer, self.student, self.course, self.assignment = make_world()
        self.api = client_for(self.lecturer)

    def payload(self, **extra):
        data = {
            'course': self.course.id,
            'title': 'Homework 2',
            'description': 'Read chapter 2.',
            'deadline': (timezone.now() + dt.timedelta(days=5)).isoformat(),
            'max_score': '20',
        }
        data.update(extra)
        return data

    def test_lecturer_creates_assignment(self):
        response = self.api.post('/api/assignments/', self.payload(), format='json')

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['course_code'], 'BT80733')
        self.assertFalse(response.data['has_pdf'])
        self.assertNotIn('pdf_file_path', response.data)

    def test_deadline_must_be_in_the_future(self):
        past = (timezone.now() - dt.timedelta(hours=1)).isoformat()
        response = self.api.post(
            '/api/assignments/', self.payload(deadline=past), format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('deadline', response.data)

    def test_lecturer_cannot_create_for_someone_elses_course(self):
        other = make_user('other', 'lecturer')
        response = client_for(other).post(
            '/api/assignments/', self.payload(), format='json',
        )

        self.assertEqual(response.status_code, 403)

    def test_student_cannot_create_assignments(self):
        response = client_for(self.student).post(
            '/api/assignments/', self.payload(), format='json',
        )

        self.assertEqual(response.status_code, 403)

    def test_student_list_hides_archived_assignments(self):
        self.assignment.is_archived = True
        self.assignment.save()

        response = client_for(self.student).get('/api/assignments/')
        rows = response.data if isinstance(response.data, list) else response.data['results']

        self.assertEqual(rows, [])
