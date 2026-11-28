import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AppRoutes } from "@/App"
import {
  calcularDataVencimento,
  calcularTotalLinhaCentavos,
} from "@/lib/validacao"

describe("Cálculos de orçamento no frontend", () => {
  it("calcula total da linha em centavos com arredondamento", () => {
    expect(calcularTotalLinhaCentavos("1.50", "200.00")).toBe(30000)
    expect(calcularTotalLinhaCentavos("1,5", "3,33")).toBe(500)
  })

  it("calcula data de vencimento a partir da emissão e validade em dias", () => {
    expect(calcularDataVencimento("2026-05-10", "15")).toBe("2026-05-25")
    expect(calcularDataVencimento("2026-05-10", "")).toBeNull()
  })
})

describe("Página de Orçamentos", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const clienteMock = {
    id: 10,
    pessoa_id: 10,
    ativo: true,
    pessoa: {
      id: 10,
      nome: "Roberto Cliente",
      email: "roberto@exemplo.com",
      cpf: "52998224725",
      cnpj: null,
      telefones: [],
      data_criacao: "2026-10-31T12:00:00Z",
      data_alteracao: "2026-10-31T12:00:00Z",
    },
    data_criacao: "2026-10-31T12:00:00Z",
    data_alteracao: "2026-10-31T12:00:00Z",
  }

  const veiculoMock = {
    id: 7,
    cliente_id: 10,
    marca_id: 3,
    modelo: "Civic",
    placa: "ABC1D23",
    ano_fabricacao: 2020,
    ano_modelo: 2021,
    cor: "Preto",
    km: 60000,
    observacao: null,
    cliente: clienteMock,
    marca: {
      id: 3,
      nome: "Honda",
      ativo: true,
      data_criacao: "2026-10-31T12:00:00Z",
      data_alteracao: "2026-10-31T12:00:00Z",
    },
    data_criacao: "2026-10-31T12:00:00Z",
    data_alteracao: "2026-10-31T12:00:00Z",
  }

  const itemMock = {
    id: 4,
    nome: "Retífica de cabeçote",
    ativo: true,
    data_criacao: "2026-10-31T12:00:00Z",
    data_alteracao: "2026-10-31T12:00:00Z",
  }

  it("valida formulário, preenche cliente ao escolher veículo, atualiza vencimento e total e envia orçamento", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString()
        const method = init?.method ?? "GET"

        if (url === "/api/auth/me") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 1,
              login: "admin",
              pessoa_id: 1,
              nome: "Oficina Admin",
            }),
          } as Response
        }

        if (url.startsWith("/api/orcamentos") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [],
              total: 0,
              page: 1,
              per_page: 10,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/clientes") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [clienteMock],
              total: 1,
              page: 1,
              per_page: 50,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/veiculos") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [veiculoMock],
              total: 1,
              page: 1,
              per_page: 50,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/itens") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [itemMock],
              total: 1,
              page: 1,
              per_page: 100,
              total_pages: 1,
            }),
          } as Response
        }

        if (url === "/api/orcamentos" && method === "POST") {
          return {
            ok: true,
            status: 201,
            json: async () => ({
              id: 1,
              numero: "001-2026-ORC",
              cliente_id: 10,
              veiculo_id: 7,
              motor_peca: null,
              status_id: 1,
              data_emissao: "2026-05-10",
              validade_dias: 15,
              data_vencimento: "2026-05-25",
              descricao: "Troca de junta",
              ordem_servico_id: null,
              ordem_servico_numero: null,
              total: 30000,
              cliente: clienteMock,
              veiculo: veiculoMock,
              itens: [
                {
                  id: 1,
                  orcamento_id: 1,
                  item_id: 4,
                  tipo_id: 1,
                  quantidade: "1.50",
                  valor_unitario: 20000,
                  total: 30000,
                  item: itemMock,
                  data_criacao: "2026-10-31T12:00:00Z",
                  data_alteracao: "2026-10-31T12:00:00Z",
                },
              ],
              data_criacao: "2026-10-31T12:00:00Z",
              data_alteracao: "2026-10-31T12:00:00Z",
            }),
          } as Response
        }

        throw new Error(`Chamada inesperada: ${method} ${url}`)
      })

    render(
      <MemoryRouter initialEntries={["/orcamentos"]}>
        <AppRoutes />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(
        screen.getByText("Nenhum orçamento encontrado."),
      ).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: "Novo orçamento" }))

    await waitFor(() => {
      expect(screen.getByLabelText("Cliente")).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => {
      expect(screen.getByText("Cliente é obrigatório.")).toBeInTheDocument()
      expect(
        screen.getByText("Informe o veículo ou a identificação do motor/peça."),
      ).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: "Pesquisar veículo" }))
    await waitFor(() => {
      expect(screen.getByText("Selecionar veículo")).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }))

    await waitFor(() => {
      expect(screen.getByLabelText("Cliente")).toHaveValue("Roberto Cliente")
    })

    fireEvent.change(screen.getByLabelText("Data de emissão"), {
      target: { value: "2026-05-10" },
    })
    fireEvent.change(screen.getByLabelText("Validade (dias)"), {
      target: { value: "15" },
    })

    await waitFor(() => {
      expect(screen.getByLabelText("Vencimento calculado")).toHaveTextContent(
        "25/05/2026",
      )
    })

    fireEvent.change(screen.getByLabelText("Descrição / Observações"), {
      target: { value: "Troca de junta" },
    })

    fireEvent.click(screen.getByRole("button", { name: "Adicionar item" }))

    fireEvent.click(screen.getByRole("button", { name: "Pesquisar item" }))
    await waitFor(() => {
      expect(screen.getByText("Selecionar item")).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole("button", { name: "Selecionar" }))
    fireEvent.change(screen.getByLabelText("Qtd."), {
      target: { value: "1.5" },
    })
    fireEvent.change(screen.getByLabelText("Valor unit. (R$)"), {
      target: { value: "200.00" },
    })

    await waitFor(() => {
      expect(screen.getByText(/Total:.*300,00/)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/orcamentos",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            cliente_id: 10,
            veiculo_id: 7,
            motor_peca: null,
            status_id: 1,
            data_emissao: "2026-05-10",
            validade_dias: 15,
            descricao: "Troca de junta",
            itens: [
              {
                item_id: 4,
                tipo_id: 1,
                quantidade: "1.50",
                valor_unitario: 20000,
              },
            ],
          }),
        }),
      )
    })
  })

  it("permite gerar OS a partir de orçamento de retífica sem veículo e trava orçamento aceito", async () => {
    const orcamentoPendente = {
      id: 1,
      numero: "001-2026-ORC",
      cliente_id: 10,
      veiculo_id: null,
      motor_peca: "Cabeçote Fire 1.0 8v",
      status_id: 1,
      data_emissao: "2026-05-10",
      validade_dias: 15,
      data_vencimento: "2026-05-25",
      descricao: "Serviço de bancada",
      ordem_servico_id: null,
      ordem_servico_numero: null,
      total: 30000,
      cliente: clienteMock,
      veiculo: null,
      itens: [
        {
          id: 1,
          orcamento_id: 1,
          item_id: 4,
          tipo_id: 1,
          quantidade: "1.00",
          valor_unitario: 30000,
          total: 30000,
          item: itemMock,
          data_criacao: "2026-10-31T12:00:00Z",
          data_alteracao: "2026-10-31T12:00:00Z",
        },
      ],
      data_criacao: "2026-10-31T12:00:00Z",
      data_alteracao: "2026-10-31T12:00:00Z",
    }

    const orcamentoAceito = {
      ...orcamentoPendente,
      id: 2,
      numero: "002-2026-ORC",
      status_id: 4,
      ordem_servico_id: 9,
      ordem_servico_numero: "001-2026-OS",
    }

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString()
        const method = init?.method ?? "GET"

        if (url === "/api/auth/me") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 1,
              login: "admin",
              pessoa_id: 1,
              nome: "Oficina Admin",
            }),
          } as Response
        }

        if (url.startsWith("/api/orcamentos") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [orcamentoPendente, orcamentoAceito],
              total: 2,
              page: 1,
              per_page: 10,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/ordens-servico") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [],
              total: 0,
              page: 1,
              per_page: 10,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/clientes") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [clienteMock],
              total: 1,
              page: 1,
              per_page: 50,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/veiculos") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [],
              total: 0,
              page: 1,
              per_page: 50,
              total_pages: 1,
            }),
          } as Response
        }

        if (url.startsWith("/api/itens") && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [itemMock],
              total: 1,
              page: 1,
              per_page: 100,
              total_pages: 1,
            }),
          } as Response
        }

        if (url === "/api/ordens-servico" && method === "POST") {
          return {
            ok: true,
            status: 201,
            json: async () => ({
              id: 10,
              numero: "002-2026-OS",
              orcamento_id: 1,
              orcamento_numero: "001-2026-ORC",
              cliente_id: 10,
              veiculo_id: null,
              motor_peca: "Cabeçote Fire 1.0 8v",
              km_entrada: null,
              status_id: 1,
              descricao: "Serviço de bancada",
              total: 30000,
              cliente: clienteMock,
              veiculo: null,
              itens: [],
              data_criacao: "2026-10-31T12:00:00Z",
              data_alteracao: "2026-10-31T12:00:00Z",
            }),
          } as Response
        }

        throw new Error(`Chamada inesperada: ${method} ${url}`)
      })

    render(
      <MemoryRouter initialEntries={["/orcamentos"]}>
        <AppRoutes />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getAllByText("Cabeçote Fire 1.0 8v").length).toBeGreaterThan(
        0,
      )
      expect(screen.getByText("OS: 001-2026-OS")).toBeInTheDocument()
      expect(
        screen.getByRole("button", { name: "Visualizar" }),
      ).toBeInTheDocument()
    })

    // Clica em Gerar OS no orçamento pendente -> redireciona para /ordens-servico com modal pré-preenchido
    fireEvent.click(screen.getByRole("button", { name: "Gerar OS" }))

    await waitFor(() => {
      expect(
        screen.getByText("Gerar OS a partir do orçamento 001-2026-ORC"),
      ).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/ordens-servico",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            orcamento_id: 1,
            cliente_id: 10,
            veiculo_id: null,
            motor_peca: "Cabeçote Fire 1.0 8v",
            km_entrada: null,
            status_id: 1,
            descricao: "Serviço de bancada",
            itens: [
              {
                item_id: 4,
                tipo_id: 1,
                quantidade: "1.00",
                valor_unitario: 30000,
              },
            ],
          }),
        }),
      )
    })
  })
})
