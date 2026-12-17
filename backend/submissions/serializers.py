
from rest_framework import serializers
from .models import Submission, Mark


class SubmissionSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Submission
        fields = '__all__'
        read_only_fields = ['student', 'submitted_at']


class MarkSerializer(serializers.ModelSerializer):
    lecturer = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = Mark
        fields = '__all__'
        read_only_fields = ['lecturer', 'marked_at']
