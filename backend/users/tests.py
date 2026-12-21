from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase
from unittest import mock
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from academics.models import Department, Programme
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
    def setUp(self):
        self.admin = User.objects.create_superuser(
            'boss', 'b@example.com', 'x-Pass-12345'
        )
        self.department = Department.objects.create(name='IT', code='IT')
        self.programme = Programme.objects.create(
            department=self.department, name='BIT', code='BIT',
        )

    def student_data(self):
        return {
            'first_name': 'Ada', 'last_name': 'Mukamana',
            'role': 'student', 'student_id': '223000001',
            'department': self.department.id,
            'programme': self.programme.id, 'year_of_study': 4,
            'password': 'Distinct-HoSumark-2026!',
            'confirm_password': 'Distinct-HoSumark-2026!',
        }

    def test_student_registers_without_email_and_waits_for_admin_approval(self):
        response = APIClient().post(
            '/api/auth/register/', self.student_data(), format='json'
        )

        self.assertEqual(response.status_code, 201)
        self.assertFalse(response.data['is_approved'])
        self.assertFalse(response.data['must_change_password'])
        self.assertIn('username', response.data)

        user = User.objects.get(username=response.data['username'])
        self.assertFalse(user.is_active)
        self.assertEqual(user.email, '')
        self.assertTrue(user.check_password('Distinct-HoSumark-2026!'))

        pending_login = login(user.username, 'Distinct-HoSumark-2026!')
        self.assertEqual(pending_login.status_code, 403)
        self.assertIn('awaiting administrator approval', pending_login.data['detail'])

        approved = client_for(self.admin).post(
            f'/api/profiles/{user.profile.id}/approve/'
        )
        self.assertEqual(approved.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertEqual(
            login(user.username, 'Distinct-HoSumark-2026!').status_code, 200
        )

    def test_only_administrators_can_approve_accounts(self):
        response = APIClient().post('/api/auth/register/', self.student_data(), format='json')
        user = User.objects.get(username=response.data['username'])
        student = make_user('reviewer', 'student')

        forbidden = client_for(student).post(
            f'/api/profiles/{user.profile.id}/approve/'
        )

        self.assertEqual(forbidden.status_code, 403)
        user.refresh_from_db()
        self.assertFalse(user.is_active)

    def test_lecturer_can_register_without_student_programme_details(self):
        response = APIClient().post('/api/auth/register/', {
            'first_name': 'Lin',
            'last_name': 'Lecturer',
            'role': 'lecturer',
            'staff_id': 'STAFF-001',
            'department': self.department.id,
            'password': 'Distinct-HoSumark-2026!',
            'confirm_password': 'Distinct-HoSumark-2026!',
        }, format='json')

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username=response.data['username'])
        self.assertFalse(user.is_active)
        self.assertEqual(user.profile.role, 'lecturer')
        self.assertIsNone(user.profile.programme)
        self.assertIsNone(user.profile.year_of_study)

    def test_django_admin_add_form_uses_a_password_without_email_sending(self):
        self.client.force_login(self.admin)

        response = self.client.get('/admin/auth/user/add/')

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'password1')

    def test_registration_rejects_programme_from_another_department(self):
        other_department = Department.objects.create(name='Science', code='SCI')
        other_programme = Programme.objects.create(
            department=other_department, name='Physics', code='PHY',
        )
        data = self.student_data()
        data['programme'] = other_programme.id

        response = APIClient().post('/api/auth/register/', data, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertIn('programme', response.data)

    def test_registration_requires_matching_passwords(self):
        data = self.student_data()
        data['confirm_password'] = 'another password'

        response = APIClient().post('/api/auth/register/', data, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertIn('confirm_password', response.data)

    def test_department_and_filtered_programme_lists_are_public_read_only(self):
        second_department = Department.objects.create(
            name='Science', code='SCI'
        )
        Programme.objects.create(
            department=second_department, name='Physics', code='PHY',
        )

        client = APIClient()
        departments = client.get('/api/departments/')
        programmes = client.get(
            f'/api/programmes/?department={self.department.id}'
        )
        create_department = client.post(
            '/api/departments/', {'name': 'Arts', 'code': 'ART'},
            format='json',
        )

        self.assertEqual(departments.status_code, 200)
        self.assertEqual(programmes.status_code, 200)
        self.assertEqual(
            [item['name'] for item in programmes.data], ['BIT']
        )
        self.assertEqual(create_department.status_code, 401)


from contextlib import contextmanager


@contextmanager
def unittest_patch_rate(rate):
    from rest_framework.throttling import ScopedRateThrottle

    with mock.patch.dict(ScopedRateThrottle.THROTTLE_RATES, {'login': rate}):
        yield
