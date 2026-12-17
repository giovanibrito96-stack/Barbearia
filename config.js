/* =====================================================================
   CONFIGURAÇÃO DA BARBEARIA
   Edite só esta primeira parte: banco de dados, nome, horários,
   barbeiros e serviços.
   ===================================================================== */
window.BARBEARIA = {

  // ---------- Banco de dados online (Supabase) ----------
  // Cole aqui o "Project URL" e a "Publishable key" do seu projeto.
  // Essa chave é pública de propósito: quem protege os dados são as regras do banco.
  // Com os dois vazios, o site funciona em modo de teste (dados só neste navegador).
  supabaseUrl: "https://iqzodjrlrngdsqqnlreq.supabase.co",
  supabaseChave: "sb_publishable_Urm1nk94RNr-ke9svtCAbw_gANvoMm_",

  nome: "BARBER SHOP",

  abertura: "09:00",
  fechamento: "19:00",
  intervaloMin: 30,                          // de quanto em quanto tempo aparecem os horários
  almoco: { inicio: "12:00", fim: "13:00" }, // use null para não ter pausa
  diasFechados: [0],                         // 0 = domingo, 1 = segunda ... 6 = sábado

  // Dados de exemplo: troque pelos seus
  barbeiros: [
    { id: "b1", nome: "Carlos" },
    { id: "b2", nome: "Rafael" },
    { id: "b3", nome: "Lucas" }
  ],

  servicos: [
    { id: "s1", nome: "Corte",                 preco: 40, duracao: 30, icone: "fa-scissors" },
    { id: "s2", nome: "Barba",                 preco: 30, duracao: 30, icone: "fa-user-tie" },
    { id: "s3", nome: "Sobrancelha",           preco: 15, duracao: 15, icone: "fa-eye" },
    { id: "s4", nome: "Pigmentação",           preco: 35, duracao: 30, icone: "fa-paintbrush" },
    { id: "s5", nome: "Hidratação capilar",    preco: 25, duracao: 15, icone: "fa-droplet" }
  ],

  // ---------- Valores iniciais (o gestor muda pelo painel em Configurações) ----------
  whatsapp: "",
  mensagemConfirmacao:
    "Olá, {cliente}! ✂️ Seu horário na {barbearia} está confirmado:\n\n" +
    "📅 {diaSemana}, {data} às {hora}\n" +
    "💈 {servicos} com {barbeiro}\n" +
    "💰 Total: {total}\n\n" +
    "Se precisar remarcar ou cancelar, é só responder esta mensagem. Até lá!",
  qrImagem: "",
  qrTexto: "Escaneie o QR Code para pagar via Pix",
  pixChave: "",

  // Senha do painel SÓ no modo de teste (sem banco). Com o banco ligado,
  // o gestor entra com e-mail e senha cadastrados no Supabase.
  pinAdmin: "1234"
};

/* =====================================================================
   FUNÇÕES COMPARTILHADAS (não precisa mexer daqui pra baixo)
   ===================================================================== */
(function () {
  const C = window.BARBEARIA;
  const nuvem = !!(C.supabaseUrl && C.supabaseChave && window.supabase && window.supabase.createClient);
  const sb = nuvem ? window.supabase.createClient(C.supabaseUrl, C.supabaseChave) : null;

  // ---------- Utilidades ----------
  const Util = {
    paraMin(hhmm) { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; },
    paraHora(min) { return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); },
    hoje() {
      const d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    },
    agoraMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); },
    diaSemana(data) { const [a, m, d] = data.split("-").map(Number); return new Date(a, m - 1, d).getDay(); },
    dataBR(data) { const [a, m, d] = data.split("-"); return d + "/" + m + "/" + a; },
    reais(v) { return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); },
    esc(t) {
      return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
    novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
    // Só números; se vier sem DDI (10 ou 11 dígitos), coloca o 55 do Brasil
    foneWhats(t) {
      const n = String(t || "").replace(/\D/g, "");
      if (!n) return "";
      return n.length <= 11 ? "55" + n : n;
    },
    mensagemConfirmacao(ag) {
      const dias = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
      const vals = {
        cliente: ag.cliente.split(" ")[0],
        servicos: ag.servicos.map(s => s.nome).join(" + "),
        barbeiro: ag.barbeiroNome,
        data: Util.dataBR(ag.data),
        diaSemana: dias[Util.diaSemana(ag.data)],
        hora: ag.hora,
        total: Util.reais(ag.total),
        barbearia: C.nome
      };
      return C.mensagemConfirmacao.replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m));
    }
  };
  window.Util = Util;

  // Converte a linha do banco para o formato usado nas páginas
  function daLinha(r) {
    return {
      id: r.id,
      barbeiroId: r.barbeiro_id,
      barbeiroNome: r.barbeiro_nome,
      servicos: r.servicos || [],
      total: Number(r.total),
      duracao: r.duracao,
      data: r.data,
      hora: String(r.hora).slice(0, 5),
      cliente: r.cliente,
      telefone: r.telefone,
      status: r.status,
      pagamento: r.pagamento,
      confirmacaoEnviada: r.confirmacao_enviada,
      criadoEm: r.criado_em,
      finalizadoEm: r.finalizado_em
    };
  }
  const paraColuna = {
    status: "status", pagamento: "pagamento",
    confirmacaoEnviada: "confirmacao_enviada", finalizadoEm: "finalizado_em"
  };

  // Traduz erros do banco para mensagens que o cliente entende
  function erroAmigavel(e) {
    const msg = String((e && (e.message || e)) || "");
    if (msg.includes("HORARIO_OCUPADO")) return { codigo: "ocupado", texto: "Esse horário acabou de ser ocupado. Escolha outro." };
    if (msg.includes("LIMITE_AGENDAMENTOS")) return { codigo: "limite", texto: "Este telefone já tem 3 horários marcados. Fale com a barbearia para agendar mais." };
    if (msg.includes("DATA_INVALIDA")) return { codigo: "data", texto: "Escolha uma data entre hoje e os próximos 4 meses." };
    if (msg.toLowerCase().includes("fetch") || msg.toLowerCase().includes("network")) return { codigo: "rede", texto: "Sem conexão com o servidor. Confira sua internet e tente de novo." };
    return { codigo: "erro", texto: "Não foi possível concluir. Tente de novo em instantes." };
  }

  // ---------- Modo local (sem banco) ----------
  const CHAVE = "barbearia_agendamentos";
  const CHAVE_AJUSTES = "barbearia_ajustes";
  function lerLocal(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch (e) { return padrao; }
  }
  function gravarLocal(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); return true; }
    catch (e) { return false; }
  }
  function choca(i1, f1, i2, f2) { return i1 < f2 && f1 > i2; }

  // ---------- Agenda (mesma interface nos dois modos; tudo assíncrono) ----------
  window.Agenda = {
    modo: nuvem ? "nuvem" : "local",

    // Para o site do cliente: só hora e duração, nada de nomes
    async ocupados(data, barbeiroId) {
      if (!nuvem) {
        return lerLocal(CHAVE, [])
          .filter(a => a.data === data && a.barbeiroId === barbeiroId && a.status !== "cancelado")
          .map(a => ({ hora: a.hora, duracao: a.duracao }));
      }
      const { data: linhas, error } = await sb.rpc("horarios_ocupados", { p_data: data, p_barbeiro: barbeiroId });
      if (error) throw error;
      return (linhas || []).map(r => ({ hora: String(r.hora).slice(0, 5), duracao: r.duracao }));
    },

    // Cria o agendamento. Devolve { ok: true, id } ou { ok: false, codigo, texto }
    async criar(ag) {
      if (!nuvem) {
        const lista = lerLocal(CHAVE, []);
        const ini = Util.paraMin(ag.hora), fim = ini + ag.duracao;
        const conflito = lista.some(o => o.data === ag.data && o.barbeiroId === ag.barbeiroId && o.status !== "cancelado"
          && choca(ini, fim, Util.paraMin(o.hora), Util.paraMin(o.hora) + o.duracao));
        if (conflito) return { ok: false, ...erroAmigavel("HORARIO_OCUPADO") };
        const novo = { ...ag, id: Util.novoId(), status: "pendente", pagamento: null, confirmacaoEnviada: false, criadoEm: new Date().toISOString() };
        lista.push(novo);
        if (!gravarLocal(CHAVE, lista)) return { ok: false, codigo: "erro", texto: "Não foi possível salvar neste navegador." };
        return { ok: true, id: novo.id };
      }
      const { data: id, error } = await sb.rpc("criar_agendamento", {
        p_barbeiro_id: ag.barbeiroId, p_barbeiro_nome: ag.barbeiroNome, p_servicos: ag.servicos,
        p_total: ag.total, p_duracao: ag.duracao, p_data: ag.data, p_hora: ag.hora,
        p_cliente: ag.cliente, p_telefone: ag.telefone
      });
      if (error) return { ok: false, ...erroAmigavel(error) };
      return { ok: true, id };
    },

    // Para o painel: lista completa do dia
    async doDia(data) {
      if (!nuvem) return lerLocal(CHAVE, []).filter(a => a.data === data);
      const { data: linhas, error } = await sb.from("agendamentos").select("*").eq("data", data).order("hora");
      if (error) throw error;
      return (linhas || []).map(daLinha);
    },

    async buscar(id) {
      if (!nuvem) return lerLocal(CHAVE, []).find(a => a.id === id) || null;
      const { data: linhas, error } = await sb.from("agendamentos").select("*").eq("id", id);
      if (error) throw error;
      return linhas && linhas[0] ? daLinha(linhas[0]) : null;
    },

    async atualizar(id, mudancas) {
      if (!nuvem) {
        const lista = lerLocal(CHAVE, []);
        const i = lista.findIndex(a => a.id === id);
        if (i >= 0) { Object.assign(lista[i], mudancas); gravarLocal(CHAVE, lista); }
        return true;
      }
      const linha = {};
      for (const k in mudancas) if (paraColuna[k]) linha[paraColuna[k]] = mudancas[k];
      const { error } = await sb.from("agendamentos").update(linha).eq("id", id);
      if (error) throw error;
      return true;
    }
  };

  // ---------- Ajustes (WhatsApp do gestor, mensagem, QR Code, Pix) ----------
  const camposAjustes = {
    whatsapp: "whatsapp", mensagemConfirmacao: "mensagem_confirmacao",
    qrImagem: "qr_imagem", qrTexto: "qr_texto", pixChave: "pix_chave"
  };
  window.Ajustes = {
    // Busca os ajustes e aplica em BARBEARIA. Chame uma vez ao abrir a página.
    async carregar() {
      if (!nuvem) {
        const aj = lerLocal(CHAVE_AJUSTES, {});
        for (const k in camposAjustes) if (aj[k] !== undefined) C[k] = aj[k];
        return;
      }
      const { data: linhas, error } = await sb.from("ajustes").select("*").eq("id", 1);
      if (error) throw error;
      const r = linhas && linhas[0];
      if (!r) return;
      for (const k in camposAjustes) {
        const v = r[camposAjustes[k]];
        if (v !== null && v !== undefined && !(k === "mensagemConfirmacao" && !v) && !(k === "qrTexto" && v === null)) C[k] = v;
      }
    },
    async salvar(mudancas) {
      if (!nuvem) {
        const aj = lerLocal(CHAVE_AJUSTES, {});
        Object.assign(aj, mudancas);
        if (!gravarLocal(CHAVE_AJUSTES, aj)) throw new Error("Não foi possível salvar neste navegador.");
        Object.assign(C, mudancas);
        return true;
      }
      const linha = { atualizado_em: new Date().toISOString() };
      for (const k in mudancas) if (camposAjustes[k]) linha[camposAjustes[k]] = mudancas[k];
      const { error } = await sb.from("ajustes").update(linha).eq("id", 1);
      if (error) throw error;
      Object.assign(C, mudancas);
      return true;
    }
  };

  // ---------- Login do gestor ----------
  window.Gestor = {
    // Já está logado como gestor?
    async logado() {
      if (!nuvem) {
        try { return sessionStorage.getItem("barbearia_admin") === "ok"; } catch (e) { return false; }
      }
      const { data } = await sb.auth.getSession();
      if (!data || !data.session) return false;
      const { data: ok, error } = await sb.rpc("is_gestor");
      return !error && ok === true;
    },
    // Devolve null se deu certo, ou o texto do erro
    async entrar(email, senha) {
      if (!nuvem) {
        if (senha === String(C.pinAdmin)) {
          try { sessionStorage.setItem("barbearia_admin", "ok"); } catch (e) {}
          return null;
        }
        return "Senha incorreta";
      }
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha });
      if (error) return "E-mail ou senha incorretos";
      const { data: ok } = await sb.rpc("is_gestor");
      if (ok !== true) { await sb.auth.signOut(); return "Este e-mail não está cadastrado como gestor"; }
      return null;
    },
    async sair() {
      if (!nuvem) { try { sessionStorage.removeItem("barbearia_admin"); } catch (e) {} return; }
      await sb.auth.signOut();
    }
  };
})();
