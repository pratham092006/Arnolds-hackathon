import socket
from datetime import UTC, datetime
from unittest.mock import patch

import pytest

from app.intel.url_intel import (
    analyse,
    hostname,
    redirect_reasons,
    registration_age_days,
    tls_reason,
)


def test_lookalikes_and_trusted_subdomains():
    assert "resembles" in analyse("https://sbi.co.in.attacker.com/login")[0]
    assert "resembles" in analyse("hdfc-bank.com")[0]
    assert analyse("https://www.hdfcbank.com") == []
    assert "unencrypted" in analyse("http://example.com")[0]


def test_registration_age_never_invents_a_date():
    now = datetime(2026, 12, 3, tzinfo=UTC)
    assert registration_age_days("Creation Date: 2026-11-30T12:00:00Z", now) == 3
    assert registration_age_days("Updated Date: 2026-12-02", now) is None
    assert registration_age_days("Creation Date: 2027-01-01", now) is None
    assert "3 days" in analyse("example.com", registration="Creation Date: 2026-11-30", now=now)[0]


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "https://user:pass@example.com",
        "https://example.com:8080",
        "https://example.com\nwhois evil",
    ],
)
def test_invalid_urls(url):
    with pytest.raises(ValueError):
        hostname(url)


def test_tls_rejects_mixed_private_and_public_dns_without_connecting():
    results = [
        (socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443)) for ip in ("8.8.8.8", "127.0.0.1")
    ]
    with (
        patch("app.intel.url_intel.socket.getaddrinfo", return_value=results),
        patch("app.intel.url_intel.socket.create_connection") as connect,
    ):
        assert "blocked" in tls_reason("example.com")
        connect.assert_not_called()


def test_default_analysis_is_offline():
    with patch("app.intel.url_intel.socket.getaddrinfo") as dns:
        assert analyse("https://example.com") == []
        dns.assert_not_called()


def test_shortener_and_mocked_network_enrichment(monkeypatch):
    assert "Shortened link" in analyse("bit.ly/demo")[0]
    monkeypatch.setenv("URL_INTEL_NETWORK", "true")
    with (
        patch("app.intel.url_intel.whois_text", return_value="Creation Date: 2026-12-01"),
        patch("app.intel.url_intel.tls_reason", return_value="HTTPS certificate validation failed"),
        patch(
            "app.intel.url_intel.redirect_reasons",
            return_value=["Link redirects to another domain"],
        ) as redirects,
    ):
        now = datetime(2026, 12, 3, tzinfo=UTC)
        reasons = analyse("https://network-test.example", now=now)
        assert "Domain registered 2 days ago" in reasons
        assert "HTTPS certificate validation failed" in reasons
        assert reasons == analyse("https://network-test.example", now=now)
        assert redirects.call_count == 1


def test_redirects_are_capped_and_private_hops_rejected():
    with patch("app.intel.url_intel._head_location", return_value="https://other.example") as head:
        assert redirect_reasons("https://example.com") == ["Link redirects to another domain"]
        assert head.call_count == 5
    with patch("app.intel.url_intel._head_location", return_value="file:///etc/passwd") as head:
        assert redirect_reasons("https://example.com") == []
        assert head.call_count == 1
