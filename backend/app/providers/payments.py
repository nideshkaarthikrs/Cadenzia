from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlsplit

import httpx

from app.core import ApiError
from app.db import settings


@dataclass(frozen=True)
class ProviderLink:
    url: str
    external_id: str | None = None


class PaymentProvider(Protocol):
    name: str
    is_simulated: bool

    async def create(self, payment_id, due, amount) -> ProviderLink: ...


class MockPaymentProvider:
    name = "mock"
    is_simulated = True

    async def create(self, payment_id, due, amount):
        return ProviderLink(f"{settings().frontend_origin.rstrip('/')}/pay/mock/{payment_id}")


class ExistingLinkProvider:
    name = "existing"
    is_simulated = False

    @staticmethod
    def supports(due, seeded):
        url = urlsplit(due["existing_payment_link"] or "")
        return not seeded and url.scheme == "https" and bool(url.hostname) and not url.username and not url.password

    async def create(self, payment_id, due, amount):
        return ProviderLink(due["existing_payment_link"])


class RazorpayTestProvider:
    name = "razorpay_test"
    is_simulated = True

    @staticmethod
    def configured():
        config = settings()
        return bool(config.razorpay_test_key_id.startswith("rzp_test_") and config.razorpay_test_key_secret
                    and config.razorpay_test_webhook_secret)

    async def create(self, payment_id, due, amount):
        config = settings()
        if not self.configured():
            raise ApiError(503, "PAYMENT_PROVIDER_UNAVAILABLE", "Razorpay Test Mode is unavailable")
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                result = await client.post(
                    "https://api.razorpay.com/v1/payment_links",
                    auth=(config.razorpay_test_key_id, config.razorpay_test_key_secret),
                    json={
                        "amount": amount, "currency": "INR", "reference_id": str(payment_id),
                        "accept_partial": False, "description": "Synthetic fee demo",
                        "notify": {"sms": False, "email": False}, "reminder_enable": False,
                    },
                )
                result.raise_for_status()
                body = result.json()
            url = urlsplit(body["short_url"])
            external_id = body["id"]
            if (url.scheme != "https" or url.hostname not in {"rzp.io", "razorpay.com", "pay.razorpay.com"}
                or not external_id.startswith("plink_") or body["reference_id"] != str(payment_id)
                or body["amount"] != amount or body["currency"] != "INR"):
                raise ValueError("Invalid provider response")
        except (httpx.HTTPError, KeyError, ValueError, TypeError, AttributeError) as exc:
            raise ApiError(502, "PAYMENT_PROVIDER_UNAVAILABLE", "Razorpay Test Mode could not create the link") from exc
        return ProviderLink(body["short_url"], external_id)
