"""
Model signals (post_save/post_delete) don't receive the request, but
AuditLog needs `user` and `ip_address` from it. The standard, narrow
pattern for bridging this — used here rather than pulling in a
third-party package for two fields — is a thread-local set by a
lightweight middleware and read by the signal handler. threading.local()
is safe across Django's one-thread-per-request WSGI model; it would need
revisiting (contextvars instead) if this project ever moves to an async
view/ASGI-heavy setup.
"""

import threading

_state = threading.local()


class CurrentRequestMiddleware:
    """Stashes the current request on a thread-local so
    apps/audit/signals.py can attribute AuditLog entries to a user and
    IP without threading `request` through every model save() call."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        _state.request = request
        try:
            response = self.get_response(request)
        finally:
            # Always clear, even on exception, so a later request on a
            # reused worker thread never sees a stale request.
            _state.request = None
        return response


def get_current_user():
    request = getattr(_state, "request", None)
    if request is None:
        return None
    user = getattr(request, "user", None)
    if user is None or not user.is_authenticated:
        return None
    return user


def get_current_ip():
    request = getattr(_state, "request", None)
    if request is None:
        return None
    # X-Forwarded-For first, since production sits behind Render/Railway's
    # proxy (see settings.py's SECURE_PROXY_SSL_HEADER) — REMOTE_ADDR alone
    # would just be the proxy's own address there.
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")
