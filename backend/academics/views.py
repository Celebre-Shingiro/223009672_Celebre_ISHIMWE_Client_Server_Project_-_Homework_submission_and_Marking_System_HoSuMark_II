
from rest_framework import viewsets
from rest_framework.permissions import IsAdminUser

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
    permission_classes = [IsAdminUser]


class ProgrammeViewSet(viewsets.ModelViewSet):
    queryset = Programme.objects.all()
    serializer_class = ProgrammeSerializer
    permission_classes = [IsAdminUser]


class AcademicYearViewSet(viewsets.ModelViewSet):
    queryset = AcademicYear.objects.all()
    serializer_class = AcademicYearSerializer
    permission_classes = [IsAdminUser]


class CourseEnrolmentViewSet(viewsets.ModelViewSet):
    queryset = CourseEnrolment.objects.all()
    serializer_class = CourseEnrolmentSerializer
    permission_classes = [IsAdminUser]
