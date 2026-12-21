from django.contrib.auth.models import User
from django.db.models import Max
from django.utils import timezone
from rest_framework import serializers

from .models import Course, Assignment


class CourseSerializer(serializers.ModelSerializer):
    lecturer = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(profile__role='lecturer')
    )

    lecturer_name = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = '__all__'

    def get_lecturer_name(self, obj):
        return obj.lecturer.get_full_name() or obj.lecturer.username


class AssignmentSerializer(serializers.ModelSerializer):
    lecturer = serializers.PrimaryKeyRelatedField(read_only=True)

    course_name = serializers.CharField(
        source='course.name',
        read_only=True
    )

    course_code = serializers.CharField(
        source='course.course_code',
        read_only=True
    )

    # The storage path stays on the server. The frontend only needs to
    # know whether a PDF exists, and downloads it through a signed link.
    has_pdf = serializers.SerializerMethodField()
    submission_count = serializers.SerializerMethodField()

    class Meta:
        model = Assignment
        exclude = ['pdf_file_path']
        read_only_fields = [
            'lecturer',
            'created_at',
            'pdf_original_name',
            'is_archived',
        ]

    def get_has_pdf(self, obj):
        return bool(obj.pdf_file_path)

    def get_submission_count(self, obj):
        annotated = getattr(obj, 'submission_total', None)

        if annotated is not None:
            return annotated

        return obj.submission_set.count()

    def validate(self, attrs):
        deadline = attrs.get('deadline')

        deadline_changed = (
            deadline is not None
            and (
                self.instance is None
                or deadline != self.instance.deadline
            )
        )

        if deadline_changed and deadline <= timezone.now():
            raise serializers.ValidationError({
                'deadline': 'The deadline must be in the future.'
            })

        max_score = attrs.get('max_score')

        if self.instance is not None and max_score is not None:
            highest = self.instance.submission_set.filter(
                mark__isnull=False
            ).aggregate(
                highest=Max('mark__score')
            )['highest']

            if highest is not None and max_score < highest:
                raise serializers.ValidationError({
                    'max_score': (
                        f'A student has already scored {highest}. '
                        'The maximum score cannot be lower than that.'
                    )
                })

        return attrs
