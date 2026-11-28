import { useEffect, useMemo, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { FileDown } from "lucide-react"
import { useFieldArray, useForm } from "react-hook-form"
import { useLocation, useNavigate } from "react-router-dom"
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
import type { Orcamento } from "@/hooks/useOrcamentos"
import {
  useAtualizarOrdemServico,
  useCriarOrdemServico,
  useExcluirOrdemServico,
  useOrdensServico,
  type OrdemServico,
  type OrdemServicoPayload,
} from "@/hooks/useOrdensServico"
import { useVeiculos, type Veiculo } from "@/hooks/useVeiculos"
import {
  calcularTotalLinhaCentavos,
  converterReaisParaCentavos,
  formatarCentavosParaInput,
  formatarMoedaCentavos,
  normalizarQuantidadeDecimal,
  ordemServicoFormSchema,
  SITUACAO_AVALIACAO_LABELS,
  SituacaoAvaliacao,
  TIPO_ITEM_LABELS,
  TipoItem,
  type OrdemServicoFormValues,
} from "@/lib/validacao"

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

function valoresIniciais(
  osObj: OrdemServico | null,
  orcOrigem: Orcamento | null = null,
): OrdemServicoFormValues {
  if (orcOrigem) {
    return {
      orcamento_id: orcOrigem.id,
      cliente_id: orcOrigem.cliente_id,
      veiculo_id: orcOrigem.veiculo_id ?? 0,
      motor_peca: orcOrigem.motor_peca ?? "",
      km_entrada: "",
      status_id: SituacaoAvaliacao.PENDENTE,
      descricao: orcOrigem.descricao ?? "",
      itens: orcOrigem.itens.map((linha) => ({
        item_id: linha.item_id,
        tipo_id: linha.tipo_id,
        quantidade: String(linha.quantidade),
        valor_unitario: formatarCentavosParaInput(linha.valor_unitario),
      })),
    }
  }
  if (!osObj) {
    return {
      orcamento_id: null,
      cliente_id: 0,
      veiculo_id: 0,
      motor_peca: "",
      km_entrada: "",
      status_id: SituacaoAvaliacao.PENDENTE,
      descricao: "",
      itens: [],
    }
  }
  return {
    orcamento_id: osObj.orcamento_id,
    cliente_id: osObj.cliente_id,
    veiculo_id: osObj.veiculo_id ?? 0,
    motor_peca: osObj.motor_peca ?? "",
    km_entrada: osObj.km_entrada !== null ? String(osObj.km_entrada) : "",
    status_id: osObj.status_id,
    descricao: osObj.descricao ?? "",
    itens: osObj.itens.map((linha) => ({
      item_id: linha.item_id,
      tipo_id: linha.tipo_id,
      quantidade: String(linha.quantidade),
      valor_unitario: formatarCentavosParaInput(linha.valor_unitario),
    })),
  }
}

export function OrdensServico() {
  const location = useLocation()
  const navigate = useNavigate()
  const [busca, setBusca] = useState<string>("")
  const [filtroStatus, setFiltroStatus] = useState<string>("")
  const [page, setPage] = useState<number>(1)
  const [modalAberto, setModalAberto] = useState<boolean>(false)
  const [osEmEdicao, setOsEmEdicao] = useState<OrdemServico | null>(null)
  const [orcamentoOrigemConversao, setOrcamentoOrigemConversao] =
    useState<Orcamento | null>(null)
  const [osParaExcluir, setOsParaExcluir] = useState<OrdemServico | null>(null)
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

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<OrdemServicoFormValues>({
    resolver: zodResolver(ordemServicoFormSchema),
    defaultValues: valoresIniciais(null),
  })

  const { fields, append, remove } = useFieldArray({
    control,
    name: "itens",
  })

  const clienteIdSelecionado = Number(watch("cliente_id") || 0)
  const veiculoIdSelecionado = Number(watch("veiculo_id") || 0)
  const itensWatch = watch("itens")

  const { data, isLoading, isError, error, refetch } = useOrdensServico({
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

  const criarMutation = useCriarOrdemServico()
  const atualizarMutation = useAtualizarOrdemServico()
  const excluirMutation = useExcluirOrdemServico()

  useEffect(() => {
    const estado = location.state as { orcamentoOrigem?: Orcamento } | null
    if (estado?.orcamentoOrigem) {
      const orc = estado.orcamentoOrigem
      setOsEmEdicao(null)
      setOrcamentoOrigemConversao(orc)
      setModalAberto(true)
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.state, location.pathname, navigate])

  const opcoesClientes = useMemo<Cliente[]>(() => {
    const lista = clientesData?.items ?? []
    const clienteBase =
      osEmEdicao?.cliente ?? orcamentoOrigemConversao?.cliente ?? null
    if (clienteBase && !lista.some((c) => c.id === clienteBase.id)) {
      return [clienteBase, ...lista]
    }
    return lista
  }, [clientesData, osEmEdicao, orcamentoOrigemConversao])

  const opcoesVeiculos = useMemo<Veiculo[]>(() => {
    const lista = veiculosData?.items ?? []
    const veiculoBase =
      osEmEdicao?.veiculo ?? orcamentoOrigemConversao?.veiculo ?? null
    const clienteIdBase =
      osEmEdicao?.cliente_id ?? orcamentoOrigemConversao?.cliente_id ?? 0
    if (
      veiculoBase &&
      (!clienteIdSelecionado || clienteIdBase === clienteIdSelecionado) &&
      !lista.some((v) => v.id === veiculoBase.id)
    ) {
      return [veiculoBase, ...lista]
    }
    return lista
  }, [
    veiculosData,
    osEmEdicao,
    orcamentoOrigemConversao,
    clienteIdSelecionado,
  ])

  const opcoesItens = useMemo<Item[]>(() => {
    const mapa = new Map<number, Item>()
    for (const item of itensAtivosData?.items ?? []) {
      mapa.set(item.id, item)
    }
    const linhasBase =
      osEmEdicao?.itens ?? orcamentoOrigemConversao?.itens ?? []
    for (const linha of linhasBase) {
      if (!mapa.has(linha.item.id)) {
        mapa.set(linha.item.id, linha.item)
      }
    }
    return Array.from(mapa.values())
  }, [itensAtivosData, osEmEdicao, orcamentoOrigemConversao])

  const clienteSelecionado = useMemo<Cliente | null>(() => {
    if (!clienteIdSelecionado) return null
    return (
      opcoesClientes.find((c) => c.id === clienteIdSelecionado) ??
      (clienteSelecionadoCache?.id === clienteIdSelecionado
        ? clienteSelecionadoCache
        : null) ??
      (osEmEdicao?.cliente.id === clienteIdSelecionado
        ? osEmEdicao.cliente
        : null) ??
      (orcamentoOrigemConversao?.cliente.id === clienteIdSelecionado
        ? orcamentoOrigemConversao.cliente
        : null)
    )
  }, [
    clienteIdSelecionado,
    opcoesClientes,
    clienteSelecionadoCache,
    osEmEdicao,
    orcamentoOrigemConversao,
  ])

  const veiculoSelecionado = useMemo<Veiculo | null>(() => {
    if (!veiculoIdSelecionado) return null
    return (
      opcoesVeiculos.find((v) => v.id === veiculoIdSelecionado) ??
      (veiculoSelecionadoCache?.id === veiculoIdSelecionado
        ? veiculoSelecionadoCache
        : null) ??
      (osEmEdicao?.veiculo?.id === veiculoIdSelecionado
        ? osEmEdicao.veiculo
        : null) ??
      (orcamentoOrigemConversao?.veiculo?.id === veiculoIdSelecionado
        ? orcamentoOrigemConversao.veiculo
        : null)
    )
  }, [
    veiculoIdSelecionado,
    opcoesVeiculos,
    veiculoSelecionadoCache,
    osEmEdicao,
    orcamentoOrigemConversao,
  ])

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
      reset(valoresIniciais(osEmEdicao, orcamentoOrigemConversao))
      setBuscaClienteModal("")
      setBuscaVeiculoModal("")
      setBuscaItemModal("")
      setClienteSelecionadoCache(
        osEmEdicao?.cliente ?? orcamentoOrigemConversao?.cliente ?? null,
      )
      setVeiculoSelecionadoCache(
        osEmEdicao?.veiculo ?? orcamentoOrigemConversao?.veiculo ?? null,
      )
      const cacheInicialItens: Record<number, Item> = {}
      const linhasBase =
        osEmEdicao?.itens ?? orcamentoOrigemConversao?.itens ?? []
      for (const linha of linhasBase) {
        cacheInicialItens[linha.item.id] = linha.item
      }
      setItensSelecionadosCache(cacheInicialItens)
      setErroFormulario(null)
    }
  }, [modalAberto, osEmEdicao, orcamentoOrigemConversao, reset])

  function obterNomeItem(itemId: number): string {
    if (!itemId) return ""
    const item =
      opcoesItens.find((i) => i.id === itemId) ?? itensSelecionadosCache[itemId]
    return item?.nome ?? ""
  }

  function abrirNova() {
    setOsEmEdicao(null)
    setOrcamentoOrigemConversao(null)
    setModalAberto(true)
  }

  function abrirEdicao(osObj: OrdemServico) {
    setOsEmEdicao(osObj)
    setOrcamentoOrigemConversao(null)
    setModalAberto(true)
  }

  async function onSubmit(valores: OrdemServicoFormValues) {
    setErroFormulario(null)
    const kmLimpo = valores.km_entrada.trim()
    const descLimpa = valores.descricao.trim()
    const motorPecaLimpo = valores.motor_peca.trim()

    const payload: OrdemServicoPayload = {
      orcamento_id: valores.orcamento_id ?? null,
      cliente_id: valores.cliente_id,
      veiculo_id: valores.veiculo_id > 0 ? valores.veiculo_id : null,
      motor_peca: motorPecaLimpo || null,
      km_entrada: kmLimpo ? Number(kmLimpo) : null,
      status_id: valores.status_id,
      descricao: descLimpa || null,
      itens: valores.itens.map((linha) => ({
        item_id: linha.item_id,
        tipo_id: linha.tipo_id,
        quantidade: normalizarQuantidadeDecimal(linha.quantidade) ?? "1.00",
        valor_unitario: converterReaisParaCentavos(linha.valor_unitario) ?? 0,
      })),
    }

    try {
      if (osEmEdicao) {
        await atualizarMutation.mutateAsync({
          id: osEmEdicao.id,
          payload,
        })
      } else {
        await criarMutation.mutateAsync(payload)
      }
      setOrcamentoOrigemConversao(null)
      setModalAberto(false)
    } catch (err) {
      setErroFormulario(
        err instanceof Error ? err.message : "Erro ao salvar ordem de serviço.",
      )
    }
  }

  async function confirmarExclusao() {
    if (!osParaExcluir) return
    setErroExclusao(null)
    try {
      await excluirMutation.mutateAsync(osParaExcluir.id)
      setOsParaExcluir(null)
    } catch (err) {
      setErroExclusao(
        err instanceof Error
          ? err.message
          : "Erro ao excluir ordem de serviço.",
      )
    }
  }

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Ordens de serviço</h1>
        <Button onClick={abrirNova}>Nova OS</Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Input
            placeholder="Buscar por número, placa, motor/peça ou cliente..."
            aria-label="Buscar ordens de serviço"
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
        <p className="text-muted-foreground">Carregando ordens de serviço...</p>
      )}

      {isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-destructive">
            {error instanceof Error
              ? error.message
              : "Erro ao carregar ordens de serviço."}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {!isLoading && !isError && data && data.items.length === 0 && (
        <p className="text-muted-foreground">
          Nenhuma ordem de serviço encontrada.
        </p>
      )}

      {!isLoading && !isError && data && data.items.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Número</TableHead>
                <TableHead>Veículo / Peça</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>KM entrada</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Total</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((osObj) => (
                <TableRow key={osObj.id}>
                  <TableCell className="font-mono font-medium">
                    <div>{osObj.numero}</div>
                    {osObj.orcamento_numero && (
                      <div className="text-xs text-muted-foreground">
                        Orc: {osObj.orcamento_numero}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="md:whitespace-normal">
                    {formatarVeiculoOuPeca(osObj.veiculo, osObj.motor_peca)}
                  </TableCell>
                  <TableCell className="md:whitespace-normal">
                    {osObj.cliente.pessoa.nome}
                  </TableCell>
                  <TableCell>
                    {osObj.km_entrada !== null
                      ? osObj.km_entrada.toLocaleString("pt-BR")
                      : "-"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {SITUACAO_AVALIACAO_LABELS[osObj.status_id] ??
                        osObj.status_id}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-medium">
                    {formatarMoedaCentavos(osObj.total)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="px-2.5"
                        onClick={() =>
                          window.open(
                            `/api/ordens-servico/${osObj.id}/pdf`,
                            "_blank",
                          )
                        }
                        title="Baixar ou visualizar PDF da OS"
                      >
                        <FileDown className="size-3.5" />
                        PDF
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="px-2.5"
                        onClick={() => abrirEdicao(osObj)}
                      >
                        Editar
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="px-2.5"
                        onClick={() => {
                          setErroExclusao(null)
                          setOsParaExcluir(osObj)
                        }}
                      >
                        Excluir
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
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
              {osEmEdicao
                ? `Editar OS ${osEmEdicao.numero}`
                : orcamentoOrigemConversao
                  ? `Gerar OS a partir do orçamento ${orcamentoOrigemConversao.numero}`
                  : "Nova ordem de serviço"}
            </DialogTitle>
            <DialogDescription>
              {osEmEdicao
                ? `Número da OS: ${osEmEdicao.numero}${osEmEdicao.orcamento_numero ? ` — Orçamento de origem: ${osEmEdicao.orcamento_numero}` : ""}`
                : orcamentoOrigemConversao
                  ? `Os dados e itens foram copiados do orçamento ${orcamentoOrigemConversao.numero}. Ao salvar, o orçamento será marcado como Aceito e travado.`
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
                  descricaoModal="Busque por nome, CPF ou CNPJ e selecione o cliente da OS."
                  placeholderBusca="Buscar cliente por nome, CPF ou CNPJ..."
                  busca={buscaClienteModal}
                  onBuscaChange={setBuscaClienteModal}
                  carregando={carregandoClientes}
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
                  descricaoModal="Busque por placa, modelo ou cliente e selecione o veículo da OS."
                  placeholderBusca="Buscar veículo por placa, modelo ou cliente..."
                  busca={buscaVeiculoModal}
                  onBuscaChange={setBuscaVeiculoModal}
                  carregando={carregandoVeiculos}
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
                placeholder="Ex.: Cabeçote Fire 1.0 8v, Bloco Motor AP 1.8..."
                {...register("motor_peca")}
              />
              {errors.motor_peca && (
                <p className="text-sm text-destructive">
                  {errors.motor_peca.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="km_entrada">KM de entrada</Label>
                <Input
                  id="km_entrada"
                  placeholder="85000"
                  {...register("km_entrada")}
                />
                {errors.km_entrada && (
                  <p className="text-sm text-destructive">
                    {errors.km_entrada.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="status_id">Status</Label>
                <select
                  id="status_id"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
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
              <Input id="descricao" {...register("descricao")} />
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Itens da OS</span>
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
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => remove(index)}
                      >
                        Remover item
                      </Button>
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
                          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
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
              {osEmEdicao && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    window.open(
                      `/api/ordens-servico/${osEmEdicao.id}/pdf`,
                      "_blank",
                    )
                  }
                >
                  <FileDown className="size-4" />
                  PDF da OS
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalAberto(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(osParaExcluir)}
        onOpenChange={(aberto) => {
          if (!aberto) setOsParaExcluir(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar exclusão</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir a ordem de serviço{" "}
              <strong>{osParaExcluir?.numero}</strong>?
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
              onClick={() => setOsParaExcluir(null)}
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
