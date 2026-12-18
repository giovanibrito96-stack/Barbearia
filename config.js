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
    "Se precisar remarcar ou cancelar, é só responder esta mensagem. Até lá!"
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
        barbearia: nomeBarbearia
      };
      return (modelo || P.mensagemPadrao).replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m));
    }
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
    barbearias_qr_so_imagem: "Envie o QR Code como imagem (PNG ou JPG)."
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
      status: r.status, pagamento: r.pagamento, confirmacaoEnviada: r.confirmacao_enviada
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
      if (error) return { ok: false, texto: traduzir(error), ocupado: String(error.message).includes("HORARIO_OCUPADO") };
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

    async listar(tabela, barbeariaId) {
      const linhas = checar(await sb.from(tabela).select("*").eq("barbearia_id", barbeariaId).order("ordem"));
      return linhas || [];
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
