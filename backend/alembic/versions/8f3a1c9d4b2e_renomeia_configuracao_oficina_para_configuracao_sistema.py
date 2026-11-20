"""cria tabela endereco e reestrutura configuracao_sistema com pessoa_id

Revision ID: 8f3a1c9d4b2e
Revises: 5ce70beac4eb
Create Date: 2026-11-03 23:00:00.000000

"""

import re
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "8f3a1c9d4b2e"
down_revision: str | Sequence[str] | None = "5ce70beac4eb"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _extrair_ddd_numero(valor: str | None) -> tuple[str, str] | None:
    if not valor:
        return None
    digitos = re.sub(r"\D", "", valor)
    if len(digitos) in (10, 11):
        return digitos[:2], digitos[2:]
    return None


def _migrar_dados_para_configuracao_sistema() -> None:
    bind = op.get_bind()
    linha = (
        bind.execute(
            sa.text(
                "SELECT id, nome_fantasia, razao_social, cnpj_cpf, inscricao_estadual, "
                "telefone, whatsapp, email, logradouro, numero, complemento, bairro, "
                "cidade, estado, cep, data_criacao, data_alteracao "
                "FROM configuracao_oficina LIMIT 1"
            )
        )
        .mappings()
        .first()
    )
    if linha is None:
        return

    digitos_doc = re.sub(r"\D", "", linha["cnpj_cpf"] or "")
    if len(digitos_doc) not in (11, 14):
        return

    agora = linha["data_alteracao"] or linha["data_criacao"]
    criado_em = linha["data_criacao"] or agora

    pessoa_fisica_id: int | None = None
    pessoa_juridica_id: int | None = None

    if len(digitos_doc) == 11:
        existente = bind.execute(
            sa.text("SELECT id FROM pessoa_fisica WHERE cpf = :cpf"),
            {"cpf": digitos_doc},
        ).scalar()
        if existente is not None:
            return
        res_pf = bind.execute(
            sa.text(
                "INSERT INTO pessoa_fisica (cpf, data_criacao, data_alteracao) "
                "VALUES (:cpf, :c, :a)"
            ),
            {"cpf": digitos_doc, "c": criado_em, "a": agora},
        )
        pessoa_fisica_id = res_pf.lastrowid
    else:
        existente = bind.execute(
            sa.text("SELECT id FROM pessoa_juridica WHERE cnpj = :cnpj"),
            {"cnpj": digitos_doc},
        ).scalar()
        if existente is not None:
            return
        res_pj = bind.execute(
            sa.text(
                "INSERT INTO pessoa_juridica "
                "(cnpj, nome_fantasia, inscricao_estadual, data_criacao, data_alteracao) "
                "VALUES (:cnpj, :nf, :ie, :c, :a)"
            ),
            {
                "cnpj": digitos_doc,
                "nf": linha["nome_fantasia"],
                "ie": linha["inscricao_estadual"],
                "c": criado_em,
                "a": agora,
            },
        )
        pessoa_juridica_id = res_pj.lastrowid

    campos_end = ("logradouro", "numero", "complemento", "bairro", "cidade", "estado", "cep")
    endereco_id: int | None = None
    if any(linha[c] for c in campos_end):
        res_end = bind.execute(
            sa.text(
                "INSERT INTO endereco "
                "(logradouro, numero, complemento, bairro, cidade, estado, cep, "
                "data_criacao, data_alteracao) "
                "VALUES (:logradouro, :numero, :complemento, :bairro, :cidade, :estado, :cep, "
                ":c, :a)"
            ),
            {
                **{c: linha[c] for c in campos_end},
                "c": criado_em,
                "a": agora,
            },
        )
        endereco_id = res_end.lastrowid

    nome_pessoa = (linha["razao_social"] or linha["nome_fantasia"] or "Oficina").strip()
    res_pessoa = bind.execute(
        sa.text(
            "INSERT INTO pessoa "
            "(nome, email, pessoa_fisica_id, pessoa_juridica_id, endereco_id, "
            "data_criacao, data_alteracao) "
            "VALUES (:nome, :email, :pf_id, :pj_id, :end_id, :c, :a)"
        ),
        {
            "nome": nome_pessoa,
            "email": linha["email"],
            "pf_id": pessoa_fisica_id,
            "pj_id": pessoa_juridica_id,
            "end_id": endereco_id,
            "c": criado_em,
            "a": agora,
        },
    )
    pessoa_id = res_pessoa.lastrowid

    telefones_inserir: list[tuple[str, str, int]] = []
    wpp = _extrair_ddd_numero(linha["whatsapp"])
    tel = _extrair_ddd_numero(linha["telefone"])
    if wpp is not None:
        telefones_inserir.append((wpp[0], wpp[1], 3))  # TipoTelefone.WHATSAPP = 3
    if tel is not None and tel != wpp:
        tipo_tel = 1 if len(tel[1]) == 9 else 2  # CELULAR = 1, FIXO = 2
        telefones_inserir.append((tel[0], tel[1], tipo_tel))

    for ddd, num, tipo_id in telefones_inserir:
        res_tel = bind.execute(
            sa.text(
                "INSERT INTO telefone (ddd, telefone, tipo_id, data_criacao, data_alteracao) "
                "VALUES (:ddd, :tel, :tipo, :c, :a)"
            ),
            {"ddd": ddd, "tel": num, "tipo": tipo_id, "c": criado_em, "a": agora},
        )
        bind.execute(
            sa.text("INSERT INTO pessoa_telefone (pessoa_id, telefone_id) VALUES (:p_id, :t_id)"),
            {"p_id": pessoa_id, "t_id": res_tel.lastrowid},
        )

    bind.execute(
        sa.text(
            "INSERT INTO configuracao_sistema (id, pessoa_id, data_criacao, data_alteracao) "
            "VALUES (:id, :p_id, :c, :a)"
        ),
        {"id": linha["id"], "p_id": pessoa_id, "c": criado_em, "a": agora},
    )


def _migrar_dados_para_configuracao_oficina() -> None:
    bind = op.get_bind()
    cfg = (
        bind.execute(
            sa.text(
                "SELECT cs.id, cs.pessoa_id, cs.data_criacao, cs.data_alteracao, "
                "p.nome, p.email, p.pessoa_fisica_id, p.pessoa_juridica_id, p.endereco_id, "
                "pf.cpf, pj.cnpj, pj.nome_fantasia, pj.inscricao_estadual, "
                "e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.estado, e.cep "
                "FROM configuracao_sistema cs "
                "JOIN pessoa p ON p.id = cs.pessoa_id "
                "LEFT JOIN pessoa_fisica pf ON pf.id = p.pessoa_fisica_id "
                "LEFT JOIN pessoa_juridica pj ON pj.id = p.pessoa_juridica_id "
                "LEFT JOIN endereco e ON e.id = p.endereco_id "
                "LIMIT 1"
            )
        )
        .mappings()
        .first()
    )
    if cfg is None:
        op.drop_table("configuracao_sistema")
        return

    telefones = (
        bind.execute(
            sa.text(
                "SELECT t.id, t.ddd, t.telefone, t.tipo_id "
                "FROM telefone t "
                "JOIN pessoa_telefone pt ON pt.telefone_id = t.id "
                "WHERE pt.pessoa_id = :p_id "
                "ORDER BY t.id"
            ),
            {"p_id": cfg["pessoa_id"]},
        )
        .mappings()
        .all()
    )

    whatsapp: str | None = None
    telefone: str | None = None
    for t in telefones:
        fmt = f"({t['ddd']}) {t['telefone']}"
        if t["tipo_id"] == 3 and whatsapp is None:
            whatsapp = fmt
        elif telefone is None:
            telefone = fmt
    if telefone is None:
        telefone = whatsapp

    bind.execute(
        sa.text(
            "INSERT INTO configuracao_oficina "
            "(id, nome_fantasia, razao_social, cnpj_cpf, inscricao_estadual, "
            "telefone, whatsapp, email, logradouro, numero, complemento, bairro, "
            "cidade, estado, cep, nome_responsavel, data_criacao, data_alteracao) "
            "VALUES (:id, :nome_fantasia, :razao_social, :cnpj_cpf, :inscricao_estadual, "
            ":telefone, :whatsapp, :email, :logradouro, :numero, :complemento, :bairro, "
            ":cidade, :estado, :cep, :nome_responsavel, :data_criacao, :data_alteracao)"
        ),
        {
            "id": cfg["id"],
            "nome_fantasia": cfg["nome_fantasia"] or cfg["nome"],
            "razao_social": cfg["nome"],
            "cnpj_cpf": cfg["cnpj"] or cfg["cpf"],
            "inscricao_estadual": cfg["inscricao_estadual"],
            "telefone": telefone,
            "whatsapp": whatsapp,
            "email": cfg["email"],
            "logradouro": cfg["logradouro"],
            "numero": cfg["numero"],
            "complemento": cfg["complemento"],
            "bairro": cfg["bairro"],
            "cidade": cfg["cidade"],
            "estado": cfg["estado"],
            "cep": cfg["cep"],
            "nome_responsavel": None,
            "data_criacao": cfg["data_criacao"],
            "data_alteracao": cfg["data_alteracao"],
        },
    )

    tem_usuario = bind.execute(
        sa.text("SELECT 1 FROM usuario WHERE pessoa_id = :p_id"),
        {"p_id": cfg["pessoa_id"]},
    ).scalar()
    tem_cliente = bind.execute(
        sa.text("SELECT 1 FROM cliente WHERE pessoa_id = :p_id"),
        {"p_id": cfg["pessoa_id"]},
    ).scalar()

    op.drop_table("configuracao_sistema")

    if not tem_usuario and not tem_cliente:
        bind.execute(
            sa.text("DELETE FROM pessoa_telefone WHERE pessoa_id = :p_id"),
            {"p_id": cfg["pessoa_id"]},
        )
        for t in telefones:
            bind.execute(sa.text("DELETE FROM telefone WHERE id = :id"), {"id": t["id"]})
        bind.execute(sa.text("DELETE FROM pessoa WHERE id = :p_id"), {"p_id": cfg["pessoa_id"]})
        if cfg["pessoa_fisica_id"] is not None:
            bind.execute(
                sa.text("DELETE FROM pessoa_fisica WHERE id = :id"),
                {"id": cfg["pessoa_fisica_id"]},
            )
        if cfg["pessoa_juridica_id"] is not None:
            bind.execute(
                sa.text("DELETE FROM pessoa_juridica WHERE id = :id"),
                {"id": cfg["pessoa_juridica_id"]},
            )


def upgrade() -> None:
    # O batch do SQLite recria tabelas (copia, DROP e rename). Com foreign_keys=ON,
    # o DROP falha quando ha registros referenciando pessoa. O PRAGMA precisa rodar
    # antes de qualquer DML para nao ser ignorado dentro de transacao aberta.
    op.execute("PRAGMA foreign_keys=OFF")
    op.create_table(
        "endereco",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("logradouro", sa.String(length=150), nullable=True),
        sa.Column("numero", sa.String(length=20), nullable=True),
        sa.Column("complemento", sa.String(length=100), nullable=True),
        sa.Column("bairro", sa.String(length=100), nullable=True),
        sa.Column("cidade", sa.String(length=100), nullable=True),
        sa.Column("estado", sa.String(length=2), nullable=True),
        sa.Column("cep", sa.String(length=10), nullable=True),
        sa.Column("data_criacao", sa.DateTime(timezone=True), nullable=False),
        sa.Column("data_alteracao", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    with op.batch_alter_table("pessoa_juridica") as batch_op:
        batch_op.add_column(sa.Column("nome_fantasia", sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column("inscricao_estadual", sa.String(length=30), nullable=True))

    with op.batch_alter_table("pessoa") as batch_op:
        batch_op.add_column(sa.Column("endereco_id", sa.Integer(), nullable=True))
        batch_op.create_unique_constraint("uq_pessoa_endereco_id", ["endereco_id"])
        batch_op.create_foreign_key("fk_pessoa_endereco_id", "endereco", ["endereco_id"], ["id"])

    op.create_table(
        "configuracao_sistema",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("pessoa_id", sa.Integer(), nullable=False),
        sa.Column("data_criacao", sa.DateTime(timezone=True), nullable=False),
        sa.Column("data_alteracao", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["pessoa_id"], ["pessoa.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("pessoa_id"),
    )
    _migrar_dados_para_configuracao_sistema()
    op.drop_table("configuracao_oficina")
    op.execute("PRAGMA foreign_keys=ON")


def downgrade() -> None:
    op.execute("PRAGMA foreign_keys=OFF")
    op.create_table(
        "configuracao_oficina",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nome_fantasia", sa.String(length=100), nullable=False),
        sa.Column("razao_social", sa.String(length=150), nullable=True),
        sa.Column("cnpj_cpf", sa.String(length=20), nullable=True),
        sa.Column("inscricao_estadual", sa.String(length=30), nullable=True),
        sa.Column("telefone", sa.String(length=20), nullable=True),
        sa.Column("whatsapp", sa.String(length=20), nullable=True),
        sa.Column("email", sa.String(length=100), nullable=True),
        sa.Column("logradouro", sa.String(length=150), nullable=True),
        sa.Column("numero", sa.String(length=20), nullable=True),
        sa.Column("complemento", sa.String(length=100), nullable=True),
        sa.Column("bairro", sa.String(length=100), nullable=True),
        sa.Column("cidade", sa.String(length=100), nullable=True),
        sa.Column("estado", sa.String(length=2), nullable=True),
        sa.Column("cep", sa.String(length=10), nullable=True),
        sa.Column("nome_responsavel", sa.String(length=100), nullable=True),
        sa.Column("data_criacao", sa.DateTime(timezone=True), nullable=False),
        sa.Column("data_alteracao", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    _migrar_dados_para_configuracao_oficina()

    with op.batch_alter_table("pessoa") as batch_op:
        batch_op.drop_constraint("fk_pessoa_endereco_id", type_="foreignkey")
        batch_op.drop_constraint("uq_pessoa_endereco_id", type_="unique")
        batch_op.drop_column("endereco_id")

    with op.batch_alter_table("pessoa_juridica") as batch_op:
        batch_op.drop_column("inscricao_estadual")
        batch_op.drop_column("nome_fantasia")

    op.drop_table("endereco")
    op.execute("PRAGMA foreign_keys=ON")
