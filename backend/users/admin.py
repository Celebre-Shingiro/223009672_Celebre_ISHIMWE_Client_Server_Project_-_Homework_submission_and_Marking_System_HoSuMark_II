
from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User
from django import forms
from django.core.mail import send_mail
from django.db import transaction
from django.utils.crypto import get_random_string

from .models import Profile


class TemporaryUserCreationForm(forms.ModelForm):
    email = forms.EmailField(required=True)

    class Meta:
        model = User
        fields = ('username', 'first_name', 'last_name', 'email')

    def clean_email(self):
        email = self.cleaned_data['email'].strip()

        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError(
                'An account with this email address already exists.'
            )

        return email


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

    add_form = TemporaryUserCreationForm

    add_fieldsets = (
        (None, {
            'classes': ('wide',),
            'fields': (
                'username',
                'first_name',
                'last_name',
                'email',
            ),
        }),
    )

    def get_form(self, request, obj=None, **kwargs):
        if obj is None:
            kwargs['form'] = self.add_form

        return super().get_form(request, obj, **kwargs)

    def save_model(self, request, obj, form, change):
        if not change:
            temporary_password = get_random_string(14)
            obj.set_password(temporary_password)
            request.hosumark_temp_password = temporary_password

        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)

        if not change:
            user = form.instance
            temporary_password = request.hosumark_temp_password

            def send_credentials():
                try:
                    sent = send_mail(
                        subject='Welcome to HoSumark System',
                        message=(
                            f'Hello {user.first_name},\n\n'
                            'Your HoSumark account has been created.\n\n'
                            f'Username: {user.username}\n'
                            f'Temporary password: {temporary_password}\n\n'
                            'Please log in and change your password '
                            'when prompted.\n\n'
                            'HoSumark Administration'
                        ),
                        from_email=None,
                        recipient_list=[user.email],
                        fail_silently=False,
                    )

                    if sent != 1:
                        raise RuntimeError('Email was not accepted for delivery.')

                    messages.success(
                        request,
                        f'Account created and login details emailed to {user.email}.'
                    )

                except Exception:
                    user.set_unusable_password()
                    user.save(update_fields=['password'])

                    messages.error(
                        request,
                        'The account was created, but the email could not be sent. '
                        'The account has been disabled until its credentials '
                        'can be reset.'
                    )

            transaction.on_commit(send_credentials)


admin.site.unregister(User)
admin.site.register(User, CustomUserAdmin)
