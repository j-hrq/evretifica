"""adiciona motor_peca, orcamento_id em ordem_servico e torna veiculo_id opcional

Revision ID: a1c4e7f9b2d0
Revises: 8f3a1c9d4b2e
Create Date: 2026-11-28 01:45:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a1c4e7f9b2d0"
down_revision: str | Sequence[str] | None = "8f3a1c9d4b2e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("PRAGMA foreign_keys=OFF")

    with op.batch_alter_table("orcamento") as batch_op:
        batch_op.alter_column("veiculo_id", existing_type=sa.Integer(), nullable=True)
        batch_op.add_column(sa.Column("motor_peca", sa.String(length=150), nullable=True))

    with op.batch_alter_table("ordem_servico") as batch_op:
        batch_op.alter_column("veiculo_id", existing_type=sa.Integer(), nullable=True)
        batch_op.add_column(sa.Column("motor_peca", sa.String(length=150), nullable=True))
        batch_op.add_column(sa.Column("orcamento_id", sa.Integer(), nullable=True))
        batch_op.create_unique_constraint("uq_ordem_servico_orcamento_id", ["orcamento_id"])
        batch_op.create_foreign_key(
            "fk_ordem_servico_orcamento_id", "orcamento", ["orcamento_id"], ["id"]
        )

    op.execute("PRAGMA foreign_keys=ON")


def downgrade() -> None:
    op.execute("PRAGMA foreign_keys=OFF")
    bind = op.get_bind()
    bind.execute(
        sa.text(
            "DELETE FROM item_ordem_servico WHERE ordem_servico_id IN "
            "(SELECT id FROM ordem_servico WHERE veiculo_id IS NULL)"
        )
    )
    bind.execute(sa.text("DELETE FROM ordem_servico WHERE veiculo_id IS NULL"))
    bind.execute(
        sa.text(
            "DELETE FROM item_orcamento WHERE orcamento_id IN "
            "(SELECT id FROM orcamento WHERE veiculo_id IS NULL)"
        )
    )
    bind.execute(sa.text("DELETE FROM orcamento WHERE veiculo_id IS NULL"))

    with op.batch_alter_table("ordem_servico") as batch_op:
        batch_op.drop_constraint("fk_ordem_servico_orcamento_id", type_="foreignkey")
        batch_op.drop_constraint("uq_ordem_servico_orcamento_id", type_="unique")
        batch_op.drop_column("orcamento_id")
        batch_op.drop_column("motor_peca")
        batch_op.alter_column("veiculo_id", existing_type=sa.Integer(), nullable=False)

    with op.batch_alter_table("orcamento") as batch_op:
        batch_op.drop_column("motor_peca")
        batch_op.alter_column("veiculo_id", existing_type=sa.Integer(), nullable=False)

    op.execute("PRAGMA foreign_keys=ON")
