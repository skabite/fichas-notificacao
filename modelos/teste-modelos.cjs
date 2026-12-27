#!/usr/bin/env node
/* Testes do app "Evoluções e Termos" que rodam só com o Node, sem instalar nada:
     node modelos/teste-modelos.cjs

   1. Trava de segurança: a página tem a CSP e não carrega nada de outro endereço.
   2. Fontes: todo arquivo citado em fontes/fontes.css existe.
   3. Do SIGSS para o app: um paciente INVENTADO passa pelo organizar() do userscript
      (o mesmo código que roda no SIGSS) e o resultado entra no lerSigss() do app.
      Confere que cada dado cai no campo certo e que os avisos aparecem quando devem.
      Se alguém mudar o nome de um campo de um lado só, este teste quebra.

   Nenhum dado de paciente real: todos os nomes, números e endereços abaixo são inventados. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');
const ler = p => fs.readFileSync(path.join(RAIZ, p), 'utf8');
let falhas = 0, total = 0;
function ok(cond, msg){ total++; if (cond) return; falhas++; console.log('FALHOU: ' + msg); }
function igual(a, b, msg){ ok(JSON.stringify(a) === JSON.stringify(b), `${msg}\n   esperado: ${JSON.stringify(b)}\n   veio:     ${JSON.stringify(a)}`); }
// recorta um trecho do arquivo entre dois marcadores; se um marcador sumir, o teste avisa
function trecho(txt, ini, fim, onde){
  const a = txt.indexOf(ini), b = txt.indexOf(fim, a + 1);
  if (a < 0 || b < 0) throw new Error(`não achei os marcadores "${ini}" … "${fim}" em ${onde}; se o arquivo mudou, ajuste o teste`);
  return txt.slice(a, b);
}

const html = ler('modelos/index.html');

/* ---------- 1. trava de segurança ---------- */
const csp = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/) || [])[1] || '';
ok(csp, 'a página não tem a CSP (meta Content-Security-Policy)');
const diretivas = Object.fromEntries(csp.split(';').map(s => s.trim()).filter(Boolean).map(s => { const [k, ...v] = s.split(/\s+/); return [k, v.join(' ')]; }));
igual(diretivas['default-src'], "'none'", 'CSP: default-src');
igual(diretivas['connect-src'], "'none'", 'CSP: connect-src (a página não pode mandar dado para fora)');
igual(diretivas['form-action'], "'none'", 'CSP: form-action');
igual(diretivas['base-uri'], "'none'", 'CSP: base-uri');
igual(diretivas['font-src'], "'self'", 'CSP: font-src');
for (const k of ['script-src', 'style-src', 'img-src', 'font-src'])
  ok(diretivas[k] && !/https?:|\*/.test(diretivas[k]), `CSP: ${k} libera endereço de fora (${diretivas[k]})`);
ok(html.indexOf('Content-Security-Policy') < html.indexOf('<link') && html.indexOf('Content-Security-Policy') < html.indexOf('<script'),
  'a CSP tem que vir antes de qualquer <link> ou <script>');
ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'a página ainda chama o Google Fonts');
// endereços de fora em src, href ou url(): só o link de instalação do script do SIGSS, que é um link para clicar
const fora = [...html.matchAll(/(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)|url\(\s*["']?(https?:\/\/[^)"']+)/g)].map(m => m[1] || m[2]);
igual(fora, [], 'a página carrega algo de outro endereço');
const linksJs = [...html.matchAll(/'(https?:\/\/[^']+)'/g)].map(m => m[1]);
igual(linksJs, ['https://skabite.github.io/fichas-notificacao/sigss/sigss-identificacao.user.js'],
  'endereços no código da página (só pode haver o link de instalação do script do SIGSS)');
ok(!/https?:\/\//.test(ler('modelos/modelos.js')), 'modelos.js cita um endereço de fora');

/* ---------- 2. fontes ---------- */
const css = ler('modelos/fontes/fontes.css');
const arquivos = [...css.matchAll(/url\(([^)]+)\)/g)].map(m => m[1].replace(/["']/g, ''));
ok(arquivos.length >= 10, `fontes.css cita poucos arquivos (${arquivos.length})`);
for (const a of arquivos){
  ok(!/^https?:/.test(a), `fontes.css busca fonte de fora: ${a}`);
  ok(fs.existsSync(path.join(RAIZ, 'modelos/fontes', a)), `fontes.css cita ${a}, que não existe`);
}
for (const f of ['Atkinson Hyperlegible', 'IBM Plex Mono', 'Source Serif 4'])
  ok(css.includes(`font-family: '${f}'`) && html.includes(`"${f}"`), `fonte ${f} sumiu do fontes.css ou da página`);
ok(html.includes('<link rel="stylesheet" href="fontes/fontes.css">'), 'a página não carrega fontes/fontes.css');
ok(fs.existsSync(path.join(RAIZ, 'modelos/fontes/OFL.txt')), 'falta a licença das fontes (fontes/OFL.txt)');

/* ---------- 3. do SIGSS para o app ---------- */
// lado do userscript: o organizar() e as funções de que ele precisa, rodando como no SIGSS
const us = ler('sigss/sigss-identificacao.user.js');
const ctxUs = {};
vm.runInNewContext(
  (us.match(/var VAZIOS = [^\n]+/) || [''])[0] + '\n' +
  trecho(us, 'function limpar(v)', '// 4. Painel', 'sigss-identificacao.user.js') +
  '\nthis.organizar = organizar;', ctxUs);
// lado do app: o bloco "dados do SIGSS" do index.html
const ctxApp = {};
vm.runInNewContext(
  trecho(html, '/* ---------- dados do SIGSS', '// paciente com outro nome', 'modelos/index.html') +
  '\nthis.lerSigss = lerSigss; this.pareceSigss = pareceSigss;', ctxApp);
const { organizar } = ctxUs, { lerSigss, pareceSigss } = ctxApp;
ok(typeof organizar === 'function' && typeof lerSigss === 'function', 'não consegui carregar organizar() ou lerSigss()');

// resposta do SIGSS INVENTADA, com os nomes de campo que o SIGSS usa (CPF de exemplo, válido e público)
const brutoSigss = (extra = {}) => Object.assign({
  enti_nome_paciente: 'Maria Inventada de Teste', data_nasc: '05/03/1980', idade: '46 anos', sexo: 'Feminino',
  isen_raca_cor: 'Parda', isen_num_cad_sus: '700 0000 0000 0005', isen_cpf: '529.982.247-25', isen_rg: '12.345.678-9',
  isen_cod: '1', enti_nome_mae: 'Ana Inventada', cida_nasc: 'Cachoeira do Sul - RS',
  endereco: 'Rua das Acácias, 100 - Apto 2 - 97000000', loca_nome: 'Camobi', cida_nome: 'Santa Maria', esta_uf: 'RS',
  enti_tel_1_pre: '55', enti_tel_1: '99999-0000', unid_ref: 'UBS de teste', area_micr: '01/02',
  dcbo_nome: 'Agricultor', usuario_sistema: 'teste'
}, extra);
const doSigss = extra => JSON.parse(JSON.stringify(organizar(brutoSigss(extra))));

const esperado = {
  nome: 'Maria Inventada de Teste', nasc: '05/03/1980', cpf: '529.982.247-25', rg: '123456789', cns: '700000000000005',
  telefone: '(55) 99999-0000', cep: '97000-000', endereco: 'Rua das Acácias, 100, Apto 2, Camobi, Santa Maria/RS',
  naturalidade: 'Cachoeira do Sul/RS', ocupacao: 'Agricultor', profissao: 'Agricultor'
};
// pelo "Copiar JSON" (texto colado) e pelo "Abrir termos" (objeto por postMessage)
const captura = doSigss();
const texto = JSON.stringify(captura, null, 2);
ok(pareceSigss(texto), 'o texto do "Copiar JSON" não é reconhecido como do SIGSS (Ctrl+V fora de campo)');
for (const [como, entrada] of [['colado', texto], ['por postMessage', captura], ['colado com BOM', '﻿' + texto]]){
  const r = lerSigss(entrada);
  igual(r.erro, undefined, `${como}: deu erro`);
  igual(r.v, esperado, `${como}: os dados não caíram nos campos certos`);
  igual(r.avisos, [], `${como}: avisos sem motivo`);
}

// todo dado que o lerSigss() preenche tem um campo de paciente nos modelos
const janela = {};
vm.runInNewContext(ler('modelos/modelos.js'), { window: janela });
const camposPac = new Set((janela.MODELOS || []).flatMap(m => (m.campos || []).filter(c => c.paciente).map(c => c.id)));
for (const k of Object.keys(esperado)) ok(camposPac.has(k), `lerSigss() preenche "${k}", mas nenhum modelo tem campo de paciente com esse id`);

// endereço fora do padrão: vai o texto como veio do SIGSS, sem palpite de separação
igual(lerSigss(doSigss({ endereco: 'Rua sem número perto da praça' })).v.endereco,
  'Rua sem número perto da praça, Camobi, Santa Maria/RS', 'endereço de confiança baixa');
// campos vazios do SIGSS ("Não informado") não viram texto
const vazio = lerSigss(doSigss({ isen_rg: 'Não informado', dcbo_nome: '-', enti_tel_1: '' }));
igual([vazio.v.rg, vazio.v.ocupacao, vazio.v.telefone], [undefined, undefined, undefined], 'campos "Não informado" do SIGSS');
// telefone fixo (10 dígitos)
igual(lerSigss(doSigss({ enti_tel_1: '3222-1111' })).v.telefone, '(55) 3222-1111', 'telefone fixo');
// data de nascimento no formato ISO
igual(lerSigss(doSigss({ data_nasc: '1980-03-05' })).v.nasc, '05/03/1980', 'data de nascimento ISO');

// avisos
igual(lerSigss(doSigss({ isen_cpf: '111.222.333-44' })).avisos, ['o CPF do cadastro é inválido'], 'CPF inválido');
igual(lerSigss(doSigss({ enti_nome_paciente: '' })).avisos, ['veio sem o nome'], 'sem nome');
const velha = doSigss(); velha._meta.extraido_em = new Date(Date.now() - 50 * 36e5).toISOString();
igual(lerSigss(velha).avisos, ['foi copiado há 2 dias'], 'captura de 2 dias atrás');
const semHora = doSigss(); delete semHora._meta.extraido_em;
igual(lerSigss(semHora).avisos, ['não diz quando foi copiado'], 'captura sem data');

// o que não veio do SIGSS é recusado
ok(/Não reconheci/.test(lerSigss('isto não é JSON').erro || ''), 'texto qualquer deveria dar erro');
ok(/não veio do painel do SIGSS/.test(lerSigss(JSON.stringify({ _meta: { origem: 'outro sistema' }, identificacao: { nome: 'X' } })).erro || ''),
  'JSON de outra origem deveria dar erro');
ok(/não veio do painel do SIGSS/.test(lerSigss({ _meta: { origem: 'SIGSS' } }).erro || ''), 'JSON sem identificação deveria dar erro');

console.log(falhas ? `\n${falhas} de ${total} verificações falharam.` : `OK: ${total} verificações.`);
process.exit(falhas ? 1 : 0);
