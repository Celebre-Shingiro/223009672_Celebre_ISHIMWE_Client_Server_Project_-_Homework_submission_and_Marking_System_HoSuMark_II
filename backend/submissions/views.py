import logging
import uuid

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import BasePermission, SAFE_METHODS
from rest_framework.response import Response

from academics.models import CourseEnrolment
from assignments.models import Assignment
from config.storage_service import (
    upload_pdf,
    create_download_url,
    delete_pdf,
)
from users.permissions import HasCompletedFirstLogin

from .models import Submission, Mark, MarkHistory
from .serializers import (
    SubmissionSerializer,
    MarkSerializer,
    MarkHistorySerializer,
)

logger = logging.getLogger(__name__)


def remove_from_storage(path):
    """Delete a PDF, but never let a storage hiccup break the request."""
    if not path or not path.startswith('submissions/'):
        return

    try:
        delete_pdf(path)
    except Exception:
        logger.warning('Could not remove %s from storage.', path)


def role_of(user):
    try:
        return user.profile.role
    except Exception:
        return None


class SubmissionAccessPermission(BasePermission):
    """Students submit work; students and lecturers view submissions."""

    def has_permission(self, request, view):
        permission = HasCompletedFirstLogin()

        if not permission.has_permission(request, view):
            self.message = permission.message
            return False

        role = role_of(request.user)

        if role not in ['student', 'lecturer']:
            return False

        if request.method in SAFE_METHODS:
            return True

        if role == 'student':
            return request.method in ['POST', 'DELETE']

        return False


class MarkAccessPermission(BasePermission):
    """Students view marks; lecturers manage marks."""

    def has_permission(self, request, view):
        permission = HasCompletedFirstLogin()

        if not permission.has_permission(request, view):
            self.message = permission.message
            return False

        role = role_of(request.user)

        if role not in ['student', 'lecturer']:
            return False

        if request.method in SAFE_METHODS:
            return True

        return role == 'lecturer'


class SubmissionViewSet(viewsets.ModelViewSet):
    queryset = Submission.objects.none()
    serializer_class = SubmissionSerializer
    permission_classes = [SubmissionAccessPermission]
    parser_classes = [MultiPartParser, FormParser]

    def get_queryset(self):
        user = self.request.user

        if not user.is_authenticated:
            return Submission.objects.none()

        role = role_of(user)

        base = Submission.objects.select_related(
            'assignment__course',
            'student',
            'mark',
        ).order_by('-submitted_at')

        if role == 'student':
            return base.filter(student=user)

        if role == 'lecturer':
            return base.filter(assignment__course__lecturer=user)

        return Submission.objects.none()

    def create(self, request, *args, **kwargs):
        assignment_id = request.data.get('assignment')
        uploaded_file = request.FILES.get('file')

        if not assignment_id:
            raise ValidationError({
                'assignment': 'Please provide the assignment ID.'
            })

        if not uploaded_file:
            raise ValidationError({
                'file': 'Please upload your completed PDF.'
            })

        try:
            assignment = Assignment.objects.select_related(
                'course'
            ).get(pk=assignment_id)
        except (Assignment.DoesNotExist, ValueError, TypeError):
            raise ValidationError({
                'assignment': 'This assignment does not exist.'
            })

        # Archived assignments are closed to new and replacement work.
        if assignment.is_archived:
            raise PermissionDenied(
                'This assignment is archived and no longer accepts submissions.'
            )

        if assignment.deadline <= timezone.now():
            raise PermissionDenied(
                'The submission deadline has passed.'
            )

        enrolled = CourseEnrolment.objects.filter(
            student=request.user,
            course=assignment.course,
            status='active'
        ).exists()

        if not enrolled:
            raise PermissionDenied(
                'You can only submit assignments for courses in which '
                'you are actively enrolled.'
            )

        existing_submission = Submission.objects.filter(
            student=request.user,
            assignment=assignment
        ).first()

        if existing_submission and hasattr(existing_submission, 'mark'):
            raise PermissionDenied(
                'This submission has already been marked '
                'and cannot be replaced.'
            )

        storage_path = (
            f"submissions/{assignment.id}/"
            f"{request.user.id}/{uuid.uuid4().hex}.pdf"
        )

        try:
            upload_pdf(uploaded_file, storage_path)
        except ValueError as error:
            raise ValidationError({'file': str(error)})

        try:
            with transaction.atomic():
                if existing_submission:
                    old_path = existing_submission.file_path

                    existing_submission.file_path = storage_path
                    existing_submission.original_file_name = uploaded_file.name
                    existing_submission.submitted_at = timezone.now()
                    existing_submission.save(update_fields=[
                        'file_path',
                        'original_file_name',
                        'submitted_at'
                    ])

                    submission = existing_submission
                    created = False
                else:
                    old_path = None

                    submission = Submission.objects.create(
                        assignment=assignment,
                        student=request.user,
                        file_path=storage_path,
                        original_file_name=uploaded_file.name
                    )

                    created = True
        except IntegrityError:
            # A double click created the row first. Remove the extra upload.
            remove_from_storage(storage_path)

            raise ValidationError(
                'Your submission is already being saved. '
                'Please refresh the page.'
            )
        except Exception:
            remove_from_storage(storage_path)
            raise

        # Remove the previous PDF only after the new one is saved.
        remove_from_storage(old_path)

        submission = Submission.objects.select_related(
            'assignment__course', 'student'
        ).get(pk=submission.pk)

        return Response({
            'message': (
                'Assignment submitted successfully.'
                if created
                else 'Submission replaced successfully.'
            ),
            'submission': SubmissionSerializer(submission).data
        }, status=(
            status.HTTP_201_CREATED if created else status.HTTP_200_OK
        ))

    def destroy(self, request, *args, **kwargs):
        submission = self.get_object()

        if submission.student_id != request.user.id:
            raise PermissionDenied(
                'You can only delete your own submission.'
            )

        if submission.assignment.is_archived:
            raise PermissionDenied(
                'This assignment is archived, so its submissions are locked.'
            )

        if submission.assignment.deadline <= timezone.now():
            raise PermissionDenied(
                'You cannot delete a submission after the deadline.'
            )

        if hasattr(submission, 'mark'):
            raise PermissionDenied(
                'This submission has already been marked '
                'and cannot be deleted.'
            )

        path = submission.file_path
        submission.delete()
        remove_from_storage(path)

        return Response(
            {'message': 'Submission deleted successfully.'},
            status=status.HTTP_200_OK
        )

    @action(detail=True, methods=['get'], url_path='download')
    def download_file(self, request, pk=None):
        submission = self.get_object()

        if not submission.file_path:
            raise ValidationError(
                'No submission file is available.'
            )

        return Response({
            'file_name': submission.original_file_name,
            'download_url': create_download_url(submission.file_path)
        })


class MarkViewSet(viewsets.ModelViewSet):
    queryset = Mark.objects.none()
    serializer_class = MarkSerializer
    permission_classes = [MarkAccessPermission]

    # Marks are never deleted. A wrong mark is corrected with an update,
    # and every correction is kept in the mark's history.
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        user = self.request.user

        if not user.is_authenticated:
            return Mark.objects.none()

        role = role_of(user)

        base = Mark.objects.select_related(
            'submission__assignment__course',
            'submission__student',
        ).order_by('-updated_at')

        if role == 'student':
            return base.filter(submission__student=user)

        if role == 'lecturer':
            return base.filter(
                submission__assignment__course__lecturer=user
            )

        return Mark.objects.none()

    def perform_create(self, serializer):
        submission = serializer.validated_data['submission']

        if submission.assignment.course.lecturer_id != self.request.user.id:
            raise PermissionDenied(
                'You can only mark submissions for courses '
                'assigned to you.'
            )

        serializer.save(lecturer=self.request.user)

    def perform_update(self, serializer):
        mark = serializer.instance

        if mark.submission.assignment.course.lecturer_id != self.request.user.id:
            raise PermissionDenied(
                'You can only manage marks for submissions '
                'in your own courses.'
            )

        previous_score = mark.score
        previous_feedback = mark.feedback

        with transaction.atomic():
            updated = serializer.save(lecturer=self.request.user)

            if (
                updated.score != previous_score
                or updated.feedback != previous_feedback
            ):
                MarkHistory.objects.create(
                    mark=updated,
                    previous_score=previous_score,
                    previous_feedback=previous_feedback,
                    changed_by=self.request.user
                )

    @action(detail=True, methods=['get'], url_path='history')
    def mark_history(self, request, pk=None):
        if role_of(request.user) != 'lecturer':
            raise PermissionDenied(
                'Only lecturers can view the history of a mark.'
            )

        mark = self.get_object()

        return Response(
            MarkHistorySerializer(mark.history.all(), many=True).data
        )
