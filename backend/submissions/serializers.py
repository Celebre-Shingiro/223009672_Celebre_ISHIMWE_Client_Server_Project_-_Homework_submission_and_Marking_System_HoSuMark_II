
from rest_framework import serializers

from .models import Submission, Mark


class SubmissionSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(read_only=True)

    student_name = serializers.SerializerMethodField()
    assignment_title = serializers.CharField(
        source='assignment.title',
        read_only=True
    )
    course_name = serializers.CharField(
        source='assignment.course.name',
        read_only=True
    )
    course_code = serializers.CharField(
        source='assignment.course.course_code',
        read_only=True
    )

    class Meta:
        model = Submission
        fields = '__all__'

        read_only_fields = [
            'student',
            'submitted_at',
        ]

    def get_student_name(self, obj):
        return (
            obj.student.get_full_name()
            or obj.student.username
        )


class MarkSerializer(serializers.ModelSerializer):
    lecturer = serializers.PrimaryKeyRelatedField(read_only=True)

    student_name = serializers.SerializerMethodField()
    assignment_title = serializers.CharField(
        source='submission.assignment.title',
        read_only=True
    )
    course_name = serializers.CharField(
        source='submission.assignment.course.name',
        read_only=True
    )
    course_code = serializers.CharField(
        source='submission.assignment.course.course_code',
        read_only=True
    )
    student_username = serializers.CharField(
        source='submission.student.username',
        read_only=True
    )

    class Meta:
        model = Mark
        fields = '__all__'

        read_only_fields = [
            'lecturer',
            'marked_at',
        ]

    def get_student_name(self, obj):
        student = obj.submission.student

        return (
            student.get_full_name()
            or student.username
        )
