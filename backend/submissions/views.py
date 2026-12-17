
import uuid

from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import viewsets, status
from rest_framework.permissions import BasePermission, SAFE_METHODS
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from users.permissions import HasCompletedFirstLogin
from academics.models import CourseEnrolment
from assignments.models import Assignment

from config.storage_service import (
    upload_pdf,
    create_download_url,
    delete_pdf,
)

from .models import Submission, Mark
from .serializers import SubmissionSerializer, MarkSerializer


class SubmissionAccessPermission(BasePermission):
    """Students submit work; students and lecturers view submissions."""

    def has_permission(self, request, view):
        if not HasCompletedFirstLogin().has_permission(request, view):
            return False

        try:
            role = request.user.profile.role
        except Exception:
            return False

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
        if not HasCompletedFirstLogin().has_permission(request, view):
            return False

        try:
            role = request.user.profile.role
        except Exception:
            return False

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

        try:
            role = user.profile.role
        except Exception:
            return Submission.objects.none()

        if role == 'student':
            return Submission.objects.filter(student=user)

        if role == 'lecturer':
            return Submission.objects.filter(
                assignment__course__lecturer=user
            ).distinct()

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

        assignment = get_object_or_404(
            Assignment,
            pk=assignment_id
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
                'You can only submit assignments for courses in which you are actively enrolled.'
            )

        existing_submission = Submission.objects.filter(
            student=request.user,
            assignment=assignment
        ).first()

        if existing_submission and hasattr(existing_submission, 'mark'):
            raise PermissionDenied(
                'This submission has already been marked and cannot be replaced.'
            )

        storage_path = (
            f"submissions/{assignment.id}/"
            f"{request.user.id}/{uuid.uuid4().hex}.pdf"
        )

        try:
            upload_pdf(uploaded_file, storage_path)
        except ValueError as error:
            raise ValidationError({'file': str(error)})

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

            # Remove the previous PDF after the new one is saved.
            if old_path and old_path.startswith('submissions/'):
                delete_pdf(old_path)

            return Response({
                'message': 'Submission replaced successfully.',
                'submission': SubmissionSerializer(
                    existing_submission
                ).data
            }, status=status.HTTP_200_OK)

        submission = Submission.objects.create(
            assignment=assignment,
            student=request.user,
            file_path=storage_path,
            original_file_name=uploaded_file.name
        )

        return Response({
            'message': 'Assignment submitted successfully.',
            'submission': SubmissionSerializer(submission).data
        }, status=status.HTTP_201_CREATED)

    def destroy(self, request, *args, **kwargs):
        submission = self.get_object()

        if submission.student_id != request.user.id:
            raise PermissionDenied(
                'You can only delete your own submission.'
            )

        if submission.assignment.deadline <= timezone.now():
            raise PermissionDenied(
                'You cannot delete a submission after the deadline.'
            )

        if hasattr(submission, 'mark'):
            raise PermissionDenied(
                'This submission has already been marked and cannot be deleted.'
            )

        if submission.file_path.startswith('submissions/'):
            delete_pdf(submission.file_path)

        submission.delete()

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

        download_url = create_download_url(submission.file_path)

        return Response({
            'file_name': submission.original_file_name,
            'download_url': download_url
        })


class MarkViewSet(viewsets.ModelViewSet):
    queryset = Mark.objects.none()
    serializer_class = MarkSerializer
    permission_classes = [MarkAccessPermission]

    def get_queryset(self):
        user = self.request.user

        if not user.is_authenticated:
            return Mark.objects.none()

        try:
            role = user.profile.role
        except Exception:
            return Mark.objects.none()

        if role == 'student':
            return Mark.objects.filter(
                submission__student=user
            )

        if role == 'lecturer':
            return Mark.objects.filter(
                submission__assignment__course__lecturer=user
            ).distinct()

        return Mark.objects.none()

    def perform_create(self, serializer):
        submission = serializer.validated_data['submission']

        if submission.assignment.course.lecturer_id != self.request.user.id:
            raise PermissionDenied(
                'You can only mark submissions for courses assigned to you.'
            )

        serializer.save(lecturer=self.request.user)

    def perform_update(self, serializer):
        submission = serializer.validated_data.get(
            'submission',
            serializer.instance.submission
        )

        if submission.assignment.course.lecturer_id != self.request.user.id:
            raise PermissionDenied(
                'You can only manage marks for submissions in your own courses.'
            )

        serializer.save(lecturer=self.request.user)
