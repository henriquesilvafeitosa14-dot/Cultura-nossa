/* =====================================================================
   Cultura Nossa: gera o indice das materias e prepara o site para publicar.

   Roda sozinho no Cloudflare Pages a cada publicacao.
   1) Le content/posts, content/lancamentos e content/indicacoes (.md criados pelo Pages CMS)
   2) Gera content/index.json, lancamentos.json e indicacoes.json (o index.html le estes arquivos)
   3) Copia o site para a pasta "dist" (e' ela que vai ao ar)

   Nao precisa instalar nada (so usa o Node que o Cloudflare ja tem).
   ===================================================================== */
const fs = require("fs");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const POSTS = path.join(RAIZ, "content", "posts");
const DIST = path.join(RAIZ, "dist");
const CATEGORIAS = ["noticias", "cultura", "curiosidades", "opiniao"];

/* ---------- leitor simples do cabecalho (front matter) ---------- */
function desfazerAspas(v) {
  v = v.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try { return JSON.parse(v); } catch (e) { return v.slice(1, -1).replace(/\"/g, '"'); }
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
      const sep = chave === "ficha" ? "\n" : " ";
      while (i + 1 < L.length && /^\s+\S/.test(L[i + 1]) && !/^\s*-\s/.test(L[i + 1])) resto += sep + L[++i].trim();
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

/* ---------- ajudantes ---------- */
const CONTENT = path.join(RAIZ, "content");
const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const hojeISO = () => new Date().toISOString().slice(0, 10);

function lerPasta(nome) {
  const dir = path.join(CONTENT, nome);
  const arquivos = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".md")).sort() : [];
  return arquivos.map(f => {
    const { dados, corpo } = lerArquivo(fs.readFileSync(path.join(dir, f), "utf8"));
    return { arquivo: nome + "/" + f, id: f.replace(/\.md$/, ""), d: dados, corpo };
  });
}
function dataValida(valor, arquivo) {
  const data = String(valor || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(data)) return data;
  console.warn("  ATENCAO: " + arquivo + " sem data valida, usando hoje.");
  return hojeISO();
}
const paragrafos = corpo => String(corpo || "").split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);

/* ---------- materias ---------- */
function montarMaterias() {
  const itens = [];
  for (const { arquivo, id, d, corpo } of lerPasta("posts")) {
    if (d.rascunho === true) { console.log("  (rascunho, fica de fora) " + arquivo); continue; }
    if (!d.titulo) { console.warn("  ATENCAO: " + arquivo + " sem titulo, ignorado."); continue; }
    let categoria = String(d.categoria || "").trim();
    if (!CATEGORIAS.includes(categoria)) {
      console.warn("  ATENCAO: " + arquivo + " com categoria invalida (" + categoria + "), usando 'cultura'.");
      categoria = "cultura";
    }
    itens.push({
      id,
      titulo: String(d.titulo),
      resumo: String(d.resumo || ""),
      categoria,
      data: dataValida(d.data, arquivo),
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

/* "materia" pode ser o nome do arquivo OU o titulo da materia (sem acento/maiuscula) */
function acharMateria(valor, materias, arquivo) {
  const v = String(valor || "").trim();
  if (!v) return "";
  const alvo = norm(v);
  const m = materias.find(x => x.id === v || norm(x.id) === alvo || norm(x.titulo) === alvo);
  if (m) return m.id;
  console.warn("  ATENCAO: " + arquivo + " aponta para a materia '" + v + "', que nao existe. O botao 'Ler a materia' nao vai aparecer.");
  return "";
}

/* ---------- lancamentos do cinema ---------- */
function lerFicha(txt) {
  const rotulos = "(Direção|Direcao|Roteiro|Empresa Produtora|Produção|Producao|Produção Executiva|Producao Executiva|Empresa Coprodutora|Fotografia|Montagem|Edição de Som e Mixagem|Edicao de Som e Mixagem|Desenho de Som|Música|Musica|Elenco|Contato|Distribuição|Distribuicao|Ano|Duração|Duracao|País|Pais)";
  const normalizado = String(txt || "")
    .replace(/\r/g, "")
    .replace(new RegExp(`\\s+(${rotulos})\\s*:`, "gi"), "\n$1:");
  return normalizado
    .split("\n")
    .map(l => l.trim().replace(/^[-*]\s+/, ""))
    .filter(Boolean)
    .map(l => {
      const idx = l.indexOf(":");
      if (idx <= 0) return null;
      const chave = l.slice(0, idx).trim();
      const val = l.slice(idx + 1).trim();
      return val ? [chave, val] : null;
    })
    .filter(Boolean);
}
function montarLancamentos(materias) {
  const usados = new Set(materias.map(m => m.id));
  const itens = [];
  for (const { arquivo, id: id0, d, corpo } of lerPasta("lancamentos")) {
    if (d.rascunho === true) { console.log("  (rascunho, fica de fora) " + arquivo); continue; }
    if (!d.titulo) { console.warn("  ATENCAO: " + arquivo + " sem titulo, ignorado."); continue; }
    let id = id0; if (usados.has(id)) id += "-filme"; usados.add(id);
    itens.push({
      id,
      titulo: String(d.titulo),
      estreia: /^\d{4}-\d{2}-\d{2}/.test(String(d.estreia || "")) ? String(d.estreia).slice(0, 10) : "",
      sem_data: d.sem_data === true,
      texto: String(d.texto || ""),
      genero: String(d.genero || ""),
      formato: ["cinema", "streaming", "outro", "indisponivel"].includes(d.formato) ? d.formato : "cinema",
      plataforma: String(d.plataforma || ""),
      cartaz: String(d.cartaz || ""),
      materia: acharMateria(d.materia, materias, arquivo),
      sinopse: String(d.sinopse || ""),
      ficha: lerFicha(d.ficha),
      corpo: paragrafos(corpo)
    });
  }
  itens.sort((a, b) => a.estreia.localeCompare(b.estreia) || a.id.localeCompare(b.id));
  return itens;
}

/* ---------- Cultura Nossa indica ---------- */
function montarIndicacoes(materias, lancamentos) {
  const usados = new Set([...materias, ...lancamentos].map(m => m.id));
  const itens = [];
  for (const { arquivo, id: id0, d, corpo } of lerPasta("indicacoes")) {
    if (d.rascunho === true) { console.log("  (rascunho, fica de fora) " + arquivo); continue; }
    if (!d.titulo) { console.warn("  ATENCAO: " + arquivo + " sem titulo, ignorado."); continue; }
    let id = id0; if (usados.has(id)) id += "-indica"; usados.add(id);
    itens.push({
      id,
      tipo: String(d.tipo || "Outro"),
      titulo: String(d.titulo),
      autor: String(d.autor || ""),
      cartaz: String(d.cartaz || ""),
      resumo: String(d.resumo || ""),
      onde: String(d.onde || ""),
      link: String(d.link || ""),
      materia: acharMateria(d.materia, materias, arquivo),
      data: dataValida(d.data, arquivo),
      corpo: paragrafos(corpo)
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

const materias = montarMaterias();
const lancamentos = montarLancamentos(materias);
const indicacoes = montarIndicacoes(materias, lancamentos);
const gravar = (arq, dados) => fs.writeFileSync(path.join(CONTENT, arq), JSON.stringify(dados, null, 1) + "\n");
gravar("index.json", materias);
gravar("lancamentos.json", lancamentos);
gravar("indicacoes.json", indicacoes);
console.log("Gerado: " + materias.length + " materia(s), " + lancamentos.length + " lancamento(s), " + indicacoes.length + " indicacao(oes).");

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, "content"), { recursive: true });
copiar(path.join(RAIZ, "index.html"), path.join(DIST, "index.html"));
copiar(path.join(RAIZ, "images"), path.join(DIST, "images"));
for (const j of ["index.json", "lancamentos.json", "indicacoes.json"]) copiar(path.join(CONTENT, j), path.join(DIST, "content", j));
for (const extra of ["_headers", "_redirects", "favicon.ico", "robots.txt"]) copiar(path.join(RAIZ, extra), path.join(DIST, extra));
console.log("Site pronto na pasta dist.");
