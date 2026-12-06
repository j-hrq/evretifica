import type { AtRule, Declaration, Plugin as PostcssPlugin, Root, Rule } from "postcss"

// LG webOS 6 (Chromium 79), webOS 22 (87), webOS 23 (94), webOS 24 (108).
export const CHROMIUM_WEBOS_MIN = 79 << 16

const PROPRIEDADES_LOGICAS: Record<string, [string, string]> = {
  "margin-inline": ["margin-left", "margin-right"],
  "margin-block": ["margin-top", "margin-bottom"],
  "padding-inline": ["padding-left", "padding-right"],
  "padding-block": ["padding-top", "padding-bottom"],
  "inset-inline": ["left", "right"],
  "inset-block": ["top", "bottom"],
}

export function dividirValoresCss(valor: string): string[] {
  const partes: string[] = []
  let atual = ""
  let profundidade = 0

  for (const caractere of valor.trim()) {
    if (caractere === "(") {
      profundidade += 1
      atual += caractere
    } else if (caractere === ")") {
      profundidade = Math.max(0, profundidade - 1)
      atual += caractere
    } else if (/\s/.test(caractere) && profundidade === 0) {
      if (atual) {
        partes.push(atual)
        atual = ""
      }
    } else {
      atual += caractere
    }
  }

  if (atual) {
    partes.push(atual)
  }
  return partes
}

export function compatWebOsCssPlugin(): PostcssPlugin {
  return {
    postcssPlugin: "compat-webos-css",
    OnceExit(root: Root, { AtRule: AtRuleCtor, Rule: RuleCtor }) {
      // Estende o fallback do Tailwind v4 para @property para Chromium < 88 (ex.: webOS 6 / Chromium 79).
      root.walkAtRules("supports", (atRule: AtRule) => {
        if (
          atRule.params.includes("-webkit-hyphens") &&
          atRule.params.includes("-moz-orient") &&
          !atRule.params.includes("aspect-ratio")
        ) {
          atRule.params = `(${atRule.params}) or (not (aspect-ratio: 1))`
        }
      })

      const insercoesTranslate: Array<{ alvo: Rule; fallback: AtRule }> = []

      root.walkRules((rule: Rule) => {
        let translateDecl: Declaration | undefined

        rule.walkDecls((decl: Declaration) => {
          const mapeamento = PROPRIEDADES_LOGICAS[decl.prop]
          if (mapeamento) {
            const partes = dividirValoresCss(decl.value)
            if (partes.length === 1 || partes.length === 2) {
              const [propInicio, propFim] = mapeamento
              const valorInicio = partes[0]
              const valorFim = partes[1] ?? partes[0]
              decl.cloneBefore({ prop: propInicio, value: valorInicio })
              decl.cloneBefore({ prop: propFim, value: valorFim })
              decl.remove()
            }
            return
          }

          if (decl.prop === "translate") {
            translateDecl = decl
          }
        })

        if (!translateDecl) return

        const partes = dividirValoresCss(translateDecl.value)
        if (partes.length < 1 || partes.length > 2) return
        const [x, y = "0"] = partes

        const fallbackRule = new RuleCtor({ selector: rule.selector })
        fallbackRule.append({
          prop: "transform",
          value: `translate(${x}, ${y})`,
          important: translateDecl.important,
        })

        const supportsRule = new AtRuleCtor({
          name: "supports",
          params: "not (translate: 0)",
        })
        supportsRule.append(fallbackRule)
        insercoesTranslate.push({ alvo: rule, fallback: supportsRule })
      })

      for (const { alvo, fallback } of insercoesTranslate) {
        alvo.after(fallback)
      }
    },
  }
}
