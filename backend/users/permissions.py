from rest_framework.permissions import IsAuthenticated

from .models import Profile


class IsActiveAccount(IsAuthenticated):
    """
    Authenticated users whose academic account is still active.

    Administrators are always allowed. Everyone else needs a profile and
    an `active` academic status, so a student who is suspended after
    logging in loses access immediately instead of when the token expires.
    """

    message = 'Your academic account is not active.'

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False

        user = request.user

        if user.is_staff or user.is_superuser:
            return True

        try:
            profile = user.profile
        except Profile.DoesNotExist:
            self.message = 'Your account has no academic profile.'
            return False

        if profile.academic_status != 'active':
            self.message = (
                'Your academic account is not active. '
                'Please contact the administrator.'
            )
            return False

        return True


class HasCompletedFirstLogin(IsActiveAccount):
    """
    Active accounts that have already replaced their temporary password.
    """

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False

        user = request.user

        if user.is_staff or user.is_superuser:
            return True

        if user.profile.must_change_password:
            self.message = 'Please change your temporary password first.'
            return False

        return True
