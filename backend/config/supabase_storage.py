from functools import lru_cache

from decouple import config
from supabase import create_client


@lru_cache(maxsize=1)
def get_supabase():
    """
    Create the Supabase client the first time it is needed.

    Creating it lazily means commands such as `migrate` and the test
    suite do not need real Supabase keys.
    """
    return create_client(
        config('SUPABASE_URL'),
        config('SUPABASE_SERVICE_ROLE_KEY'),
    )
