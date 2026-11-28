import { useEffect, useMemo, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { FileDown, Wrench } from "lucide-react"
import { useFieldArray, useForm } from "react-hook-form"
import { useNavigate } from "react-router-dom"
import { CampoBuscaModal } from "@/components/CampoBuscaModal"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useClientes, type Cliente } from "@/hooks/useClientes"
import { useItens, type Item } from "@/hooks/useItens"
import {
  useAtualizarOrcamento,
  useCriarOrcamento,
  useExcluirOrcamento,
  useOrcamentos,
  type Orcamento,
  type OrcamentoPayload,
} from "@/hooks/useOrcamentos"
import { useVeiculos, type Veiculo } from "@/hooks/useVeiculos"
import {
  calcularDataVencimento,
  calcularTotalLinhaCentavos,
  converterReaisParaCentavos,
  formatarCentavosParaInput,
  formatarDataIsoParaBr,
  formatarMoedaCentavos,
  normalizarQuantidadeDecimal,
  orcamentoFormSchema,
  SITUACAO_AVALIACAO_LABELS,
  SituacaoAvaliacao,
  TIPO_ITEM_LABELS,
  TipoItem,
  type OrcamentoFormValues,
} from "@/lib/validacao"

function hojeIso(): string {
  const agora = new Date()
  const ano = agora.getFullYear()
  const mes = String(agora.getMonth() + 1).padStart(2, "0")
  const dia = String(agora.getDate()).padStart(2, "0")
  return `${ano}-${mes}-${dia}`
}

function formatarVeiculoOuPeca(
  veiculo: Veiculo | null,
  motorPeca: string | null,
): string {
  if (veiculo && motorPeca) {
    return `${veiculo.placa} - ${veiculo.modelo} (${motorPeca})`
  }
  if (veiculo) {
    return `${veiculo.placa} - ${veiculo.modelo}`
  }
  if (motorPeca) {
    return motorPeca
  }
  return "-"
}

function isOrcamentoTravado(orcamento: Orcamento | null): boolean {
  if (!orcamento) return false
  return (
    orcamento.status_id === SituacaoAvaliacao.ACEITO ||
    orcamento.ordem_servico_id !== null
  )
}

function podeGerarOs(orcamento: Orcamento): boolean {
  return (
    orcamento.ordem_servico_id === null &&
    orcamento.status_id !== SituacaoAvaliacao.RECUSADO &&
    orcamento.status_id !== SituacaoAvaliacao.CANCELADO
  )
}

function valoresIniciais(orcamento: Orcamento | null): OrcamentoFormValues {
  if (!orcamento) {
    return {
      cliente_id: 0,
      veiculo_id: 0,
      motor_peca: "",
      status_id: SituacaoAvaliacao.PENDENTE,
      data_emissao: hojeIso(),
      validade_dias: "",
      descricao: "",
      itens: [],
    }
  }
  return {
    cliente_id: orcamento.cliente_id,
    veiculo_id: orcamento.veiculo_id ?? 0,
    motor_peca: orcamento.motor_peca ?? "",
    status_id: orcamento.status_id,
    data_emissao: orcamento.data_emissao,
    validade_dias:
      orcamento.validade_dias !== null ? String(orcamento.validade_dias) : "",
    descricao: orcamento.descricao ?? "",
    itens: orcamento.itens.map((linha) => ({
      item_id: linha.item_id,
      tipo_id: linha.tipo_id,
      quantidade: String(linha.quantidade),
      valor_unitario: formatarCentavosParaInput(linha.valor_unitario),
    })),
  }
}

export function Orcamentos() {
  const navigate = useNavigate()
  const [busca, setBusca] = useState<string>("")
  const [filtroStatus, setFiltroStatus] = useState<string>("")
  const [page, setPage] = useState<number>(1)
  const [modalAberto, setModalAberto] = useState<boolean>(false)
  const [orcamentoEmEdicao, setOrcamentoEmEdicao] = useState<Orcamento | null>(
    null,
  )
  const [orcamentoParaExcluir, setOrcamentoParaExcluir] =
    useState<Orcamento | null>(null)
  const [buscaClienteModal, setBuscaClienteModal] = useState<string>("")
  const [buscaVeiculoModal, setBuscaVeiculoModal] = useState<string>("")
  const [buscaItemModal, setBuscaItemModal] = useState<string>("")
  const [clienteSelecionadoCache, setClienteSelecionadoCache] =
    useState<Cliente | null>(null)
  const [veiculoSelecionadoCache, setVeiculoSelecionadoCache] =
    useState<Veiculo | null>(null)
  const [itensSelecionadosCache, setItensSelecionadosCache] = useState<
    Record<number, Item>
  >({})
  const [erroFormulario, setErroFormulario] = useState<string | null>(null)
  const [erroExclusao, setErroExclusao] = useState<string | null>(null)

  const statusIdParam = filtroStatus ? Number(filtroStatus) : undefined
  const somenteLeitura = isOrcamentoTravado(orcamentoEmEdicao)

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<OrcamentoFormValues>({
    resolver: zodResolver(orcamentoFormSchema),
    defaultValues: valoresIniciais(null),
  })

  const { fields, append, remove } = useFieldArray({
    control,
    name: "itens",
  })

  const clienteIdSelecionado = Number(watch("cliente_id") || 0)
  const veiculoIdSelecionado = Number(watch("veiculo_id") || 0)
  const dataEmissaoWatch = watch("data_emissao")
  const validadeDiasWatch = watch("validade_dias")
  const itensWatch = watch("itens")

  const { data, isLoading, isError, error, refetch } = useOrcamentos({
    q: busca,
    status_id: statusIdParam,
    page,
    per_page: 10,
  })
  const { data: clientesData, isLoading: carregandoClientes } = useClientes({
    q: buscaClienteModal,
    ativo: true,
    page: 1,
    per_page: 50,
  })
  const { data: veiculosData, isLoading: carregandoVeiculos } = useVeiculos({
    q: buscaVeiculoModal,
    cliente_id: clienteIdSelecionado > 0 ? clienteIdSelecionado : undefined,
    page: 1,
    per_page: 50,
  })
  const { data: itensAtivosData, isLoading: carregandoItens } = useItens({
    q: buscaItemModal,
    ativo: true,
    page: 1,
    per_page: 100,
  })

  const criarMutation = useCriarOrcamento()
  const atualizarMutation = useAtualizarOrcamento()
  const excluirMutation = useExcluirOrcamento()

  const opcoesClientes = useMemo<Cliente[]>(() => {
    const lista = clientesData?.items ?? []
    if (
      orcamentoEmEdicao &&
      !lista.some((c) => c.id === orcamentoEmEdicao.cliente.id)
    ) {
      return [orcamentoEmEdicao.cliente, ...lista]
    }
    return lista
  }, [clientesData, orcamentoEmEdicao])

  const opcoesVeiculos = useMemo<Veiculo[]>(() => {
    const lista = veiculosData?.items ?? []
    if (
      orcamentoEmEdicao?.veiculo &&
      (!clienteIdSelecionado ||
        orcamentoEmEdicao.cliente_id === clienteIdSelecionado) &&
      !lista.some((v) => v.id === orcamentoEmEdicao.veiculo?.id)
    ) {
      return [orcamentoEmEdicao.veiculo, ...lista]
    }
    return lista
  }, [veiculosData, orcamentoEmEdicao, clienteIdSelecionado])

  const opcoesItens = useMemo<Item[]>(() => {
    const mapa = new Map<number, Item>()
    for (const item of itensAtivosData?.items ?? []) {
      mapa.set(item.id, item)
    }
    if (orcamentoEmEdicao) {
      for (const linha of orcamentoEmEdicao.itens) {
        if (!mapa.has(linha.item.id)) {
          mapa.set(linha.item.id, linha.item)
        }
      }
    }
    return Array.from(mapa.values())
  }, [itensAtivosData, orcamentoEmEdicao])

  const clienteSelecionado = useMemo<Cliente | null>(() => {
    if (!clienteIdSelecionado) return null
    return (
      opcoesClientes.find((c) => c.id === clienteIdSelecionado) ??
      (clienteSelecionadoCache?.id === clienteIdSelecionado
        ? clienteSelecionadoCache
        : null) ??
      (orcamentoEmEdicao?.cliente.id === clienteIdSelecionado
        ? orcamentoEmEdicao.cliente
        : null)
    )
  }, [
    clienteIdSelecionado,
    opcoesClientes,
    clienteSelecionadoCache,
    orcamentoEmEdicao,
  ])

  const veiculoSelecionado = useMemo<Veiculo | null>(() => {
    if (!veiculoIdSelecionado) return null
    return (
      opcoesVeiculos.find((v) => v.id === veiculoIdSelecionado) ??
      (veiculoSelecionadoCache?.id === veiculoIdSelecionado
        ? veiculoSelecionadoCache
        : null) ??
      (orcamentoEmEdicao?.veiculo?.id === veiculoIdSelecionado
        ? orcamentoEmEdicao.veiculo
        : null)
    )
  }, [
    veiculoIdSelecionado,
    opcoesVeiculos,
    veiculoSelecionadoCache,
    orcamentoEmEdicao,
  ])

  const vencimentoCalculado = calcularDataVencimento(
    dataEmissaoWatch ?? "",
    validadeDiasWatch ?? "",
  )

  const totalCalculadoCentavos = (itensWatch ?? []).reduce(
    (acc, linha) =>
      acc +
      calcularTotalLinhaCentavos(
        linha?.quantidade ?? "",
        linha?.valor_unitario ?? "",
      ),
    0,
  )

  useEffect(() => {
    if (modalAberto) {
      reset(valoresIniciais(orcamentoEmEdicao))
      setBuscaClienteModal("")
      setBuscaVeiculoModal("")
      setBuscaItemModal("")
      setClienteSelecionadoCache(orcamentoEmEdicao?.cliente ?? null)
      setVeiculoSelecionadoCache(orcamentoEmEdicao?.veiculo ?? null)
      const cacheInicialItens: Record<number, Item> = {}
      if (orcamentoEmEdicao) {
        for (const linha of orcamentoEmEdicao.itens) {
          cacheInicialItens[linha.item.id] = linha.item
        }
      }
      setItensSelecionadosCache(cacheInicialItens)
      setErroFormulario(null)
    }
  }, [modalAberto, orcamentoEmEdicao, reset])

  function obterNomeItem(itemId: number): string {
    if (!itemId) return ""
    const item =
      opcoesItens.find((i) => i.id === itemId) ?? itensSelecionadosCache[itemId]
    return item?.nome ?? ""
  }

  function abrirNovo() {
    setOrcamentoEmEdicao(null)
    setModalAberto(true)
  }

  function abrirEdicao(orcamento: Orcamento) {
    setOrcamentoEmEdicao(orcamento)
    setModalAberto(true)
  }

  function irParaGerarOs(orcamento: Orcamento) {
    setModalAberto(false)
    navigate("/ordens-servico", { state: { orcamentoOrigem: orcamento } })
  }

  async function onSubmit(valores: OrcamentoFormValues) {
    if (somenteLeitura) return
    setErroFormulario(null)
    const validadeLimpa = valores.validade_dias.trim()
    const descLimpa = valores.descricao.trim()
    const motorPecaLimpo = valores.motor_peca.trim()

    const payload: OrcamentoPayload = {
      cliente_id: valores.cliente_id,
      veiculo_id: valores.veiculo_id > 0 ? valores.veiculo_id : null,
      motor_peca: motorPecaLimpo || null,
      status_id: valores.status_id,
      data_emissao: valores.data_emissao.trim(),
      validade_dias: validadeLimpa ? Number(validadeLimpa) : null,
      descricao: descLimpa || null,
      itens: valores.itens.map((linha) => ({
        item_id: linha.item_id,
        tipo_id: linha.tipo_id,
        quantidade: normalizarQuantidadeDecimal(linha.quantidade) ?? "1.00",
        valor_unitario: converterReaisParaCentavos(linha.valor_unitario) ?? 0,
      })),
    }

    try {
      if (orcamentoEmEdicao) {
        await atualizarMutation.mutateAsync({
          id: orcamentoEmEdicao.id,
          payload,
        })
      } else {
        await criarMutation.mutateAsync(payload)
      }
      setModalAberto(false)
    } catch (err) {
      setErroFormulario(
        err instanceof Error ? err.message : "Erro ao salvar orçamento.",
      )
    }
  }

  async function confirmarExclusao() {
    if (!orcamentoParaExcluir) return
    setErroExclusao(null)
    try {
      await excluirMutation.mutateAsync(orcamentoParaExcluir.id)
      setOrcamentoParaExcluir(null)
    } catch (err) {
      setErroExclusao(
        err instanceof Error ? err.message : "Erro ao excluir orçamento.",
      )
    }
  }

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Orçamentos</h1>
        <Button onClick={abrirNovo}>Novo orçamento</Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Input
            placeholder="Buscar por número, placa, motor/peça ou cliente..."
            aria-label="Buscar orçamentos"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value)
              setPage(1)
            }}
          />
        </div>
        <div>
          <select
            aria-label="Filtrar por status"
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            value={filtroStatus}
            onChange={(e) => {
              setFiltroStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="">Todos os status</option>
            {Object.entries(SITUACAO_AVALIACAO_LABELS).map(([codigo, label]) => (
              <option key={codigo} value={codigo}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading && (
        <p className="text-muted-foreground">Carregando orçamentos...</p>
      )}

      {isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-destructive">
            {error instanceof Error
              ? error.message
              : "Erro ao carregar orçamentos."}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length === 0 && (
        <p className="text-muted-foreground">Nenhum orçamento encontrado.</p>
      )}

      {!isLoading && !isError && data && data.items.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Número</TableHead>
                <TableHead>Veículo / Peça</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Emissão</TableHead>
                <TableHead>Vencimento</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Total</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((orc) => {
                const travado = isOrcamentoTravado(orc)
                return (
                  <TableRow key={orc.id}>
                    <TableCell className="font-mono font-medium">
                      <div>{orc.numero}</div>
                      {orc.ordem_servico_numero && (
                        <div className="text-xs text-muted-foreground">
                          OS: {orc.ordem_servico_numero}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="md:whitespace-normal">
                      {formatarVeiculoOuPeca(orc.veiculo, orc.motor_peca)}
                    </TableCell>
                    <TableCell className="md:whitespace-normal">
                      {orc.cliente.pessoa.nome}
                    </TableCell>
                    <TableCell>
                      {formatarDataIsoParaBr(orc.data_emissao)}
                    </TableCell>
                    <TableCell>
                      {formatarDataIsoParaBr(orc.data_vencimento)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {SITUACAO_AVALIACAO_LABELS[orc.status_id] ??
                          orc.status_id}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      {formatarMoedaCentavos(orc.total)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="px-2.5"
                          onClick={() =>
                            window.open(
                              `/api/orcamentos/${orc.id}/pdf`,
                              "_blank",
                            )
                          }
                          title="Baixar ou visualizar PDF do orçamento"
                        >
                          <FileDown className="size-3.5" />
                          PDF
                        </Button>
                        {podeGerarOs(orc) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="px-2.5"
                            onClick={() => irParaGerarOs(orc)}
                            title="Gerar ordem de serviço a partir deste orçamento"
                          >
                            <Wrench className="size-3.5" />
                            Gerar OS
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="px-2.5"
                          onClick={() => abrirEdicao(orc)}
                        >
                          {travado ? "Visualizar" : "Editar"}
                        </Button>
                        {!travado && (
                          <Button
                            variant="destructive"
                            size="sm"
                            className="px-2.5"
                            onClick={() => {
                              setErroExclusao(null)
                              setOrcamentoParaExcluir(orc)
                            }}
                          >
                            Excluir
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>

          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Página {data.page} de {data.total_pages} ({data.total} registro(s))
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {orcamentoEmEdicao
                ? somenteLeitura
                  ? `Visualizar orçamento ${orcamentoEmEdicao.numero}`
                  : `Editar orçamento ${orcamentoEmEdicao.numero}`
                : "Novo orçamento"}
            </DialogTitle>
            <DialogDescription>
              {orcamentoEmEdicao
                ? somenteLeitura
                  ? `Este orçamento está aceito${orcamentoEmEdicao.ordem_servico_numero ? ` (vinculado à OS ${orcamentoEmEdicao.ordem_servico_numero})` : ""} e encontra-se travado para alterações.`
                  : `Número do orçamento: ${orcamentoEmEdicao.numero}`
                : "O número sequencial será gerado automaticamente ao salvar."}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="flex flex-col gap-4"
            noValidate
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cliente_id">Cliente</Label>
                <CampoBuscaModal
                  id="cliente_id"
                  valorId={clienteIdSelecionado}
                  textoSelecionado={
                    clienteSelecionado ? clienteSelecionado.pessoa.nome : ""
                  }
                  placeholder="Clique na lupa para selecionar o cliente..."
                  rotuloBotaoLupa="Pesquisar cliente"
                  tituloModal="Selecionar cliente"
                  descricaoModal="Busque por nome, CPF ou CNPJ e selecione o cliente do orçamento."
                  placeholderBusca="Buscar cliente por nome, CPF ou CNPJ..."
                  busca={buscaClienteModal}
                  onBuscaChange={setBuscaClienteModal}
                  carregando={carregandoClientes}
                  disabled={somenteLeitura}
                  mensagemVazio="Nenhum cliente encontrado."
                  opcoes={opcoesClientes.map((cliente) => ({
                    id: cliente.id,
                    titulo: cliente.pessoa.nome,
                    subtitulo: cliente.pessoa.cpf
                      ? `CPF: ${cliente.pessoa.cpf}`
                      : cliente.pessoa.cnpj
                        ? `CNPJ: ${cliente.pessoa.cnpj}`
                        : null,
                  }))}
                  onSelecionar={(idEscolhido) => {
                    const achado =
                      opcoesClientes.find((c) => c.id === idEscolhido) ?? null
                    if (achado) setClienteSelecionadoCache(achado)
                    setValue("cliente_id", idEscolhido, {
                      shouldValidate: true,
                    })
                    if (
                      veiculoSelecionado &&
                      veiculoSelecionado.cliente_id !== idEscolhido
                    ) {
                      setVeiculoSelecionadoCache(null)
                      setValue("veiculo_id", 0, { shouldValidate: true })
                    }
                  }}
                />
                {errors.cliente_id && (
                  <p className="text-sm text-destructive">
                    {errors.cliente_id.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="veiculo_id">Veículo (opcional)</Label>
                <CampoBuscaModal
                  id="veiculo_id"
                  valorId={veiculoIdSelecionado}
                  textoSelecionado={
                    veiculoSelecionado
                      ? `${veiculoSelecionado.placa} - ${veiculoSelecionado.modelo} (${veiculoSelecionado.cliente.pessoa.nome})`
                      : ""
                  }
                  placeholder="Opcional: selecione um veículo..."
                  rotuloBotaoLupa="Pesquisar veículo"
                  rotuloBotaoLimpar="Limpar veículo"
                  tituloModal="Selecionar veículo"
                  descricaoModal="Busque por placa, modelo ou cliente e selecione o veículo do orçamento."
                  placeholderBusca="Buscar veículo por placa, modelo ou cliente..."
                  busca={buscaVeiculoModal}
                  onBuscaChange={setBuscaVeiculoModal}
                  carregando={carregandoVeiculos}
                  disabled={somenteLeitura}
                  mensagemVazio="Nenhum veículo encontrado."
                  opcoes={opcoesVeiculos.map((veiculo) => ({
                    id: veiculo.id,
                    titulo: `${veiculo.placa} — ${veiculo.marca.nome} ${veiculo.modelo}`,
                    subtitulo: `Cliente: ${veiculo.cliente.pessoa.nome}`,
                  }))}
                  onSelecionar={(idEscolhido) => {
                    const achado =
                      opcoesVeiculos.find((v) => v.id === idEscolhido) ?? null
                    if (achado) {
                      setVeiculoSelecionadoCache(achado)
                      setClienteSelecionadoCache(achado.cliente)
                      setValue("cliente_id", achado.cliente_id, {
                        shouldValidate: true,
                      })
                    }
                    setValue("veiculo_id", idEscolhido, {
                      shouldValidate: true,
                    })
                  }}
                  onLimpar={() => {
                    setVeiculoSelecionadoCache(null)
                    setValue("veiculo_id", 0, { shouldValidate: true })
                  }}
                />
                {errors.veiculo_id && (
                  <p className="text-sm text-destructive">
                    {errors.veiculo_id.message}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="motor_peca">
                Motor / Peça (obrigatório quando sem veículo)
              </Label>
              <Input
                id="motor_peca"
                disabled={somenteLeitura}
                placeholder="Ex.: Cabeçote Fire 1.0 8v, Bloco Motor AP 1.8..."
                {...register("motor_peca")}
              />
              {errors.motor_peca && (
                <p className="text-sm text-destructive">
                  {errors.motor_peca.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="data_emissao">Data de emissão</Label>
                <Input
                  id="data_emissao"
                  type="date"
                  disabled={somenteLeitura}
                  {...register("data_emissao")}
                />
                {errors.data_emissao && (
                  <p className="text-sm text-destructive">
                    {errors.data_emissao.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="validade_dias">Validade (dias)</Label>
                <Input
                  id="validade_dias"
                  placeholder="15"
                  disabled={somenteLeitura}
                  {...register("validade_dias")}
                />
                {errors.validade_dias && (
                  <p className="text-sm text-destructive">
                    {errors.validade_dias.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <span
                  id="rotulo_vencimento_orcamento"
                  className="text-sm font-medium"
                >
                  Vencimento
                </span>
                <div
                  aria-label="Vencimento calculado"
                  aria-labelledby="rotulo_vencimento_orcamento"
                  className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm"
                >
                  {formatarDataIsoParaBr(vencimentoCalculado)}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="status_id">Status</Label>
                <select
                  id="status_id"
                  disabled={somenteLeitura}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60"
                  {...register("status_id", { valueAsNumber: true })}
                >
                  {Object.entries(SITUACAO_AVALIACAO_LABELS).map(
                    ([codigo, label]) => (
                      <option key={codigo} value={Number(codigo)}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="descricao">Descrição / Observações</Label>
              <Input
                id="descricao"
                disabled={somenteLeitura}
                {...register("descricao")}
              />
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Itens do orçamento</span>
                {!somenteLeitura && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      append({
                        item_id: 0,
                        tipo_id: TipoItem.MAO_DE_OBRA,
                        quantidade: "1.00",
                        valor_unitario: "0.00",
                      })
                    }
                  >
                    Adicionar item
                  </Button>
                )}
              </div>

              {fields.map((field, index) => {
                const linhaAtual = itensWatch?.[index]
                const itemIdAtual = Number(linhaAtual?.item_id || 0)
                const subtotalLinha = calcularTotalLinhaCentavos(
                  linhaAtual?.quantidade ?? "",
                  linhaAtual?.valor_unitario ?? "",
                )

                return (
                  <div
                    key={field.id}
                    className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 sm:p-4"
                  >
                    <div className="flex items-center justify-between border-b pb-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Item #{index + 1}
                      </span>
                      {!somenteLeitura && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => remove(index)}
                        >
                          Remover item
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="flex flex-col gap-1.5 sm:col-span-7">
                        <Label htmlFor={`itens.${index}.item_id`}>Item</Label>
                        <CampoBuscaModal
                          id={`itens.${index}.item_id`}
                          valorId={itemIdAtual}
                          textoSelecionado={obterNomeItem(itemIdAtual)}
                          placeholder="Clique na lupa para selecionar um item..."
                          rotuloBotaoLupa="Pesquisar item"
                          tituloModal="Selecionar item"
                          descricaoModal="Busque e selecione o item (peça ou serviço) do catálogo."
                          placeholderBusca="Buscar item por nome..."
                          busca={buscaItemModal}
                          onBuscaChange={setBuscaItemModal}
                          carregando={carregandoItens}
                          disabled={somenteLeitura}
                          mensagemVazio="Nenhum item encontrado."
                          opcoes={opcoesItens.map((item) => ({
                            id: item.id,
                            titulo: item.nome,
                          }))}
                          onSelecionar={(idEscolhido) => {
                            const achado =
                              opcoesItens.find((i) => i.id === idEscolhido) ??
                              null
                            if (achado) {
                              setItensSelecionadosCache((prev) => ({
                                ...prev,
                                [achado.id]: achado,
                              }))
                            }
                            setValue(`itens.${index}.item_id`, idEscolhido, {
                              shouldValidate: true,
                            })
                          }}
                        />
                        {errors.itens?.[index]?.item_id && (
                          <p className="text-xs text-destructive">
                            {errors.itens[index]?.item_id?.message}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5 sm:col-span-5">
                        <Label htmlFor={`itens.${index}.tipo_id`}>Tipo</Label>
                        <select
                          id={`itens.${index}.tipo_id`}
                          disabled={somenteLeitura}
                          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60"
                          {...register(`itens.${index}.tipo_id`, {
                            valueAsNumber: true,
                          })}
                        >
                          {Object.entries(TIPO_ITEM_LABELS).map(
                            ([codigo, label]) => (
                              <option key={codigo} value={Number(codigo)}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:col-span-8 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor={`itens.${index}.quantidade`}>Qtd.</Label>
                          <Input
                            id={`itens.${index}.quantidade`}
                            placeholder="1.00"
                            disabled={somenteLeitura}
                            {...register(`itens.${index}.quantidade`)}
                          />
                          {errors.itens?.[index]?.quantidade && (
                            <p className="text-xs text-destructive">
                              {errors.itens[index]?.quantidade?.message}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor={`itens.${index}.valor_unitario`}>
                            Valor unit. (R$)
                          </Label>
                          <Input
                            id={`itens.${index}.valor_unitario`}
                            placeholder="150.00"
                            disabled={somenteLeitura}
                            {...register(`itens.${index}.valor_unitario`)}
                          />
                          {errors.itens?.[index]?.valor_unitario && (
                            <p className="text-xs text-destructive">
                              {errors.itens[index]?.valor_unitario?.message}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 sm:col-span-4">
                        <span className="text-sm font-medium">Subtotal</span>
                        <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm font-semibold">
                          {formatarMoedaCentavos(subtotalLinha)}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}

              <div className="flex items-center justify-end border-t pt-2">
                <span className="text-base font-bold">
                  Total: {formatarMoedaCentavos(totalCalculadoCentavos)}
                </span>
              </div>
            </div>

            {erroFormulario && (
              <p role="alert" className="text-sm text-destructive">
                {erroFormulario}
              </p>
            )}

            <DialogFooter>
              {orcamentoEmEdicao && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    window.open(
                      `/api/orcamentos/${orcamentoEmEdicao.id}/pdf`,
                      "_blank",
                    )
                  }
                >
                  <FileDown className="size-4" />
                  PDF do orçamento
                </Button>
              )}
              {orcamentoEmEdicao && podeGerarOs(orcamentoEmEdicao) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => irParaGerarOs(orcamentoEmEdicao)}
                >
                  <Wrench className="size-4" />
                  Gerar OS
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalAberto(false)}
              >
                {somenteLeitura ? "Fechar" : "Cancelar"}
              </Button>
              {!somenteLeitura && (
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Salvando..." : "Salvar"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(orcamentoParaExcluir)}
        onOpenChange={(aberto) => {
          if (!aberto) setOrcamentoParaExcluir(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar exclusão</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o orçamento{" "}
              <strong>{orcamentoParaExcluir?.numero}</strong>?
            </DialogDescription>
          </DialogHeader>

          {erroExclusao && (
            <p role="alert" className="text-sm text-destructive">
              {erroExclusao}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOrcamentoParaExcluir(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={excluirMutation.isPending}
              onClick={() => void confirmarExclusao()}
            >
              Confirmar exclusão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  )
}
