import csv
import io
import unicodedata
from collections import defaultdict
from datetime import date
from pathlib import PurePath
from time import perf_counter
from uuid import UUID, uuid5

from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert

from app import models as m
from app.core import ApiError, local_now, rows

MAX_CSV_BYTES = 2 * 1024 * 1024
MAX_ROWS = 5000
CSV_CONTENT_TYPES = {"", "text/csv", "application/csv", "text/plain",
                     "application/octet-stream", "application/vnd.ms-excel"}
DUE_COLUMNS = {"amount_paise", "due_date"}
DUE_NAMES = {"learner_name", "guardian_name"}
DUE_IDS = {"id", "learner_id"}
TRANSACTION_COLUMNS = {"reference_id", "amount_paise", "txn_date"}


def spreadsheet_text(value):
    normalized = unicodedata.normalize("NFKC", value).lstrip("\ufeff\u200b \t\r\n")
    if value.startswith(("\t", "\r", "\n")) or normalized.startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def name_key(value):
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def amount(value):
    if not 1 <= len(value) <= 13 or not value.isascii() or not value.isdigit() or not 0 < int(value) <= 10**12:
        raise ValueError("amount_paise must be a positive integer of at most 1000000000000")
    return int(value)


def iso_date(value):
    try:
        result = date.fromisoformat(value)
    except ValueError:
        raise ValueError("Date must use YYYY-MM-DD") from None
    if result.isoformat() != value:
        raise ValueError("Date must use YYYY-MM-DD")
    return result


def uuid_field(value, label):
    try:
        return UUID(value)
    except ValueError:
        raise ValueError(f"{label} must be a UUID") from None


def field(row, name, limit, *, required=True):
    value = row.get(name, "")
    if (required and not value) or len(value) > limit or any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise ValueError(f"Invalid {name}")
    return value


async def parse(file, dues):
    media_type = (file.content_type or "").partition(";")[0].strip().lower()
    if PurePath(file.filename or "").suffix.lower() != ".csv" or media_type not in CSV_CONTENT_TYPES:
        raise ApiError(415, "UNSUPPORTED_FILE_TYPE", "Upload a .csv file")
    raw = await file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise ApiError(413, "FILE_TOO_LARGE", "CSV must be 2 MB or smaller")
    try:
        contents = raw.decode("utf-8-sig")
        if "\0" in contents:
            raise ValueError
        reader = csv.reader(io.StringIO(contents, newline=""), strict=True)
        headers = [header.strip().lower() for header in next(reader, [])]
        if not headers or not all(headers) or len(set(headers)) != len(headers):
            raise ApiError(422, "CSV_COLUMNS", "CSV headers must be present, non-empty and unique")
        named = DUE_NAMES.issubset(headers)
        if dues:
            if not DUE_COLUMNS.issubset(headers) or not (named or DUE_IDS.issubset(headers)):
                raise ApiError(422, "CSV_COLUMNS", "Dues require amount_paise, due_date and either learner_name and guardian_name or id and learner_id")
        elif not TRANSACTION_COLUMNS.issubset(headers):
            raise ApiError(422, "CSV_COLUMNS", "Transactions require reference_id, amount_paise and txn_date")
        records = []
        while True:
            line = reader.line_num + 1
            values = next(reader, None)
            if values is None:
                break
            if not values:
                continue
            if len(records) == MAX_ROWS:
                raise ApiError(422, "TOO_MANY_ROWS", f"CSV must contain at most {MAX_ROWS} data rows")
            if len(values) != len(headers):
                records.append((line, None))
            else:
                records.append((line, {key: value.strip() for key, value in zip(headers, values)}))
    except (UnicodeError, csv.Error, ValueError):
        raise ApiError(422, "INVALID_CSV", "Upload a valid UTF-8 CSV file") from None
    if not records:
        raise ApiError(422, "EMPTY_CSV", "CSV must include a data row")
    return records, named


async def learner_index(ctx):
    learner = m.learners
    guardian = m.guardians
    records = await rows(ctx.db, select(learner.c.id, learner.c.guardian_id, learner.c.name,
                                       guardian.c.name.label("guardian_name")).join(
        guardian, (guardian.c.organization_id == learner.c.organization_id) & (guardian.c.id == learner.c.guardian_id)
    ).where(learner.c.organization_id == ctx.org_id))
    by_id = {}
    by_name = defaultdict(list)
    for item in records:
        by_id[item["id"]] = item["guardian_id"]
        by_name[(name_key(item["name"]), name_key(item["guardian_name"]))].append(item)
    return by_id, by_name


def due_row(ctx, row, named, learners, names):
    due_date = iso_date(row["due_date"])
    label = field(row, "instalment_label", 120, required=False) or "Imported fee"
    new_person = None
    if row.get("learner_id") or not named:
        learner_id = uuid_field(row.get("learner_id", ""), "learner_id")
        guardian_id = learners.get(learner_id)
        if guardian_id is None:
            raise ValueError("Learner is unavailable in this organisation")
    else:
        learner_name = field(row, "learner_name", 200)
        guardian_name = field(row, "guardian_name", 200)
        pair = (name_key(learner_name), name_key(guardian_name))
        matches = names.get(pair, [])
        if len(matches) > 1:
            raise ValueError("Several learners have these names. Provide learner_id")
        if matches:
            learner_id, guardian_id = matches[0]["id"], matches[0]["guardian_id"]
        else:
            if row.get("id"):
                raise ValueError("Provide learner_id when assigning an explicit due ID")
            learner_id = uuid5(ctx.org_id, repr(("imported learner", *pair)))
            guardian_id = uuid5(learner_id, "imported guardian")
            new_person = (learner_name, guardian_name)
    due_id = (uuid_field(row["id"], "id") if row.get("id") else
              uuid5(learner_id, repr(("imported due", due_date.isoformat(), name_key(label)))))
    return {
        "id": due_id, "learner_id": learner_id, "guardian_id": guardian_id,
        "amount_paise": amount(row["amount_paise"]), "due_date": due_date, "instalment_label": label,
    }, new_person


def transaction_row(row):
    source = field(row, "source", 40, required=False).casefold() or "bank"
    if source in {"mock_gateway", "razorpay_test"}:
        raise ValueError("source is reserved for payment providers")
    reference = field(row, "reference_id", 150)
    return {
        "source": source, "reference_id": reference, "amount_paise": amount(row["amount_paise"]),
        "txn_date": iso_date(row["txn_date"]), "payer_name": field(row, "payer_name", 200, required=False) or None,
        "payer_phone": field(row, "payer_phone", 30, required=False) or None,
    }


async def save_people(ctx, people):
    if not people:
        return
    program_id = uuid5(ctx.org_id, "imported dues program")
    today = local_now(ctx.org).date()
    await ctx.db.execute(insert(m.programs).values(
        id=program_id, organization_id=ctx.org_id, name="Imported dues",
        exam_date=today.replace(month=1, day=1), term_start=today.replace(month=1, day=1),
        term_end=today.replace(month=12, day=31),
    ).on_conflict_do_nothing(index_elements=["id"]))
    guardians = {}
    learners = {}
    for data, person in people:
        learner_name, guardian_name = person
        guardians[data["guardian_id"]] = dict(id=data["guardian_id"], organization_id=ctx.org_id,
                                               name=guardian_name, preferred_language="en")
        learners[data["learner_id"]] = dict(id=data["learner_id"], organization_id=ctx.org_id, name=learner_name,
                                            guardian_id=data["guardian_id"], program_id=program_id)
    for table, records in ((m.guardians, guardians), (m.learners, learners)):
        await ctx.db.execute(insert(table).on_conflict_do_nothing(index_elements=["id"]), list(records.values()))


async def import_csv(ctx, file, kind, dry_run):
    start = perf_counter()
    dues = kind == "dues"
    source, named = await parse(file, dues)
    table = m.dues if dues else m.transactions
    learners, names = await learner_index(ctx) if dues else ({}, {})
    keys = ("id",) if dues else ("source", "reference_id")

    def key(data):
        return tuple(data[name] for name in keys)

    errors, validated = [], {}
    for line, row in source:
        try:
            if row is None:
                raise ValueError("Row has a different number of columns than the header")
            data, person = due_row(ctx, row, named, learners, names) if dues else (transaction_row(row), None)
            identifier = key(data)
            if identifier in validated:
                raise ValueError("Duplicate record in this CSV")
            validated[identifier] = (line, data, person)
        except ValueError as exc:
            errors.append({"row": line, "message": str(exc)})

    if validated:
        identity_columns = tuple_(*(table.c[name] for name in keys))
        existing = await rows(ctx.db, select(table).where(
            table.c.organization_id == ctx.org_id, identity_columns.in_(list(validated)),
        ))
        for item in existing:
            identifier = key(item)
            line, data, _ = validated[identifier]
            if any(item[name] != value for name, value in data.items()):
                errors.append({"row": line, "message": "An existing record has different values"})
            # An identical row is valid for a safe retry, but does not need an insert.
            validated.pop(identifier)
    if validated and not dry_run:
        if dues:
            await save_people(ctx, [(data, person) for _, data, person in validated.values() if person])
        records = [data | {"organization_id": ctx.org_id} | ({"status": "open"} if dues else {})
                   for _, data, _ in validated.values()]
        target = ["id"] if dues else ["organization_id", *keys]
        statement = insert(table).on_conflict_do_nothing(index_elements=target).returning(*(table.c[name] for name in keys))
        written = {tuple(row) for row in (await ctx.db.execute(statement, records)).all()}
        conflicts = set(validated) - written
        if conflicts:
            # Concurrent retries can win between validation and insertion. Treat an
            # identical same-tenant row as a retry; do not disclose other tenants.
            current = {key(item): item for item in await rows(ctx.db, select(table).where(
                table.c.organization_id == ctx.org_id, identity_columns.in_(list(conflicts)),
            ))}
            for identifier in conflicts:
                line, data, _ = validated[identifier]
                if identifier not in current or any(current[identifier][name] != value for name, value in data.items()):
                    errors.append({"row": line, "message": "Record could not be imported because its identifier is unavailable"})
        await ctx.log("csv_imported", "organization", ctx.org_id, kind=kind, rows_inserted=len(written))
    return {"rows_total": len(source), "rows_valid": len(source) - len(errors),
            "errors": sorted(errors, key=lambda item: item["row"]),
            "onboarding_ms": int((perf_counter() - start) * 1000)}
