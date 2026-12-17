/* =====================================================================
   CONFIGURAÇÃO DA BARBEARIA
   Edite só esta primeira parte: nome, horários, barbeiros e serviços.
   ===================================================================== */
window.BARBEARIA = {
  nome: "BARBER SHOP",

  // WhatsApp do gestor, só números com DDI 55 + DDD (ex.: "5511999999999").
  // O cliente usa este número para avisar a barbearia depois de agendar.
  // Deixe vazio ("") para esconder esse botão no site.
  whatsapp: "",

  // Mensagem de confirmação que o gestor envia ao cliente pelo painel.
  // Palavras entre chaves são trocadas automaticamente:
  // {cliente} {servicos} {barbeiro} {data} {diaSemana} {hora} {total} {barbearia}
  mensagemConfirmacao:
    "Olá, {cliente}! ✂️ Seu horário na {barbearia} está confirmado:\n\n" +
    "📅 {diaSemana}, {data} às {hora}\n" +
    "💈 {servicos} com {barbeiro}\n" +
    "💰 Total: {total}\n\n" +
    "Se precisar remarcar ou cancelar, é só responder esta mensagem. Até lá!",

  // QR Code mostrado ao cliente depois que ele confirma o agendamento.
  // O jeito mais fácil é enviar a imagem pelo painel: Configurações > QR Code.
  qrImagem: "",                                   // ou o caminho de uma imagem na pasta, ex.: "qrcode.png"
  qrTexto: "Escaneie o QR Code para pagar via Pix",
  pixChave: "",                                   // opcional: aparece com botão "Copiar"

  // Senha simples da Área do Barbeiro. ATENÇÃO: fica visível no código,
  // serve só para evitar clique acidental de cliente, não é segurança real.
  pinAdmin: "1234",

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
  ]
};

/* =====================================================================
   FUNÇÕES COMPARTILHADAS (não precisa mexer daqui pra baixo)
   ===================================================================== */
(function () {
  const CHAVE = "barbearia_agendamentos";
  const CHAVE_AJUSTES = "barbearia_ajustes";

  // Ajustes salvos pelo painel (WhatsApp do gestor e mensagem) têm prioridade sobre os de cima
  try {
    const aj = JSON.parse(localStorage.getItem(CHAVE_AJUSTES)) || {};
    ["whatsapp", "mensagemConfirmacao", "qrImagem", "qrTexto", "pixChave"].forEach(k => {
      if (aj[k] !== undefined) window.BARBEARIA[k] = aj[k];
    });
  } catch (e) {}

  window.Ajustes = {
    salvar(mudancas) {
      let aj = {};
      try { aj = JSON.parse(localStorage.getItem(CHAVE_AJUSTES)) || {}; } catch (e) {}
      Object.assign(aj, mudancas);
      try { localStorage.setItem(CHAVE_AJUSTES, JSON.stringify(aj)); }
      catch (e) { alert("Não foi possível salvar neste navegador."); return false; }
      Object.assign(window.BARBEARIA, mudancas);
      return true;
    }
  };

  function carregar() {
    try { return JSON.parse(localStorage.getItem(CHAVE)) || []; }
    catch (e) { return []; }
  }
  function salvar(lista) {
    try { localStorage.setItem(CHAVE, JSON.stringify(lista)); return true; }
    catch (e) { alert("Não foi possível salvar neste navegador."); return false; }
  }

  window.Agenda = {
    todos: carregar,
    salvarTodos: salvar,
    adicionar(ag) { const l = carregar(); l.push(ag); return salvar(l); },
    atualizar(id, mudancas) {
      const l = carregar();
      const i = l.findIndex(a => a.id === id);
      if (i >= 0) { Object.assign(l[i], mudancas); salvar(l); }
    },
    doDia(data) { return carregar().filter(a => a.data === data); }
  };

  window.Util = {
    paraMin(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; },
    paraHora(min) { return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); },
    hoje() {
      const d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    },
    agoraMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); },
    diaSemana(data) { const [a, m, d] = data.split("-").map(Number); return new Date(a, m - 1, d).getDay(); },
    dataBR(data) { const [a, m, d] = data.split("-"); return d + "/" + m + "/" + a; },
    reais(v) { return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); },
    esc(t) {
      return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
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
        data: this.dataBR(ag.data),
        diaSemana: dias[this.diaSemana(ag.data)],
        hora: ag.hora,
        total: this.reais(ag.total),
        barbearia: window.BARBEARIA.nome
      };
      return window.BARBEARIA.mensagemConfirmacao.replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m));
    },
    novoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  };
})();
