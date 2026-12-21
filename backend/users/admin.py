
from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User
from django import forms

from .models import Profile


class AdminUserCreationForm(UserCreationForm):
    first_name = forms.CharField(max_length=150)
    last_name = forms.CharField(max_length=150)
    email = forms.EmailField(required=False)

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ('username', 'first_name', 'last_name', 'email')


class ProfileInline(admin.StackedInline):
    model = Profile
    can_delete = False
    extra = 1
    max_num = 1

    fields = (
        'role',
        'student_id',
        'staff_id',
        'department',
        'programme',
        'year_of_study',
        'academic_status',
    )


class CustomUserAdmin(UserAdmin):
    inlines = (ProfileInline,)
    add_form = AdminUserCreationForm

    add_fieldsets = (
        (None, {
            'classes': ('wide',),
            'fields': (
                'username',
                'first_name',
                'last_name',
                'email',
                'password1',
                'password2',
            ),
        }),
    )

    def save_model(self, request, obj, form, change):
        if not change:
            obj.is_active = False
        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)

        if not change:
            messages.success(
                request,
                'Account created inactive. Approve it from the HoSumark dashboard '
                'after reviewing the account.'
            )


admin.site.unregister(User)
admin.site.register(User, CustomUserAdmin)
