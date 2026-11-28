import math
import re

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.exceptions import ConflitoError, NaoEncontradoError, RegraNegocioError
from app.models.cliente import Cliente
from app.models.enums import SituacaoAvaliacao
from app.models.orcamento import Orcamento
from app.models.ordem_servico import ItemOrdemServico, OrdemServico
from app.models.pessoa import Pessoa, PessoaFisica, PessoaJuridica, utc_now
from app.models.veiculo import Veiculo
from app.schemas.comum import PaginacaoOutput
from app.schemas.ordem_servico import OrdemServicoInput, OrdemServicoOutput
from app.schemas.veiculo import normalizar_placa
from app.services.cliente import obter_cliente
from app.services.item import obter_item
from app.services.numeracao import gerar_proximo_numero
from app.services.orcamento import obter_orcamento
from app.services.veiculo import obter_veiculo


def _opcoes_carregamento_ordem_servico():
    return (
        joinedload(OrdemServico.orcamento),
        joinedload(OrdemServico.cliente)
        .joinedload(Cliente.pessoa)
        .joinedload(Pessoa.pessoa_fisica),
        joinedload(OrdemServico.cliente)
        .joinedload(Cliente.pessoa)
        .joinedload(Pessoa.pessoa_juridica),
        joinedload(OrdemServico.cliente).joinedload(Cliente.pessoa).joinedload(Pessoa.endereco),
        joinedload(OrdemServico.cliente).joinedload(Cliente.pessoa).selectinload(Pessoa.telefones),
        joinedload(OrdemServico.veiculo).joinedload(Veiculo.marca),
        joinedload(OrdemServico.veiculo)
        .joinedload(Veiculo.cliente)
        .joinedload(Cliente.pessoa)
        .joinedload(Pessoa.pessoa_fisica),
        joinedload(OrdemServico.veiculo)
        .joinedload(Veiculo.cliente)
        .joinedload(Cliente.pessoa)
        .joinedload(Pessoa.pessoa_juridica),
        joinedload(OrdemServico.veiculo)
        .joinedload(Veiculo.cliente)
        .joinedload(Cliente.pessoa)
        .joinedload(Pessoa.endereco),
        joinedload(OrdemServico.veiculo)
        .joinedload(Veiculo.cliente)
        .joinedload(Cliente.pessoa)
        .selectinload(Pessoa.telefones),
        selectinload(OrdemServico.itens).joinedload(ItemOrdemServico.item),
    )


def obter_ordem_servico(db: Session, ordem_servico_id: int) -> OrdemServico:
    stmt = (
        select(OrdemServico)
        .where(OrdemServico.id == ordem_servico_id)
        .options(*_opcoes_carregamento_ordem_servico())
    )
    os_obj = db.execute(stmt).scalar_one_or_none()
    if os_obj is None:
        raise NaoEncontradoError("Ordem de serviço não encontrada.")
    return os_obj


def listar_ordens_servico(
    db: Session,
    *,
    q: str | None = None,
    status_id: SituacaoAvaliacao | None = None,
    page: int = 1,
    per_page: int = 10,
) -> PaginacaoOutput[OrdemServicoOutput]:
    stmt = (
        select(OrdemServico)
        .join(OrdemServico.cliente)
        .join(Cliente.pessoa)
        .outerjoin(Pessoa.pessoa_fisica)
        .outerjoin(Pessoa.pessoa_juridica)
        .outerjoin(OrdemServico.veiculo)
        .outerjoin(OrdemServico.orcamento)
    )

    if status_id is not None:
        stmt = stmt.where(OrdemServico.status_id == int(status_id))

    if q and q.strip():
        termo = f"%{q.strip()}%"
        condicoes = [
            OrdemServico.numero.ilike(termo),
            OrdemServico.motor_peca.ilike(termo),
            Orcamento.numero.ilike(termo),
            Veiculo.placa.ilike(termo),
            Veiculo.modelo.ilike(termo),
            Pessoa.nome.ilike(termo),
            PessoaFisica.cpf.ilike(termo),
            PessoaJuridica.cnpj.ilike(termo),
        ]
        placa_limpa = normalizar_placa(q.strip())
        if placa_limpa:
            condicoes.append(Veiculo.placa.ilike(f"%{placa_limpa}%"))

        apenas_digitos = re.sub(r"\D", "", q)
        if apenas_digitos:
            termo_digitos = f"%{apenas_digitos}%"
            condicoes.append(PessoaFisica.cpf.ilike(termo_digitos))
            condicoes.append(PessoaJuridica.cnpj.ilike(termo_digitos))

        stmt = stmt.where(or_(*condicoes))

    total_stmt = select(func.count()).select_from(stmt.subquery())
    total = db.scalar(total_stmt) or 0
    total_pages = max(1, math.ceil(total / per_page))

    offset = (page - 1) * per_page
    items_stmt = (
        stmt.options(*_opcoes_carregamento_ordem_servico())
        .order_by(OrdemServico.data_criacao.desc(), OrdemServico.id.desc())
        .offset(offset)
        .limit(per_page)
    )
    ordens = list(db.execute(items_stmt).scalars().all())

    return PaginacaoOutput[OrdemServicoOutput](
        items=[OrdemServicoOutput.model_validate(o) for o in ordens],
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages,
    )


def criar_ordem_servico(db: Session, dados: OrdemServicoInput) -> OrdemServico:
    obter_cliente(db, dados.cliente_id)

    orcamento: Orcamento | None = None
    if dados.orcamento_id is not None:
        orcamento = obter_orcamento(db, dados.orcamento_id)
        if orcamento.ordem_servico is not None:
            raise ConflitoError(
                f"Este orçamento já possui a ordem de serviço "
                f"{orcamento.ordem_servico.numero} vinculada."
            )
        if orcamento.status_id in (
            int(SituacaoAvaliacao.RECUSADO),
            int(SituacaoAvaliacao.CANCELADO),
        ):
            raise ConflitoError(
                "Não é possível gerar ordem de serviço a partir de um orçamento "
                "recusado ou cancelado."
            )

    if dados.veiculo_id is not None:
        veiculo = obter_veiculo(db, dados.veiculo_id)
        mesmo_vinculo_orcamento = (
            orcamento is not None
            and dados.veiculo_id == orcamento.veiculo_id
            and dados.cliente_id == orcamento.cliente_id
        )
        if veiculo.cliente_id != dados.cliente_id and not mesmo_vinculo_orcamento:
            raise RegraNegocioError("O veículo selecionado não pertence ao cliente informado.")

    for linha in dados.itens:
        obter_item(db, linha.item_id)

    try:
        agora = utc_now()
        numero = gerar_proximo_numero(db, "OS", agora.year)
        if orcamento is not None:
            orcamento.status_id = int(SituacaoAvaliacao.ACEITO)

        os_obj = OrdemServico(
            numero=numero,
            orcamento_id=dados.orcamento_id,
            cliente_id=dados.cliente_id,
            veiculo_id=dados.veiculo_id,
            motor_peca=dados.motor_peca,
            km_entrada=dados.km_entrada,
            status_id=int(dados.status_id),
            descricao=dados.descricao,
            data_criacao=agora,
            data_alteracao=agora,
        )
        for linha in dados.itens:
            os_obj.itens.append(
                ItemOrdemServico(
                    item_id=linha.item_id,
                    tipo_id=int(linha.tipo_id),
                    valor_unitario=linha.valor_unitario,
                    quantidade=linha.quantidade,
                )
            )
        db.add(os_obj)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return obter_ordem_servico(db, os_obj.id)


def atualizar_ordem_servico(
    db: Session, ordem_servico_id: int, dados: OrdemServicoInput
) -> OrdemServico:
    os_obj = obter_ordem_servico(db, ordem_servico_id)
    obter_cliente(db, dados.cliente_id)

    if dados.orcamento_id is not None and dados.orcamento_id != os_obj.orcamento_id:
        raise RegraNegocioError(
            "Não é permitido alterar o orçamento de origem de uma ordem de serviço."
        )

    if dados.veiculo_id is not None:
        veiculo = obter_veiculo(db, dados.veiculo_id)
        mesmo_vinculo_original = (
            dados.veiculo_id == os_obj.veiculo_id and dados.cliente_id == os_obj.cliente_id
        )
        if veiculo.cliente_id != dados.cliente_id and not mesmo_vinculo_original:
            raise RegraNegocioError("O veículo selecionado não pertence ao cliente informado.")

    for linha in dados.itens:
        obter_item(db, linha.item_id)

    try:
        os_obj.cliente_id = dados.cliente_id
        os_obj.veiculo_id = dados.veiculo_id
        os_obj.motor_peca = dados.motor_peca
        os_obj.km_entrada = dados.km_entrada
        os_obj.status_id = int(dados.status_id)
        os_obj.descricao = dados.descricao

        os_obj.itens.clear()
        db.flush()
        for linha in dados.itens:
            os_obj.itens.append(
                ItemOrdemServico(
                    item_id=linha.item_id,
                    tipo_id=int(linha.tipo_id),
                    valor_unitario=linha.valor_unitario,
                    quantidade=linha.quantidade,
                )
            )

        db.commit()
        db.expire_all()
    except Exception:
        db.rollback()
        raise

    return obter_ordem_servico(db, ordem_servico_id)


def excluir_ordem_servico(db: Session, ordem_servico_id: int) -> None:
    os_obj = obter_ordem_servico(db, ordem_servico_id)
    try:
        db.delete(os_obj)
        db.commit()
    except Exception:
        db.rollback()
        raise
