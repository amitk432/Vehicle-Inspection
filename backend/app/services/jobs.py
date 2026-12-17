"""Durable SQLite job queue with leases. A worker may only commit results while it still owns the lease."""

from datetime import timedelta

from sqlalchemy import select, text, update
from sqlalchemy.orm import Session as Db

from ..db import models as m
from ..db.session import now

LEASE = timedelta(minutes=5)
MAX_ATTEMPTS = 3


def enqueue(db: Db, kind: str, ref: str, payload: dict | None = None) -> m.Job:
    """Idempotent per (kind, ref) while a job is pending."""
    existing = db.scalars(select(m.Job).where(m.Job.kind == kind, m.Job.ref == ref, m.Job.status.in_(("queued", "running")))).first()
    if existing:
        return existing
    job = m.Job(kind=kind, ref=ref, payload=payload)
    db.add(job)
    return job


def claim(db: Db, owner: str) -> m.Job | None:
    t = now()
    row = db.execute(
        text(
            "UPDATE jobs SET status='running', lease_owner=:o, lease_until=:u, attempts=attempts+1, updated_at=:t "
            "WHERE id = (SELECT id FROM jobs WHERE status='queued' OR (status='running' AND lease_until < :t) "
            "ORDER BY created_at LIMIT 1) RETURNING id"
        ),
        {"o": owner, "u": t + LEASE, "t": t},
    ).first()
    db.commit()
    return db.get(m.Job, row[0]) if row else None


def fence(db: Db, job: m.Job, owner: str, status: str, error: str | None = None) -> bool:
    """Mark the job finished inside the caller's transaction. False => lease lost; caller must roll back."""
    res = db.execute(
        update(m.Job)
        .where(m.Job.id == job.id, m.Job.lease_owner == owner, m.Job.status == "running")
        .values(status=status, error=error, lease_owner=None, lease_until=None)
        .execution_options(synchronize_session=False)
    )
    return res.rowcount == 1


def release_for_retry(db: Db, job: m.Job, owner: str, error: str) -> str | None:
    """Requeue, or fail after MAX_ATTEMPTS. Returns the new status, or None if the lease was already lost."""
    status = "failed" if job.attempts >= MAX_ATTEMPTS else "queued"
    return status if fence(db, job, owner, status, error[:2000]) else None


def extend(job_id: str, owner: str) -> None:
    """Heartbeat in its own short transaction. Call only before the job session has written anything."""
    from ..db.session import SessionLocal

    with SessionLocal() as s:
        s.execute(update(m.Job).where(m.Job.id == job_id, m.Job.lease_owner == owner).values(lease_until=now() + LEASE))
        s.commit()
