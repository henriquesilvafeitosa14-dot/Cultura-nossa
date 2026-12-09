/* =====================================================================
   Cultura Nossa: gera o indice das materias e prepara o site para publicar.

   Roda sozinho no Cloudflare Pages a cada publicacao.
   1) Le todas as materias em content/posts/*.md (criadas pelo Pages CMS)
   2) Gera content/index.json (o index.html le este arquivo)
   3) Copia o site para a pasta "dist" (e' ela que vai ao ar)

   Nao precisa instalar nada (so usa o Node que o Cloudflare ja tem).
   ===================================================================== */
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const POSTS = path.join(RAIZ, "content", "posts");
const INDICE = path.join(RAIZ, "content", "index.json");
const DIST = path.join(RAIZ, "dist");
const CATEGORIAS = ["noticias", "cultura", "curiosidades", "opiniao"];

/* ---------- leitor simples do cabecalho (front matter) ---------- */
function desfazerAspas(v) {
  v = v.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try { return JSON.parse(v); } catch (e) { return v.slice(1, -1).replace(/\\"/g, '"'); }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}
function valor(v) {
  const t = v.trim();
  if (t === "true") return true;
  if (t === "false") return false;
  if (t === "" || t === "null" || t === "~") return "";
  return desfazerAspas(t);
}
function lerCabecalho(txt) {
  const dados = {};
  const L = txt.split("\n");
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!m) continue;
    const chave = m[1];
    let resto = m[2];
    const bloco = resto.match(/^([>|])([+-]?)\s*$/);
    if (bloco) {                                   // texto em varias linhas (> ou |)
      const linhas = [];
      while (i + 1 < L.length && (/^\s+/.test(L[i + 1]) || L[i + 1].trim() === "")) linhas.push(L[++i].replace(/^\s{1,}/, ""));
      while (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
      dados[chave] = bloco[1] === ">" ? linhas.join(" ").replace(/\s+/g, " ").trim() : linhas.join("\n");
      continue;
    }
    // valor que continua na linha de baixo (aspas abertas ou texto longo quebrado)
    const abre = resto.trim()[0];
    const fechado = t => (t.length >= 2 && t.endsWith(abre));
    if ((abre === '"' || abre === "'") && !fechado(resto.trim())) {
      while (i + 1 < L.length && !fechado(resto.trim())) resto += " " + L[++i].trim();
    } else {
      while (i + 1 < L.length && /^\s+\S/.test(L[i + 1]) && !/^\s*-\s/.test(L[i + 1])) resto += " " + L[++i].trim();
    }
    dados[chave] = valor(resto);
  }
  return dados;
}
function lerArquivo(txt) {
  txt = txt.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const m = txt.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/);
  if (!m) return { dados: {}, corpo: txt.trim() };
  return { dados: lerCabecalho(m[1]), corpo: (m[2] || "").trim() };
}

/* ---------- monta o indice ---------- */
function montarIndice() {
  const itens = [];
  const arquivos = fs.existsSync(POSTS) ? fs.readdirSync(POSTS).filter(f => f.endsWith(".md")) : [];
  for (const f of arquivos) {
    const id = f.replace(/\.md$/, "");
    const { dados: d, corpo } = lerArquivo(fs.readFileSync(path.join(POSTS, f), "utf8"));
    if (d.rascunho === true) { console.log("  (rascunho, fica de fora) " + f); continue; }
    if (!d.titulo) { console.warn("  ATENCAO: " + f + " sem titulo, ignorado."); continue; }
    let categoria = String(d.categoria || "").trim();
    if (!CATEGORIAS.includes(categoria)) {
      console.warn("  ATENCAO: " + f + " com categoria invalida (" + categoria + "), usando 'cultura'.");
      categoria = "cultura";
    }
    let data = String(d.data || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      console.warn("  ATENCAO: " + f + " sem data valida, usando hoje.");
      data = new Date().toISOString().slice(0, 10);
    }
    itens.push({
      id,
      titulo: String(d.titulo),
      resumo: String(d.resumo || ""),
      categoria,
      data,
      capa: String(d.capa || ""),
      capa_legenda: String(d.capa_legenda || ""),
      capa_retrato: d.capa_retrato === true,
      selo: String(d.selo || ""),
      link: String(d.link || ""),
      veiculo: String(d.veiculo || ""),
      corpo
    });
  }
  itens.sort((a, b) => b.data.localeCompare(a.data) || a.id.localeCompare(b.id));
  return itens;
}

/* ---------- copia o site para dist ---------- */
function copiar(origem, destino) {
  if (!fs.existsSync(origem)) return;
  fs.cpSync(origem, destino, { recursive: true });
}

const indice = montarIndice();
fs.writeFileSync(INDICE, JSON.stringify(indice, null, 1) + "\n");
console.log("Indice gerado com " + indice.length + " materia(s).");

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, "content"), { recursive: true });
copiar(path.join(RAIZ, "index.html"), path.join(DIST, "index.html"));
copiar(path.join(RAIZ, "images"), path.join(DIST, "images"));
copiar(INDICE, path.join(DIST, "content", "index.json"));
for (const extra of ["_headers", "_redirects", "favicon.ico", "robots.txt"]) copiar(path.join(RAIZ, extra), path.join(DIST, extra));
console.log("Site pronto na pasta dist.");
