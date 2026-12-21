
from rest_framework import viewsets
from rest_framework.permissions import IsAdminUser, AllowAny, SAFE_METHODS
from rest_framework.exceptions import PermissionDenied

from users.permissions import IsActiveAccount

from .models import Department, Programme, AcademicYear, CourseEnrolment
from .serializers import (
    DepartmentSerializer,
    ProgrammeSerializer,
    AcademicYearSerializer,
    CourseEnrolmentSerializer,
)


class DepartmentViewSet(viewsets.ModelViewSet):
    queryset = Department.objects.all()
    serializer_class = DepartmentSerializer

    def get_permissions(self):
        if self.request.method in SAFE_METHODS:
            return [AllowAny()]
        return [IsAdminUser()]


class ProgrammeViewSet(viewsets.ModelViewSet):
    queryset = Programme.objects.all()
    serializer_class = ProgrammeSerializer

    def get_permissions(self):
        if self.request.method in SAFE_METHODS:
            return [AllowAny()]
        return [IsAdminUser()]

    def get_queryset(self):
        queryset = super().get_queryset()
        department_id = self.request.query_params.get('department')
        if department_id:
            queryset = queryset.filter(department_id=department_id)
        return queryset


class AcademicYearViewSet(viewsets.ModelViewSet):
    queryset = AcademicYear.objects.all()
    serializer_class = AcademicYearSerializer
    permission_classes = [IsAdminUser]


class CourseEnrolmentViewSet(viewsets.ModelViewSet):
    queryset = CourseEnrolment.objects.select_related(
        'student',
        'course',
        'academic_year',
        'course__lecturer',
    ).all()
    serializer_class = CourseEnrolmentSerializer

    def get_permissions(self):
        if self.request.user.is_staff or self.request.user.is_superuser:
            return [IsAdminUser()]

        return [IsActiveAccount()]

    def get_queryset(self):
        user = self.request.user

        if user.is_staff or user.is_superuser:
            return self.queryset

        try:
            profile = user.profile
        except Exception:
            return CourseEnrolment.objects.none()

        if profile.role == 'student':
            return self.queryset.filter(student=user)

        return CourseEnrolment.objects.none()

    def create(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can create course enrolments.'
            )
        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can update course enrolments.'
            )
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can update course enrolments.'
            )
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can delete course enrolments.'
            )
        return super().destroy(request, *args, **kwargs)
