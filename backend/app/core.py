from dataclasses import dataclass
from datetime import UTC, datetime
from secrets import compare_digest
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import Depends, Header
from sqlalchemy import insert, select
from sqlalchemy.dialects.postgresql import insert as postgres_insert

from app import models as m
from app.db import db_session, settings

DEFAULT_POLICY = {
    "max_ptp_days": 15, "max_instalment_parts": 2,
    "min_amount_for_instalments_paise": 1_000_000, "allow_discount_by_ai": False,
    "max_late_fee_waiver_paise": 50_000, "max_deferral_days": 15,
    "hold_on_open_high_priority_complaint": True, "auto_reconcile_exact_match": True,
    "auto_match_tolerance_paise": 100, "always_human_request_types": ["refund", "cancellation", "scholarship_change", "dispute"],
    "frequency_caps": {"calls_per_day": 1, "calls_per_week": 3, "messages_per_day": 1},
    "channel_costs_paise": {"reminder": 12, "voice_call": 900, "human_review": 4000},
}


class ApiError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def matches_secret(expected, supplied):
    return bool(expected and supplied and compare_digest(expected.encode(), supplied.encode()))


def now():
    return datetime.now(UTC)


def local_now(org):
    return now().astimezone(ZoneInfo(org["timezone"]))


async def enforce_rate_limit(db, scope, limit):
    window = now().replace(second=0, microsecond=0)
    statement = postgres_insert(m.rate_limits).values(scope=scope, window_start=window, hits=1)
    count = await db.scalar(statement.on_conflict_do_update(
        index_elements=[m.rate_limits.c.scope, m.rate_limits.c.window_start],
        set_={"hits": m.rate_limits.c.hits + 1},
    ).returning(m.rate_limits.c.hits))
    if count > limit:
        raise ApiError(429, "RATE_LIMITED", "Too many requests. Try again in a minute.")


async def rows(db, query):
    return [dict(row) for row in (await db.execute(query)).mappings()]


async def one(db, query):
    row = (await db.execute(query)).mappings().first()
    return dict(row) if row is not None else None


async def get(db, table, org_id, entity_id, lock=False):
    query = select(table).where(table.c.organization_id == org_id, table.c.id == entity_id)
    item = await one(db, query.with_for_update() if lock else query)
    if item is None:
        raise ApiError(404, "NOT_FOUND", "Record not found")
    return item


async def add(db, table, **data):
    return await one(db, insert(table).values(**data).returning(table))


@dataclass(frozen=True)
class Context:
    db: object
    org: dict
    user_id: UUID | None = None
    actor: str = "user"

    @property
    def org_id(self):
        return self.org["id"]

    async def log(self, action, entity_type, entity_id, **details):
        await add(self.db, m.audit, organization_id=self.org_id, actor_type=self.actor,
                  actor_id=self.user_id, action=action, entity_type=entity_type,
                  entity_id=entity_id, details=details)

    async def policy(self):
        item = await one(self.db, select(m.policies).where(m.policies.c.organization_id == self.org_id))
        return item["settings"] if item else DEFAULT_POLICY


async def organization(db, org_id):
    org = await one(db, select(m.orgs).where(m.orgs.c.id == org_id))
    if org is None:
        raise ApiError(404, "NOT_FOUND", "Organisation not found")
    return org


async def dashboard_context(
    db=Depends(db_session, scope="function"), org_id: UUID = Header(alias="X-Org-Id"),
    user_id: UUID = Header(alias="X-User-Id"), demo_key: str = Header(default="", alias="X-Demo-Key"),
):
    if not matches_secret(settings().demo_access_key, demo_key):
        raise ApiError(401, "INVALID_DEMO_KEY", "Invalid demo key")
    await get(db, m.users, org_id, user_id)
    await enforce_rate_limit(db, f"dashboard:{user_id}", 180)
    org = await organization(db, org_id)
    # Release the shared rate-limit row before a dashboard operation starts.
    await db.commit()
    return Context(db, org, user_id)


def pagination(items, page, page_size, sort, order, fields):
    if order not in {"asc", "desc"} or sort not in fields:
        raise ApiError(422, "INVALID_SORT", "Unsupported sort field or order")
    present = [item for item in items if item.get(sort) is not None]
    present.sort(key=lambda item: (item[sort], str(item["id"])), reverse=order == "desc")
    present.extend(item for item in items if item.get(sort) is None)
    start = (page - 1) * page_size
    return {"items": present[start:start + page_size], "total": len(items), "page": page, "page_size": page_size}
