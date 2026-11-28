from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, text

from alembic import command
from app.config import settings

ALEMBIC_DIR = Path(__file__).resolve().parents[1] / "alembic"
REVISAO_ANTERIOR = "5ce70beac4eb"
REVISAO_ENDERECO = "8f3a1c9d4b2e"


@pytest.fixture
def alembic_config(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Config, str]:
    url = f"sqlite:///{tmp_path / 'migracao.db'}"
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    config = Config()
    config.set_main_option("script_location", str(ALEMBIC_DIR))
    return config, url


def _popular_pessoa_com_cliente(url: str) -> None:
    engine = create_engine(url)
    agora = "2026-01-01 00:00:00"
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO pessoa_fisica (id, cpf, data_criacao, data_alteracao) "
                "VALUES (1, '12345678909', :agora, :agora)"
            ),
            {"agora": agora},
        )
        conn.execute(
            text(
                "INSERT INTO pessoa (id, nome, pessoa_fisica_id, data_criacao, data_alteracao) "
                "VALUES (1, 'Cliente Teste', 1, :agora, :agora)"
            ),
            {"agora": agora},
        )
        conn.execute(
            text(
                "INSERT INTO cliente (id, pessoa_id, ativo, data_criacao, data_alteracao) "
                "VALUES (1, 1, 1, :agora, :agora)"
            ),
            {"agora": agora},
        )
    engine.dispose()


def _popular_configuracao_oficina(url: str) -> None:
    engine = create_engine(url)
    agora = "2026-01-01 00:00:00"
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO configuracao_oficina "
                "(id, nome_fantasia, razao_social, cnpj_cpf, inscricao_estadual, "
                "telefone, whatsapp, email, logradouro, numero, complemento, bairro, "
                "cidade, estado, cep, nome_responsavel, data_criacao, data_alteracao) "
                "VALUES (1, 'Oficina Modelo', 'Oficina Modelo LTDA', '11.222.333/0001-81', "
                "'123456789', '(11) 3333-4444', '(11) 98888-7777', 'contato@oficina.com.br', "
                "'Av. Central', '100', 'Galpão B', 'Centro', 'São Paulo', 'SP', '01001-000', "
                "'Responsável', :agora, :agora)"
            ),
            {"agora": agora},
        )
    engine.dispose()


def _verificar_dados_preservados(url: str) -> None:
    engine = create_engine(url)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT nome FROM pessoa WHERE id = 1")).scalar_one() == (
            "Cliente Teste"
        )
        assert conn.execute(text("SELECT pessoa_id FROM cliente WHERE id = 1")).scalar_one() == 1
        assert conn.execute(text("PRAGMA foreign_key_check")).fetchall() == []
        tabelas_temporarias = conn.execute(
            text("SELECT name FROM sqlite_master WHERE name LIKE '_alembic_tmp_%'")
        ).fetchall()
        assert tabelas_temporarias == []
    engine.dispose()


def test_migracao_endereco_com_pessoas_referenciadas(alembic_config: tuple[Config, str]) -> None:
    config, url = alembic_config
    command.upgrade(config, REVISAO_ANTERIOR)
    _popular_pessoa_com_cliente(url)

    command.upgrade(config, REVISAO_ENDERECO)
    _verificar_dados_preservados(url)

    command.downgrade(config, REVISAO_ANTERIOR)
    _verificar_dados_preservados(url)


def test_migracao_preserva_dados_de_configuracao_oficina(
    alembic_config: tuple[Config, str],
) -> None:
    config, url = alembic_config
    command.upgrade(config, REVISAO_ANTERIOR)
    _popular_pessoa_com_cliente(url)
    _popular_configuracao_oficina(url)

    command.upgrade(config, REVISAO_ENDERECO)
    _verificar_dados_preservados(url)

    engine = create_engine(url)
    with engine.connect() as conn:
        cfg = (
            conn.execute(
                text(
                    "SELECT p.nome, p.email, pj.cnpj, pj.nome_fantasia, pj.inscricao_estadual, "
                    "e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.estado, e.cep "
                    "FROM configuracao_sistema cs "
                    "JOIN pessoa p ON p.id = cs.pessoa_id "
                    "JOIN pessoa_juridica pj ON pj.id = p.pessoa_juridica_id "
                    "JOIN endereco e ON e.id = p.endereco_id"
                )
            )
            .mappings()
            .one()
        )
        assert cfg["nome"] == "Oficina Modelo LTDA"
        assert cfg["email"] == "contato@oficina.com.br"
        assert cfg["cnpj"] == "11222333000181"
        assert cfg["nome_fantasia"] == "Oficina Modelo"
        assert cfg["inscricao_estadual"] == "123456789"
        assert cfg["logradouro"] == "Av. Central"
        assert cfg["numero"] == "100"
        assert cfg["complemento"] == "Galpão B"
        assert cfg["bairro"] == "Centro"
        assert cfg["cidade"] == "São Paulo"
        assert cfg["estado"] == "SP"
        assert cfg["cep"] == "01001-000"

        tels = (
            conn.execute(
                text(
                    "SELECT t.ddd, t.telefone, t.tipo_id FROM telefone t "
                    "JOIN pessoa_telefone pt ON pt.telefone_id = t.id "
                    "JOIN configuracao_sistema cs ON cs.pessoa_id = pt.pessoa_id "
                    "ORDER BY t.tipo_id"
                )
            )
            .mappings()
            .all()
        )
        assert [(t["ddd"], t["telefone"], t["tipo_id"]) for t in tels] == [
            ("11", "33334444", 2),
            ("11", "988887777", 3),
        ]
    engine.dispose()

    command.downgrade(config, REVISAO_ANTERIOR)
    _verificar_dados_preservados(url)

    engine = create_engine(url)
    with engine.connect() as conn:
        antiga = (
            conn.execute(
                text(
                    "SELECT nome_fantasia, razao_social, cnpj_cpf, inscricao_estadual, "
                    "telefone, whatsapp, email, logradouro, cidade, estado, cep "
                    "FROM configuracao_oficina"
                )
            )
            .mappings()
            .one()
        )
        assert antiga["nome_fantasia"] == "Oficina Modelo"
        assert antiga["razao_social"] == "Oficina Modelo LTDA"
        assert antiga["cnpj_cpf"] == "11222333000181"
        assert antiga["inscricao_estadual"] == "123456789"
        assert antiga["telefone"] == "(11) 33334444"
        assert antiga["whatsapp"] == "(11) 988887777"
        assert antiga["email"] == "contato@oficina.com.br"
        assert antiga["logradouro"] == "Av. Central"
        assert antiga["cidade"] == "São Paulo"
        assert antiga["estado"] == "SP"
        assert antiga["cep"] == "01001-000"
    engine.dispose()

    command.upgrade(config, REVISAO_ENDERECO)
    _verificar_dados_preservados(url)


def test_migracao_motor_peca_e_orcamento_id_em_ordem_servico(
    alembic_config: tuple[Config, str],
) -> None:
    config, url = alembic_config
    command.upgrade(config, "head")
    _popular_pessoa_com_cliente(url)

    agora = "2026-01-01 00:00:00"
    engine = create_engine(url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO orcamento "
                "(id, numero, cliente_id, veiculo_id, motor_peca, status_id, data_emissao, "
                "data_criacao, data_alteracao) "
                "VALUES (1, '001-2026-ORC', 1, NULL, 'Cabeçote AP 1.8', 4, '2026-01-01', "
                ":agora, :agora)"
            ),
            {"agora": agora},
        )
        conn.execute(
            text(
                "INSERT INTO ordem_servico "
                "(id, numero, orcamento_id, cliente_id, veiculo_id, motor_peca, status_id, "
                "data_criacao, data_alteracao) "
                "VALUES (1, '001-2026-OS', 1, 1, NULL, 'Cabeçote AP 1.8', 2, :agora, :agora)"
            ),
            {"agora": agora},
        )
    engine.dispose()

    _verificar_dados_preservados(url)
    command.downgrade(config, REVISAO_ENDERECO)
    _verificar_dados_preservados(url)
    command.upgrade(config, "head")
    _verificar_dados_preservados(url)
