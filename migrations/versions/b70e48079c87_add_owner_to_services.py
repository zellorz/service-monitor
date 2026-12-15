"""add owner to services

Revision ID: b70e48079c87
Revises: e569954aa636
Create Date: 2026-12-15 15:41:57.390739

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b70e48079c87'
down_revision: Union[str, Sequence[str], None] = 'e569954aa636'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1) Add the column as nullable, because existing services have no owner yet
    op.add_column("services", sa.Column("owner_id", sa.Integer(), nullable=True))
    # 2) Give existing services to the first admin
    op.execute(
        "UPDATE services SET owner_id = "
        "(SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1)"
    )
    # 3) Now every row has a value, so the column can be required
    op.alter_column("services", "owner_id", nullable=False)
    op.create_index(op.f("ix_services_owner_id"), "services", ["owner_id"])
    op.create_foreign_key(
        "services_owner_id_fkey",
        "services",
        "users",
        ["owner_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint("services_owner_id_fkey", "services", type_="foreignkey")
    op.drop_index(op.f("ix_services_owner_id"), table_name="services")
    op.drop_column("services", "owner_id")
