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
