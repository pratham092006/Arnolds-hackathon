"""C3 URL heuristics and optional WHOIS/TLS probes.

analyse() plugs into the checker's existing hook without network calls. Background
enrichment can supply WHOIS text and call tls_reason(). No HTTP requests or redirect
following: unknown URL paths can contain victim identifiers or tracking tokens.
"""

import ipaddress
import re
import shutil
import socket
import ssl
import subprocess
from datetime import UTC, datetime
from difflib import SequenceMatcher
from urllib.parse import urlsplit

TRUSTED_DOMAINS = (
    "sbi.co.in",
    "onlinesbi.sbi",
    "hdfcbank.com",
    "icicibank.com",
    "axisbank.com",
    "cybercrime.gov.in",
    "rbi.org.in",
    "uidai.gov.in",
)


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
    if executable is None:
        return None
    try:
        result = subprocess.run([executable, host], capture_output=True, timeout=3, check=False)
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


def analyse(url: str, *, registration: str | None = None, now: datetime | None = None) -> list[str]:
    try:
        host = hostname(url)
    except (ValueError, UnicodeError):
        return ["URL format is invalid or unsupported"]
    reasons = []
    if url.lower().startswith("http://"):
        reasons.append("Link uses unencrypted HTTP")
    trusted = any(host == domain or host.endswith("." + domain) for domain in TRUSTED_DOMAINS)
    if not trusted:
        compact = host.replace("-", "").replace(".", "")
        for domain in TRUSTED_DOMAINS:
            brand = domain.split(".")[0]
            if brand in compact or SequenceMatcher(None, host, domain).ratio() >= 0.82:
                reasons.append(f"Domain resembles {domain} but is not that official domain")
                break
    if "xn--" in host:
        reasons.append("Domain contains internationalised characters; check the spelling carefully")
    if registration:
        age = registration_age_days(registration, now)
        if age is not None and age < 30:
            reasons.append(f"Domain registered {age} days ago")
    return reasons
