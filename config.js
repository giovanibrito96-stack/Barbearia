/* =====================================================================
   CONFIGURAÇÃO DA PLATAFORMA
   Só isto precisa ser editado. Barbeiros, serviços, preços e horários
   agora cada barbearia cadastra no próprio painel.
   ===================================================================== */
window.PLATAFORMA = {
  nome: "BarberAgenda",   // nome da sua plataforma (aparece no login e no painel master)

  // Supabase: "Project URL" e "Publishable key". A chave é pública de propósito;
  // quem protege os dados são as regras do banco (supabase.sql).
  supabaseUrl: "https://iqzodjrlrngdsqqnlreq.supabase.co",
  supabaseChave: "sb_publishable_Urm1nk94RNr-ke9svtCAbw_gANvoMm_",

  // Texto padrão da confirmação que o gestor manda ao cliente pelo WhatsApp
  mensagemPadrao:
    "Olá, {cliente}! ✂️ Seu horário na {barbearia} está confirmado:\n\n" +
    "📅 {diaSemana}, {data} às {hora}\n" +
    "💈 {servicos} com {barbeiro}\n" +
    "💰 Total: {total}\n\n" +
    "Para cancelar ou remarcar: {link}\n" +
    "Até lá!",

  // Plano mostrado na página de apresentação. Troque quando definir o preço.
  plano: {
    titulo: "Grátis durante o beta",
    detalhe: "Use todos os recursos sem pagar nada enquanto a plataforma está em fase de testes.",
    itens: ["Link de agendamento próprio", "Agenda, caixa e relatório do mês", "Confirmação pelo WhatsApp", "Cores, logo e fotos da sua barbearia"]
  },

  // Depoimentos de barbeiros (a seção só aparece quando houver pelo menos um).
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
    mensagemConfirmacao(modelo, ag, nomeBarbearia) {
      const vals = {
        cliente: String(ag.cliente).split(" ")[0],
        servicos: ag.servicos.map(s => s.nome).join(" + "),
        barbeiro: ag.barbeiroNome,
        data: Util.dataBR(ag.data),
        diaSemana: DIAS[Util.diaSemana(ag.data)],
        hora: ag.hora,
        total: Util.reais(ag.total),
        barbearia: nomeBarbearia,
        link: ag.codigo ? Util.linkCliente(ag.codigo) : ""
      };
      return (modelo || P.mensagemPadrao).replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m));
    }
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
  const fmtCal = dt => dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  Util.linkGoogleAgenda = (ag, b) => {
    const ini = utcDe(ag.data, ag.hora, b.fuso), fim = new Date(ini.getTime() + ag.duracao * 60000);
    const q = new URLSearchParams({
      action: "TEMPLATE", text: `${ag.servicos.map(s => s.nome).join(" + ")} · ${b.nome}`,
      dates: `${fmtCal(ini)}/${fmtCal(fim)}`, details: `Com ${ag.barbeiroNome}.` + (ag.codigo ? ` Cancelar ou remarcar: ${Util.linkCliente(ag.codigo)}` : ""),
      location: [b.endereco, b.cidade].filter(Boolean).join(", ")
    });
    return "https://calendar.google.com/calendar/render?" + q.toString();
  };
  Util.arquivoIcs = (ag, b) => {
    const ini = utcDe(ag.data, ag.hora, b.fuso), fim = new Date(ini.getTime() + ag.duracao * 60000);
    const limpar = t => String(t || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, " ");
    const txt = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BarberAgenda//PT-BR", "BEGIN:VEVENT",
      "UID:" + (ag.codigo || Date.now()) + "@barberagenda", "DTSTAMP:" + fmtCal(new Date()),
      "DTSTART:" + fmtCal(ini), "DTEND:" + fmtCal(fim),
      "SUMMARY:" + limpar(`${ag.servicos.map(s => s.nome).join(" + ")} · ${b.nome}`),
      "DESCRIPTION:" + limpar(`Com ${ag.barbeiroNome}.` + (ag.codigo ? ` Cancelar ou remarcar: ${Util.linkCliente(ag.codigo)}` : "")),
      "LOCATION:" + limpar([b.endereco, b.cidade].filter(Boolean).join(", ")),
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
  Util.FUNDOS = [
    ["#0F172A", "Azul-marinho"], ["#0A0A0A", "Preto"], ["#1C1C1E", "Grafite"], ["#0B2019", "Verde-escuro"],
    ["#2A0A12", "Vinho"], ["#1F150D", "Marrom"], ["#170F2A", "Roxo-escuro"]
  ];
  Util.DESTAQUES = [
    ["#F59E0B", "Dourado"], ["#F97316", "Laranja"], ["#EF4444", "Vermelho"], ["#EC4899", "Rosa"], ["#A855F7", "Roxo"],
    ["#3B82F6", "Azul"], ["#06B6D4", "Ciano"], ["#22C55E", "Verde"], ["#E5E7EB", "Prata"]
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
    .tema .accent-amber-500 { accent-color: var(--t-acc); }`;

  // Aplica as cores num elemento (body no site do cliente, a prévia no painel)
  Util.aplicarTema = (el, destaque, fundo) => {
    const acc = Util.corValida(destaque) ? destaque : TEMA_PADRAO.destaque;
    const bg = Util.corValida(fundo) ? fundo : TEMA_PADRAO.fundo;
    if (!document.getElementById("css-tema")) {
      const st = document.createElement("style"); st.id = "css-tema"; st.textContent = CSS_TEMA; document.head.appendChild(st);
    }
    const v = {
      "--t-acc": acc, "--t-ink": Util.tintaSobre(acc),
      "--t-acc-dark": `color-mix(in srgb, ${acc} 78%, #000)`, "--t-acc-soft": `color-mix(in srgb, ${acc} 13%, transparent)`,
      "--t-bg": bg, "--t-card": `color-mix(in srgb, ${bg}, #fff 7%)`, "--t-line": `color-mix(in srgb, ${bg}, #fff 17%)`,
      "--t-surface": `color-mix(in srgb, ${bg}, #fff 10%)`, "--t-surface2": `color-mix(in srgb, ${bg}, #fff 16%)`,
      "--t-head": `color-mix(in srgb, ${bg} 92%, transparent)`
    };
    for (const k in v) el.style.setProperty(k, v[k]);
    el.classList.add("tema");
  };

  window.Util = Util;

  // ---------- Erros em português ----------
  const ERROS = {
    HORARIO_OCUPADO: "Esse horário acabou de ser ocupado. Escolha outro.",
    LIMITE_AGENDAMENTOS: "Este telefone já tem 3 horários marcados. Fale com a barbearia para agendar mais.",
    DATA_INVALIDA: "Escolha uma data entre hoje e os próximos 4 meses.",
    DIA_FECHADO: "A barbearia não abre neste dia.",
    FORA_DO_HORARIO: "Esse horário não está disponível. Escolha outro.",
    BARBEARIA_INDISPONIVEL: "Esta barbearia não está recebendo agendamentos no momento.",
    DADOS_INVALIDOS: "Algum serviço ou profissional mudou. Recarregue a página e tente de novo.",
    JA_CADASTRADA: "Esta conta já tem uma barbearia cadastrada.",
    LINK_INDISPONIVEL: "Esse link já está em uso. Escolha outro.",
    NAO_LOGADO: "Sua sessão expirou. Entre de novo.",
    SEM_PERMISSAO: "Você não tem permissão para isso.",
    TELEFONE_INVALIDO: "Digite o WhatsApp com DDD, só números (ex.: 11 99999-9999).",
    barbearias_slug_key: "Esse link acabou de ser usado por outra barbearia. Escolha outro.",
    barbearias_dono_id_key: "Esta conta já tem uma barbearia cadastrada.",
    barbearias_whatsapp_numeros: "O WhatsApp deve ter só números.",
    barbearias_qr_so_imagem: "Envie o QR Code como imagem (PNG ou JPG).",
    barbearias_cores_hex: "Cor inválida. Escolha uma das cores sugeridas.",
    HORARIO_BLOQUEADO: "Esse horário não está disponível. Escolha outro.",
    MUITAS_TENTATIVAS: "Muitos agendamentos seguidos desta conexão. Espere um pouco ou fale com a barbearia pelo WhatsApp.",
    NAO_PODE_CANCELAR: "Este agendamento não pode mais ser cancelado por aqui. Fale com a barbearia.",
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
      codigo: r.codigo, origem: r.origem || "site", criadoEm: r.criado_em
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
        p_data: a.data, p_hora: a.hora, p_cliente: a.cliente, p_telefone: a.telefone
      });
      if (error) return { ok: false, texto: traduzir(error), ocupado: /HORARIO_OCUPADO|HORARIO_BLOQUEADO|FORA_DO_HORARIO/.test(String(error.message)) };
      return { ok: true, ...data };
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
        p_nome: d.nome, p_slug: d.slug, p_responsavel: d.responsavel, p_telefone: d.telefone, p_cidade: d.cidade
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
        p_data: a.data, p_hora: a.hora, p_cliente: a.cliente, p_telefone: a.telefone || ""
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
      const mapa = { status: "status", pagamento: "pagamento", confirmacaoEnviada: "confirmacao_enviada", finalizadoEm: "finalizado_em" };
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
        .select("id,nome,slug,responsavel,telefone,cidade,email,status,criado_em,status_em")
        .order("criado_em", { ascending: false }));
      return linhas || [];
    },
    async definirStatus(id, status) {
      checar(await sb.rpc("definir_status_barbearia", { p_id: id, p_status: status }));
    }
  };
})();
