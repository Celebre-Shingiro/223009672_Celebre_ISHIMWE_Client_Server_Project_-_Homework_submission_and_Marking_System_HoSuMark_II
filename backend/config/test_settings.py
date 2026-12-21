"""
Settings used when running the automated tests.

    python manage.py test --settings=config.test_settings

Uses a throw-away in-memory SQLite database, so the real Supabase
database is never touched.
"""

import os

os.environ['DATABASE_URL'] = 'sqlite:///:memory:'
os.environ.setdefault('SECRET_KEY', 'test-only-secret-key')

from .settings import *  # noqa: E402,F401,F403

DEBUG = False
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': {
        'login': '1000/min',
        'register': '1000/min',
    },
}
