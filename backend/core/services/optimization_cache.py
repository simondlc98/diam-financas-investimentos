from django.core.cache import cache


def get_user_mc_cache_version(user_id):
    key = f"mc_opt_ver:{user_id}"
    cache.add(key, 1, timeout=None)
    return cache.get(key, 1)


def bump_user_mc_cache_version(user_id):
    key = f"mc_opt_ver:{user_id}"
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 2, timeout=None)
