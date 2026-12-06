import { readFileSync } from "node:fs"
import path from "node:path"
import cascadeLayers from "@csstools/postcss-cascade-layers"
import { Features, transform } from "lightningcss"
import postcss from "postcss"
import { describe, expect, it } from "vitest"
import {
  CHROMIUM_WEBOS_MIN,
  compatWebOsCssPlugin,
  dividirValoresCss,
} from "./css-compat"

async function processarCssCompat(entrada: string): Promise<string> {
  const resultadoPostcss = await postcss([
    cascadeLayers(),
    compatWebOsCssPlugin(),
  ]).process(entrada, { from: "test.css" })

  const resultadoLightning = transform({
    filename: "test.css",
    code: new TextEncoder().encode(resultadoPostcss.css),
    targets: { chrome: CHROMIUM_WEBOS_MIN },
    include: Features.LogicalProperties,
    minify: false,
  })

  return new TextDecoder().decode(resultadoLightning.code)
}

describe("compatibilidade CSS para LG WebOS", () => {
  it("divide valores CSS preservando expressoes entre parenteses", () => {
    expect(dividirValoresCss("calc(var(--spacing) * 4)")).toEqual([
      "calc(var(--spacing) * 4)",
    ])
    expect(dividirValoresCss("1rem 2rem")).toEqual(["1rem", "2rem"])
    expect(
      dividirValoresCss("var(--tw-translate-x) var(--tw-translate-y)"),
    ).toEqual(["var(--tw-translate-x)", "var(--tw-translate-y)"])
  })

  it("remove @layer, converte oklch e expande propriedades logicas", async () => {
    const cssEntrada = `
      @layer properties {
        @supports (((-webkit-hyphens: none)) and (not (margin-trim: inline))) or ((-moz-orient: inline) and (not (color: rgb(from red r g b)))) {
          *, :before, :after {
            --tw-border-style: solid;
            --tw-translate-x: 0;
            --tw-translate-y: 0;
          }
        }
      }
      @layer base {
        body { color: var(--foreground); }
      }
      @layer utilities {
        .px-4 { padding-inline: calc(var(--spacing) * 4); }
        .py-2 { padding-block: calc(var(--spacing) * 2); }
        .mx-auto { margin-inline: auto; }
        .inset-0 { inset: 0; }
        .centralizado {
          --tw-translate-x: -50%;
          translate: var(--tw-translate-x) var(--tw-translate-y);
        }
      }
      :root {
        --background: oklch(1 0 0);
        --foreground: oklch(0.145 0 0);
      }
    `

    const saida = await processarCssCompat(cssEntrada)

    expect(saida).not.toContain("@layer")
    expect(saida).not.toContain("oklch(")
    expect(saida).not.toContain("padding-inline")
    expect(saida).not.toContain("padding-block")
    expect(saida).not.toContain("margin-inline")
    expect(saida).toContain("--background: #fff")
    expect(saida).toContain("--foreground: #0a0a0a")
    expect(saida).toContain("padding-left: calc(var(--spacing) * 4)")
    expect(saida).toContain("padding-right: calc(var(--spacing) * 4)")
    expect(saida).toContain("padding-top: calc(var(--spacing) * 2)")
    expect(saida).toContain("padding-bottom: calc(var(--spacing) * 2)")
    expect(saida).toContain("margin-left: auto")
    expect(saida).toContain("margin-right: auto")
    expect(saida).toContain("top: 0")
    expect(saida).toContain("left: 0")
    expect(saida).toContain("not (aspect-ratio: 1)")
    expect(saida).toContain("@supports not (translate: 0)")
    expect(saida).toContain(
      "transform: translate(var(--tw-translate-x), var(--tw-translate-y))",
    )
  })

  it("evita :is(.dark *) no src/index.css para compatibilidade com Chromium < 88", () => {
    const indexCss = readFileSync(
      path.resolve(process.cwd(), "src/index.css"),
      "utf-8",
    )
    expect(indexCss).not.toContain(":is(.dark")
    expect(indexCss).toContain("@custom-variant dark (.dark &);")
  })
})
