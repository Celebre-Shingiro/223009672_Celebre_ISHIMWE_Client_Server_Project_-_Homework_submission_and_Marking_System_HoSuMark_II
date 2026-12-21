
from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.models import User

from academics.models import Department, Programme
from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    is_approved = serializers.BooleanField(
        source='user.is_active',
        read_only=True
    )

    department_name = serializers.CharField(
        source='department.name',
        read_only=True,
        allow_null=True
    )

    programme_name = serializers.CharField(
        source='programme.name',
        read_only=True,
        allow_null=True
    )

    class Meta:
        model = Profile
        fields = [
            'id',
            'user',
            'username',
            'first_name',
            'last_name',
            'email',
            'is_approved',
            'role',
            'student_id',
            'staff_id',
            'department',
            'department_name',
            'programme',
            'programme_name',
            'year_of_study',
            'academic_status',
            'must_change_password',
        ]


class ChangePasswordSerializer(serializers.Serializer):
    """
    Change the signed-in user's password.

    * First login (temporary password): the current password is not asked
      for, because the person has just typed it to sign in.
    * Any later change: the current password is required, so a stolen
      or left-open session cannot be used to take over the account.
    """

    current_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True
    )

    new_password = serializers.CharField(
        write_only=True,
        min_length=8
    )

    confirm_password = serializers.CharField(
        write_only=True
    )

    def validate(self, attrs):
        user = self.context['request'].user

        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({
                'confirm_password': 'The passwords do not match.'
            })

        profile = getattr(user, 'profile', None)
        first_login = bool(profile and profile.must_change_password)

        if not first_login:
            current = attrs.get('current_password', '')

            if not current:
                raise serializers.ValidationError({
                    'current_password': 'Enter your current password.'
                })

            if not user.check_password(current):
                raise serializers.ValidationError({
                    'current_password': 'The current password is incorrect.'
                })

        if user.check_password(attrs['new_password']):
            raise serializers.ValidationError({
                'new_password': (
                    'Choose a password that is different '
                    'from your current one.'
                )
            })

        validate_password(attrs['new_password'], user=user)
        return attrs


class UserRegistrationSerializer(serializers.Serializer):
    ROLE_CHOICES = [
        ('student', 'Student'),
        ('lecturer', 'Lecturer'),
    ]

    STATUS_CHOICES = [
        ('active', 'Active'),
        ('suspended', 'Suspended'),
        ('graduated', 'Graduated'),
    ]

    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    email = serializers.EmailField(
        required=False,
        allow_blank=True
    )
    role = serializers.ChoiceField(choices=ROLE_CHOICES)
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={'input_type': 'password'}
    )
    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={'input_type': 'password'}
    )

    student_id = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True
    )

    staff_id = serializers.CharField(
        max_length=30,
        required=False,
        allow_blank=True
    )

    department = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.all()
    )

    programme = serializers.PrimaryKeyRelatedField(
        queryset=Programme.objects.all(),
        required=False,
        allow_null=True
    )

    year_of_study = serializers.ChoiceField(
        choices=[(1, 'Year 1'), (2, 'Year 2'), (3, 'Year 3'), (4, 'Year 4')],
        required=False,
        allow_null=True
    )

    academic_status = serializers.ChoiceField(
        choices=STATUS_CHOICES,
        default='active'
    )

    def validate_email(self, value):
        if value and User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError(
                'An account with this email address already exists.'
            )
        return value

    def validate_student_id(self, value):
        if value and Profile.objects.filter(student_id=value).exists():
            raise serializers.ValidationError(
                'This student ID is already registered.'
            )
        return value

    def validate_staff_id(self, value):
        if value and Profile.objects.filter(staff_id=value).exists():
            raise serializers.ValidationError(
                'This staff ID is already registered.'
            )
        return value

    def validate(self, attrs):
        if attrs['password'] != attrs['confirm_password']:
            raise serializers.ValidationError({
                'confirm_password': 'The passwords do not match.'
            })

        password_user = User(
            first_name=attrs['first_name'],
            last_name=attrs['last_name'],
            email=attrs.get('email', ''),
        )
        validate_password(attrs['password'], user=password_user)

        role = attrs['role']
        department = attrs['department']
        programme = attrs.get('programme')
        year = attrs.get('year_of_study')

        if role == 'student':
            if not attrs.get('student_id'):
                raise serializers.ValidationError({
                    'student_id': 'Student ID is required.'
                })

            if not programme:
                raise serializers.ValidationError({
                    'programme': 'Programme is required for students.'
                })

            if not year:
                raise serializers.ValidationError({
                    'year_of_study': 'Year of study is required for students.'
                })

            if programme.department_id != department.id:
                raise serializers.ValidationError({
                    'programme': 'The selected programme does not belong to this department.'
                })

            if attrs.get('staff_id'):
                raise serializers.ValidationError({
                    'staff_id': 'Students cannot have a staff ID.'
                })

        elif role == 'lecturer':
            if not attrs.get('staff_id'):
                raise serializers.ValidationError({
                    'staff_id': 'Staff ID is required for lecturers.'
                })

            if attrs.get('student_id') or programme or year:
                raise serializers.ValidationError(
                    'Lecturer accounts cannot have student academic details.'
                )

        return attrs
