from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.configuracao_sistema import ConfiguracaoSistema
from app.models.pessoa import Pessoa


def test_configuracao_sistema_exige_sessao(client: TestClient) -> None:
    assert client.get("/api/configuracao-sistema").status_code == 401
    assert (
        client.put(
            "/api/configuracao-sistema",
            json={
                "pessoa": {
                    "nome": "Oficina Teste",
                    "cpf": "52998224725",
                    "telefones": [],
                }
            },
        ).status_code
        == 401
    )


def test_obter_configuracao_sistema_vazia_sem_gravar_no_banco(
    auth_client: TestClient, db_session: Session
) -> None:
    total_pessoas_antes = db_session.scalar(select(func.count(Pessoa.id)))

    res = auth_client.get("/api/configuracao-sistema")
    assert res.status_code == 200
    dados = res.json()
    assert dados["id"] is None
    assert dados["pessoa_id"] is None
    assert dados["pessoa"] is None

    total_pessoas_depois = db_session.scalar(select(func.count(Pessoa.id)))
    total_configs = db_session.scalar(select(func.count(ConfiguracaoSistema.id)))
    assert total_pessoas_depois == total_pessoas_antes
    assert total_configs == 0


def test_criar_e_atualizar_configuracao_sistema(auth_client: TestClient) -> None:
    payload_inicial = {
        "pessoa": {
            "nome": "Oficina Central",
            "cpf": "52998224725",
            "email": "contato@oficinacentral.com.br",
            "telefones": [{"ddd": "11", "telefone": "999998888", "tipo_id": 3}],
            "endereco": {
                "logradouro": "Rua das Oficinas",
                "numero": "100",
                "bairro": "Centro",
                "cidade": "São Paulo",
                "estado": "SP",
                "cep": "01001-000",
            },
        }
    }
    res_criacao = auth_client.put("/api/configuracao-sistema", json=payload_inicial)
    assert res_criacao.status_code == 200
    criado = res_criacao.json()
    assert criado["id"] is not None
    assert criado["pessoa_id"] is not None
    assert criado["pessoa"]["nome"] == "Oficina Central"
    assert criado["pessoa"]["cpf"] == "52998224725"

    payload_atualizacao = {
        "pessoa": {
            "nome": "Oficina Central Servicos Automotivos LTDA",
            "cnpj": "11.222.333/0001-81",
            "nome_fantasia": "Oficina Central & Servicos",
            "inscricao_estadual": "ISENTO",
            "email": "atendimento@oficinacentral.com.br",
            "telefones": [
                {"ddd": "11", "telefone": "999998888", "tipo_id": 3},
                {"ddd": "11", "telefone": "32210000", "tipo_id": 2},
            ],
            "endereco": {
                "logradouro": "Avenida Principal",
                "numero": "2500",
                "complemento": "Galpão 3",
                "bairro": "Distrito Industrial",
                "cidade": "Campinas",
                "estado": "SP",
                "cep": "13000-000",
            },
        }
    }
    res_put = auth_client.put("/api/configuracao-sistema", json=payload_atualizacao)
    assert res_put.status_code == 200
    atualizado = res_put.json()
    assert atualizado["id"] == criado["id"]
    assert atualizado["pessoa_id"] == criado["pessoa_id"]
    pessoa = atualizado["pessoa"]
    assert pessoa["nome"] == "Oficina Central Servicos Automotivos LTDA"
    assert pessoa["cnpj"] == "11222333000181"
    assert pessoa["cpf"] is None
    assert pessoa["nome_fantasia"] == "Oficina Central & Servicos"
    assert pessoa["inscricao_estadual"] == "ISENTO"
    assert pessoa["email"] == "atendimento@oficinacentral.com.br"
    assert pessoa["endereco"]["numero"] == "2500"
    assert pessoa["endereco"]["complemento"] == "Galpão 3"
    assert len(pessoa["telefones"]) == 2

    res_get = auth_client.get("/api/configuracao-sistema")
    assert res_get.status_code == 200
    pessoa_get = res_get.json()["pessoa"]
    assert pessoa_get["nome_fantasia"] == "Oficina Central & Servicos"
    assert pessoa_get["endereco"]["complemento"] == "Galpão 3"


def test_configuracao_nao_reaproveita_pessoa_de_cliente(auth_client: TestClient) -> None:
    cpf_cliente = "52998224725"
    res_cliente = auth_client.post(
        "/api/clientes",
        json={
            "pessoa": {
                "nome": "Cliente Existente",
                "cpf": cpf_cliente,
                "telefones": [],
            },
            "ativo": True,
        },
    )
    assert res_cliente.status_code == 201
    cliente_id = res_cliente.json()["id"]

    res_get = auth_client.get("/api/configuracao-sistema")
    assert res_get.status_code == 200
    assert res_get.json()["pessoa"] is None

    res_conflito = auth_client.put(
        "/api/configuracao-sistema",
        json={
            "pessoa": {
                "nome": "Oficina Tentando Usar CPF do Cliente",
                "cpf": cpf_cliente,
                "telefones": [],
            }
        },
    )
    assert res_conflito.status_code == 409

    res_cliente_get = auth_client.get(f"/api/clientes/{cliente_id}")
    assert res_cliente_get.status_code == 200
    assert res_cliente_get.json()["pessoa"]["nome"] == "Cliente Existente"


def test_atualizar_configuracao_sistema_validacao(auth_client: TestClient) -> None:
    res = auth_client.put(
        "/api/configuracao-sistema",
        json={"pessoa": {"nome": "", "cpf": "52998224725"}},
    )
    assert res.status_code == 422
