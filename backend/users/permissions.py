
from rest_framework.permissions import IsAuthenticated
from .models import Profile


class HasCompletedFirstLogin(IsAuthenticated):
    """
    Allow access only to authenticated users who have
    completed their first password change.
    """

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False

        user = request.user

        # Administrators do not use the temporary-password process.
        if user.is_staff or user.is_superuser:
            return True

        try:
            profile = user.profile
        except Profile.DoesNotExist:
            return False

        return not profile.must_change_password
