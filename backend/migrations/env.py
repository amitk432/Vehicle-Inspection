from alembic import context
from sqlalchemy import create_engine

from app.core.config import DB_URL
from app.db import models  # noqa: F401  registers tables
from app.db.session import Base

url = context.config.get_main_option("sqlalchemy.url") or DB_URL
with create_engine(url).connect() as conn:
    context.configure(connection=conn, target_metadata=Base.metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()
