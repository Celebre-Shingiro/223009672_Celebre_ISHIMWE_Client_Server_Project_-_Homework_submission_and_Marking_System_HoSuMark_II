
from django.urls import path, include
from rest_framework.routers import DefaultRouter

from users.views import (
    ProfileViewSet,
    LoginView,
    LogoutView,
    ChangePasswordView,
    RegisterUserView,
)

from assignments.views import CourseViewSet, AssignmentViewSet
from submissions.views import SubmissionViewSet, MarkViewSet

from academics.views import (
    DepartmentViewSet,
    ProgrammeViewSet,
    AcademicYearViewSet,
    CourseEnrolmentViewSet,
)


router = DefaultRouter()

router.register('profiles', ProfileViewSet)
router.register('courses', CourseViewSet)
router.register('assignments', AssignmentViewSet)
router.register('submissions', SubmissionViewSet)
router.register('marks', MarkViewSet)

router.register('departments', DepartmentViewSet)
router.register('programmes', ProgrammeViewSet)
router.register('academic-years', AcademicYearViewSet)
router.register('course-enrolments', CourseEnrolmentViewSet)


urlpatterns = [
    path('auth/login/', LoginView.as_view()),
    path('auth/logout/', LogoutView.as_view()),
    path('auth/change-password/', ChangePasswordView.as_view()),

    path('auth/register/', RegisterUserView.as_view()),

    path('', include(router.urls)),
]
