import datetime as dt
from unittest.mock import patch

from django.db import IntegrityError, transaction
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from config.factories import PASSWORD, make_user, make_world
from submissions.models import Mark, MarkHistory, Submission


def client_for(user):
    client = APIClient()
    token, _ = Token.objects.get_or_create(user=user)
    client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
    return client


def pdf(name='work.pdf'):
    return SimpleUploadedFile(name, b'%PDF-1.4 test', content_type='application/pdf')


@patch('submissions.views.delete_pdf')
@patch('submissions.views.upload_pdf')
class SubmissionRulesTests(TestCase):
    def setUp(self):
        self.lecturer, self.student, self.course, self.assignment = make_world()
        self.api = client_for(self.student)

    def submit(self):
        return self.api.post(
            '/api/submissions/',
            {'assignment': self.assignment.id, 'file': pdf()},
            format='multipart',
        )

    def test_student_can_submit_and_storage_path_is_hidden(self, upload, delete):
        response = self.submit()

        self.assertEqual(response.status_code, 201)
        self.assertNotIn('file_path', response.data['submission'])
        upload.assert_called_once()

    # Fix 4 -------------------------------------------------------------
    def test_cannot_submit_to_archived_assignment(self, upload, delete):
        self.assignment.is_archived = True
        self.assignment.save()

        response = self.submit()

        self.assertEqual(response.status_code, 403)
        upload.assert_not_called()
        self.assertEqual(Submission.objects.count(), 0)

    def test_cannot_submit_after_deadline(self, upload, delete):
        self.assignment.deadline = timezone.now() - dt.timedelta(minutes=1)
        self.assignment.save()

        self.assertEqual(self.submit().status_code, 403)

    def test_unknown_assignment_is_a_clean_400(self, upload, delete):
        response = self.api.post(
            '/api/submissions/',
            {'assignment': 'abc', 'file': pdf()},
            format='multipart',
        )

        self.assertEqual(response.status_code, 400)

    def test_resubmitting_replaces_instead_of_duplicating(self, upload, delete):
        self.submit()
        response = self.submit()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(Submission.objects.count(), 1)
        delete.assert_called_once()

    def test_database_blocks_duplicate_submissions(self, upload, delete):
        self.submit()

        with self.assertRaises(IntegrityError), transaction.atomic():
            Submission.objects.create(
                assignment=self.assignment,
                student=self.student,
                file_path='submissions/x.pdf',
            )

    def test_marked_submission_is_locked(self, upload, delete):
        self.submit()
        submission = Submission.objects.get()
        Mark.objects.create(
            submission=submission, lecturer=self.lecturer, score=10,
        )

        self.assertEqual(self.submit().status_code, 403)

        response = self.api.delete(f'/api/submissions/{submission.id}/')
        self.assertEqual(response.status_code, 403)


class MarkRulesTests(TestCase):
    def setUp(self):
        self.lecturer, self.student, self.course, self.assignment = make_world()
        self.submission = Submission.objects.create(
            assignment=self.assignment,
            student=self.student,
            file_path='submissions/1/1/x.pdf',
        )
        self.api = client_for(self.lecturer)

    def mark(self, score, feedback=''):
        return self.api.post(
            '/api/marks/',
            {'submission': self.submission.id, 'score': score, 'feedback': feedback},
            format='json',
        )

    # Fix 3 -------------------------------------------------------------
    def test_negative_score_is_rejected(self):
        response = self.mark('-5')

        self.assertEqual(response.status_code, 400)
        self.assertIn('score', response.data)

    def test_score_above_assignment_maximum_is_rejected(self):
        response = self.mark('50.01')  # maximum for this assignment is 50

        self.assertEqual(response.status_code, 400)
        self.assertIn('score', response.data)

    def test_score_up_to_the_maximum_is_accepted(self):
        self.assertEqual(self.mark('50').status_code, 201)

    def test_maximum_cannot_drop_below_an_existing_score(self):
        self.mark('45')

        response = self.api.patch(
            f'/api/assignments/{self.assignment.id}/',
            {'max_score': '40'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('max_score', response.data)

    def test_lecturer_cannot_mark_another_lecturers_course(self):
        other = make_user('other', 'lecturer')
        response = client_for(other).post(
            '/api/marks/',
            {'submission': self.submission.id, 'score': 10},
            format='json',
        )

        # Other lecturers cannot even see the submission.
        self.assertIn(response.status_code, (400, 403))
        self.assertEqual(Mark.objects.count(), 0)

    # Fix 5 -------------------------------------------------------------
    def test_marks_cannot_be_deleted(self):
        mark_id = self.mark('30').data['id']

        response = self.api.delete(f'/api/marks/{mark_id}/')

        self.assertEqual(response.status_code, 405)
        self.assertTrue(Mark.objects.filter(pk=mark_id).exists())

    def test_correcting_a_mark_keeps_the_old_value_in_history(self):
        mark_id = self.mark('30', 'first try').data['id']

        response = self.api.patch(
            f'/api/marks/{mark_id}/',
            {'score': '35', 'feedback': 'better'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)

        entry = MarkHistory.objects.get()
        self.assertEqual(float(entry.previous_score), 30.0)
        self.assertEqual(entry.previous_feedback, 'first try')
        self.assertEqual(entry.changed_by, self.lecturer)

        history = self.api.get(f'/api/marks/{mark_id}/history/')
        self.assertEqual(len(history.data), 1)

    def test_saving_an_unchanged_mark_adds_no_history(self):
        mark_id = self.mark('30', 'same').data['id']

        self.api.patch(
            f'/api/marks/{mark_id}/',
            {'score': '30', 'feedback': 'same'},
            format='json',
        )

        self.assertEqual(MarkHistory.objects.count(), 0)

    def test_students_cannot_read_mark_history(self):
        mark_id = self.mark('30').data['id']

        response = client_for(self.student).get(
            f'/api/marks/{mark_id}/history/'
        )

        self.assertEqual(response.status_code, 403)

    def test_a_mark_cannot_be_moved_to_another_submission(self):
        mark_id = self.mark('30').data['id']
        other_student = make_user('second', 'student')
        other = Submission.objects.create(
            assignment=self.assignment,
            student=other_student,
            file_path='submissions/1/2/y.pdf',
        )

        response = self.api.patch(
            f'/api/marks/{mark_id}/', {'submission': other.id}, format='json',
        )

        self.assertEqual(response.status_code, 400)

    def test_student_sees_only_their_own_marks(self):
        self.mark('30')
        stranger = make_user('stranger', 'student')

        response = client_for(stranger).get('/api/marks/')

        self.assertEqual(response.data, [] if isinstance(response.data, list) else response.data)
        results = response.data if isinstance(response.data, list) else response.data.get('results', [])
        self.assertEqual(len(results), 0)
