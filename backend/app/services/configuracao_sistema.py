from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.exceptions import ConflitoError
from app.models.configuracao_sistema import ConfiguracaoSistema
from app.models.pessoa import Pessoa, utc_now
from app.schemas.configuracao_sistema import ConfiguracaoSistemaUpdate
from app.services.pessoa import atualizar_pessoa, criar_pessoa


def _opcoes_carregamento_configuracao():
    return (
        joinedload(ConfiguracaoSistema.pessoa).joinedload(Pessoa.pessoa_fisica),
        joinedload(ConfiguracaoSistema.pessoa).joinedload(Pessoa.pessoa_juridica),
        joinedload(ConfiguracaoSistema.pessoa).joinedload(Pessoa.endereco),
        joinedload(ConfiguracaoSistema.pessoa).selectinload(Pessoa.telefones),
    )


def obter_configuracao_sistema(db: Session) -> ConfiguracaoSistema | None:
    stmt = select(ConfiguracaoSistema).options(*_opcoes_carregamento_configuracao()).limit(1)
    return db.execute(stmt).scalar_one_or_none()


def atualizar_configuracao_sistema(
    db: Session, dados: ConfiguracaoSistemaUpdate
) -> ConfiguracaoSistema:
    configuracao = obter_configuracao_sistema(db)
    try:
        if configuracao is None:
            pessoa = criar_pessoa(db, dados.pessoa, commit=False)
            configuracao = ConfiguracaoSistema(pessoa_id=pessoa.id)
            db.add(configuracao)
        else:
            atualizar_pessoa(db, configuracao.pessoa_id, dados.pessoa, commit=False)
            configuracao.data_alteracao = utc_now()
        db.commit()
        db.expire_all()
    except IntegrityError as exc:
        db.rollback()
        raise ConflitoError("CPF ou CNPJ já cadastrado.") from exc
    except Exception:
        db.rollback()
        raise

    configuracao_atualizada = obter_configuracao_sistema(db)
    assert configuracao_atualizada is not None
    return configuracao_atualizada
