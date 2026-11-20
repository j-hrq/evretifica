import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AppRoutes } from "@/App"

describe("Página de Configurações do Sistema", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("carrega configuração vazia sem dados fixos, valida campos e salva dados da oficina com CNPJ", async () => {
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

        if (url === "/api/health") {
          return {
            ok: true,
            status: 200,
            json: async () => ({ status: "ok" }),
          } as Response
        }

        if (url === "/api/configuracao-sistema" && method === "GET") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: null,
              pessoa_id: null,
              pessoa: null,
              data_criacao: null,
              data_alteracao: null,
            }),
          } as Response
        }

        if (url === "/api/configuracao-sistema" && method === "PUT") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 1,
              pessoa_id: 2,
              pessoa: {
                id: 2,
                nome: "Oficina Central LTDA",
                email: "contato@oficina.com.br",
                cpf: null,
                cnpj: "11222333000181",
                nome_fantasia: "Oficina Central",
                inscricao_estadual: "ISENTO",
                endereco: {
                  id: 1,
                  logradouro: "Av. Brasil",
                  numero: "500",
                  complemento: null,
                  bairro: "Centro",
                  cidade: "São Paulo",
                  estado: "SP",
                  cep: "01001-000",
                  data_criacao: "2026-10-31T12:00:00Z",
                  data_alteracao: "2026-10-31T12:00:00Z",
                },
                telefones: [
                  {
                    id: 1,
                    ddd: "11",
                    telefone: "988887777",
                    tipo_id: 3,
                    data_criacao: "2026-10-31T12:00:00Z",
                    data_alteracao: "2026-10-31T12:00:00Z",
                  },
                ],
                data_criacao: "2026-10-31T12:00:00Z",
                data_alteracao: "2026-10-31T12:00:00Z",
              },
              data_criacao: "2026-10-31T12:00:00Z",
              data_alteracao: "2026-10-31T12:00:00Z",
            }),
          } as Response
        }

        throw new Error(`Chamada inesperada: ${method} ${url}`)
      })

    render(
      <MemoryRouter initialEntries={["/configuracoes"]}>
        <AppRoutes />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Configuração do sistema" }),
      ).toBeInTheDocument()
    })

    const inputNome = screen.getByLabelText(/Nome \/ Razão Social/i) as HTMLInputElement
    const inputDocumento = screen.getByLabelText(/^CPF/i) as HTMLInputElement
    expect(inputNome.value).toBe("")
    expect(inputDocumento.value).toBe("")

    // Tenta submeter vazio para validar obrigatoriedade
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar dados da oficina/i }),
    )

    await waitFor(() => {
      expect(
        screen.getByText("Nome / Razão Social é obrigatório."),
      ).toBeInTheDocument()
      expect(screen.getByText("CPF ou CNPJ é obrigatório.")).toBeInTheDocument()
    })

    // Muda para CNPJ e preenche dados
    fireEvent.change(screen.getByLabelText("Tipo de Documento"), {
      target: { value: "cnpj" },
    })

    fireEvent.change(inputNome, {
      target: { value: "Oficina Central LTDA" },
    })
    fireEvent.change(screen.getByLabelText("E-mail de Contato"), {
      target: { value: "contato@oficina.com.br" },
    })
    fireEvent.change(screen.getByLabelText(/^CNPJ/i), {
      target: { value: "11.222.333/0001-81" },
    })
    fireEvent.change(screen.getByLabelText("Nome Fantasia"), {
      target: { value: "Oficina Central" },
    })
    fireEvent.change(screen.getByLabelText("Inscrição Estadual"), {
      target: { value: "ISENTO" },
    })
    fireEvent.change(screen.getByLabelText("CEP"), {
      target: { value: "01001-000" },
    })
    fireEvent.change(screen.getByLabelText("Logradouro / Rua"), {
      target: { value: "Av. Brasil" },
    })
    fireEvent.change(screen.getByLabelText("Número"), {
      target: { value: "500" },
    })
    fireEvent.change(screen.getByLabelText("Bairro"), {
      target: { value: "Centro" },
    })
    fireEvent.change(screen.getByLabelText("Cidade"), {
      target: { value: "São Paulo" },
    })
    fireEvent.change(screen.getByLabelText("UF"), {
      target: { value: "sp" },
    })

    fireEvent.click(screen.getByRole("button", { name: "Adicionar telefone" }))
    fireEvent.change(screen.getByLabelText("DDD"), {
      target: { value: "11" },
    })
    fireEvent.change(screen.getByPlaceholderText("988887777"), {
      target: { value: "98888-7777" },
    })

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar dados da oficina/i }),
    )

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/configuracao-sistema",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({
            pessoa: {
              nome: "Oficina Central LTDA",
              email: "contato@oficina.com.br",
              cpf: null,
              cnpj: "11222333000181",
              nome_fantasia: "Oficina Central",
              inscricao_estadual: "ISENTO",
              endereco: {
                logradouro: "Av. Brasil",
                numero: "500",
                complemento: null,
                bairro: "Centro",
                cidade: "São Paulo",
                estado: "SP",
                cep: "01001-000",
              },
              telefones: [{ ddd: "11", telefone: "988887777", tipo_id: 3 }],
            },
          }),
        }),
      )
      expect(
        screen.getByText("Dados da oficina salvos com sucesso!"),
      ).toBeInTheDocument()
    })
  })

  it("exibe mensagem de erro quando o salvamento falha", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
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

      if (url === "/api/health") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "ok" }),
        } as Response
      }

      if (url === "/api/configuracao-sistema" && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: null,
            pessoa_id: null,
            pessoa: null,
            data_criacao: null,
            data_alteracao: null,
          }),
        } as Response
      }

      if (url === "/api/configuracao-sistema" && method === "PUT") {
        return {
          ok: false,
          status: 500,
          json: async () => ({}),
        } as Response
      }

      throw new Error(`Chamada inesperada: ${method} ${url}`)
    })

    render(
      <MemoryRouter initialEntries={["/configuracoes"]}>
        <AppRoutes />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(
        screen.getByLabelText(/Nome \/ Razão Social/i),
      ).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText(/Nome \/ Razão Social/i), {
      target: { value: "Oficina Teste" },
    })
    fireEvent.change(screen.getByLabelText(/^CPF/i), {
      target: { value: "52998224725" },
    })

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar dados da oficina/i }),
    )

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Erro ao salvar dados da oficina.",
      )
    })
  })
})
