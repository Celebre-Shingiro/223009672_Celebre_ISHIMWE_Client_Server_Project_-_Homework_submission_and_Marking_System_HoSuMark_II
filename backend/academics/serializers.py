
from rest_framework import serializers
from .models import Department, Programme, AcademicYear, CourseEnrolment
from users.models import Profile


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = '__all__'


class ProgrammeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Programme
        fields = '__all__'


class AcademicYearSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicYear
        fields = '__all__'

    def validate(self, attrs):
        start_date = attrs.get(
            'start_date',
            getattr(self.instance, 'start_date', None)
        )
        end_date = attrs.get(
            'end_date',
            getattr(self.instance, 'end_date', None)
        )

        if start_date and end_date and start_date >= end_date:
            raise serializers.ValidationError(
                "The academic year's end date must be after its start date."
            )

        is_current = attrs.get(
            'is_current',
            getattr(self.instance, 'is_current', False)
        )

        if is_current:
            existing = AcademicYear.objects.filter(is_current=True)

            if self.instance:
                existing = existing.exclude(pk=self.instance.pk)

            if existing.exists():
                raise serializers.ValidationError(
                    "Only one academic year can be marked as current."
                )

        return attrs


class CourseEnrolmentSerializer(serializers.ModelSerializer):
    course_name = serializers.CharField(
        source='course.name',
        read_only=True
    )

    course_code = serializers.CharField(
        source='course.course_code',
        read_only=True
    )

    course_year_of_study = serializers.IntegerField(
        source='course.year_of_study',
        read_only=True
    )

    lecturer_name = serializers.SerializerMethodField()

    academic_year_name = serializers.SerializerMethodField()

    class Meta:
        model = CourseEnrolment
        fields = '__all__'

    def get_lecturer_name(self, obj):
        lecturer = obj.course.lecturer
        return lecturer.get_full_name() or lecturer.username

    def get_academic_year_name(self, obj):
        return str(obj.academic_year)

    def validate(self, attrs):
        student = attrs.get(
            'student',
            getattr(self.instance, 'student', None)
        )

        course = attrs.get(
            'course',
            getattr(self.instance, 'course', None)
        )

        status = attrs.get(
            'status',
            getattr(self.instance, 'status', 'active')
        )

        if not student or not course:
            return attrs

        try:
            profile = student.profile
        except Profile.DoesNotExist:
            raise serializers.ValidationError({
                'student': 'This user does not have an academic profile.'
            })

        if profile.role != 'student':
            raise serializers.ValidationError({
                'student': 'Only student accounts can be enrolled in courses.'
            })

        if status == 'active':
            if profile.academic_status != 'active':
                raise serializers.ValidationError({
                    'student': 'This student account is not academically active.'
                })

            if profile.year_of_study != course.year_of_study:
                raise serializers.ValidationError({
                    'course': (
                        'This course does not match the student’s '
                        'current year of study.'
                    )
                })

        return attrs
