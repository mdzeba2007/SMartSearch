import hmac
import os
import threading
import time
from collections import defaultdict, deque

from fastapi import Header, HTTPException, Request


def get_int_env(name: str, default: int) -> int:
    """Read a positive integer environment variable with a safe fallback."""
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
        return value if value > 0 else default
    except ValueError:
        return default


def get_client_ip(request: Request) -> str:
    """Extract the caller IP address, respecting reverse-proxy headers."""
    forwarded_for = request.headers.get("x-forwarded-for", "").strip()
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def verify_access_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> str:
    """Require a valid shared invite key unless explicitly disabled for local dev."""
    expected_key = os.getenv("APP_ACCESS_KEY", "").strip()
    dev_disable_auth = os.getenv("DEV_DISABLE_AUTH", "").strip().lower() in {
        "1",
        "true",
        "yes",
    }

    if not expected_key:
        if dev_disable_auth:
            return "dev"
        raise HTTPException(
            status_code=503,
            detail="Server access key is not configured.",
        )

    if not x_api_key or not hmac.compare_digest(x_api_key.strip(), expected_key):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing invite key.",
        )

    return "authorized"


class SlidingWindowRateLimiter:
    """In-memory thread-safe sliding-window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._last_cleanup = time.monotonic()

    def reset(self) -> None:
        """Clear all recorded request timestamps (useful in tests)."""
        with self._lock:
            self._buckets.clear()
            self._last_cleanup = time.monotonic()

    def _prune_stale_buckets(self, now: float, max_window: int) -> None:
        if now - self._last_cleanup < 300:
            return
        stale_keys = [
            key
            for key, timestamps in self._buckets.items()
            if not timestamps or (now - timestamps[-1]) >= max_window
        ]
        for key in stale_keys:
            del self._buckets[key]
        self._last_cleanup = now

    def check_and_record(
        self,
        bucket_key: str,
        limits: list[tuple[int, int, str]],
    ) -> None:
        """Validate all (max_requests, window_seconds, message) rules before recording."""
        now = time.monotonic()
        max_window = max(window for _, window, _ in limits)

        with self._lock:
            self._prune_stale_buckets(now, max_window)
            timestamps = self._buckets[bucket_key]

            while timestamps and (now - timestamps[0]) >= max_window:
                timestamps.popleft()

            for max_requests, window_seconds, message in limits:
                cutoff = now - window_seconds
                recent_timestamps = [ts for ts in timestamps if ts > cutoff]
                if len(recent_timestamps) >= max_requests:
                    oldest_in_window = recent_timestamps[0]
                    retry_after = max(
                        1, int(window_seconds - (now - oldest_in_window)) + 1
                    )
                    raise HTTPException(
                        status_code=429,
                        detail=f"{message} Try again in {retry_after}s.",
                        headers={"Retry-After": str(retry_after)},
                    )

            timestamps.append(now)


rate_limiter = SlidingWindowRateLimiter()


def enforce_ask_limits(request: Request) -> None:
    """Apply per-IP and global usage limits to /ask."""
    client_ip = get_client_ip(request)
    per_minute = get_int_env("RATE_LIMIT_ASK_PER_MINUTE", 10)
    per_day = get_int_env("RATE_LIMIT_ASK_PER_DAY", 100)
    global_daily = get_int_env("GLOBAL_DAILY_ASK_LIMIT", 500)

    rate_limiter.check_and_record(
        f"ask:ip:{client_ip}",
        [
            (per_minute, 60, "Too many questions per minute."),
            (per_day, 86400, "Daily question limit reached for this user."),
        ],
    )
    rate_limiter.check_and_record(
        "ask:global",
        [
            (global_daily, 86400, "Server daily AI quota reached."),
        ],
    )


def enforce_ingest_limits(request: Request) -> None:
    """Apply per-IP usage limits to /ingest."""
    client_ip = get_client_ip(request)
    per_minute = get_int_env("RATE_LIMIT_INGEST_PER_MINUTE", 6)
    per_day = get_int_env("RATE_LIMIT_INGEST_PER_DAY", 50)

    rate_limiter.check_and_record(
        f"ingest:ip:{client_ip}",
        [
            (per_minute, 60, "Too many context captures per minute."),
            (per_day, 86400, "Daily context capture limit reached."),
        ],
    )
