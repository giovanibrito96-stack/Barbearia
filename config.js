/* =====================================================================
   CONFIGURAÇÃO DA PLATAFORMA
   Só isto precisa ser editado. Profissionais, serviços, preços e horários
   cada negócio (barbearia, manicure, sobrancelha, salão...) cadastra no próprio painel.
   ===================================================================== */
window.PLATAFORMA = {
  nome: "Clique & Agende",   // nome da sua plataforma (aparece na página inicial, no login e no painel master)

  // Supabase: "Project URL" e "Publishable key". A chave é pública de propósito;
  // quem protege os dados são as regras do banco (supabase.sql).
  supabaseUrl: "https://iqzodjrlrngdsqqnlreq.supabase.co",
  supabaseChave: "sb_publishable_Urm1nk94RNr-ke9svtCAbw_gANvoMm_",

  // Texto padrão da confirmação que o gestor manda ao cliente pelo WhatsApp.
  // {emoji} e {emojiServico} mudam conforme o ramo (✂️💈 na barbearia, ✨💅 na manicure...).
  // {extras} traz o endereço do atendimento a domicílio e o sinal, quando houver.
  mensagemPadrao:
    "Olá, {cliente}! {emoji} Seu horário em {barbearia} está confirmado:\n\n" +
    "📅 {diaSemana}, {data} às {hora}\n" +
    "{emojiServico} {servicos} com {barbeiro}\n" +
    "💰 Total: {total}\n" +
    "{extras}\n" +
    "Para cancelar ou remarcar: {link}\n" +
    "Até lá!",

  // Lembrete de retorno (manutenção) que o gestor manda pelo WhatsApp
  mensagemRetorno:
    "Oi, {cliente}! {emoji} Já faz {dias} dias do seu {servico} em {barbearia}. " +
    "Que tal agendar a manutenção? É só escolher o horário aqui: {link}",

  // Plano mostrado na página de apresentação. Troque quando definir o preço.
  plano: {
    titulo: "Grátis durante o beta",
    detalhe: "Use todos os recursos sem pagar nada enquanto a plataforma está em fase de testes.",
    itens: ["Link de agendamento próprio", "Agenda, caixa e relatório do mês", "Confirmação e lembretes pelo WhatsApp", "Cores, logo e fotos do seu negócio"]
  },

  // Depoimentos de clientes da plataforma (a seção só aparece quando houver pelo menos um).
  // Exemplo: { nome: "João Silva", barbearia: "Barbearia do João", cidade: "São Paulo - SP", texto: "..." }
  depoimentos: []
};

/* =====================================================================
   FUNÇÕES COMPARTILHADAS (não precisa mexer daqui pra baixo)
   ===================================================================== */
(function () {
  const P = window.PLATAFORMA;
  const temSupabase = !!(window.supabase && window.supabase.createClient && P.supabaseUrl && P.supabaseChave);
  const sb = temSupabase ? window.supabase.createClient(P.supabaseUrl, P.supabaseChave) : null;

  // ---------- Utilidades ----------
  const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  const Util = {
    DIAS,
    paraMin(hhmm) { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; },
    paraHora(min) { return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); },
    hoje() {
      const d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    },
    agoraMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); },
    diaSemana(data) { const [a, m, d] = data.split("-").map(Number); return new Date(a, m - 1, d).getDay(); },
    dataBR(data) { const [a, m, d] = String(data).slice(0, 10).split("-"); return d + "/" + m + "/" + a; },
    reais(v) { return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); },
    esc(t) {
      return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
    // Só números; se vier sem DDI (10 ou 11 dígitos), coloca o 55 do Brasil
    foneWhats(t) {
      const n = String(t || "").replace(/\D/g, "");
      if (!n) return "";
      return n.length <= 11 ? "55" + n : n;
    },
    formatarFone(digitos) {
      const d = String(digitos).replace(/\D/g, "").slice(0, 11);
      if (d.length <= 2) return d ? "(" + d : "";
      if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
      if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
      return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    },
    // "Barbearia do João" -> "barbearia-do-joao"
    paraSlug(t) {
      return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
    },
    // Endereço público da barbearia (mesma pasta do site)
    linkBarbearia(slug) {
      const base = location.href.split("#")[0].split("?")[0].replace(/[^/]*$/, "");
      return base + "index.html?b=" + encodeURIComponent(slug);
    },
    // tipo: ramo do negócio (muda os emojis); pix: chave Pix para o sinal
    mensagemConfirmacao(modelo, ag, nomeBarbearia, tipo, pix) {
      const V = Util.vocab(tipo);
      const extras = [];
      if (ag.local === "domicilio" && ag.enderecoCliente) extras.push(`📍 Atendimento em: ${ag.enderecoCliente}`);
      if (Number(ag.sinal) > 0 && !ag.sinalPago) extras.push(`💳 Sinal para garantir o horário: ${Util.reais(ag.sinal)}` + (pix ? ` (Pix: ${pix})` : ""));
      const vals = {
        cliente: String(ag.cliente).split(" ")[0],
        servicos: ag.servicos.map(s => s.nome).join(" + "),
        barbeiro: ag.barbeiroNome, profissional: ag.barbeiroNome,
        data: Util.dataBR(ag.data),
        diaSemana: DIAS[Util.diaSemana(ag.data)],
        hora: ag.hora,
        total: Util.reais(ag.total),
        barbearia: nomeBarbearia, local: nomeBarbearia,
        link: ag.codigo ? Util.linkCliente(ag.codigo) : "",
        emoji: V.emoji, emojiServico: V.emojiServico,
        sinal: Number(ag.sinal) > 0 ? Util.reais(ag.sinal) : "",
        extras: extras.length ? extras.join("\n") + "\n" : ""
      };
      return (modelo || P.mensagemPadrao).replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m));
    }
  };
  // ---------- Ramos de negócio e as palavras de cada um ----------
  // [valor, nome mostrado, palavra do lugar, gênero do lugar ("a" ou "o"), visual feminino?]
  Util.TIPOS = [
    ["barbearia", "Barbearia", "barbearia", "a", false],
    ["manicure", "Manicure e pedicure", "estúdio", "o", true],
    ["sobrancelha", "Design de sobrancelhas", "estúdio", "o", true],
    ["cilios", "Extensão de cílios", "estúdio", "o", true],
    ["salao", "Salão de beleza", "salão", "o", true],
    ["estetica", "Estética", "clínica", "a", true],
    ["outro", "Outro serviço com hora marcada", "espaço", "o", false]
  ];
  const EMOJIS = {
    barbearia: ["✂️", "💈"], manicure: ["✨", "💅"], sobrancelha: ["✨", "👁️"], cilios: ["✨", "👁️"],
    salao: ["✨", "💇‍♀️"], estetica: ["✨", "🌸"], outro: ["✅", "🗓️"]
  };
  // Palavras usadas nas telas: V.prof ("barbeiro"/"profissional"), V.local ("barbearia"/"estúdio"),
  // V.oLocal ("a barbearia"/"o estúdio"), V.doLocal, V.aoLocal, V.noLocal, V.seuLocal e as versões com maiúscula.
  Util.vocab = tipo => {
    const t = Util.TIPOS.find(x => x[0] === tipo) || Util.TIPOS[0];
    const barb = t[0] === "barbearia", a = t[3] === "a", L = t[2];
    const up = x => x.charAt(0).toUpperCase() + x.slice(1);
    const V = {
      tipo: t[0], nomeTipo: t[1], feminino: t[4], abaProfs: barb ? "Barbeiros" : "Equipe",
      prof: barb ? "barbeiro" : "profissional", profs: barb ? "barbeiros" : "profissionais",
      local: L, oLocal: (a ? "a " : "o ") + L, doLocal: (a ? "da " : "do ") + L, aoLocal: (a ? "à " : "ao ") + L,
      noLocal: (a ? "na " : "no ") + L, seuLocal: (a ? "sua " : "seu ") + L, umLocal: (a ? "uma " : "um ") + L,
      esteLocal: (a ? "esta " : "este ") + L,
      icone: { barbearia: "fa-scissors", manicure: "fa-hand-sparkles", sobrancelha: "fa-eye", cilios: "fa-eye",
               salao: "fa-scissors", estetica: "fa-spa", outro: "fa-calendar-check" }[t[0]],
      emoji: (EMOJIS[t[0]] || EMOJIS.outro)[0], emojiServico: (EMOJIS[t[0]] || EMOJIS.outro)[1]
    };
    ["prof", "profs", "local", "oLocal", "doLocal", "aoLocal", "noLocal", "seuLocal", "umLocal", "esteLocal"].forEach(k => { V[up(k)] = up(V[k]); });
    return V;
  };
  Util.ehFeminino = tipo => Util.vocab(tipo).feminino;
  // Troca as palavras nas telas: data-v="Profs" (texto inteiro) ou data-vt="Nome {doLocal}" (modelo),
  // data-vp="..." (placeholder) e data-va="..." (title/alt)
  Util.aplicarVocab = (raiz, V) => {
    const f = t => t.replace(/\{(\w+)\}/g, (m, k) => (k in V ? V[k] : m));
    raiz.querySelectorAll("[data-v]").forEach(el => { el.textContent = V[el.dataset.v] ?? el.textContent; });
    raiz.querySelectorAll("[data-vt]").forEach(el => { el.textContent = f(el.dataset.vt); });
    raiz.querySelectorAll("[data-vp]").forEach(el => { el.placeholder = f(el.dataset.vp); });
    raiz.querySelectorAll("[data-va]").forEach(el => { const t = f(el.dataset.va); el.title = t; if (el.tagName === "IMG") el.alt = t; });
  };

  // ---------- Fuso horário da barbearia ----------
  Util.FUSOS = [
    ["America/Sao_Paulo", "Horário de Brasília (maioria dos estados)"],
    ["America/Manaus", "Amazonas, Mato Grosso, MS, Rondônia e Roraima (−1 h)"],
    ["America/Rio_Branco", "Acre e oeste do Amazonas (−2 h)"],
    ["America/Noronha", "Fernando de Noronha (+1 h)"]
  ];
  function partesEm(tz) {
    try {
      const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      const o = {}; f.formatToParts(new Date()).forEach(x => { o[x.type] = x.value; });
      return { data: `${o.year}-${o.month}-${o.day}`, min: Number(o.hour) * 60 + Number(o.minute) };
    } catch (e) { return { data: Util.hoje(), min: Util.agoraMin() }; }
  }
  Util.hojeEm = tz => partesEm(tz).data;
  Util.agoraMinEm = tz => partesEm(tz).min;
  Util.somarDias = (data, n) => {
    const [a, m, d] = data.split("-").map(Number); const x = new Date(Date.UTC(a, m - 1, d + n));
    return x.toISOString().slice(0, 10);
  };
  const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  Util.DIAS_CURTOS = DIAS_CURTOS;
  // "Hoje", "Amanhã" ou "Sex 19/12"
  Util.rotuloDia = (data, hoje) => {
    if (data === hoje) return "Hoje";
    if (data === Util.somarDias(hoje, 1)) return "Amanhã";
    return DIAS_CURTOS[Util.diaSemana(data)] + " " + data.slice(8, 10) + "/" + data.slice(5, 7);
  };
  // "Seg a Sáb, 09:00 às 19:00 (almoço 12:00 às 13:00)"
  Util.horarioPorExtenso = b => {
    const abertos = [1, 2, 3, 4, 5, 6, 0].filter(d => !(b.diasFechados || []).includes(d));
    if (!abertos.length) return "Fechado";
    const nomes = abertos.map(d => DIAS_CURTOS[d]);
    let dias = nomes.join(", ");
    const seq = [1, 2, 3, 4, 5, 6, 0];
    const i0 = seq.indexOf(abertos[0]), i1 = seq.indexOf(abertos[abertos.length - 1]);
    if (i1 - i0 + 1 === abertos.length && abertos.length > 2) dias = nomes[0] + " a " + nomes[nomes.length - 1];
    let t = `${dias}, ${b.abertura} às ${b.fechamento}`;
    if (b.almoco) t += ` (almoço ${b.almoco.inicio} às ${b.almoco.fim})`;
    return t;
  };
  Util.linkMapa = (endereco, cidade) =>
    "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([endereco, cidade].filter(Boolean).join(", "));
  Util.linkInstagram = u => "https://instagram.com/" + encodeURIComponent(String(u || "").replace(/^@/, ""));
  // Página onde o cliente vê, cancela ou remarca o agendamento
  // Página "Minha vez" de quem está na fila
  Util.linkFila = codigo => {
    const base = location.href.split("#")[0].split("?")[0].replace(/[^/]*$/, "");
    return base + "index.html?f=" + encodeURIComponent(codigo);
  };
  Util.linkCliente = codigo => {
    const base = location.href.split("#")[0].split("?")[0].replace(/[^/]*$/, "");
    return base + "index.html?c=" + encodeURIComponent(codigo);
  };
  // Datas para "Adicionar à agenda"
  function utcDe(data, hora, tz) {
    // Converte horário local da barbearia em UTC (aproximação pelo deslocamento atual do fuso)
    const off = { "America/Sao_Paulo": 3, "America/Manaus": 4, "America/Rio_Branco": 5, "America/Noronha": 2 }[tz || "America/Sao_Paulo"] || 3;
    const [a, m, d] = data.split("-").map(Number), [h, mi] = hora.split(":").map(Number);
    return new Date(Date.UTC(a, m - 1, d, h + off, mi));
  }
  // Meia-noite de hoje no fuso do negócio, em formato ISO (para buscar a fila do dia)
  Util.inicioDoDiaISO = tz => utcDe(Util.hojeEm(tz), "00:00", tz).toISOString();
  // Modos de atendimento: [valor, nome, explicação]
  Util.MODOS = [
    ["agenda", "Com horário marcado (agenda)", "O cliente escolhe dia e horário livres."],
    ["fila", "Por ordem de chegada (fila)", "O cliente entra na fila pelo celular e acompanha a vez dele."],
    ["vitrine", "Só vitrine (pedido pelo WhatsApp)", "O cliente vê serviços, fotos e preços e pede pelo WhatsApp."]
  ];
  // Mensagem para chamar o cliente da fila
  Util.mensagemChamada = (cliente, nomeNegocio, tipo) =>
    `Oi, ${String(cliente).split(" ")[0]}! ${Util.vocab(tipo).emoji} Sua vez em ${nomeNegocio} está chegando. Pode vir que já vamos te atender!`;
  const fmtCal = dt => dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  Util.linkGoogleAgenda = (ag, b) => {
    const ini = utcDe(ag.data, ag.hora, b.fuso), fim = new Date(ini.getTime() + ag.duracao * 60000);
    const q = new URLSearchParams({
      action: "TEMPLATE", text: `${ag.servicos.map(s => s.nome).join(" + ")} · ${b.nome}`,
      dates: `${fmtCal(ini)}/${fmtCal(fim)}`, details: `Com ${ag.barbeiroNome}.` + (ag.codigo ? ` Cancelar ou remarcar: ${Util.linkCliente(ag.codigo)}` : ""),
      location: ag.local === "domicilio" && ag.endereco ? ag.endereco : [b.endereco, b.cidade].filter(Boolean).join(", ")
    });
    return "https://calendar.google.com/calendar/render?" + q.toString();
  };
  Util.arquivoIcs = (ag, b) => {
    const ini = utcDe(ag.data, ag.hora, b.fuso), fim = new Date(ini.getTime() + ag.duracao * 60000);
    const limpar = t => String(t || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, " ");
    const txt = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Clique e Agende//PT-BR", "BEGIN:VEVENT",
      "UID:" + (ag.codigo || Date.now()) + "@cliqueeagende", "DTSTAMP:" + fmtCal(new Date()),
      "DTSTART:" + fmtCal(ini), "DTEND:" + fmtCal(fim),
      "SUMMARY:" + limpar(`${ag.servicos.map(s => s.nome).join(" + ")} · ${b.nome}`),
      "DESCRIPTION:" + limpar(`Com ${ag.barbeiroNome}.` + (ag.codigo ? ` Cancelar ou remarcar: ${Util.linkCliente(ag.codigo)}` : "")),
      "LOCATION:" + limpar(ag.local === "domicilio" && ag.endereco ? ag.endereco : [b.endereco, b.cidade].filter(Boolean).join(", ")),
      "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:Lembrete", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    return "data:text/calendar;charset=utf-8," + encodeURIComponent(txt);
  };
  // Reduz uma imagem no navegador antes de enviar (fica leve para o celular do cliente)
  Util.reduzirImagem = (arquivo, max, tipo, qualidade) => new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onerror = falha;
    leitor.onload = () => {
      const img = new Image();
      img.onerror = falha;
      img.onload = () => {
        const escala = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * escala); cv.height = Math.round(img.height * escala);
        const g = cv.getContext("2d");
        if (tipo === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); }
        g.drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob(b => b ? ok(b) : falha(new Error("imagem")), tipo || "image/webp", qualidade || 0.85);
      };
      img.src = leitor.result;
    };
    leitor.readAsDataURL(arquivo);
  });

  // ---------- Cores do site (tema de cada barbearia) ----------
  const TEMA_PADRAO = { destaque: "#F59E0B", fundo: "#0F172A" };
  Util.TEMA_PADRAO = TEMA_PADRAO;
  // Visual rosé claro, padrão dos ramos de beleza (manicure, sobrancelha, cílios, salão, estética)
  const TEMA_ROSE = { destaque: "#C2697A", fundo: "#FBF6F3" };
  Util.TEMA_ROSE = TEMA_ROSE;
  Util.temaPadraoDe = tipo => (Util.ehFeminino(tipo) ? TEMA_ROSE : TEMA_PADRAO);
  Util.FUNDOS = [
    ["#0F172A", "Azul-marinho"], ["#0A0A0A", "Preto"], ["#1C1C1E", "Grafite"], ["#0B2019", "Verde-escuro"],
    ["#2A0A12", "Vinho"], ["#1F150D", "Marrom"], ["#170F2A", "Roxo-escuro"],
    ["#FBF6F3", "Creme rosé"], ["#FCF3F5", "Rosa claro"], ["#F7F3FB", "Lavanda clara"], ["#FFFFFF", "Branco"]
  ];
  Util.DESTAQUES = [
    ["#F59E0B", "Dourado"], ["#F97316", "Laranja"], ["#EF4444", "Vermelho"], ["#EC4899", "Rosa"], ["#A855F7", "Roxo"],
    ["#3B82F6", "Azul"], ["#06B6D4", "Ciano"], ["#22C55E", "Verde"], ["#E5E7EB", "Prata"],
    ["#C2697A", "Rosé"], ["#8E3B55", "Vinho"], ["#B08968", "Nude"], ["#9B7BC4", "Lilás"]
  ];
  function rgb(hex) { const n = parseInt(String(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function luminancia(hex) {
    return rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  Util.corValida = c => /^#[0-9A-Fa-f]{6}$/.test(String(c || ""));
  // Contraste entre duas cores (1 a 21). Abaixo de 3 fica difícil de ler.
  Util.contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // Texto preto ou branco, o que ler melhor sobre a cor
  Util.tintaSobre = c => (luminancia(c) > 0.35 ? "#0F172A" : "#FFFFFF");
  // Fundo claro? (muda o texto para escuro em toda a tela)
  Util.fundoClaro = c => luminancia(Util.corValida(c) ? c : TEMA_PADRAO.fundo) > 0.5;

  const CSS_TEMA = `
    body.tema, .tema-fundo { background-color: var(--t-bg) !important; }
    .tema .card-dark { background-color: var(--t-card) !important; border-color: var(--t-line) !important; }
    .tema .bg-slate-800, .tema .bg-slate-900 { background-color: var(--t-surface) !important; }
    .tema .bg-slate-700, .tema .hover\\:bg-slate-700:hover { background-color: var(--t-surface2) !important; }
    .tema .bg-slate-900\\/90, .tema .bg-slate-900\\/95 { background-color: var(--t-head) !important; }
    .tema .border-slate-800, .tema .border-slate-700 { border-color: var(--t-line) !important; }
    .tema .text-amber-400, .tema .text-amber-500, .tema .hover\\:text-amber-500:hover { color: var(--t-acc) !important; }
    .tema .border-amber-500, .tema .hover\\:border-amber-500:hover, .tema .focus\\:border-amber-500:focus { border-color: var(--t-acc) !important; }
    .tema .bg-amber-500, .tema .hover\\:bg-amber-400:hover { background-color: var(--t-acc) !important; color: var(--t-ink) !important; }
    .tema .gold-gradient { background: linear-gradient(135deg, var(--t-acc-dark) 0%, var(--t-acc) 100%) !important; color: var(--t-ink) !important; }
    .tema .selected { border-color: var(--t-acc) !important; background-color: var(--t-acc-soft) !important; }
    .tema .accent-amber-500 { accent-color: var(--t-acc); }
    /* ---- Fundo claro (rosé, creme, branco): texto escuro, cartões brancos e sombra suave ---- */
    body.tema-claro { color: var(--t-txt) !important; }
    .tema-claro .card-dark { background-color: #FFFFFF !important; border-color: var(--t-line) !important; box-shadow: 0 1px 2px rgba(80, 40, 50, .05), 0 6px 18px -8px rgba(80, 40, 50, .12); }
    .tema-claro .bg-slate-800, .tema-claro .bg-slate-900, .tema-claro .bg-slate-950 { background-color: var(--t-surface) !important; }
    .tema-claro .bg-slate-800\\/60 { background-color: var(--t-surface) !important; }
    .tema-claro .bg-slate-700, .tema-claro .hover\\:bg-slate-700:hover, .tema-claro .hover\\:bg-slate-600:hover { background-color: var(--t-surface2) !important; }
    .tema-claro .bg-slate-900\\/90, .tema-claro .bg-slate-900\\/95, .tema-claro .bg-slate-950\\/90 { background-color: var(--t-head) !important; }
    .tema-claro .border-slate-800, .tema-claro .border-slate-700, .tema-claro .border-slate-600, .tema-claro .border-slate-950 { border-color: var(--t-line) !important; }
    .tema-claro .text-white, .tema-claro .text-slate-100, .tema-claro .text-slate-200, .tema-claro .hover\\:text-white:hover { color: var(--t-txt) !important; }
    .tema-claro .text-slate-300 { color: var(--t-txt2) !important; }
    .tema-claro .text-slate-400 { color: var(--t-muted) !important; }
    .tema-claro .text-slate-500, .tema-claro .text-slate-600 { color: var(--t-muted2) !important; }
    .tema-claro .text-amber-300 { color: var(--t-acc) !important; }
    .tema-claro .text-emerald-400 { color: #047857 !important; }
    .tema-claro .text-rose-400, .tema-claro .text-rose-300, .tema-claro .hover\\:text-rose-400:hover { color: #BE123C !important; }
    .tema-claro .bg-emerald-500\\/15, .tema-claro .bg-emerald-500\\/20 { background-color: #D1FAE5 !important; }
    .tema-claro .bg-rose-500\\/15, .tema-claro .bg-rose-500\\/20, .tema-claro .bg-rose-500\\/10 { background-color: #FFE4E6 !important; }
    .tema-claro .bg-amber-500\\/10, .tema-claro .bg-amber-500\\/15, .tema-claro .bg-amber-500\\/20 { background-color: var(--t-acc-soft) !important; }
    .tema-claro .hover\\:bg-emerald-600:hover, .tema-claro .hover\\:bg-rose-600:hover { color: #FFFFFF !important; }
    .tema-claro .hover\\:bg-emerald-600:hover * , .tema-claro .hover\\:bg-rose-600:hover * { color: #FFFFFF !important; }
    .tema-claro .campo, .tema-claro input:not([type=checkbox]):not([type=radio]):not([type=color]), .tema-claro select, .tema-claro textarea {
      background-color: #FFFFFF !important; color: var(--t-txt) !important; border-color: var(--t-line) !important; }
    .tema-claro input::placeholder, .tema-claro textarea::placeholder { color: var(--t-muted2) !important; }
    .tema-claro input[type="date"]::-webkit-calendar-picker-indicator { filter: none !important; }
    .tema-claro .capa-sombra { background: linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,.08) 45%, var(--t-bg) 100%) !important; }
    .tema-claro .border-white { border-color: var(--t-txt) !important; }
    .tema-claro .text-amber-300 { color: var(--t-acc-dark) !important; }
    /* ---- Tema escuro dentro de uma tela clara (ex.: prévia de cores no painel) ---- */
    .tema-escuro .card-dark { background-color: var(--t-card) !important; border-color: var(--t-line) !important; box-shadow: none; }
    .tema-escuro .bg-slate-800, .tema-escuro .bg-slate-900 { background-color: var(--t-surface) !important; }
    .tema-escuro .bg-slate-900\\/90 { background-color: var(--t-head) !important; }
    .tema-escuro .border-slate-800, .tema-escuro .border-slate-700 { border-color: var(--t-line) !important; }
    .tema-escuro .text-white { color: #F8FAFC !important; }
    .tema-escuro .text-slate-200 { color: #E2E8F0 !important; }
    /* ---- Painel do gestor com o tema do negócio ---- */
    .tema .tab-ativa { color: var(--t-acc) !important; border-color: var(--t-acc) !important; }
    .tema .campo:focus { border-color: var(--t-acc) !important; }
    /* ---- Visual elegante (ramos de beleza): títulos com serifa e cantos mais suaves ---- */
    .tema-elegante h1, .tema-elegante h2, .tema-elegante h3, .tema-elegante .titulo { font-family: 'Playfair Display', Georgia, serif !important; letter-spacing: .01em; }
    .tema-elegante h3.uppercase, .tema-elegante h2.uppercase { font-family: inherit !important; letter-spacing: .08em; }
    .tema-elegante .rounded-xl { border-radius: 1rem !important; }
    .tema-elegante .gold-gradient { background: linear-gradient(135deg, var(--t-acc) 0%, color-mix(in srgb, var(--t-acc) 70%, #E8B4A0) 100%) !important; }
    /* Item escolhido (serviço, horário, dia) sempre na cor de destaque: fica por último para valer sobre as regras acima */
    .tema .selected, .tema .selected.card-dark { border-color: var(--t-acc) !important; background-color: var(--t-acc-soft) !important; }`;

  // Aplica as cores num elemento (body no site do cliente, a prévia no painel)
  // elegante = títulos com serifa (ramos de beleza). Fundo claro troca o texto para escuro sozinho.
  Util.aplicarTema = (el, destaque, fundo, elegante) => {
    const acc = Util.corValida(destaque) ? destaque : TEMA_PADRAO.destaque;
    const bg = Util.corValida(fundo) ? fundo : TEMA_PADRAO.fundo;
    if (!document.getElementById("css-tema")) {
      const st = document.createElement("style"); st.id = "css-tema"; st.textContent = CSS_TEMA; document.head.appendChild(st);
    }
    const claro = Util.fundoClaro(bg);
    const v = claro ? {
      "--t-acc": acc, "--t-ink": Util.tintaSobre(acc),
      "--t-acc-dark": `color-mix(in srgb, ${acc} 82%, #000)`, "--t-acc-soft": `color-mix(in srgb, ${acc} 12%, #fff)`,
      "--t-bg": bg, "--t-card": "#FFFFFF", "--t-line": `color-mix(in srgb, ${acc} 16%, #EDE4E0)`,
      "--t-surface": `color-mix(in srgb, ${bg}, ${acc} 5%)`, "--t-surface2": `color-mix(in srgb, ${bg}, ${acc} 11%)`,
      "--t-head": `color-mix(in srgb, ${bg} 94%, transparent)`,
      "--t-txt": `color-mix(in srgb, ${acc} 22%, #2A1E22)`, "--t-txt2": `color-mix(in srgb, ${acc} 15%, #4A3A40)`,
      "--t-muted": `color-mix(in srgb, ${acc} 12%, #6E5E63)`, "--t-muted2": `color-mix(in srgb, ${acc} 10%, #93858A)`
    } : {
      "--t-acc": acc, "--t-ink": Util.tintaSobre(acc),
      "--t-acc-dark": `color-mix(in srgb, ${acc} 78%, #000)`, "--t-acc-soft": `color-mix(in srgb, ${acc} 13%, transparent)`,
      "--t-bg": bg, "--t-card": `color-mix(in srgb, ${bg}, #fff 7%)`, "--t-line": `color-mix(in srgb, ${bg}, #fff 17%)`,
      "--t-surface": `color-mix(in srgb, ${bg}, #fff 10%)`, "--t-surface2": `color-mix(in srgb, ${bg}, #fff 16%)`,
      "--t-head": `color-mix(in srgb, ${bg} 92%, transparent)`
    };
    for (const k in v) el.style.setProperty(k, v[k]);
    el.classList.add("tema");
    el.classList.toggle("tema-claro", claro);
    el.classList.toggle("tema-escuro", !claro);
    el.classList.toggle("tema-elegante", !!elegante);
    if (elegante && !document.getElementById("fonte-elegante")) {
      const l = document.createElement("link"); l.id = "fonte-elegante"; l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700&display=swap";
      document.head.appendChild(l);
    }
  };
  // Tema completo de um negócio: cores salvas (ou o padrão do ramo) + serifa nos ramos de beleza
  Util.temaDoNegocio = (el, b) => {
    const pad = Util.temaPadraoDe(b.tipo);
    Util.aplicarTema(el, b.corDestaque || b.cor_destaque || pad.destaque, b.corFundo || b.cor_fundo || pad.fundo, Util.ehFeminino(b.tipo));
  };

  window.Util = Util;

  // ---------- Erros em português ----------
  const ERROS = {
    HORARIO_OCUPADO: "Esse horário acabou de ser ocupado. Escolha outro.",
    LIMITE_AGENDAMENTOS: "Este telefone já tem 3 horários marcados. Fale com o estabelecimento para agendar mais.",
    DATA_INVALIDA: "Escolha uma data entre hoje e os próximos 4 meses.",
    DIA_FECHADO: "Não há atendimento neste dia.",
    FORA_DO_HORARIO: "Esse horário não está disponível. Escolha outro.",
    BARBEARIA_INDISPONIVEL: "Este estabelecimento não está recebendo agendamentos no momento.",
    DADOS_INVALIDOS: "Algum serviço, profissional ou opção de atendimento mudou. Recarregue a página e tente de novo.",
    ENDERECO_INVALIDO: "Informe o endereço completo para o atendimento a domicílio (rua, número e bairro).",
    JA_CADASTRADA: "Esta conta já tem um negócio cadastrado.",
    LINK_INDISPONIVEL: "Esse link já está em uso. Escolha outro.",
    NAO_LOGADO: "Sua sessão expirou. Entre de novo.",
    SEM_PERMISSAO: "Você não tem permissão para isso.",
    TELEFONE_INVALIDO: "Digite o WhatsApp com DDD, só números (ex.: 11 99999-9999).",
    barbearias_slug_key: "Esse link acabou de ser usado por outro negócio. Escolha outro.",
    barbearias_dono_id_key: "Esta conta já tem um negócio cadastrado.",
    barbearias_whatsapp_numeros: "O WhatsApp deve ter só números.",
    barbearias_qr_so_imagem: "Envie o QR Code como imagem (PNG ou JPG).",
    barbearias_cores_hex: "Cor inválida. Escolha uma das cores sugeridas.",
    HORARIO_BLOQUEADO: "Esse horário não está disponível. Escolha outro.",
    MUITAS_TENTATIVAS: "Muitos agendamentos seguidos desta conexão. Espere um pouco ou fale com o estabelecimento pelo WhatsApp.",
    NAO_PODE_CANCELAR: "Este agendamento não pode mais ser cancelado por aqui. Fale com o estabelecimento.",
    barbearias_v4_campos: "Confira o sinal (porcentagem até 100) e a taxa de domicílio (até R$ 1.000).",
    agendamentos_v4_campos: "Informe o endereço do atendimento a domicílio.",
    servicos_retorno_ok: "O retorno deve ser de 0 a 180 dias.",
    servicos_fotos_ok: "Cada serviço pode ter até 3 fotos.",
    servicos_descricao_ok: "A descrição do serviço pode ter até 200 letras.",
    FILA_FECHADA: "A fila está fechada agora. Tente mais tarde ou fale pelo WhatsApp.",
    JA_NA_FILA: "Este WhatsApp já está na fila hoje. Use o link que você recebeu para acompanhar.",
    NAO_PODE_SAIR: "Você já foi atendido ou saiu da fila.",
    SEM_AGENDA_ONLINE: "Este estabelecimento não está usando agenda online no momento. Recarregue a página.",
    barbearias_v3_campos: "Confira o endereço (até 150 letras) e o Instagram (só o nome de usuário, sem @ e sem espaços).",
    barbeiros_foto_ok: "Foto inválida. Envie de novo pelo painel.",
    "security policy for table \"galeria\"": "A galeria já tem 9 fotos. Apague uma para enviar outra.",
    agendamentos_telefone_ok: "Digite o WhatsApp com DDD ou deixe em branco."
  };
  function traduzir(e) {
    const msg = String((e && (e.message || e)) || "");
    for (const k in ERROS) if (msg.includes(k)) return ERROS[k];
    const m = msg.toLowerCase();
    if (m.includes("invalid login")) return "E-mail ou senha incorretos.";
    if (m.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar. Procure a mensagem na sua caixa de entrada (e no spam).";
    if (m.includes("already registered") || m.includes("already been registered")) return "Este e-mail já tem conta. Use a aba Entrar.";
    if (m.includes("password") && (m.includes("6") || m.includes("short") || m.includes("weak"))) return "A senha precisa ter pelo menos 6 caracteres.";
    if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
    if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "Novos cadastros estão desativados no momento.";
    if (m.includes("fetch") || m.includes("network")) return "Sem conexão com o servidor. Confira sua internet.";
    if (m.includes("payload too large") || m.includes("exceeded the maximum allowed size")) return "Imagem grande demais. Escolha outra.";
    if (m.includes("mime type") || m.includes("invalid_mime")) return "Envie a imagem em JPG, PNG ou WEBP.";
    return "Não foi possível concluir. Tente de novo em instantes.";
  }
  class ErroApp extends Error {}
  function checar({ data, error }) {
    if (error) throw new ErroApp(traduzir(error));
    return data;
  }

  function semSupabase() {
    throw new ErroApp("Não foi possível carregar o sistema. Confira sua internet e recarregue a página.");
  }

  // Converte agendamento do banco para o formato das telas
  function daLinha(r) {
    return {
      id: r.id, barbeiroId: r.barbeiro_id, barbeiroNome: r.barbeiro_nome,
      servicos: r.servicos || [], total: Number(r.total), duracao: r.duracao,
      data: r.data, hora: String(r.hora).slice(0, 5), cliente: r.cliente, telefone: r.telefone,
      status: r.status, pagamento: r.pagamento, confirmacaoEnviada: r.confirmacao_enviada,
      codigo: r.codigo, origem: r.origem || "site", criadoEm: r.criado_em,
      local: r.local || "espaco", enderecoCliente: r.endereco_cliente || "", taxa: Number(r.taxa || 0),
      sinal: Number(r.sinal || 0), sinalPago: !!r.sinal_pago, lembreteEnviado: !!r.lembrete_enviado
    };
  }

  // ---------- API ----------
  window.Api = {
    traduzir,
    disponivel: temSupabase,

    // ===== Site do cliente =====
    async barbeariaPublica(slug) {
      if (!sb) semSupabase();
      return checar(await sb.rpc("barbearia_publica", { p_slug: slug }));
    },
    async ocupados(barbeariaId, data, barbeiroId) {
      if (!sb) semSupabase();
      return checar(await sb.rpc("horarios_ocupados", { p_barbearia: barbeariaId, p_data: data, p_barbeiro: barbeiroId })) || [];
    },
    // Devolve { ok: true, ...dados } ou { ok: false, texto, ocupado }
    async criarAgendamento(a) {
      if (!sb) return { ok: false, texto: "Sem conexão com o servidor." };
      const { data, error } = await sb.rpc("criar_agendamento", {
        p_barbearia: a.barbeariaId, p_barbeiro: a.barbeiroId, p_servicos: a.servicosIds,
        p_data: a.data, p_hora: a.hora, p_cliente: a.cliente, p_telefone: a.telefone,
        p_local: a.local || "espaco", p_endereco: a.endereco || ""
      });
      if (error) return { ok: false, texto: traduzir(error), ocupado: /HORARIO_OCUPADO|HORARIO_BLOQUEADO|FORA_DO_HORARIO/.test(String(error.message)) };
      return { ok: true, ...data };
    },

    // ===== Fila por ordem de chegada =====
    async filaResumo(barbeariaId) {
      if (!sb) semSupabase();
      return checar(await sb.rpc("fila_resumo", { p_barbearia: barbeariaId }));
    },
    // Devolve { ok: true, codigo, posicao, esperaMin } ou { ok: false, texto }
    async entrarFila(a) {
      if (!sb) return { ok: false, texto: "Sem conexão com o servidor." };
      const { data, error } = await sb.rpc("entrar_fila", {
        p_barbearia: a.barbeariaId, p_servicos: a.servicosIds, p_cliente: a.cliente, p_telefone: a.telefone
      });
      if (error) return { ok: false, texto: traduzir(error), fechada: /FILA_FECHADA/.test(String(error.message)) };
      return { ok: true, ...data };
    },
    async consultarFila(codigo) {
      if (!sb) semSupabase();
      return checar(await sb.rpc("consultar_fila", { p_codigo: codigo }));
    },
    async sairFila(codigo) {
      if (!sb) semSupabase();
      checar(await sb.rpc("sair_fila", { p_codigo: codigo }));
    },
    // Painel: fila de hoje (todas as situações), em ordem de chegada
    async filaDoDia(barbeariaId, fuso) {
      const linhas = checar(await sb.from("fila").select("*").eq("barbearia_id", barbeariaId)
        .gte("criado_em", Util.inicioDoDiaISO(fuso)).order("criado_em"));
      return linhas || [];
    },
    async filaManual(a) {
      return checar(await sb.rpc("fila_manual", {
        p_barbearia: a.barbeariaId, p_servicos: a.servicosIds, p_cliente: a.cliente, p_telefone: a.telefone || ""
      }));
    },
    async finalizarFila(id, pagamento, barbeiroId) {
      checar(await sb.rpc("finalizar_fila", { p_id: id, p_pagamento: pagamento, p_barbeiro: barbeiroId }));
    },

    // ===== Conta =====
    async usuario() {
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      return data && data.session ? data.session.user : null;
    },
    async entrar(email, senha) {
      if (!sb) semSupabase();
      checar(await sb.auth.signInWithPassword({ email: email.trim(), password: senha }));
    },
    // Devolve "confirmar" se precisa confirmar o e-mail, ou "logado"
    async criarConta(email, senha) {
      if (!sb) semSupabase();
      const voltar = location.href.split("#")[0].split("?")[0];
      const data = checar(await sb.auth.signUp({ email: email.trim(), password: senha, options: { emailRedirectTo: voltar } }));
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new ErroApp("Este e-mail já tem conta. Use a aba Entrar.");
      }
      return data.session ? "logado" : "confirmar";
    },
    async sair() { if (sb) await sb.auth.signOut(); },
    async recuperarSenha(email) {
      if (!sb) semSupabase();
      const voltar = location.href.split("#")[0].split("?")[0];
      checar(await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: voltar }));
    },
    async novaSenha(senha) { checar(await sb.auth.updateUser({ password: senha })); },
    // Chama a função quando a pessoa chega pelo link "redefinir senha" do e-mail
    aoRecuperarSenha(fn) {
      if (sb) sb.auth.onAuthStateChange(ev => { if (ev === "PASSWORD_RECOVERY") fn(); });
    },

    // ===== Cliente: ver, cancelar ou remarcar pelo link =====
    async consultar(codigo) {
      if (!sb) semSupabase();
      return checar(await sb.rpc("consultar_agendamento", { p_codigo: codigo }));
    },
    async cancelarPeloCliente(codigo) {
      if (!sb) semSupabase();
      checar(await sb.rpc("cancelar_agendamento_cliente", { p_codigo: codigo }));
    },

    // ===== Painel do gestor =====
    async minhaBarbearia() {
      const u = await this.usuario();
      if (!u) return null;
      const linhas = checar(await sb.from("barbearias").select("*").eq("dono_id", u.id));
      return linhas && linhas[0] ? linhas[0] : null;
    },
    async linkDisponivel(slug) {
      return checar(await sb.rpc("slug_disponivel", { p_slug: slug })) === true;
    },
    async cadastrarBarbearia(d) {
      return checar(await sb.rpc("cadastrar_barbearia", {
        p_nome: d.nome, p_slug: d.slug, p_responsavel: d.responsavel, p_telefone: d.telefone, p_cidade: d.cidade,
        p_tipo: d.tipo || "barbearia"
      }));
    },
    async salvarBarbearia(id, campos) {
      checar(await sb.from("barbearias").update(campos).eq("id", id));
    },

    async listar(tabela, barbeariaId, ordem) {
      const linhas = checar(await sb.from(tabela).select("*").eq("barbearia_id", barbeariaId).order(ordem || "ordem"));
      return linhas || [];
    },
    async agendaPeriodo(barbeariaId, inicio, fim) {
      const linhas = checar(await sb.from("agendamentos").select("*")
        .eq("barbearia_id", barbeariaId).gte("data", inicio).lte("data", fim).order("data"));
      return (linhas || []).map(daLinha);
    },
    async criarManual(a) {
      return checar(await sb.rpc("criar_agendamento_manual", {
        p_barbearia: a.barbeariaId, p_barbeiro: a.barbeiroId, p_servicos: a.servicosIds,
        p_data: a.data, p_hora: a.hora, p_cliente: a.cliente, p_telefone: a.telefone || "",
        p_local: a.local || "espaco", p_endereco: a.endereco || ""
      }));
    },
    // Envia uma imagem para a pasta da barbearia e devolve o endereço público
    async enviarImagem(barbeariaId, nome, blob) {
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpg" : "webp";
      const caminho = `${barbeariaId}/${nome}-${Date.now().toString(36)}.${ext}`;
      checar(await sb.storage.from("imagens").upload(caminho, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false }));
      return sb.storage.from("imagens").getPublicUrl(caminho).data.publicUrl;
    },
    // Apaga uma imagem antiga (não trava se falhar: o arquivo só fica sobrando)
    async apagarImagem(url) {
      const i = String(url || "").indexOf("/object/public/imagens/");
      if (i < 0) return;
      try { await sb.storage.from("imagens").remove([decodeURIComponent(url.slice(i + 23))]); } catch (e) {}
    },
    async inserir(tabela, obj) { checar(await sb.from(tabela).insert(obj)); },
    async atualizar(tabela, id, campos) { checar(await sb.from(tabela).update(campos).eq("id", id)); },
    async apagar(tabela, id) { checar(await sb.from(tabela).delete().eq("id", id)); },

    async agendaDoDia(barbeariaId, data) {
      const linhas = checar(await sb.from("agendamentos").select("*")
        .eq("barbearia_id", barbeariaId).eq("data", data).order("hora"));
      return (linhas || []).map(daLinha);
    },
    async atualizarAgendamento(id, m) {
      const mapa = { status: "status", pagamento: "pagamento", confirmacaoEnviada: "confirmacao_enviada", finalizadoEm: "finalizado_em",
                     sinalPago: "sinal_pago", lembreteEnviado: "lembrete_enviado" };
      const campos = {};
      for (const k in m) if (mapa[k]) campos[mapa[k]] = m[k];
      checar(await sb.from("agendamentos").update(campos).eq("id", id));
    },

    // ===== Painel master =====
    async souSuperAdmin() {
      if (!sb) return false;
      const { data, error } = await sb.rpc("is_super_admin");
      return !error && data === true;
    },
    async todasBarbearias() {
      const linhas = checar(await sb.from("barbearias")
        .select("id,nome,slug,responsavel,telefone,cidade,email,status,criado_em,status_em,tipo")
        .order("criado_em", { ascending: false }));
      return linhas || [];
    },
    async definirStatus(id, status) {
      checar(await sb.rpc("definir_status_barbearia", { p_id: id, p_status: status }));
    }
  };
})();
