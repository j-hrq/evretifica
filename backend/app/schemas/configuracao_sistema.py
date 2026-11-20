from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.pessoa import PessoaInput, PessoaOutput


class ConfiguracaoSistemaUpdate(BaseModel):
    pessoa: PessoaInput


class ConfiguracaoSistemaResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int | None = None
    pessoa_id: int | None = None
    pessoa: PessoaOutput | None = None
    data_criacao: datetime | None = None
    data_alteracao: datetime | None = None
