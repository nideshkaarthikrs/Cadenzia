from fastapi import APIRouter, Depends, Header, Request

from app.core import ApiError
from app.db import db_session
from app.services.payments import razorpay_webhook

router = APIRouter(prefix="/payments", tags=["payment webhooks"])


@router.post("/razorpay/webhook")
async def webhook(request: Request, db=Depends(db_session, scope="function"), signature: str = Header(default="", alias="X-Razorpay-Signature"),
                  event_id: str = Header(default="", alias="X-Razorpay-Event-Id", max_length=200)):
    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > 256 * 1024:
            raise ApiError(413, "WEBHOOK_TOO_LARGE", "Webhook body is too large")
    return await razorpay_webhook(db, bytes(content), signature, event_id)
