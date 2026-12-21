from rest_framework import serializers

from .models import Submission, Mark, MarkHistory


def display_name(user):
    return user.get_full_name() or user.username


class SubmissionSerializer(serializers.ModelSerializer):
    student = serializers.PrimaryKeyRelatedField(read_only=True)
    student_name = serializers.SerializerMethodField()
    student_username = serializers.CharField(
        source='student.username',
        read_only=True
    )

    assignment_title = serializers.CharField(
        source='assignment.title',
        read_only=True
    )

    assignment_deadline = serializers.DateTimeField(
        source='assignment.deadline',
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

    is_marked = serializers.SerializerMethodField()

    class Meta:
        model = Submission
        # file_path is the private storage location, so it is not exposed.
        exclude = ['file_path']
        read_only_fields = [
            'student',
            'submitted_at',
        ]

    def get_student_name(self, obj):
        return display_name(obj.student)

    def get_is_marked(self, obj):
        return hasattr(obj, 'mark')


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

    max_score = serializers.DecimalField(
        source='submission.assignment.max_score',
        max_digits=6,
        decimal_places=2,
        read_only=True
    )

    class Meta:
        model = Mark
        fields = '__all__'
        read_only_fields = [
            'lecturer',
            'marked_at',
            'updated_at',
        ]

    def get_student_name(self, obj):
        return display_name(obj.submission.student)

    def validate(self, attrs):
        if self.instance is not None:
            new_submission = attrs.get('submission')

            if new_submission and new_submission.pk != self.instance.submission_id:
                raise serializers.ValidationError({
                    'submission': 'A mark cannot be moved to another submission.'
                })

            submission = self.instance.submission
        else:
            submission = attrs['submission']

        score = attrs.get('score')
        max_score = submission.assignment.max_score

        if score is not None and score > max_score:
            raise serializers.ValidationError({
                'score': f'The score cannot be higher than {max_score:g}.'
            })

        return attrs


class MarkHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = MarkHistory
        fields = [
            'id',
            'previous_score',
            'previous_feedback',
            'changed_by_name',
            'changed_at',
        ]

    def get_changed_by_name(self, obj):
        return display_name(obj.changed_by)
