
from rest_framework import serializers

from .models import Course, Assignment


class CourseSerializer(serializers.ModelSerializer):
    lecturer = serializers.PrimaryKeyRelatedField(
        queryset=Course._meta.get_field(
            'lecturer'
        ).remote_field.model.objects.filter(
            profile__role='lecturer'
        )
    )

    class Meta:
        model = Course
        fields = '__all__'


class AssignmentSerializer(serializers.ModelSerializer):
    lecturer = serializers.PrimaryKeyRelatedField(
        read_only=True
    )

    class Meta:
        model = Assignment
        fields = '__all__'

        read_only_fields = [
            'lecturer',
            'created_at',
            'pdf_file_path',
            'pdf_original_name',
            'is_archived',
        ]
