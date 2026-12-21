
import logging
import uuid

from django.db.models import Count

from rest_framework import viewsets
from rest_framework.permissions import IsAdminUser, BasePermission
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from .models import Course, Assignment
from .serializers import CourseSerializer, AssignmentSerializer

from academics.models import CourseEnrolment
from users.permissions import HasCompletedFirstLogin
from users.models import Profile

from submissions.models import Submission

from config.storage_service import (
    upload_pdf,
    create_download_url,
    delete_pdf,
)


logger = logging.getLogger(__name__)


class IsLecturerOrStudent(BasePermission):
    """Only lecturers and students who completed first login can access assignments."""

    def has_permission(self, request, view):
        if not HasCompletedFirstLogin().has_permission(request, view):
            return False

        try:
            role = request.user.profile.role
        except Profile.DoesNotExist:
            return False

        if role not in ['lecturer', 'student']:
            return False

        if request.method in ['GET', 'HEAD', 'OPTIONS']:
            return True

        return role == 'lecturer'

    
class IsLecturerReadOnly(BasePermission):
    def has_permission(self, request, view):
        if not HasCompletedFirstLogin().has_permission(request, view):
            return False

        try:
            role = request.user.profile.role
        except Profile.DoesNotExist:
            return False

        return role == 'lecturer' and request.method in [
            'GET', 'HEAD', 'OPTIONS'
        ]




class CourseViewSet(viewsets.ModelViewSet):
    queryset = Course.objects.all()
    serializer_class = CourseSerializer

    def get_permissions(self):
        if self.request.user.is_staff or self.request.user.is_superuser:
            return [IsAdminUser()]

        return [IsLecturerReadOnly()]

    def get_queryset(self):
        user = self.request.user

        if user.is_staff or user.is_superuser:
            return Course.objects.all()

        return Course.objects.filter(lecturer=user)

    def create(self, request, *args, **kwargs):
        if not request.user.is_staff and not request.user.is_superuser:
            raise PermissionDenied(
                "Only administrators can create courses."
            )
        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        if not request.user.is_staff and not request.user.is_superuser:
            raise PermissionDenied(
                "Only administrators can update courses."
            )
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        if not request.user.is_staff and not request.user.is_superuser:
            raise PermissionDenied(
                "Only administrators can update courses."
            )
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if not request.user.is_staff and not request.user.is_superuser:
            raise PermissionDenied(
                "Only administrators can delete courses."
            )
        return super().destroy(request, *args, **kwargs)



class AssignmentViewSet(viewsets.ModelViewSet):
    queryset = Assignment.objects.none()
    serializer_class = AssignmentSerializer
    permission_classes = [IsLecturerOrStudent]

    def get_queryset(self):
        user = self.request.user

        if not user.is_authenticated:
            return Assignment.objects.none()

        try:
            role = user.profile.role
        except Profile.DoesNotExist:
            return Assignment.objects.none()

        if role == 'lecturer':
            return Assignment.objects.filter(
                course__lecturer=user
            ).select_related('course').annotate(
                submission_total=Count('submission')
            ).order_by('-created_at')

        if role == 'student':
            enrolled_courses = CourseEnrolment.objects.filter(
                student=user,
                status='active'
            ).values_list('course_id', flat=True)

            return Assignment.objects.filter(
                course_id__in=enrolled_courses,
                is_archived=False
            ).select_related('course').order_by('deadline')

        return Assignment.objects.none()

    def perform_create(self, serializer):
        course = serializer.validated_data['course']

        if course.lecturer_id != self.request.user.id:
            raise PermissionDenied(
                'You can only create assignments for courses assigned to you.'
            )

        serializer.save(lecturer=self.request.user)

    def perform_update(self, serializer):
        assignment = serializer.instance

        if assignment.is_archived:
            raise PermissionDenied(
                'Archived assignments cannot be edited.'
            )

        course = serializer.validated_data.get(
            'course',
            assignment.course
        )

        if course.lecturer_id != self.request.user.id:
            raise PermissionDenied(
                'You can only manage assignments for your own courses.'
            )

        if (
            course.id != assignment.course_id
            and Submission.objects.filter(
                assignment=assignment
            ).exists()
        ):
            raise ValidationError(
                'You cannot change the course after students have submitted work.'
            )

        serializer.save()

    @action(
        detail=True,
        methods=['post'],
        url_path='upload-pdf',
        parser_classes=[MultiPartParser, FormParser]
    )
    def upload_assignment_pdf(self, request, pk=None):
        assignment = self.get_object()

        if assignment.is_archived:
            raise PermissionDenied(
                'You cannot upload a PDF to an archived assignment.'
            )

        uploaded_file = request.FILES.get('file')

        if not uploaded_file:
            raise ValidationError({
                'file': 'Please provide a PDF file.'
            })

        storage_path = (
            f"assignments/{assignment.id}/"
            f"{uuid.uuid4().hex}.pdf"
        )

        try:
            upload_pdf(uploaded_file, storage_path)
        except ValueError as error:
            raise ValidationError({'file': str(error)})

        old_path = assignment.pdf_file_path

        assignment.pdf_file_path = storage_path
        assignment.pdf_original_name = uploaded_file.name

        assignment.save(update_fields=[
            'pdf_file_path',
            'pdf_original_name'
        ])

        if old_path and old_path.startswith('assignments/'):
            try:
                delete_pdf(old_path)
            except Exception:
                # The new PDF is already saved.
                # An old storage file may need manual cleanup.
                pass

        return Response({
            'message': 'Assignment PDF uploaded successfully.',
            'file_name': assignment.pdf_original_name
        }, status=201)

    @action(
        detail=True,
        methods=['get'],
        url_path='download-pdf'
    )
    def download_assignment_pdf(self, request, pk=None):
        assignment = self.get_object()

        if not assignment.pdf_file_path:
            raise ValidationError(
                'No PDF has been uploaded for this assignment.'
            )

        download_url = create_download_url(
            assignment.pdf_file_path
        )

        return Response({
            'file_name': assignment.pdf_original_name,
            'download_url': download_url
        })

    @action(
        detail=True,
        methods=['delete'],
        url_path='delete-pdf'
    )
    def delete_assignment_pdf(self, request, pk=None):
        assignment = self.get_object()

        if assignment.is_archived:
            raise PermissionDenied(
                'You cannot modify an archived assignment.'
            )

        if not assignment.pdf_file_path:
            raise ValidationError(
                'This assignment does not have a PDF.'
            )

        try:
            delete_pdf(assignment.pdf_file_path)
        except Exception:
            logger.warning(
                'Could not remove %s from storage.',
                assignment.pdf_file_path
            )

        assignment.pdf_file_path = None
        assignment.pdf_original_name = None

        assignment.save(update_fields=[
            'pdf_file_path',
            'pdf_original_name'
        ])

        return Response({
            'message': 'Assignment PDF deleted successfully.'
        })

    @action(
        detail=True,
        methods=['post'],
        url_path='archive'
    )
    def archive_assignment(self, request, pk=None):
        assignment = self.get_object()

        if assignment.is_archived:
            raise ValidationError(
                'This assignment is already archived.'
            )

        assignment.is_archived = True

        assignment.save(update_fields=['is_archived'])

        return Response({
            'message': 'Assignment archived successfully.'
        })

    def destroy(self, request, *args, **kwargs):
        assignment = self.get_object()

        if Submission.objects.filter(
            assignment=assignment
        ).exists():
            raise PermissionDenied(
                'This assignment has student submissions and cannot be permanently deleted. Archive it instead.'
            )

        pdf_path = assignment.pdf_file_path
        assignment.delete()

        if pdf_path:
            try:
                delete_pdf(pdf_path)
            except Exception:
                logger.warning('Could not remove %s from storage.', pdf_path)

        return Response({
            'message': 'Assignment permanently deleted successfully.'
        })
