from fastapi import APIRouter

from app.api.v1 import analytics, dashboard, operations, payment_webhooks, voice_sessions, voice_tools

router = APIRouter()
router.include_router(dashboard.router)
router.include_router(analytics.router)
router.include_router(voice_tools.router)
router.include_router(voice_sessions.router)
router.include_router(operations.router)
router.include_router(payment_webhooks.router)
