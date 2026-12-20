from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

Paise = Annotated[int, Field(strict=True, gt=0, le=10**12)]
Reason = Literal["refund", "dispute", "complaint_hold", "hardship", "policy_exception", "human_requested"]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Claim(Body):
    claimed_amount_paise: Paise
    reference_hint: str | None = Field(default=None, max_length=150)
    payment_date: date
    method: str = Field(min_length=1, max_length=40)


class Tool(Body):
    call_id: UUID
    due_id: UUID


class Identity(Tool):
    learner_name: str = Field(min_length=1, max_length=200)
    dob_or_phone_last4: str = Field(pattern=r"^(\d{4}|\d{4}-\d{2}-\d{2})$")


class ToolClaim(Tool, Claim):
    pass


class PolicyRequest(Tool):
    requested_action: Literal["instalment", "deferral", "discount", "late_fee_waiver", "refund", "cancellation", "scholarship_change"]
    requested_days: int | None = Field(default=None, ge=1, le=365)
    requested_instalments: int | None = Field(default=None, ge=2, le=24)
    requested_amount_paise: Paise | None = None
    note: str | None = Field(default=None, max_length=2000)


class Accept(Tool):
    option_id: UUID


class Promise(Tool):
    promised_amount_paise: Paise
    promised_date: date


class Link(Body):
    amount_paise: Paise


class ToolLink(Tool, Link):
    pass


class Escalation(Tool):
    reason_code: Reason
    summary: str = Field(min_length=1, max_length=2000)


class Disposition(Tool):
    disposition: Literal["wrong_number", "opt_out", "call_back_later"]
    callback_at: AwareDatetime | None = None


class Notes(Body):
    notes: str = Field(max_length=2000)


class Approve(Notes):
    transaction_id: UUID


class Resolve(Notes):
    resume_reminders: bool


class Override(Body):
    active: bool
