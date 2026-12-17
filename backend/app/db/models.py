"""Schema v1. Change only through a new Alembic revision."""

from datetime import datetime
from uuid import uuid4

from sqlalchemy import JSON, ForeignKey, Index, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .session import Base, now


def uid() -> str:
    return uuid4().hex


ROLES = ("admin", "inspector", "operator", "viewer")
FINDING_KINDS = ("scratch", "dent", "paint_fade", "chip", "crack", "scuff", "rust", "misalignment", "other")
SEVERITIES = ("minor", "moderate", "severe", "unrated")  # unrated: a model found it but grades no severity
PANELS = (
    "front_bumper", "hood", "windshield", "roof", "rear_windshield", "trunk", "rear_bumper",
    "front_left_fender", "front_left_door", "rear_left_door", "rear_left_quarter", "left_mirror", "left_sill",
    "front_right_fender", "front_right_door", "rear_right_door", "rear_right_quarter", "right_mirror", "right_sill",
    "front_left_wheel", "front_right_wheel", "rear_left_wheel", "rear_right_wheel",
    "headlight_left", "headlight_right", "taillight_left", "taillight_right", "unspecified",
)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    display_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(16))
    password_hash: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(default=now)


class Session(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    csrf: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime]
    created_at: Mapped[datetime] = mapped_column(default=now)


class UserSettings(Base):
    __tablename__ = "user_settings"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    theme: Mapped[str] = mapped_column(String(8), default="system")
    nim_key_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    nim_key_hint: Mapped[str | None] = mapped_column(String(16))
    nim_enabled: Mapped[bool] = mapped_column(default=False)
    nim_model: Mapped[str | None] = mapped_column(String(120))
    nim_last_test: Mapped[dict | None] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class Batch(Base):
    __tablename__ = "batches"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    source: Mapped[str] = mapped_column(String(16))  # upload | folder | api
    label: Mapped[str] = mapped_column(String(200))
    connector_id: Mapped[str | None] = mapped_column(ForeignKey("connectors.id"))
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(default=now)


class Blob(Base):
    """Content-addressed original bytes. Many image events may share one blob."""

    __tablename__ = "blobs"
    sha256: Mapped[str] = mapped_column(String(64), primary_key=True)
    size: Mapped[int]
    mime: Mapped[str] = mapped_column(String(32))
    width: Mapped[int]
    height: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(default=now)


class Car(Base):
    __tablename__ = "cars"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    plate_text: Mapped[str | None] = mapped_column(String(32), index=True)
    plate_source: Mapped[str | None] = mapped_column(String(16))  # ocr | human
    make: Mapped[str | None] = mapped_column(String(60))
    model: Mapped[str | None] = mapped_column(String(80))
    body_type: Mapped[str | None] = mapped_column(String(16))
    identity_source: Mapped[str | None] = mapped_column(String(16))  # siglip | nim | human
    identity_score: Mapped[float | None]
    model_candidates: Mapped[list | None] = mapped_column(JSON)
    colour_name: Mapped[str | None] = mapped_column(String(32))
    colour_hex: Mapped[str | None] = mapped_column(String(7))
    colour_source: Mapped[str | None] = mapped_column(String(16))  # estimate | human
    dims: Mapped[dict | None] = mapped_column(JSON)  # mm: length,width,height,wheelbase + shape params
    dims_source: Mapped[str | None] = mapped_column(String(16))  # catalogue | body_default | human
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary)  # mean SigLIP vector, float32
    status: Mapped[str] = mapped_column(String(16), default="pending_review")  # pending_review | approved | amended
    outcome: Mapped[str | None] = mapped_column(String(16))  # damage_found | no_damage_found | incomplete
    version: Mapped[int] = mapped_column(default=1)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)

    def reopen(self) -> None:
        if self.status == "approved":
            self.status = "amended"


class Image(Base):
    """One observed capture event. Distinct from the content blob it points to."""

    __tablename__ = "images"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    batch_id: Mapped[str] = mapped_column(ForeignKey("batches.id"))
    sha256: Mapped[str] = mapped_column(ForeignKey("blobs.sha256"))
    original_name: Mapped[str] = mapped_column(String(255))
    camera: Mapped[str | None] = mapped_column(String(32))  # parsed from name prefix; None if unknown
    received_at: Mapped[datetime] = mapped_column(default=now)
    status: Mapped[str] = mapped_column(String(16), default="queued")  # queued|processing|done|failed|no_vehicle
    error: Mapped[str | None] = mapped_column(Text)
    car_id: Mapped[str | None] = mapped_column(ForeignKey("cars.id", ondelete="SET NULL"), index=True)
    grouping: Mapped[str | None] = mapped_column(String(16))  # plate | human
    suggested_car_id: Mapped[str | None] = mapped_column(ForeignKey("cars.id", ondelete="SET NULL"))
    suggestion_score: Mapped[float | None]
    vehicle_box: Mapped[list | None] = mapped_column(JSON)  # [x1,y1,x2,y2] source px
    vehicle_score: Mapped[float | None]
    other_vehicles: Mapped[int | None]
    plates: Mapped[list | None] = mapped_column(JSON)  # [[x1,y1,x2,y2,score],...]
    plates_checked: Mapped[bool] = mapped_column(default=False)  # plate detector actually ran
    plate_text: Mapped[str | None] = mapped_column(String(32))
    colour_hex: Mapped[str | None] = mapped_column(String(7))
    colour_name: Mapped[str | None] = mapped_column(String(32))
    plate_prob: Mapped[float | None]
    quality: Mapped[dict | None] = mapped_column(JSON)
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary)
    provenance: Mapped[dict | None] = mapped_column(JSON)  # model names + hashes used
    __table_args__ = (Index("ix_images_status", "status"),)


class Finding(Base):
    __tablename__ = "findings"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    car_id: Mapped[str] = mapped_column(ForeignKey("cars.id", ondelete="CASCADE"), index=True)
    image_id: Mapped[str | None] = mapped_column(ForeignKey("images.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(16))
    severity: Mapped[str] = mapped_column(String(10))
    panel: Mapped[str] = mapped_column(String(32))
    box: Mapped[list | None] = mapped_column(JSON)  # [x1,y1,x2,y2] source px of image_id
    note: Mapped[str | None] = mapped_column(Text)
    origin: Mapped[str] = mapped_column(String(8))  # human | nim | local
    screen: Mapped[str | None] = mapped_column(String(32))  # second-look verdict on a model proposal; see nim.SCREEN_VERDICTS
    screen_note: Mapped[str | None] = mapped_column(Text)
    score: Mapped[float | None]  # raw, uncalibrated detector score (local model only); never for human findings
    model_ref: Mapped[str | None] = mapped_column(String(160))  # provider/model for AI origin
    status: Mapped[str] = mapped_column(String(10), default="proposed")  # proposed|confirmed|rejected
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)

    def reopen(self) -> None:
        if self.status == "approved":
            self.status = "amended"


class Report(Base):
    """Immutable approved snapshot. Corrections create a new version."""

    __tablename__ = "reports"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    car_id: Mapped[str] = mapped_column(ForeignKey("cars.id", ondelete="CASCADE"))
    version: Mapped[int]
    outcome: Mapped[str] = mapped_column(String(16))
    snapshot: Mapped[dict] = mapped_column(JSON)
    reason: Mapped[str] = mapped_column(Text)
    approved_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime] = mapped_column(default=now)
    __table_args__ = (UniqueConstraint("car_id", "version"),)


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    kind: Mapped[str] = mapped_column(String(24))
    ref: Mapped[str] = mapped_column(String(64))  # entity id
    payload: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(12), default="queued")  # queued|running|done|failed
    attempts: Mapped[int] = mapped_column(default=0)
    lease_owner: Mapped[str | None] = mapped_column(String(64))
    lease_until: Mapped[datetime | None]
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)

    def reopen(self) -> None:
        if self.status == "approved":
            self.status = "amended"
    __table_args__ = (Index("ix_jobs_status_created", "status", "created_at"),)


class Connector(Base):
    __tablename__ = "connectors"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    kind: Mapped[str] = mapped_column(String(16))  # folder | rest | s3
    name: Mapped[str] = mapped_column(String(120))
    config: Mapped[dict] = mapped_column(JSON)
    enabled: Mapped[bool] = mapped_column(default=False)
    last_scan_at: Mapped[datetime | None]
    last_result: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(default=now)


class SourceFile(Base):
    """Ledger of files seen by a connector; stable-file check before ingest."""

    __tablename__ = "source_files"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    connector_id: Mapped[str] = mapped_column(ForeignKey("connectors.id", ondelete="CASCADE"))
    rel_path: Mapped[str] = mapped_column(Text)
    size: Mapped[int]
    mtime_ns: Mapped[int]
    state: Mapped[str] = mapped_column(String(12))  # seen | ingested | rejected
    image_id: Mapped[str | None] = mapped_column(ForeignKey("images.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)
    __table_args__ = (UniqueConstraint("connector_id", "rel_path", "size", "mtime_ns"),)


class Audit(Base):
    __tablename__ = "audit"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(48))
    entity: Mapped[str] = mapped_column(String(24))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    reason: Mapped[str | None] = mapped_column(Text)
    detail: Mapped[dict | None] = mapped_column(JSON)
    at: Mapped[datetime] = mapped_column(default=now, index=True)
