"""findings.screen / screen_note: second-look verdict on a model proposal (damage, reflection, shadow, badge...).

A non-damage verdict only files the proposal under "filtered"; an inspector still rejects it.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("findings") as b:
        b.add_column(sa.Column("screen", sa.String(32), nullable=True))
        b.add_column(sa.Column("screen_note", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("findings") as b:
        b.drop_column("screen_note")
        b.drop_column("screen")
