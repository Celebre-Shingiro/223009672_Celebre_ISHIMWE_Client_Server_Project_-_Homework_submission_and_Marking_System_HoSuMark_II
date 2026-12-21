from django.db.models import ProtectedError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler


def hosumark_exception_handler(exc, context):
    """
    Turn "this record is protected" database errors into a readable
    409 Conflict instead of a server error.

    Academic records (courses, assignments, submissions, marks) are
    protected so they cannot be wiped out by deleting a user or a course.
    """
    if isinstance(exc, ProtectedError):
        return Response(
            {
                'detail': (
                    'This record cannot be deleted because other records '
                    'depend on it (for example courses, assignments, '
                    'submissions or marks). Archive or reassign them first.'
                )
            },
            status=status.HTTP_409_CONFLICT,
        )

    return exception_handler(exc, context)
