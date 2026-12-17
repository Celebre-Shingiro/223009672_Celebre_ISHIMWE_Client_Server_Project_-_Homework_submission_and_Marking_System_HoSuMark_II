
from rest_framework import viewsets, status
from rest_framework.permissions import IsAuthenticated, IsAdminUser, AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken

from .models import Profile
from .serializers import ProfileSerializer, ChangePasswordSerializer


class ProfileViewSet(viewsets.ModelViewSet):
    queryset = Profile.objects.all()
    serializer_class = ProfileSerializer
    permission_classes = [IsAdminUser]


class LoginView(ObtainAuthToken):
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.serializer_class(
            data=request.data,
            context={'request': request}
        )

        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data['user']

        # Administrators do not require an academic Profile.
        if user.is_staff or user.is_superuser:
            role = 'admin'
            must_change_password = False
        else:
            try:
                profile = user.profile
            except Profile.DoesNotExist:
                return Response(
                    {'error': 'Your account has no academic profile. Contact the administrator.'},
                    status=status.HTTP_403_FORBIDDEN
                )

            role = profile.role
            must_change_password = profile.must_change_password

        token, created = Token.objects.get_or_create(user=user)

        return Response({
            'token': token.key,
            'user_id': user.id,
            'username': user.username,
            'role': role,
            'must_change_password': must_change_password,
        })


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={'request': request}
        )

        serializer.is_valid(raise_exception=True)

        user = request.user
        new_password = serializer.validated_data['new_password']

        user.set_password(new_password)
        user.save(update_fields=['password'])

        # Clear the first-login password requirement.
        try:
            profile = user.profile
            profile.must_change_password = False
            profile.save(update_fields=['must_change_password'])
        except Profile.DoesNotExist:
            pass

        # Rotate the authentication token.
        Token.objects.filter(user=user).delete()
        new_token = Token.objects.create(user=user)

        return Response({
            'message': 'Password changed successfully.',
            'token': new_token.key,
            'must_change_password': False,
        }, status=status.HTTP_200_OK)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()

        return Response(
            {'message': 'Successfully logged out.'},
            status=status.HTTP_200_OK
        )
