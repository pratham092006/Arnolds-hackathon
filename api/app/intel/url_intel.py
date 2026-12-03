"""C3 URL heuristics and optional WHOIS/TLS probes.

analyse() runs offline by default. URL_INTEL_NETWORK=true enables optional WHOIS,
verified TLS and HEAD redirect checks with one-hour caching. Network destinations
are pinned to public DNS results and every redirect is revalidated.
"""

import http.client
import ipaddress
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urljoin, urlsplit

TRUSTED_DOMAINS = tuple(Path(__file__).with_name("trusted_domains.txt").read_text().splitlines())
SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "cutt.ly", "is.gd", "rb.gy"}
_cache = {}
_cache_lock = threading.Lock()


def _distance(left: str, right: str) -> int:
    previous = list(range(len(right) + 1))
    for i, a in enumerate(left, 1):
        current = [i]
        for j, b in enumerate(right, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a != b)))
        previous = current
    return previous[-1]


def hostname(url: str) -> str:
    if len(url) > 2048 or any(ord(c) < 32 for c in url):
        raise ValueError("Invalid URL")
    parsed = urlsplit(url if "://" in url else "https://" + url)
    if parsed.scheme not in {"http", "https"} or parsed.username or parsed.password:
        raise ValueError("Only HTTP(S) URLs without credentials are supported")
    if parsed.port not in (None, 80, 443):
        raise ValueError("Only standard web ports are supported")
    host = (parsed.hostname or "").rstrip(".").encode("idna").decode("ascii").lower()
    if len(host) > 253 or not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host):
        raise ValueError("Invalid hostname")
    if any(
        not label or len(label) > 63 or label.startswith("-") or label.endswith("-")
        for label in host.split(".")
    ):
        raise ValueError("Invalid hostname")
    return host


def registration_age_days(whois_text: str, now: datetime | None = None) -> int | None:
    """Parse known registration-date labels; unknown data stays unknown."""
    dates = []
    for match in re.finditer(
        r"(?im)^(?:creation date|created|registered on|registration time):\s*(\d{4}-\d{2}-\d{2})",
        whois_text,
    ):
        try:
            dates.append(datetime.fromisoformat(match[1]).replace(tzinfo=UTC))
        except ValueError:
            continue
    if not dates:
        return None
    current = now or datetime.now(UTC)
    if current.tzinfo is None:
        current = current.replace(tzinfo=UTC)
    age = (current - min(dates)).days
    return age if age >= 0 else None


def whois_text(url: str) -> str | None:
    """Optional installed WHOIS client, with a fixed timeout and validated argument."""
    host = hostname(url)
    if host == "localhost" or "." not in host:
        return None
    executable = shutil.which("whois")
    command = (
        [executable, host]
        if executable
        else [
            sys.executable,
            "-c",
            (
                "import sys,whois; d=whois.whois(sys.argv[1]).creation_date; "
                "d=min(d) if isinstance(d,list) else d; "
                "print('Creation Date: '+d.isoformat() if d else '')"
            ),
            host,
        ]
    )
    try:
        result = subprocess.run(command, capture_output=True, timeout=3, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return (
        result.stdout[:262144].decode("utf-8", errors="replace") if result.returncode == 0 else None
    )


def tls_reason(url: str) -> str | None:
    """Verified TLS probe pinned to a public DNS result; never connects to private IPs.

    None means no negative finding (including unavailable network), not proof of safety.
    The caller should run this in a bounded background worker; system DNS lookup time
    depends on the operating system resolver.
    """
    host = hostname(url)
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
            return "URL resolves to a private or reserved address; network check blocked"
        address = addresses[0][4][0]
        with (
            socket.create_connection((address, 443), timeout=3) as sock,
            ssl.create_default_context().wrap_socket(sock, server_hostname=host),
        ):
            pass
    except ssl.SSLCertVerificationError:
        return "HTTPS certificate validation failed"
    except OSError:
        return None
    return None


def _head_location(url: str) -> str | None:
    """HEAD over a socket pinned to a validated public address; never read a body."""
    host = hostname(url)
    parsed = urlsplit(url if "://" in url else "https://" + url)
    port = 443 if parsed.scheme == "https" else 80
    addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError("Private or reserved address")
    sock = socket.create_connection((addresses[0][4][0], port), timeout=3)
    connection = http.client.HTTPConnection(host, port, timeout=3)
    try:
        if parsed.scheme == "https":
            sock = ssl.create_default_context().wrap_socket(sock, server_hostname=host)
        connection.sock = sock
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        connection.request("HEAD", path, headers={"Host": host, "User-Agent": "CyberSuraksha/0.1"})
        response = connection.getresponse()
        return (
            response.getheader("Location") if response.status in {301, 302, 303, 307, 308} else None
        )
    finally:
        connection.close()
        sock.close()


def redirect_reasons(url: str) -> list[str]:
    original, current = hostname(url), url
    deadline = time.monotonic() + 3
    try:
        for _ in range(5):
            if time.monotonic() >= deadline:
                break
            location = _head_location(current)
            if not location:
                break
            current = urljoin(current if "://" in current else "https://" + current, location)
            hostname(current)
        if hostname(current) != original:
            return ["Link redirects to another domain"]
    except (OSError, ValueError, http.client.HTTPException):
        pass
    return []


def analyse(url: str, *, registration: str | None = None, now: datetime | None = None) -> list[str]:
    network = os.environ.get("URL_INTEL_NETWORK", "false").lower() == "true"
    key = (url, registration, now, network)
    with _cache_lock:
        cached = _cache.get(key)
        if cached and time.monotonic() - cached[0] < 3600:
            return list(cached[1])
    try:
        host = hostname(url)
    except (ValueError, UnicodeError):
        return ["URL format is invalid or unsupported"]
    reasons = []
    if host in SHORTENERS:
        reasons.append("Shortened link hides the real address")
    if url.lower().startswith("http://"):
        reasons.append("Link uses unencrypted HTTP")
    trusted = any(host == domain or host.endswith("." + domain) for domain in TRUSTED_DOMAINS)
    if not trusted:
        compact = host.replace("-", "").replace(".", "")
        for domain in TRUSTED_DOMAINS:
            brand = domain.split(".")[0]
            if brand in compact or _distance(host, domain) <= 2:
                reasons.append(f"Domain resembles {domain} but is not that official domain")
                break
    if "xn--" in host:
        reasons.append("Domain contains internationalised characters; check the spelling carefully")
    if network:
        registration = registration or whois_text(url)
        reason = tls_reason(url)
        if reason:
            reasons.append(reason)
        reasons.extend(redirect_reasons(url))
    if registration:
        age = registration_age_days(registration, now)
        if age is not None and age < 180:
            reasons.append(f"Domain registered {age} days ago")
    with _cache_lock:
        if len(_cache) >= 2048:
            _cache.clear()
        _cache[key] = (time.monotonic(), tuple(reasons))
    return reasons
