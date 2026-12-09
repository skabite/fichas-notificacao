// ==UserScript==
// @name         SIGSS — Extrator de dados de identificação
// @namespace    https://skabite.github.io/fichas-notificacao/
// @version      0.5.1
// @description  Lê os dados de identificação do prontuário já aberto na tela, abre o app Evoluções e Termos já preenchido ou exporta como JSON. Não faz nenhuma requisição própria.
// @downloadURL  https://skabite.github.io/fichas-notificacao/sigss/sigss-identificacao.user.js
// @updateURL    https://skabite.github.io/fichas-notificacao/sigss/sigss-identificacao.user.js
// @include      http://gestaosaude.santamaria.rs.gov.br:8080/sigss/*
// @include      http://gestaosaude.santamaria.rs.gov.br/sigss/*
// @include      https://gestaosaude.santamaria.rs.gov.br*/sigss/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

/*
 * O QUE ESTE SCRIPT FAZ
 *
 * A tela de prontuário do SIGSS carrega os dados do paciente por uma chamada
 * interna que a própria página dispara. Este script apenas escuta essa resposta
 * e a organiza num JSON.
 *
 * O QUE ELE NÃO FAZ, POR DECISÃO DE PROJETO
 *
 * - Não dispara nenhuma requisição ao servidor.
 * - Não guarda dado de paciente em disco, localStorage ou qualquer lugar.
 *   Tudo vive em memória e some ao fechar/recarregar a aba.
 * - Não consegue acessar paciente que não esteja aberto na tela, porque a chave
 *   do paciente é gerada pelo servidor e o script não sabe produzi-la.
 * - Não envia nada para fora da máquina. "Abrir termos" entrega a captura à aba
 *   do app Evoluções e Termos por postMessage, dentro do navegador: não passa
 *   pela área de transferência, não vai para a rede e não fica salva.
 */

(function () {
  'use strict';

  // Sem barras: a página chama por URL relativa ("prontuarioAmbulatorial2/busca...")
  // enquanto o HAR grava a forma absoluta. Um trecho sem barra casa com as duas.
  // Conferido: não aparece em nenhum dos outros 33 endereços da tela.
  var ENDPOINT_ALVO = 'buscaDadosPacienteHTML';
  var VAZIOS = ['', 'não informado', 'não informado.', 'nao informado', 'nao informado.', '-', '--'];

  var ultimoPaciente = null;
  var ganchoAtivo = false;

  // ----------------------------------------------------------------
  // 1. Ponte com o contexto da página
  //
  // O Firefox roda userscripts numa caixa isolada: o DOM é compartilhado,
  // mas os objetos JS não. Alterar XMLHttpRequest aqui não afeta a página.
  // Por isso o gancho é injetado como <script> na própria página, e o dado
  // volta por um nó escondido no DOM, que ambos os lados enxergam igual.
  // ----------------------------------------------------------------

  function codigoDaPagina() {
    var ALVO = '__ALVO__';

    function ponte() {
      var c = document.getElementById('sx-ponte');
      if (!c) {
        c = document.createElement('div');
        c.id = 'sx-ponte';
        c.style.display = 'none';
        (document.documentElement || document.body).appendChild(c);
      }
      return c;
    }

    function registrar(url) {
      try {
        var c = ponte();
        var n = Number(c.getAttribute('data-count') || '0') + 1;
        c.setAttribute('data-count', String(n));
        var lista = (c.getAttribute('data-urls') || '').split('\n').filter(Boolean);
        if (lista.length < 80) { lista.push(url); c.setAttribute('data-urls', lista.join('\n')); }
        document.dispatchEvent(new Event('sx-ping'));
      } catch (e) { /* ignora */ }
    }

    function entregar(texto) {
      try {
        ponte().setAttribute('data-payload', texto);
        document.dispatchEvent(new Event('sx-dados'));
      } catch (e) { /* ignora */ }
    }

    var abrirO = XMLHttpRequest.prototype.open;
    var enviarO = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (metodo, url) {
      try { this.__sxUrl = String(url || ''); } catch (e) { /* ignora */ }
      return abrirO.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
      var x = this;
      try {
        x.addEventListener('load', function () {
          var u = x.__sxUrl || '';
          registrar(u);
          if (u.indexOf(ALVO) === -1) return;
          entregar(x.responseText);
        });
      } catch (e) { /* ignora */ }
      return enviarO.apply(this, arguments);
    };

    if (window.fetch) {
      var fetchO = window.fetch;
      window.fetch = function (entrada) {
        var u = (typeof entrada === 'string') ? entrada : ((entrada && entrada.url) || '');
        return fetchO.apply(this, arguments).then(function (r) {
          try {
            registrar(u);
            if (u.indexOf(ALVO) > -1) { r.clone().text().then(entregar); }
          } catch (e) { /* ignora */ }
          return r;
        });
      };
    }

    try {
      ponte().setAttribute('data-ready', '1');
      document.dispatchEvent(new Event('sx-pronto'));
    } catch (e) { /* ignora */ }
  }

  function injetarNaPagina() {
    try {
      var corpo = '(' + codigoDaPagina.toString().replace('__ALVO__', ENDPOINT_ALVO) + ')();';
      var tag = document.createElement('script');
      tag.textContent = corpo;
      (document.head || document.documentElement).appendChild(tag);
      if (tag.parentNode) tag.parentNode.removeChild(tag);
      return true;
    } catch (e) {
      return false;
    }
  }

  function lerPonte(atributo) {
    var c = document.getElementById('sx-ponte');
    return c ? (c.getAttribute(atributo) || '') : '';
  }

  document.addEventListener('sx-pronto', function () {
    ganchoAtivo = true;
    atualizarOcioso();
  });

  document.addEventListener('sx-ping', function () {
    atualizarOcioso();
  });

  document.addEventListener('sx-dados', function () {
    try {
      var texto = lerPonte('data-payload');
      if (!texto) return;
      var bruto = JSON.parse(texto);
      if (!bruto || typeof bruto !== 'object') return;
      ultimoPaciente = organizar(bruto);
      desenharPainel(ultimoPaciente);
    } catch (e) {
      avisarFalha();
    }
  });

  injetarNaPagina();

  // ----------------------------------------------------------------
  // 2. Normalização e checagem
  // ----------------------------------------------------------------

  function limpar(v) {
    var s = String(v == null ? '' : v).trim();
    if (VAZIOS.indexOf(s.toLowerCase()) > -1) return '';
    return s;
  }

  function soDigitos(v) {
    return String(v == null ? '' : v).replace(/\D/g, '');
  }

  function separarEndereco(bruto) {
    var r = {
      logradouro: '', numero: '', complemento: '', cep: '',
      bruto: limpar(bruto), confianca: 'ausente'
    };
    if (!r.bruto) return r;

    var partes = r.bruto.split(/\s+-\s+/);
    var temCep = false;
    if (partes.length > 1 && /^\d{8}$/.test(partes[partes.length - 1])) {
      r.cep = partes.pop();
      temCep = true;
    }

    var primeira = partes.shift() || '';
    var virgula = primeira.lastIndexOf(',');
    var temNumero = false;
    if (virgula > -1) {
      r.logradouro = primeira.slice(0, virgula).trim();
      r.numero = primeira.slice(virgula + 1).trim();
      temNumero = true;
    } else {
      r.logradouro = primeira.trim();
    }

    r.complemento = partes.join(' - ').trim();
    r.confianca = (temCep && temNumero) ? 'alta' : 'baixa';
    return r;
  }

  function separarFiliacao(bruto) {
    var s = limpar(bruto);
    var r = { mae: '', pai: '', bruto: s, confianca: 'ausente' };
    if (!s) return r;
    var partes = s.split(/\s+\/\s+/);
    if (partes.length >= 2) {
      // O campo de origem chama-se "nome da mãe", então assumimos que o primeiro
      // nome é o da mãe. É uma inferência de ordem, não um dado rotulado.
      r.mae = partes[0].trim();
      r.pai = partes.slice(1).join(' / ').trim();
      r.confianca = 'media';
    } else {
      r.mae = s;
      r.confianca = 'alta';
    }
    return r;
  }

  function validarCNS(v) {
    var c = soDigitos(v);
    if (c.length !== 15) return false;
    var soma = 0, i;
    if (/^[12]/.test(c)) {
      var pis = c.slice(0, 11);
      for (i = 0; i < 11; i++) soma += Number(pis[i]) * (15 - i);
      var dv = 11 - (soma % 11);
      if (dv === 11) dv = 0;
      if (dv === 10) {
        soma += 2;
        dv = 11 - (soma % 11);
        return c === pis + '001' + dv;
      }
      return c === pis + '000' + dv;
    }
    if (/^[789]/.test(c)) {
      for (i = 0; i < 15; i++) soma += Number(c[i]) * (15 - i);
      return soma % 11 === 0;
    }
    return false;
  }

  function validarCPF(v) {
    var c = soDigitos(v);
    if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
    for (var t = 9; t < 11; t++) {
      var s = 0;
      for (var i = 0; i < t; i++) s += Number(c[i]) * ((t + 1) - i);
      var d = (s * 10) % 11;
      if (d === 10) d = 0;
      if (d !== Number(c[t])) return false;
    }
    return true;
  }

  // ----------------------------------------------------------------
  // 3. Mapeamento
  // ----------------------------------------------------------------

  function organizar(b) {
    var endereco = separarEndereco(b.endereco);
    var filiacao = separarFiliacao(b.enti_nome_mae);

    var cns = soDigitos(b.isen_num_cad_sus);
    var cpf = soDigitos(b.isen_cpf);

    var naturalidade = limpar(b.cida_nasc);
    var natMunicipio = naturalidade, natUf = '';
    var corte = naturalidade.lastIndexOf(' - ');
    if (corte > -1) {
      natMunicipio = naturalidade.slice(0, corte).trim();
      natUf = naturalidade.slice(corte + 3).trim();
    }

    var ddd = soDigitos(b.enti_tel_1_pre);
    var fone = soDigitos(b.enti_tel_1);

    var p = {
      _meta: {
        origem: 'SIGSS / prontuarioAmbulatorial2',
        extraido_em: new Date().toISOString(),
        extraido_por: limpar(b.usuario_sistema),
        versao_script: '0.5.1'
      },
      identificacao: {
        nome: limpar(b.enti_nome_paciente),
        data_nascimento: limpar(b.data_nasc),
        idade_texto: limpar(b.idade),
        sexo: limpar(b.sexo),
        raca_cor: limpar(b.isen_raca_cor),
        cns: cns,
        cpf: cpf,
        rg: soDigitos(b.isen_rg),
        codigo_paciente: limpar(b.isen_cod)
      },
      filiacao: filiacao,
      naturalidade: { municipio: natMunicipio, uf: natUf },
      residencia: {
        logradouro: endereco.logradouro,
        numero: endereco.numero,
        complemento: endereco.complemento,
        cep: endereco.cep,
        bairro: limpar(b.loca_nome),
        municipio: limpar(b.cida_nome),
        municipio_codigo_ibge: null,
        uf: limpar(b.esta_uf),
        endereco_bruto: endereco.bruto,
        confianca: endereco.confianca
      },
      contato: {
        ddd: ddd,
        telefone: fone,
        telefone_completo: (ddd && fone) ? (ddd + fone) : ''
      },
      vinculo: {
        unidade_referencia: limpar(b.unid_ref),
        area_microarea: limpar(b.area_micr),
        ocupacao_cbo: limpar(b.dcbo_nome)
      },
      avisos: [],
      campos_ausentes: []
    };

    // --- avisos ---
    if (!p.identificacao.cns) {
      p.avisos.push('CNS ausente no cadastro.');
    } else if (!validarCNS(p.identificacao.cns)) {
      p.avisos.push('CNS presente mas com dígito verificador inválido — conferir antes de usar.');
    }

    if (!p.identificacao.cpf) {
      p.avisos.push('CPF ausente no cadastro.');
    } else if (!validarCPF(p.identificacao.cpf)) {
      p.avisos.push('CPF presente mas com dígito verificador inválido — conferir antes de usar.');
    }

    if (endereco.confianca === 'baixa') {
      p.avisos.push('Endereço não seguiu o padrão esperado. Separação em logradouro/número/CEP é incerta — usar o campo endereco_bruto como referência.');
    }
    if (endereco.confianca === 'ausente') {
      p.avisos.push('Endereço ausente no cadastro.');
    }

    if (filiacao.confianca === 'media') {
      p.avisos.push('O campo de filiação trazia dois nomes. Assumiu-se mãe primeiro, pai depois — confirmar.');
    }

    // --- lacunas conhecidas para SINAN/LME ---
    p.campos_ausentes.push('municipio_codigo_ibge (o SIGSS devolve só o nome do município)');
    if (!p.vinculo.ocupacao_cbo) p.campos_ausentes.push('ocupação / CBO');
    p.campos_ausentes.push('escolaridade');
    p.campos_ausentes.push('nome social');
    p.campos_ausentes.push('gestante / idade gestacional');

    return p;
  }

  // ----------------------------------------------------------------
  // 4. Painel
  // ----------------------------------------------------------------

  function injetarEstilo() {
    if (document.getElementById('sx-estilo')) return;
    var css = ''
      + '#sx-painel{position:fixed;right:18px;bottom:18px;z-index:2147483647;width:310px;'
      + 'background:#1c1a18;color:#f4eee6;border-radius:10px;'
      + 'box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:Inter,Segoe UI,Arial,sans-serif;'
      + 'font-size:13px;line-height:1.45;overflow:hidden}'
      + '#sx-painel .sx-topo{display:flex;align-items:baseline;justify-content:space-between;'
      + 'padding:10px 14px 0 14px;color:#ada69d;font-size:11px}'
      + '#sx-painel .sx-fechar{background:none;border:0;color:#ada69d;font-size:16px;cursor:pointer;'
      + 'line-height:1;padding:2px 4px;border-radius:4px}'
      + '#sx-painel .sx-fechar:hover{color:#f4eee6}'
      + '#sx-painel .sx-nome{padding:2px 14px 0 14px;font-size:17px;font-weight:600;letter-spacing:-.01em}'
      + '#sx-painel .sx-sub{padding:4px 14px 10px 14px;color:#ada69d;font-size:12px}'
      + '#sx-painel .sx-avisos{margin:0 14px 10px 14px;padding:8px 10px;background:#3a2818;'
      + 'border-left:3px solid #f6c69a;border-radius:0 5px 5px 0;color:#f8dcc0;font-size:12px}'
      + '#sx-painel .sx-avisos p{margin:0 0 5px 0}'
      + '#sx-painel .sx-avisos p:last-child{margin:0}'
      + '#sx-painel .sx-lacunas{margin:0 14px 10px 14px;color:#ada69d;font-size:11.5px}'
      + '#sx-painel .sx-acoes{display:flex;gap:8px;padding:0 14px 14px 14px}'
      + '#sx-painel .sx-acoes.sx-topo-acoes{padding-bottom:8px}'
      + '#sx-painel button.sx-btn{flex:1;padding:8px 10px;border:0;border-radius:6px;cursor:pointer;'
      + 'font-size:12.5px;font-family:inherit;font-weight:500}'
      + '#sx-painel button.sx-primario{background:#f6c69a;color:#1c1a18}'
      + '#sx-painel button.sx-primario:hover{background:#f9d4b0}'
      + '#sx-painel button.sx-secundario{background:#3a3734;color:#f4eee6}'
      + '#sx-painel button.sx-secundario:hover{background:#4a4642}'
      + '#sx-painel button.sx-btn:focus-visible{outline:2px solid #f6c69a;outline-offset:2px}'
      + '#sx-ocioso{cursor:pointer;position:fixed;right:18px;bottom:18px;z-index:2147483646;'
      + 'background:#3a3734;color:#d9d2c8;border-radius:20px;padding:6px 13px;'
      + 'font-family:Inter,Segoe UI,Arial,sans-serif;font-size:11.5px;'
      + 'box-shadow:0 4px 14px rgba(0,0,0,.3);opacity:.85}';
    var tag = document.createElement('style');
    tag.id = 'sx-estilo';
    tag.textContent = css;
    (document.head || document.documentElement).appendChild(tag);
  }

  // Badge discreto que prova que o script carregou. Sem ele, "não instalou" e
  // "instalou mas não capturou" pareciam a mesma coisa na tela.
  function mostrarOcioso() {
    if (location.pathname.toLowerCase().indexOf('prontuario') === -1) return;
    if (document.getElementById('sx-painel')) return;
    injetarEstilo();
    var b = document.getElementById('sx-ocioso');
    if (!b) {
      b = document.createElement('div');
      b.id = 'sx-ocioso';
      b.title = 'Clique para ver o diagnóstico';
      b.onclick = mostrarDiagnostico;
      (document.body || document.documentElement).appendChild(b);
    }
    atualizarOcioso();
  }

  function atualizarOcioso() {
    var b = document.getElementById('sx-ocioso');
    if (!b) return;
    var vistas = Number(lerPonte('data-count') || '0');
    if (!ganchoAtivo && !lerPonte('data-ready')) {
      b.textContent = 'Extrator sem acesso à página';
    } else if (vistas === 0) {
      b.textContent = 'Extrator ativo — aguardando dados';
    } else {
      b.textContent = 'Extrator ativo — ' + vistas + ' chamadas vistas';
    }
  }

  function mostrarDiagnostico() {
    var pronto = ganchoAtivo || !!lerPonte('data-ready');
    var vistas = Number(lerPonte('data-count') || '0');
    var urls = lerPonte('data-urls').split('\n').filter(Boolean);
    var parecidas = urls.filter(function (u) {
      return u.toLowerCase().indexOf('buscadadospaciente') > -1;
    });
    var linhas = [
      'Gancho instalado na página: ' + (pronto ? 'sim' : 'NÃO'),
      'Chamadas de rede vistas: ' + vistas,
      'Endereço procurado: ' + ENDPOINT_ALVO,
      'Chamadas parecidas encontradas: ' + (parecidas.length ? parecidas.join('\n  ') : 'nenhuma'),
      '',
      'Últimas chamadas:',
      urls.slice(-25).join('\n') || '(nenhuma)'
    ];
    alert(linhas.join('\n'));
  }

  function removerOcioso() {
    var b = document.getElementById('sx-ocioso');
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }

  function desenharPainel(p) {
    injetarEstilo();
    removerOcioso();
    var antigo = document.getElementById('sx-painel');
    if (antigo) antigo.parentNode.removeChild(antigo);

    var el = document.createElement('div');
    el.id = 'sx-painel';

    var topo = document.createElement('div');
    topo.className = 'sx-topo';
    var rotulo = document.createElement('span');
    rotulo.textContent = 'Dados capturados da tela';
    var fechar = document.createElement('button');
    fechar.className = 'sx-fechar';
    fechar.textContent = '\u00d7';
    fechar.title = 'Fechar painel';
    fechar.onclick = function () { el.parentNode.removeChild(el); };
    topo.appendChild(rotulo);
    topo.appendChild(fechar);

    var nome = document.createElement('div');
    nome.className = 'sx-nome';
    nome.textContent = p.identificacao.nome || '(nome ausente)';

    var sub = document.createElement('div');
    sub.className = 'sx-sub';
    var pedacos = [];
    if (p.identificacao.data_nascimento) pedacos.push('Nasc. ' + p.identificacao.data_nascimento);
    if (p.identificacao.cns) pedacos.push('CNS ' + p.identificacao.cns);
    sub.textContent = pedacos.join('  ·  ') || 'sem data de nascimento e sem CNS';

    el.appendChild(topo);
    el.appendChild(nome);
    el.appendChild(sub);

    if (p.avisos.length) {
      var cx = document.createElement('div');
      cx.className = 'sx-avisos';
      p.avisos.forEach(function (a) {
        var linha = document.createElement('p');
        linha.textContent = a;
        cx.appendChild(linha);
      });
      el.appendChild(cx);
    }

    var lac = document.createElement('div');
    lac.className = 'sx-lacunas';
    lac.textContent = 'Não vem do SIGSS, preencher à mão: ' + p.campos_ausentes.join('; ') + '.';
    el.appendChild(lac);

    var acoesTermos = document.createElement('div');
    acoesTermos.className = 'sx-acoes sx-topo-acoes';
    var bTermos = document.createElement('button');
    bTermos.className = 'sx-btn sx-primario';
    bTermos.textContent = 'Abrir termos';
    bTermos.title = 'Abre o app Evoluções e Termos com os dados deste paciente';
    bTermos.onclick = function () { abrirTermos(p, bTermos); };
    acoesTermos.appendChild(bTermos);
    el.appendChild(acoesTermos);

    var acoes = document.createElement('div');
    acoes.className = 'sx-acoes';

    var bCopiar = document.createElement('button');
    bCopiar.className = 'sx-btn sx-secundario';
    bCopiar.textContent = 'Copiar JSON';
    bCopiar.onclick = function () {
      var ok = copiar(JSON.stringify(p, null, 2));
      bCopiar.textContent = ok ? 'Copiado' : 'Não copiou — use baixar';
      setTimeout(function () { bCopiar.textContent = 'Copiar JSON'; }, 2200);
    };

    var bBaixar = document.createElement('button');
    bBaixar.className = 'sx-btn sx-secundario';
    bBaixar.textContent = 'Baixar arquivo';
    bBaixar.onclick = function () { baixar(p); };

    acoes.appendChild(bCopiar);
    acoes.appendChild(bBaixar);
    el.appendChild(acoes);

    (document.body || document.documentElement).appendChild(el);
  }

  function avisarFalha() {
    injetarEstilo();
    if (document.getElementById('sx-painel')) return;
    var el = document.createElement('div');
    el.id = 'sx-painel';
    el.innerHTML = '<div class="sx-topo"><span>Extrator</span></div>'
      + '<div class="sx-nome">Não consegui ler</div>'
      + '<div class="sx-sub">A resposta do SIGSS chegou num formato que o script não reconhece. '
      + 'O sistema pode ter mudado. Preencha manualmente desta vez.</div>'
      + '<div style="height:12px"></div>';
    (document.body || document.documentElement).appendChild(el);
  }

  // ----------------------------------------------------------------
  // 5. Saída
  // ----------------------------------------------------------------

  // navigator.clipboard não existe aqui: o SIGSS roda em HTTP, e a API de
  // clipboard só funciona em contexto seguro. Daí o textarea + execCommand.
  function copiar(texto) {
    try {
      var ta = document.createElement('textarea');
      ta.value = texto;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, texto.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  // Abre (ou reaproveita) a aba do app e entrega a captura por postMessage.
  // A aba nova ainda está em branco quando abre, e a mensagem só é entregue
  // quando a página do app (e só ela: ORIGEM_TERMOS) estiver carregada. Por
  // isso o envio se repete até o app responder "recebido" com o mesmo pedido.
  var APP_TERMOS = 'https://skabite.github.io/fichas-notificacao/modelos/';
  var ORIGEM_TERMOS = 'https://skabite.github.io';

  function abrirTermos(p, botao) {
    // Com o nome da aba e sem endereço: se a aba do app já existe, ela é
    // reaproveitada como está (recarregar apagaria o que chegou). Se não
    // existe, abre em branco e só então vai para o app.
    var janela = window.open('', 'evolucoes-termos');
    if (!janela) {
      botao.textContent = 'O navegador bloqueou a aba';
      setTimeout(function () { botao.textContent = 'Abrir termos'; }, 3000);
      return;
    }
    var nova = false;
    try { nova = janela.location.href === 'about:blank'; } catch (err) { nova = false; }
    if (nova) janela.location.href = APP_TERMOS;
    try { janela.focus(); } catch (err) { /* sem foco, segue */ }
    var pedido = String(Date.now()) + Math.random().toString(36).slice(2);
    var entregue = false, tentativas = 0;
    botao.textContent = 'Abrindo…';
    function ouvir(e) {
      var d = e.data;
      if (e.origin !== ORIGEM_TERMOS || !d || d.app !== 'evolucoes-termos'
        || d.tipo !== 'recebido' || d.pedido !== pedido) return;
      entregue = true;
      window.removeEventListener('message', ouvir);
      botao.textContent = 'Enviado';
      setTimeout(function () { botao.textContent = 'Abrir termos'; }, 2200);
    }
    window.addEventListener('message', ouvir);
    (function enviar() {
      if (entregue) return;
      if (janela.closed || ++tentativas > 120) {
        window.removeEventListener('message', ouvir);
        botao.textContent = 'Não chegou. Use Copiar JSON';
        setTimeout(function () { botao.textContent = 'Abrir termos'; }, 4000);
        return;
      }
      // A aba com esse nome existia mas não respondeu em 2 s (o usuário foi
      // para outra página nela): leva ao app e continua tentando.
      if (!nova && tentativas === 8) {
        try { janela.location.href = APP_TERMOS; } catch (err) { /* segue tentando */ }
      }
      try {
        janela.postMessage({ app: 'evolucoes-termos', tipo: 'paciente', pedido: pedido, captura: p }, ORIGEM_TERMOS);
      } catch (err) { /* aba ainda em branco ou de outra origem: tenta de novo */ }
      setTimeout(enviar, 250);
    })();
  }

  function baixar(p) {
    try {
      var nome = (p.identificacao.nome || 'paciente')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40).toLowerCase();
      var blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'ident_' + nome + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    } catch (e) {
      alert('Não foi possível gerar o arquivo. Use o botão de copiar.');
    }
  }

  // ----------------------------------------------------------------
  // 6. Partida
  // ----------------------------------------------------------------

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mostrarOcioso);
  } else {
    mostrarOcioso();
  }
  // Rede de segurança: se o DOMContentLoaded já passou ou falhou, tenta de novo.
  setTimeout(mostrarOcioso, 2500);
})();
