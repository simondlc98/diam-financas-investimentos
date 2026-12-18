import re
from decimal import Decimal

from ...models import UserProfile

TICKER_REGEX = re.compile(r"^[A-Z0-9.\-^=]{1,20}$")
MAX_NUMERIC_VALUE = Decimal("1000000000")


def get_or_create_profile(user):
    cached = getattr(user, "_cached_profile", None)
    if cached is not None:
        return cached
    try:
        profile = user.profile
    except UserProfile.DoesNotExist:
        profile, _ = UserProfile.objects.get_or_create(user=user)
    user._cached_profile = profile
    return profile
