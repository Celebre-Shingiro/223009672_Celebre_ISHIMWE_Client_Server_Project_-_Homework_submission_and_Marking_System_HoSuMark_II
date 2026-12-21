from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from django.test import TestCase
from unittest import mock
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from academics.models import Department
from config.factories import PASSWORD, make_user, make_world


def login(username, password=PASSWORD):
    cache.clear()
    return APIClient().post(
        '/api/auth/login/', {'username': username, 'password': password},
        format='json',
    )


def client_for(user):
    client = APIClient()
    token, _ = Token.objects.get_or_create(user=user)
    client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
    return client


class SuspendedAccountTests(TestCase):
    """Fix 2: a suspended account loses access immediately."""

    def setUp(self):
        self.lecturer, self.student, self.course, self.assignment = make_world()

    def test_active_student_can_read_assignments(self):
        response = client_for(self.student).get('/api/assignments/')

        self.assertEqual(response.status_code, 200)

    def test_existing_token_stops_working_when_suspended(self):
        api = client_for(self.student)
        self.assertEqual(api.get('/api/assignments/').status_code, 200)

        profile = self.student.profile
        profile.academic_status = 'suspended'
        profile.save()

        # Saving the profile removes the token, and the permission class
        # would refuse the request even if the token survived.
        self.assertEqual(api.get('/api/assignments/').status_code, 401)

    def test_permission_class_refuses_a_suspended_account_with_a_live_token(self):
        api = client_for(self.student)

        # Change the status behind the model's back to prove the
        # per-request check works on its own.
        type(self.student.profile).objects.filter(
            user=self.student
        ).update(academic_status='suspended')

        for url in ('/api/assignments/', '/api/submissions/', '/api/marks/',
                    '/api/profiles/', '/api/course-enrolments/'):
            self.assertEqual(api.get(url).status_code, 403, url)

    def test_suspended_student_cannot_log_in(self):
        profile = self.student.profile
        profile.academic_status = 'suspended'
        profile.save()

        self.assertEqual(login('student').status_code, 403)

    def test_reactivated_student_can_log_in_again(self):
        profile = self.student.profile
        profile.academic_status = 'suspended'
        profile.save()
        profile.academic_status = 'active'
        profile.save()

        self.assertEqual(login('student').status_code, 200)

    def test_temporary_password_blocks_academic_data_until_changed(self):
        newcomer = make_user('newcomer', 'student', must_change_password=True)

        response = client_for(newcomer).get('/api/assignments/')

        self.assertEqual(response.status_code, 403)


class ChangePasswordTests(TestCase):
    """Fix 6: later password changes need the current password."""

    NEW = 'Another-pass-77!'

    def setUp(self):
        self.user = make_user('lecturer', 'lecturer')
        self.api = client_for(self.user)

    def change(self, **data):
        body = {'new_password': self.NEW, 'confirm_password': self.NEW}
        body.update(data)
        return self.api.post('/api/auth/change-password/', body, format='json')

    def test_current_password_is_required(self):
        response = self.change()

        self.assertEqual(response.status_code, 400)
        self.assertIn('current_password', response.data)

    def test_wrong_current_password_is_rejected(self):
        response = self.change(current_password='not-my-password')

        self.assertEqual(response.status_code, 400)
        self.assertIn('current_password', response.data)

        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(PASSWORD))

    def test_correct_current_password_changes_it_and_replaces_the_token(self):
        old_token = Token.objects.get(user=self.user).key

        response = self.change(current_password=PASSWORD)

        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(response.data['token'], old_token)

        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(self.NEW))

    def test_new_password_must_differ_from_the_current_one(self):
        response = self.change(
            current_password=PASSWORD,
            new_password=PASSWORD,
            confirm_password=PASSWORD,
        )

        self.assertEqual(response.status_code, 400)

    def test_first_login_does_not_ask_for_the_temporary_password(self):
        newcomer = make_user('newcomer', 'student', must_change_password=True)
        api = client_for(newcomer)

        response = api.post(
            '/api/auth/change-password/',
            {'new_password': self.NEW, 'confirm_password': self.NEW},
            format='json',
        )

        self.assertEqual(response.status_code, 200)

        newcomer.profile.refresh_from_db()
        self.assertFalse(newcomer.profile.must_change_password)


class LoginTests(TestCase):
    def test_wrong_password_is_refused(self):
        make_user('someone', 'student')

        self.assertEqual(login('someone', 'wrong').status_code, 400)

    def test_login_reports_role_and_first_login_flag(self):
        make_user('someone', 'student', must_change_password=True)

        data = login('someone').data

        self.assertEqual(data['role'], 'student')
        self.assertTrue(data['must_change_password'])

    def test_login_is_rate_limited(self):
        from rest_framework.throttling import ScopedRateThrottle

        make_user('someone', 'student')
        cache.clear()

        with unittest_patch_rate('2/min'):
            codes = [
                APIClient().post(
                    '/api/auth/login/',
                    {'username': 'someone', 'password': 'wrong'},
                    format='json',
                ).status_code
                for _ in range(4)
            ]

        self.assertEqual(codes[-1], 429)
        cache.clear()


class AdminRegistrationTests(TestCase):
    def test_admin_registers_a_student_and_email_is_sent(self):
        admin = User.objects.create_superuser('boss', 'b@example.com', 'x-Pass-12345')
        department = Department.objects.create(name='IT', code='IT')

        from academics.models import Programme
        programme = Programme.objects.create(
            department=department, name='BIT', code='BIT',
        )

        response = client_for(admin).post('/api/auth/register/', {
            'first_name': 'Ada', 'last_name': 'Mukamana',
            'email': 'ada@example.com', 'role': 'student',
            'student_id': '223000001', 'department': department.id,
            'programme': programme.id, 'year_of_study': 4,
        }, format='json')

        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(mail.outbox), 1)
        self.assertTrue(response.data['must_change_password'])

    def test_students_cannot_register_users(self):
        student = make_user('student', 'student')

        response = client_for(student).post('/api/auth/register/', {}, format='json')

        self.assertEqual(response.status_code, 403)

    @mock.patch('users.views.send_mail', side_effect=Exception('SMTP unavailable'))
    def test_email_failure_is_a_cors_enabled_service_unavailable_response(self, _send_mail):
        admin = User.objects.create_superuser(
            'boss-email', 'boss-email@example.com', 'x-Pass-12345'
        )
        department = Department.objects.create(name='IT Email', code='ITE')

        from academics.models import Programme
        programme = Programme.objects.create(
            department=department, name='BITE', code='BITE',
        )

        api = client_for(admin)
        response = api.post('/api/auth/register/', {
            'first_name': 'Ada', 'last_name': 'Mukamana',
            'email': 'ada-email@example.com', 'role': 'student',
            'student_id': '223000002', 'department': department.id,
            'programme': programme.id, 'year_of_study': 4,
        }, format='json', HTTP_ORIGIN='https://hosemark-project.vercel.app')

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response['Access-Control-Allow-Origin'],
            'https://hosemark-project.vercel.app',
        )
        self.assertFalse(
            User.objects.filter(email='ada-email@example.com').exists()
        )


from contextlib import contextmanager


@contextmanager
def unittest_patch_rate(rate):
    from rest_framework.throttling import ScopedRateThrottle

    with mock.patch.dict(ScopedRateThrottle.THROTTLE_RATES, {'login': rate}):
        yield
