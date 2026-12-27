#!/usr/bin/env node
/* Teste do app "Evoluções e Termos" num Chromium de verdade (Playwright), sem internet:
     node modelos/teste-navegador.mjs
   Precisa do Playwright. Se não achar, rode antes: npx -y playwright install chromium

   Confere:
   - a página abre sem erro e sem nenhum bloqueio da trava de segurança (CSP);
   - nenhum pedido sai do próprio site (nem fonte, nem nada);
   - as três fontes carregam do próprio site;
   - um paciente INVENTADO colado com Ctrl+V (texto do "Copiar JSON" do SIGSS) preenche o app;
   - em cada procedimento com aba Imprimir, o número de páginas que o app conta para o
     frente e verso bate com o PDF que o Chromium gera.

   Opções:
     --raiz <pasta>      serve outra cópia do repositório (para comparar versões)
     --paginas <arq>     grava em <arq> as páginas de cada procedimento (JSON)
     --so-paginas        só conta as páginas, sem as outras verificações */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i < 0 ? null : (args[i + 1] || ''); };
const RAIZ = path.resolve(opt('--raiz') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const SO_PAGINAS = args.includes('--so-paginas');

// acha o Playwright e um Chromium já baixado (o da versão dele ou outro do cache)
async function acharPlaywright(){
  const candidatos = [];
  try { candidatos.push(await import('playwright')); } catch {}
  // cópias que o npx deixou no cache (é assim que costuma estar nos PCs do Luis)
  const npx = path.join(os.homedir(), '.npm', '_npx');
  for (const d of fs.existsSync(npx) ? fs.readdirSync(npx) : []){
    const p = path.join(npx, d, 'node_modules', 'playwright', 'package.json');
    if (fs.existsSync(p)) try { candidatos.push(createRequire(p)('playwright')); } catch {}
  }
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  const outros = (fs.existsSync(cache) ? fs.readdirSync(cache) : []).filter(d => /^chromium-\d+$/.test(d)).sort().reverse()
    .map(d => path.join(cache, d, 'chrome-linux64', 'chrome')).filter(f => fs.existsSync(f));
  for (const pw of candidatos){
    try { if (fs.existsSync(pw.chromium.executablePath())) return { pw, exe: undefined }; } catch {}
  }
  if (candidatos.length && outros.length) return { pw: candidatos[0], exe: outros[0] };
  console.error('Não achei o Playwright com o Chromium baixado. Rode: npx -y playwright install chromium   e depois este teste de novo.');
  process.exit(2);
}

// servidor mínimo, só leitura, só para este teste
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.json': 'application/json' };
const servidor = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(RAIZ, path.normalize(p));
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${servidor.address().port}`;

let falhas = 0, total = 0;
const ok = (cond, msg) => { total++; if (!cond){ falhas++; console.log('FALHOU: ' + msg); } };

// paciente inventado, no formato do "Copiar JSON" do script do SIGSS (CPF de exemplo, público)
const capturaInventada = () => ({
  _meta: { origem: 'SIGSS / prontuarioAmbulatorial2', extraido_em: new Date().toISOString(), versao_script: 'teste' },
  identificacao: { nome: 'Maria Inventada de Teste', data_nascimento: '05/03/1980', cns: '700000000000005', cpf: '52998224725', rg: '123456789' },
  naturalidade: { municipio: 'Cachoeira do Sul', uf: 'RS' },
  residencia: { logradouro: 'Rua das Acácias', numero: '100', complemento: 'Apto 2', cep: '97000000', bairro: 'Camobi',
    municipio: 'Santa Maria', uf: 'RS', endereco_bruto: 'Rua das Acácias, 100 - Apto 2 - 97000000', confianca: 'alta' },
  contato: { ddd: '55', telefone: '999990000', telefone_completo: '55999990000' },
  vinculo: { ocupacao_cbo: 'Agricultor' }
});

const { pw, exe } = await acharPlaywright();
const nav = await pw.chromium.launch(exe ? { executablePath: exe } : {});
const ctx = await nav.newContext({ viewport: { width: 1100, height: 900 } });
const page = await ctx.newPage();
const pedidos = [], erros = [];
page.on('request', r => pedidos.push(r.url()));
page.on('pageerror', e => erros.push('erro na página: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) erros.push('console: ' + m.text()); });
// arquivo que faltou no site (o ícone da aba o navegador pede sozinho, e o app não tem)
page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) erros.push(`faltou ${r.url()} (${r.status()})`); });
await page.addInitScript(() => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
});

await page.goto(BASE + '/modelos/', { waitUntil: 'load' });
const procs = await page.evaluate(() => (window.PROCEDIMENTOS || []).map(p => p.id));
ok(procs.length > 0, 'a lista de procedimentos não carregou');

if (!SO_PAGINAS){
  // Ctrl+V fora de um campo com o texto do SIGSS
  await page.evaluate(json => {
    const dt = new DataTransfer(); dt.setData('text/plain', json);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, JSON.stringify(capturaInventada(), null, 2));
  const barra = await page.locator('.pacbar').first().innerText();
  ok(barra.includes('Paciente: Maria Inventada de Teste'), `colar do SIGSS não preencheu o paciente (barra: "${barra}")`);
}

// passa por todos os procedimentos; nos que têm Imprimir, compara a conta do app com o PDF
const paginas = {};
for (const id of procs){
  await page.evaluate(i => { location.hash = 'p-' + i; }, id);
  await page.waitForFunction(i => document.querySelector('header.topo h1') && location.hash === '#p-' + i, id);
  const aba = page.locator('nav.abas > button.aba');
  if (!await aba.count()) continue;            // sem aba Imprimir
  await aba.click();
  await page.waitForSelector('.imp');
  await page.evaluate(() => document.fonts.ready);
  const conta = await page.evaluate(() => {
    window.dispatchEvent(new Event('beforeprint'));
    const vias = [...document.querySelectorAll('#impressao .via')];
    return { vias: vias.map(v => +v.dataset.paginas || 0), brancas: document.querySelectorAll('#impressao .branca').length };
  });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const noPdf = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  const doApp = conta.vias.reduce((a, b) => a + b, 0) + conta.brancas;
  paginas[id] = { vias: conta.vias, brancas: conta.brancas, pdf: noPdf };
  if (!SO_PAGINAS) ok(conta.vias.length > 0 && doApp === noPdf, `${id}: o app conta ${doApp} páginas (vias ${conta.vias.join('+')}, ${conta.brancas} em branco) e o PDF tem ${noPdf}`);
}
ok(Object.keys(paginas).length > 0, 'nenhum procedimento com aba Imprimir');

if (!SO_PAGINAS){
  // fontes: as três carregadas, todas do próprio site
  const fontes = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, ''));
  });
  for (const f of ['Atkinson Hyperlegible', 'IBM Plex Mono', 'Source Serif 4'])
    ok(fontes.includes(f), `a fonte ${f} não carregou (carregadas: ${[...new Set(fontes)].join(', ') || 'nenhuma'})`);
  ok(pedidos.some(u => u.endsWith('.woff2')), 'nenhum arquivo de fonte foi pedido ao próprio site');
  const deFora = pedidos.filter(u => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:'));
  ok(deFora.length === 0, 'pedidos para fora do site: ' + deFora.join(', '));
  const csp = await page.evaluate(() => window.__csp);
  ok(csp.length === 0, 'a trava de segurança bloqueou algo: ' + csp.join(', '));
  ok(erros.length === 0, erros.join('\n'));
  // a trava está ligada de verdade: tentar mandar algo para fora tem que ser bloqueado pelo navegador
  const tentativa = await page.evaluate(async () => {
    window.__csp = [];
    let fetchPassou = true;
    try { await fetch('https://exemplo.invalid/vazou'); } catch { fetchPassou = false; }
    const img = new Image(); img.src = 'https://exemplo.invalid/vazou.png';
    await new Promise(r => setTimeout(r, 300));
    return { fetchPassou, bloqueios: window.__csp };
  });
  ok(!tentativa.fetchPassou, 'um fetch para fora não foi bloqueado');
  ok(tentativa.bloqueios.some(b => b.startsWith('connect-src')), 'a CSP não barrou o fetch para fora (connect-src)');
  ok(tentativa.bloqueios.some(b => b.startsWith('img-src')), 'a CSP não barrou a imagem de fora (img-src)');
}

const arq = opt('--paginas');
if (arq) fs.writeFileSync(arq, JSON.stringify(paginas, null, 2));
await nav.close(); servidor.close();
console.log(Object.entries(paginas).map(([k, v]) => `  ${k}: ${v.pdf} páginas`).join('\n'));
console.log(falhas ? `\n${falhas} de ${total} verificações falharam.` : `OK: ${total} verificações.`);
process.exit(falhas ? 1 : 0);
