import pytest
from django.core.cache import cache


@pytest.fixture(autouse=True)
def clear_django_cache():
    """Reset LocMemCache between tests so DRF AnonRateThrottle counts never
    bleed across unrelated test cases in a full pytest run."""
    cache.clear()
    yield
    cache.clear()
