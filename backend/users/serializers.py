
from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password

from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    first_name = serializers.CharField(source='user.first_name', read_only=True)
    last_name = serializers.CharField(source='user.last_name', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)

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
    new_password = serializers.CharField(
        write_only=True,
        min_length=8
    )

    confirm_password = serializers.CharField(
        write_only=True
    )

    def validate(self, attrs):
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({
                'confirm_password': 'The passwords do not match.'
            })

        user = self.context['request'].user

        validate_password(attrs['new_password'], user=user)

        return attrs
