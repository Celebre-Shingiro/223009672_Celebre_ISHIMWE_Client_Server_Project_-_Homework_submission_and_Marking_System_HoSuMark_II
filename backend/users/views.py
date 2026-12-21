
import logging

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.utils.text import slugify

from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import (
    IsAuthenticated,
    IsAdminUser,
    AllowAny,
)
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken

from .models import Profile
from .permissions import IsActiveAccount
from .serializers import (
    ProfileSerializer,
    ChangePasswordSerializer,
    UserRegistrationSerializer,
)

logger = logging.getLogger(__name__)


class RegistrationConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = (
        'A registration with these details already exists. '
        'Check the identifiers and try again.'
    )
    default_code = 'registration_conflict'


class ProfileViewSet(viewsets.ModelViewSet):
    queryset = Profile.objects.select_related(
        'user', 'department', 'programme'
    ).all()
    serializer_class = ProfileSerializer

    def get_permissions(self):
        if getattr(self, 'action', None) == 'approve':
            return [IsAdminUser()]

        if self.request.user.is_staff or self.request.user.is_superuser:
            return [IsAdminUser()]

        return [IsActiveAccount()]

    def get_queryset(self):
        user = self.request.user

        if user.is_staff or user.is_superuser:
            return Profile.objects.select_related(
                'user', 'department', 'programme'
            ).all()

        return Profile.objects.select_related(
            'user', 'department', 'programme'
        ).filter(user=user)

    def create(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can register profiles.'
            )
        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can update profiles.'
            )
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can update profiles.'
            )
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied(
                'Only administrators can delete profiles.'
            )
        return super().destroy(request, *args, **kwargs)

    @action(
        detail=True,
        methods=['post'],
        permission_classes=[IsAdminUser],
    )
    def approve(self, request, pk=None):
        profile = self.get_object()
        if profile.user.is_active:
            return Response(
                {'message': 'This account has already been approved.'},
                status=status.HTTP_200_OK
            )

        profile.user.is_active = True
        profile.user.save(update_fields=['is_active'])
        return Response(
            {'message': 'Account approved successfully.'},
            status=status.HTTP_200_OK
        )


class RegisterUserView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'register'

    def generate_username(self, first_name, last_name):
        base = slugify(
            f'{first_name}_{last_name}'
        ).replace('-', '_')

        if not base:
            base = 'hosumark_user'

        username = base[:140]
        candidate = username
        counter = 1

        while User.objects.filter(username=candidate).exists():
            candidate = f'{username}_{counter}'
            counter += 1

        return candidate

    def post(self, request):
        serializer = UserRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data

        username = self.generate_username(
            data['first_name'],
            data['last_name']
        )

        try:
            with transaction.atomic():

                user = User.objects.create_user(
                    username=username,
                    email=data.get('email', ''),
                    first_name=data['first_name'],
                    last_name=data['last_name'],
                    password=data['password'],
                    is_active=False
                )

                Profile.objects.create(
                    user=user,
                    role=data['role'],
                    student_id=data.get('student_id') or None,
                    staff_id=data.get('staff_id') or None,
                    department=data['department'],
                    programme=data.get('programme'),
                    year_of_study=data.get('year_of_study'),
                    academic_status=data['academic_status'],
                    must_change_password=False
                )

        except IntegrityError as exc:
            logger.exception(
                'HoSumark account registration failed.'
            )
            raise RegistrationConflict() from exc

        return Response({
            'message': (
                f'{data["role"].capitalize()} registration submitted. '
                'An administrator must approve your account before you can sign in.'
            ),
            'username': username,
            'role': data['role'],
            'is_approved': False,
            'must_change_password': False
        }, status=status.HTTP_201_CREATED)


class LoginView(ObtainAuthToken):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'

    def post(self, request, *args, **kwargs):
        username = request.data.get('username')
        password = request.data.get('password')
        if username and password:
            pending_user = User.objects.filter(
                username=username,
                is_active=False
            ).first()
            if pending_user and pending_user.check_password(password):
                return Response(
                    {
                        'detail': (
                            'Your account is awaiting administrator approval.'
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN
                )

        serializer = self.serializer_class(
            data=request.data,
            context={'request': request}
        )

        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data['user']

        if user.is_staff or user.is_superuser:
            role = 'admin'
            must_change_password = False
        else:
            try:
                profile = user.profile
            except Profile.DoesNotExist:
                return Response(
                    {
                        'error': (
                            'Your account has no academic profile. '
                            'Contact the administrator.'
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN
                )

            if profile.academic_status != 'active':
                return Response(
                    {
                        'error': (
                            'Your academic account is not active. '
                            'Please contact the administrator.'
                        )
                    },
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

        try:
            profile = user.profile
            profile.must_change_password = False
            profile.save(update_fields=['must_change_password'])
        except Profile.DoesNotExist:
            pass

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
