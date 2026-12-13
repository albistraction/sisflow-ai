#!/usr/bin/env node
// Acme DicDados → DDL PostgreSQL.  (Projeto FICTÍCIO: fixture de teste do SisFlow, faz o papel do
// "gerador da estrutura" que um cliente teria num repositório separado.)
//
// Uso: node gerar-ddl.js <pasta-estrutura> [> saida.sql]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ── leitor XML mínimo (o dicionário é pequeno e bem-comportado) ───────────────────────────────
function parseXml(src) {
  src = src.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const root = { tag: "#root", attrs: {}, children: [], text: "" };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  for (const m of src.matchAll(re)) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) stack.pop();
    else if (m[3]) {
      const attrs = Object.fromEntries([...m[4].matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)].map((a) => [a[1], a[2].replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")]));
      const el = { tag: m[3], attrs, children: [], text: "" };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6]) top.text += m[6];
  }
  return root.children[0];
}

const ler = (arq) => parseXml(new TextDecoder("latin1").decode(fs.readFileSync(arq)));
const filhos = (el, tag) => el.children.filter((c) => c.tag === tag);
const sim = (v) => v === "S";

// ── regras do DicDados ─────────────────────────────────────────────────────────────────────────
// Tipos: N numérico (sem dec: até 9 dígitos → integer, até 18 → bigint; com dec → numeric(tam,dec)),
//        C varchar(tam), M text, D date, H timestamp.
export function tipoSql(cpo) {
  const { t, tam, dec } = cpo.attrs;
  switch (t) {
    case "N": return dec ? `numeric(${tam},${dec})` : Number(tam) <= 9 ? "integer" : Number(tam) <= 18 ? "bigint" : `numeric(${tam})`;
    case "C": return `varchar(${tam})`;
    case "M": return "text";
    case "D": return "date";
    case "H": return "timestamp";
    default: throw new Error(`Tipo desconhecido "${t}" no campo ${cpo.attrs.n}`);
  }
}

// pad: "@agora" é o instante da gravação; nos tipos texto o valor vai entre aspas.
function padraoSql(cpo) {
  const { pad, t } = cpo.attrs;
  if (pad === undefined) return null;
  if (pad === "@agora") return "CURRENT_TIMESTAMP";
  return t === "C" || t === "M" ? `'${pad.replace(/'/g, "''")}'` : pad;
}

/** Lê dicionario.xml e seus <Incluir>, e monta o modelo: domínios, bases, entidades e visões. */
export function carregar(pasta) {
  const raiz = ler(path.join(pasta, "dicionario.xml"));
  const modelo = { banco: raiz.attrs.banco, dominios: new Map(), bases: new Map(), entidades: [], visoes: [] };
  const absorver = (el, modulo) => {
    for (const d of filhos(el, "Dom")) modelo.dominios.set(d.attrs.id, filhos(d, "Val").map((v) => v.attrs.c));
    for (const b of filhos(el, "EntBase")) modelo.bases.set(b.attrs.id, b);
    for (const e of filhos(el, "Ent")) modelo.entidades.push({ el: e, modulo });
    for (const v of filhos(el, "Visao")) modelo.visoes.push(v);
  };
  absorver(raiz, null);
  for (const inc of filhos(raiz, "Incluir")) {
    const mod = ler(path.join(pasta, inc.attrs.arq));
    absorver(mod, mod.attrs.sg);
  }
  return modelo;
}

// Nome físico: atributo tab, ou "TB_" + id.  Campos calc="S" existem só na tela: não vão para o banco.
// Campos herdados (herda="BASE") entram depois dos próprios.
export const nomeTabela = (ent) => ent.attrs.tab || `TB_${ent.attrs.id}`;
export function camposFisicos(modelo, ent) {
  const proprios = filhos(ent, "Cpo");
  const herdados = ent.attrs.herda ? filhos(modelo.bases.get(ent.attrs.herda), "Cpo") : [];
  return [...proprios, ...herdados].filter((c) => !sim(c.attrs.calc));
}

export function gerar(pasta) {
  const modelo = carregar(pasta);
  const porId = new Map(modelo.entidades.map(({ el }) => [el.attrs.id, el]));
  const out = [`-- Gerado pelo gerador DicDados (banco ${modelo.banco}). Não edite.`, ""];
  const depois = [];
  for (const { el: ent } of modelo.entidades) {
    const tab = nomeTabela(ent);
    const campos = camposFisicos(modelo, ent);
    const linhas = [];
    for (const c of campos) {
      const a = c.attrs;
      if (a.seq) out.push(`CREATE SEQUENCE ${a.seq};`);
      const pad = a.seq ? `nextval('${a.seq}')` : padraoSql(c);
      const notNull = sim(a.obr) || sim(a.pk);
      linhas.push(`  ${a.n} ${tipoSql(c)}${notNull ? " NOT NULL" : ""}${pad ? ` DEFAULT ${pad}` : ""}`);
    }
    const pk = campos.filter((c) => sim(c.attrs.pk)).map((c) => c.attrs.n);
    if (pk.length) linhas.push(`  CONSTRAINT PK_${tab} PRIMARY KEY (${pk.join(", ")})`);
    for (const c of campos) {
      if (!c.attrs.dom) continue;
      const vals = modelo.dominios.get(c.attrs.dom).map((v) => `'${v}'`).join(", ");
      linhas.push(`  CONSTRAINT CK_${tab}_${c.attrs.n} CHECK (${c.attrs.n} IN (${vals}))`);
    }
    out.push(`CREATE TABLE ${tab} (`, linhas.join(",\n"), ");");
    out.push(`COMMENT ON TABLE ${tab} IS '${ent.attrs.rot.replace(/'/g, "''")}';`);
    for (const c of campos) out.push(`COMMENT ON COLUMN ${tab}.${c.attrs.n} IS '${c.attrs.rot.replace(/'/g, "''")}';`);
    out.push("");
    // Ref aponta para a entidade; a coluna de destino é a PK (única) dela.
    for (const c of campos) {
      for (const ref of filhos(c, "Ref")) {
        const alvo = porId.get(ref.attrs.ent);
        const pkAlvo = camposFisicos(modelo, alvo).filter((x) => sim(x.attrs.pk)).map((x) => x.attrs.n);
        depois.push(`ALTER TABLE ${tab} ADD CONSTRAINT FK_${tab}_${c.attrs.n} FOREIGN KEY (${c.attrs.n}) REFERENCES ${nomeTabela(alvo)} (${pkAlvo.join(", ")});`);
      }
    }
    for (const idx of filhos(ent, "Idx")) {
      depois.push(`CREATE ${sim(idx.attrs.uni) ? "UNIQUE " : ""}INDEX ${idx.attrs.n} ON ${tab} (${idx.attrs.cpos.split(",").map((s) => s.trim()).join(", ")});`);
    }
  }
  out.push(...depois, "");
  for (const v of modelo.visoes) {
    const sql = filhos(v, "Sql")[0].text.trim();
    out.push(`CREATE VIEW ${v.attrs.id} AS ${sql};`, `COMMENT ON VIEW ${v.attrs.id} IS '${v.attrs.rot.replace(/'/g, "''")}';`);
  }
  return out.join("\n") + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.stdout.write(gerar(path.resolve(process.argv[2] || "estrutura")));
}
