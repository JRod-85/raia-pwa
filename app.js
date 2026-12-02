/* RAIA — interface. Toda a regra de negócio (IDs, Conferência, exportação) fica no servidor Python. */
'use strict';

const S = { cfg: null, estado: null, calc: null, aba: 'inicio', arquivo: null, sujo: false, fechados: new Set(), timer: null, seq: 0 };

// ------------------------------------------------------------------ utilidades
function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'spellcheck') { el.setAttribute('spellcheck', String(v)); continue; }
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && k !== 'list' && k !== 'style') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) el.append(f.nodeType ? f : document.createTextNode(f));
  return el;
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const slugCls = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '');

// Todas as "rotas" são resolvidas localmente (núcleo JS + IndexedDB): nada é enviado a servidores.
async function api(rota, corpo, metodo) {
  const [caminho, qs] = rota.split('?');
  const q = new URLSearchParams(qs || '');
  const m = (metodo || (corpo !== undefined ? 'POST' : 'GET')).toUpperCase();
  switch (caminho) {
    case '/api/config': { const r = await fetch('config.json'); if (!r.ok) throw new Error('config.json indisponível'); const c = await r.json(); RAIACore.init(c); return c; }
    case '/api/calcular': return RAIACore.calcular(corpo.estado);
    case '/api/remover': return RAIACore.removerLinha(corpo.estado, corpo.aba, +corpo.indice);
    case '/api/exportar': return RAIACore.exportar(corpo.estado);
    case '/api/importar': return RAIACore.estadoDeArquivo(corpo.conteudo);
    case '/api/salvar': return RAIADB.salvar(corpo.estado, corpo.arquivo);
    case '/api/casos': return RAIADB.listar();
    case '/api/caso': return m === 'DELETE' ? (await RAIADB.excluir(q.get('arquivo')), { ok: true }) : RAIADB.abrir(q.get('arquivo'));
  }
  throw new Error('rota inexistente: ' + caminho);
}
function toast(msg, erro) {
  const t = h('div', { class: 'toast' + (erro ? ' erro' : '') }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), erro ? 6000 : 3200);
}
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);

// classe/cor de um status
function chipSit(sit) {
  if (!sit) return h('span', { class: 'chip vazio' });
  const cls = sit === '✓' || sit === 'OK' ? 'ok' : ['Pendente', 'Incompleto', 'ID inexistente', 'Elemento inexistente'].includes(sit) ? 'pendente' : 'atencao';
  return h('span', { class: 'chip ' + cls }, sit);
}
function setChip(el, sit) {
  if (!el) return;
  const cls = !sit ? 'vazio' : sit === '✓' || sit === 'OK' ? 'ok' : ['Pendente', 'Incompleto', 'ID inexistente', 'Elemento inexistente'].includes(sit) ? 'pendente' : 'atencao';
  el.className = 'chip ' + cls + (el.dataset.extra ? ' ' + el.dataset.extra : '');
  el.textContent = sit || '';
}

// ------------------------------------------------------------------ estado / listas
const listasEf = () => (S.estado.listas && S.estado.listas.listas ? S.estado.listas : { listas: S.cfg.listas, cascatas: S.cfg.cascatas });

function marcarSujo() {
  S.sujo = true; atualizarSalvo();
  guardarRascunho();
  agendarCalculo();
}
function guardarRascunho() {
  try { localStorage.setItem('raia:rascunho', JSON.stringify({ estado: S.estado, arquivo: S.arquivo, sujo: S.sujo })); } catch (e) { /* cota */ }
}
function atualizarSalvo() {
  const el = $('#estado-salvo');
  const salvo = S.estado.meta.salvo_em;
  document.body.classList.toggle('sujo', !!S.sujo);
  el.className = 'salvo' + (S.sujo ? ' sujo' : '');
  el.textContent = S.sujo ? '● não salvo' : salvo ? 'salvo ' + new Date(salvo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'caso novo';
}
function agendarCalculo() { clearTimeout(S.timer); S.timer = setTimeout(calcular, 180); }
async function calcular() {
  const seq = ++S.seq;
  try {
    const c = await api('/api/calcular', { estado: S.estado });
    if (seq !== S.seq) return;
    S.calc = c; atualizarDerivados();
  } catch (e) { toast('Erro ao calcular: ' + e.message, true); }
}

// ------------------------------------------------------------------ opções de listas
function opcoes(spec, row) {
  const L = listasEf();
  const ctx = S.calc ? S.calc.ctx : { investigados: [], vitimas: [], envolvidos: [], elementos: [] };
  const ro = (arr) => arr.map((x) => ({ v: x.id, t: x.nome ? `${x.id} — ${x.nome}` : x.id }));
  const ls = spec.lista || '';
  if (ls === '@investigados') return ro(ctx.investigados);
  if (ls === '@vitimas') return ro(ctx.vitimas);
  if (ls === '@envolvidos') return [...ro(ctx.envolvidos), { v: 'Não identificado', t: 'Não identificado' }, { v: 'Público em geral', t: 'Público em geral' }];
  if (ls === '@elementos') return ctx.elementos.map((x) => ({ v: x, t: x }));
  let base = L.listas[ls] || [];
  if (spec.cascata) {
    const pai = spec.cascata.pai;
    const val = pai.startsWith('$') ? row && row[pai.slice(1)] : getPath(S.estado, pai);
    const c = L.cascatas[spec.cascata.nome];
    if (c && val && c[val] && c[val].length) base = c[val];
  }
  return base.map((x) => ({ v: x, t: x }));
}

async function recalcularERenderizar() { await calcular(); renderView(true); }

// ------------------------------------------------------------------ componentes de campo
// destino: {obj, chave, aba?, idx?, grupo?}
function campo(spec, obj, opts = {}) {
  const valor = obj[spec.k] ?? '';
  const id = 'f_' + Math.random().toString(36).slice(2, 9);
  let ent;
  const aoAlterar = (v, estrutural) => { obj[spec.k] = v; marcarSujo(); if (estrutural) recalcularERenderizar(); };

  if (spec.cascata && spec.cascata.livre_se && obj[spec.cascata.pai.slice(1)] === spec.cascata.livre_se) {
    ent = h('input', { id, type: 'text', value: valor, placeholder: 'Observações objetivas, se necessárias', oninput: (e) => aoAlterar(e.target.value) });
  } else if (spec.tipo === 'select') {
    const ops = opcoes(spec, obj);
    ent = h('select', { id, onchange: (e) => aoAlterar(e.target.value, !!spec.estrutural || !!spec.cascataPai) });
    ent.append(h('option', { value: '' }, '—'));
    ops.forEach((o) => ent.append(h('option', { value: o.v, selected: o.v === valor }, o.t)));
    if (valor && !ops.some((o) => o.v === valor)) ent.append(h('option', { value: valor, selected: true }, valor + ' (fora da lista)'));
  } else if (spec.tipo === 'combo') {
    const dl = 'dl_' + id;
    ent = h('input', { id, type: 'text', value: valor, list: dl, autocomplete: 'off', oninput: (e) => aoAlterar(e.target.value), placeholder: 'Escolher ou digitar' });
    ent = h('div', null, ent, h('datalist', { id: dl }, opcoes(spec, obj).map((o) => h('option', { value: o.v }, o.t))));
    ent.style.display = 'contents';
  } else if (spec.tipo === 'textarea') {
    ent = h('textarea', { id, rows: spec.linhas || 3, value: valor, spellcheck: !spec.literal, class: spec.literal ? 'literal' : '', oninput: (e) => aoAlterar(e.target.value) });
  } else if (spec.tipo === 'date') {
    ent = h('input', { id, type: 'date', min: '2000-01-01', max: '2999-12-31', value: valor, onchange: (e) => aoAlterar(e.target.value) });
  } else if (spec.tipo === 'time') {
    ent = h('input', { id, type: 'time', value: valor, onchange: (e) => aoAlterar(e.target.value) });
  } else {
    ent = h('input', { id, type: 'text', value: valor, autocomplete: 'off', class: spec.mono ? 'mono' : '', spellcheck: !(spec.mono || spec.literal), oninput: (e) => aoAlterar(e.target.value) });
  }
  const chip = opts.sit !== undefined ? h('span', { class: 'chip vazio', dataset: { fsit: opts.sit } }) : null;
  const extra = [];
  if (spec.elementos_multi) {
    const wrap = h('div', { class: 'sugestoes' });
    const desenhar = () => {
      wrap.replaceChildren();
      const ids = (S.calc ? S.calc.ctx.elementos : []);
      const atuais = (obj[spec.k] || '').split(/[;,]\s*/).map((x) => x.trim()).filter(Boolean);
      ids.forEach((e) => wrap.append(h('span', { class: 'chip' + (atuais.includes(e) ? ' sel' : ''), title: 'Inserir/remover ' + e, onclick: () => {
        const cur = (obj[spec.k] || '').split(/[;,]\s*/).map((x) => x.trim()).filter(Boolean);
        const n = cur.includes(e) ? cur.filter((x) => x !== e) : [...cur, e];
        obj[spec.k] = n.join('; '); $('#' + id).value = obj[spec.k]; marcarSujo(); desenhar();
      } }, e)));
    };
    desenhar(); extra.push(wrap);
    $('#' + id) || setTimeout(() => { const i = document.getElementById(id); i && i.addEventListener('input', desenhar); });
  }
  return h('div', { class: 'campo' + (spec.largo ? ' largo' : '') },
    h('label', { class: 'rot', for: id }, spec.label, spec.obrig ? h('span', { class: 'obrig', title: 'Obrigatório' }, '*') : null, chip),
    ent, ...extra, spec.ajuda ? h('div', { class: 'ajuda' }, spec.ajuda) : null);
}

// ------------------------------------------------------------------ navegação
const BADGE = { documento: 'documento', fatos: 'fatos', diligencias: 'diligencias', envolvidos: 'envolvidos', identificadores: 'identificadores', mensagens: 'mensagens', arquivos: 'arquivos', condutas: 'condutas', conclusao: 'conclusao' };
function montarMenu() {
  const m = $('#menu'); m.replaceChildren();
  const grupo = (t) => m.append(h('div', { class: 'sep' }, t));
  S.cfg.abas.forEach((a) => {
    if (a.id === 'documento') grupo('Preenchimento');
    if (a.id === 'conferencia') grupo('Verificação e Copilot');
    if (a.id === 'listas') grupo('Configuração');
    m.append(h('button', { class: 'item-menu', dataset: { aba: a.id }, onclick: () => ir(a.id) }, h('span', { class: 'nome' }, a.titulo), BADGE[a.id] || a.id === 'conferencia' ? h('span', { class: 'dot', dataset: { dot: a.id } }) : null));
  });
}
function ir(aba) {
  S.aba = aba; document.body.classList.remove('menu-aberto');
  history.replaceState(null, '', '#' + aba);
  renderView();
  window.scrollTo({ top: 0 });
}

function atualizarDerivados() {
  const c = S.calc; if (!c) return;
  // menu
  $$('.item-menu').forEach((b) => b.classList.toggle('ativo', b.dataset.aba === S.aba));
  $$('[data-dot]').forEach((d) => {
    const a = d.dataset.dot;
    const sit = a === 'conferencia' ? (c.conferencia.pendencias ? 'Pendente' : c.conferencia.atencoes ? 'Atenção' : '✓') : c.inicio.abas[a];
    d.className = 'dot ' + (sit === '✓' ? 'ok' : sit === 'Pendente' ? 'pendente' : sit === 'Atenção' ? 'atencao' : '');
    d.title = sit || '';
  });
  // pílula
  const p = $('#pilula'); p.className = 'pilula ' + ({ ok: 'ok', pendente: 'pendente', atencao: 'atencao' })[c.inicio.banner.nivel];
  const n = c.conferencia;
  p.textContent = c.inicio.banner.nivel === 'pendente' ? `● ${n.pendencias} pendência(s)` : c.inicio.banner.nivel === 'atencao' ? `● ${n.atencoes} ponto(s) de atenção` : '✓ Pronto para o Copilot';
  p.title = c.inicio.banner.texto; p.onclick = () => ir('conferencia');
  // chips de campos
  $$('[data-fsit]').forEach((el) => { const [g, k] = el.dataset.fsit.split('|'); const sit = c.situacao_campos[g] && c.situacao_campos[g][k]; setChip(el, sit); });
  // blocos, providências
  $$('[data-gsit]').forEach((el) => { const [g, i] = el.dataset.gsit.split('|'); setChip(el, c.situacao_campos[g][+i]); });
  // linhas de tabela
  $$('[data-rsit]').forEach((el) => { const [a, i] = el.dataset.rsit.split('|'); setChip(el, c.situacao_linhas[a][+i]); });
  $$('[data-rid]').forEach((el) => { const [a, i] = el.dataset.rid.split('|'); el.textContent = c.ids[a][+i] || '—'; });
  $$('[data-resumo]').forEach((el) => { const [a, i] = el.dataset.resumo.split('|'); el.textContent = resumoLinha(a, S.estado[a][+i], c.ids); });
  $$('[data-auto="tema"]').forEach((el) => { el.textContent = c.tema_texto || ''; });
  $$('[data-auto="fecho"]').forEach((el) => { el.textContent = c.fecho[el.dataset.k] || ''; });
  $$('[data-auto="bloco"]').forEach((el) => { const b = c.blocos[+el.dataset.i]; el.textContent = b.texto || ''; });
  // elementos multi (chips de sugestão)
  $$('.sugestoes').forEach((w) => { /* redesenhado sob demanda */ });
}

function resumoLinha(aba, l, ids) {
  const cut = (s, n = 90) => (s || '').replace(/\s+/g, ' ').slice(0, n);
  switch (aba) {
    case 'diligencias': return [fmtData(l.data), l.situacao, cut(l.diligencia)].filter(Boolean).join(' · ');
    case 'envolvidos': return [l.classificacao, l.nome].filter(Boolean).join(' · ');
    case 'identificadores': return [l.plataforma, l.tipo, l.valor].filter(Boolean).join(' · ');
    case 'mensagens': return [fmtData(l.data), l.hora, l.plataforma, cut(l.conteudo, 70)].filter(Boolean).join(' · ');
    case 'arquivos': return [l.elemento, l.nome, l.tipo].filter(Boolean).join(' · ');
    case 'condutas': return [l.inv1, cut(l.descricao, 80)].filter(Boolean).join(' · ');
  }
  return '';
}
const fmtData = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso || '');

// ------------------------------------------------------------------ páginas
function cabecalho(aba) {
  return h('div', { class: 'pagina-cab' }, h('h1', null, aba.titulo), aba.subtitulo ? h('div', { class: 'sub' }, aba.subtitulo) : null, aba.instrucao ? h('div', { class: 'instrucao' }, aba.instrucao) : null);
}

function renderView(manterScroll) {
  const y = window.scrollY;
  const aba = S.cfg.abas.find((a) => a.id === S.aba);
  const v = $('#view'); v.replaceChildren(cabecalho(aba));
  const fn = { inicio: pgInicio, documento: pgDocumento, fatos: pgFatos, tabela: pgTabela, conclusao: pgConclusao, conferencia: pgConferencia, prompts: pgPrompts, blocos: pgBlocos, listas: pgListas }[aba.tipo];
  v.append(fn(aba));
  v.append(navPagina(aba));
  if (aba.tipo === 'inicio') v.firstChild.remove();
  atualizarDerivados();
  if (manterScroll) window.scrollTo({ top: y });
}

function navPagina(aba) {
  const abas = S.cfg.abas; const i = abas.findIndex((a) => a.id === aba.id);
  const ant = abas[i - 1], prox = abas[i + 1];
  return h('div', { class: 'navpag' },
    ant ? h('button', { class: 'btn', onclick: () => ir(ant.id) }, '← ' + ant.titulo) : h('span'),
    prox ? h('button', { class: 'btn', onclick: () => ir(prox.id) }, prox.titulo + ' →') : h('span'));
}

// ---- Início
function pgInicio() {
  const c = S.calc;
  const cab = h('div', { class: 'pagina-cab' }, h('h1', null, 'RAIA'), h('div', { class: 'sub' }, 'Redação Assistida por Inteligência Artificial — modelo de coleta de dados para a Informação de Polícia Judiciária (Copilot como redator)'));
  const frag = document.createDocumentFragment();
  frag.append(cab);
  frag.append(h('div', { class: 'faixa ' + c.inicio.banner.nivel }, c.inicio.banner.texto, h('span', { style: 'flex:1' }), h('button', { class: 'btn mini', onclick: () => ir('conferencia') }, 'Abrir Conferência')));
  frag.append(h('div', { class: 'stats' }, Object.entries(c.inicio.contagens).map(([k, n]) => h('div', { class: 'stat' }, h('b', null, String(n)), h('span', null, k)))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, 'Fluxo de trabalho'), h('ol', { class: 'passos' }, S.cfg.fluxo.map((t, i) => h('li', null, h('span', { class: 'n' }, String(i + 1)), h('span', null, t))))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, 'Mapa das abas'), h('div', { class: 'mapa' }, S.cfg.mapa.map(([id, tit, desc, sec]) => {
    const sit = c.inicio.abas[id];
    return h('a', { onclick: () => ir(id) }, h('div', { class: 't' }, tit, sit && sit !== '—' ? chipSit(sit) : null), h('div', { class: 'd' }, desc), h('div', { class: 's' }, 'Seção da IPJ: ' + sec));
  }))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, 'Regras de ouro'), h('ul', { class: 'regras' }, S.cfg.regras.map((r) => h('li', null, r))), h('div', { class: 'nota' }, S.cfg.nota)));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, 'Legenda'), h('div', { class: 'barra' }, chipSit('✓'), h('span', { class: 'ajuda' }, 'OK / concluído'), chipSit('Atenção'), h('span', { class: 'ajuda' }, 'não impede, mas deve ser avaliado'), chipSit('Pendente'), h('span', { class: 'ajuda' }, 'impede a redação'), h('span', { class: 'chip id' }, 'INV_01'), h('span', { class: 'ajuda' }, 'ID automático (não editável)'))));
  return frag;
}

// ---- 1 Documento
function pgDocumento() {
  const d = S.estado.documento;
  const frag = document.createDocumentFragment();
  const specs = S.cfg.documento.map((s) => (s.k === 'tematica' ? { ...s, cascataPai: true } : s));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'A'), 'Cabeçalho e dados do documento (seção 1)'),
    h('div', { class: 'grade' }, specs.map((s) => campo(s, d, { sit: 'documento|' + s.k })))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'B'), 'Apresentação (seção 2) — texto-padrão, gerado a partir dos dados'),
    h('div', { class: 'campo' }, h('div', { class: 'rot' }, 'Temática por extenso (usada no texto)'), h('div', { class: 'auto', dataset: { auto: 'tema' } }, S.calc.tema_texto))));
  const previstos = new Set(S.calc.blocos_previstos);
  const cat = S.cfg.blocos;
  const linhas = d.blocos.map((b, i) => {
    const noCat = cat.find((x) => x.titulo === b.titulo);
    const ehProprio = b.titulo && !noCat;
    const sel = h('select', { onchange: (e) => {
      if (e.target.value === '__proprio') { b.titulo = b.titulo && !noCat ? b.titulo : 'Bloco próprio'; b.texto = b.texto || ''; }
      else { b.titulo = e.target.value; b.texto = ''; }
      marcarSujo(); recalcularERenderizar();
    } });
    sel.append(h('option', { value: '' }, '— sem bloco —'));
    if (previstos.size) sel.append(h('optgroup', { label: 'Previstos para a temática' }, cat.filter((x) => previstos.has(x.titulo)).map((x) => h('option', { value: x.titulo, selected: x.titulo === b.titulo }, x.titulo))));
    sel.append(h('optgroup', { label: previstos.size ? 'Demais blocos do catálogo' : 'Catálogo de blocos' }, cat.filter((x) => !previstos.has(x.titulo)).map((x) => h('option', { value: x.titulo, selected: x.titulo === b.titulo }, x.titulo))));
    sel.append(h('option', { value: '__proprio', selected: ehProprio }, 'Bloco próprio (digitar título e texto)…'));
    return h('div', { class: 'registro' }, h('div', { class: 'cab', style: 'cursor:default' }, h('span', { class: 'chip id' }, 'Bloco ' + (i + 1)), h('span', { class: 'resumo' }, ''), h('span', { class: 'chip vazio', dataset: { gsit: 'blocos|' + i } })),
      h('div', { class: 'corpo' }, h('div', { class: 'grade' },
        h('div', { class: 'campo largo' }, h('label', { class: 'rot' }, 'Bloco jurídico (selecionar)'), sel,
          i === 0 ? h('div', { class: 'ajuda' }, 'Lista em cascata: mostra primeiro os blocos previstos para a temática escolhida. Outros blocos do catálogo (aba Blocos Jurídicos) também podem ser escolhidos.') : null),
        ehProprio ? h('div', { class: 'campo' }, h('label', { class: 'rot' }, 'Título do bloco próprio'), h('input', { type: 'text', value: b.titulo, oninput: (e) => { b.titulo = e.target.value; marcarSujo(); } })) : null,
        ehProprio ? h('div', { class: 'campo largo' }, h('label', { class: 'rot' }, 'Texto institucional'), h('textarea', { rows: 5, value: b.texto, oninput: (e) => { b.texto = e.target.value; marcarSujo(); } })) :
          h('div', { class: 'campo largo' }, h('div', { class: 'rot' }, 'Texto institucional (preenchido automaticamente — reproduzido sem alteração)'), h('div', { class: 'bloco-txt', dataset: { auto: 'bloco', i: String(i) } }, S.calc.blocos[i].texto)))));
  });
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'C'), 'Contextualização (seção 3) — blocos jurídicos institucionais'), ...linhas));
  return frag;
}

// ---- 2 Fatos
function pgFatos() {
  const f = S.estado.fatos; const F = S.cfg.fatos;
  const A = F.A.map((s) => (s.k === 'plataforma' ? { ...s, cascataPai: true } : s));
  const frag = document.createDocumentFragment();
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'A'), 'Origem e circunstâncias'), h('div', { class: 'grade' }, A.map((s) => campo(s, f, { sit: 'fatos|' + s.k })))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'B'), 'Descrição dos fatos'), h('div', { class: 'grade' }, F.B.map((s) => campo({ ...s, largo: true }, f, { sit: 'fatos|' + s.k })))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'C'), 'Delimitação e metodologia (seção 7)'), h('div', { class: 'grade' }, F.C.map((s) => campo({ ...s, largo: true }, f)))));
  return frag;
}

// ---- tabelas
function pgTabela(aba) {
  const id = aba.id; const spec = S.cfg.tabelas[id]; const linhas = S.estado[id]; const max = S.cfg.limites[id];
  const frag = document.createDocumentFragment();
  const lista = h('div');
  const chaveFech = (i) => id + '|' + i;
  const campos = spec.campos.map((s) => {
    const pai = (id === 'envolvidos' && s.k === 'classificacao') || (id === 'identificadores' && s.k === 'plataforma') || (id === 'mensagens' && s.k === 'plataforma');
    return pai ? { ...s, cascataPai: true } : s;
  });
  linhas.forEach((l, i) => {
    const fechado = S.fechados.has(chaveFech(i));
    const reg = h('div', { class: 'registro' + (fechado ? ' fechado' : '') },
      h('div', { class: 'cab', onclick: () => { const k = chaveFech(i); S.fechados.has(k) ? S.fechados.delete(k) : S.fechados.add(k); reg.classList.toggle('fechado'); } },
        h('span', { class: 'seta' }, '▾'), h('span', { class: 'chip id', dataset: { rid: id + '|' + i } }, '—'),
        h('span', { class: 'resumo', dataset: { resumo: id + '|' + i } }), h('span', { class: 'chip vazio', dataset: { rsit: id + '|' + i } }),
        h('button', { class: 'btn mini perigo', title: 'Excluir este registro', onclick: async (e) => { e.stopPropagation(); await excluirLinha(id, i); } }, 'Excluir')),
      h('div', { class: 'corpo' }, h('div', { class: 'grade' }, campos.map((s) => campo(s, l)))));
    lista.append(reg);
  });
  if (!linhas.length) lista.append(h('div', { class: 'vazio-msg' }, `Nenhum registro. Use “Adicionar ${spec.rotulo.toLowerCase()}” para começar.`));
  const barra = h('div', { class: 'barra' },
    h('button', { class: 'btn primario', disabled: linhas.length >= max, onclick: () => { S.estado[id].push(Object.fromEntries(spec.campos.map((c) => [c.k, '']))); marcarSujo(); renderView(); setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 30); } }, `+ Adicionar ${spec.rotulo.toLowerCase()}`),
    h('span', { class: 'ajuda' }, `${linhas.length} de ${max} linhas`), h('span', { class: 'espaco' }),
    linhas.length > 1 ? h('button', { class: 'btn sutil mini', onclick: () => { linhas.forEach((_, i) => S.fechados.add(chaveFech(i))); renderView(true); } }, 'Recolher todos') : null,
    linhas.length > 1 ? h('button', { class: 'btn sutil mini', onclick: () => { linhas.forEach((_, i) => S.fechados.delete(chaveFech(i))); renderView(true); } }, 'Expandir todos') : null);
  frag.append(barra, lista);
  if (linhas.length > 3) frag.append(h('div', { class: 'barra' }, h('button', { class: 'btn primario', disabled: linhas.length >= max, onclick: () => { S.estado[id].push(Object.fromEntries(spec.campos.map((c) => [c.k, '']))); marcarSujo(); renderView(); } }, `+ Adicionar ${spec.rotulo.toLowerCase()}`)));
  return frag;
}
async function excluirLinha(aba, i) {
  const l = S.estado[aba][i];
  const vazio = Object.values(l).every((v) => !String(v).trim());
  if (!vazio && !confirm('Excluir este registro? Os IDs seguintes serão renumerados e as referências nas demais abas, atualizadas.')) return;
  try {
    S.estado = await api('/api/remover', { estado: S.estado, aba, indice: i });
    S.fechados.clear(); marcarSujo(); await calcular(); renderView(true);
  } catch (e) { toast(e.message, true); }
}

// ---- 9 Conclusão
function pgConclusao() {
  const c = S.estado.conclusao; const cf = S.cfg.conclusao;
  const frag = document.createDocumentFragment();
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'A'), 'Parâmetros das considerações finais'),
    h('div', { class: 'grade' }, cf.params.map((s) => campo(s.tipo === 'textarea' ? { ...s, largo: true } : s, c)))));
  const prov = c.providencias.map((p, i) => h('div', { class: 'registro' }, h('div', { class: 'cab', style: 'cursor:default' }, h('span', { class: 'chip id' }, 'Providência ' + (i + 1)), h('span', { class: 'resumo' }), h('span', { class: 'chip vazio', dataset: { gsit: 'providencias|' + i } })),
    h('div', { class: 'corpo' }, h('div', { class: 'grade' }, cf.providencia.map((s) => campo({ ...s, largo: s.tipo === 'textarea', ajuda: i === 0 ? s.ajuda : '' }, p))))));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'B'), 'Providências recomendadas (lista da seção 8)'), ...prov,
    h('div', { class: 'grade', style: 'margin-top:8px' }, cf.fim.map((s) => campo({ ...s, largo: true }, c)))));
  const fe = (rot, k) => h('div', { class: 'campo' }, h('div', { class: 'rot' }, rot), h('div', { class: 'auto', dataset: { auto: 'fecho', k } }, S.calc.fecho[k]));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, h('span', { class: 'num' }, 'C'), 'Encerramento (seção 9) e fecho'),
    h('div', { class: 'grade' }, cf.enc.map((s) => campo({ ...s, largo: true }, c)), fe('Local e data', 'local_data'), fe('Signatário', 'signatario'), fe('Cargo e matrícula', 'cargo_matricula')),
    h('div', { class: 'nota' }, 'Local, data, signatário, cargo e matrícula são preenchidos automaticamente a partir da aba 1 Documento.')));
  return frag;
}

// ---- Conferência
function pgConferencia() {
  const c = S.calc.conferencia;
  const frag = document.createDocumentFragment();
  frag.append(h('div', { class: 'stats' },
    h('div', { class: 'stat' }, h('b', null, String(c.pendencias)), h('span', null, 'Pendências impeditivas')),
    h('div', { class: 'stat' }, h('b', null, String(c.atencoes)), h('span', null, 'Pontos de atenção'))));
  const idPorTitulo = Object.fromEntries(S.cfg.abas.map((a) => [a.titulo, a.id]));
  frag.append(h('div', { class: 'cartao', style: 'overflow:auto' }, h('table', { class: 'tab resp' },
    h('thead', null, h('tr', null, ['#', 'Aba', 'Verificação', 'Qtde', 'Resultado', ''].map((t) => h('th', null, t)))),
    h('tbody', null, c.linhas.map((x) => h('tr', { class: 'r-' + slugCls(x.resultado) }, h('td', { class: 'c-n', dataset: { rot: '#' } }, String(x.n)), h('td', { class: 'c-aba', dataset: { rot: 'Aba' } }, x.aba), h('td', { class: 'c-ver', dataset: { rot: 'Verificação' } }, x.verificacao), h('td', { class: 'c-q', dataset: { rot: 'Qtde' } }, String(x.qtde)), h('td', { class: 'c-res', dataset: { rot: 'Resultado' } }, chipSit(x.resultado)),
      h('td', { class: 'c-ir' }, h('button', { class: 'link', onclick: () => ir(idPorTitulo[x.aba]) }, 'Abrir →'))))))));
  return frag;
}

// ---- Prompts
function finalPrompt(p) {
  let t = S.estado.prompts[p.id] != null && S.estado.prompts[p.id] !== '' ? S.estado.prompts[p.id] : p.texto_base;
  if (p.id === 'prompt3') {
    const { secao, ajuste } = S.estado.prompt3;
    if (secao.trim()) t = t.replace('[NÚMERO E TÍTULO DA SEÇÃO]', secao.trim());
    if (ajuste.trim()) t = t.replace('[DESCREVER O AJUSTE DE FORMA OBJETIVA, SEM ACRESCENTAR FATOS]', ajuste.trim());
  }
  return t;
}
const tamanho = (t) => t.split('\n').reduce((a, l) => a + l.length, 0) + t.split('\n').length;
function pgPrompts() {
  const frag = document.createDocumentFragment();
  S.calc.prompts.forEach((p) => {
    const inicial = finalPrompt(p);
    const area = h('textarea', { class: 'prompt-area', value: inicial, spellcheck: false, rows: Math.min(26, Math.max(6, inicial.split('\n').length + 1)) });
    const med = h('div', { class: 'medidor' }, h('i'));
    const num = h('span', { class: 'ajuda' });
    const atualizar = () => {
      const n = tamanho(area.value); num.textContent = `${n.toLocaleString('pt-BR')} caracteres (limite sugerido: 8.000)`;
      med.firstChild.style.width = Math.min(100, (n / 8000) * 100) + '%'; med.className = 'medidor' + (n > 8000 ? ' estouro' : n > 7000 ? ' alto' : '');
    };
    let extra = null, inSec = null, inAj = null;
    if (p.id === 'prompt3') {
      const refresh = () => { area.value = finalPrompt(p); atualizar(); };
      inSec = h('input', { type: 'text', placeholder: 'Ex.: 7. ANÁLISE TÉCNICA DA MATERIALIDADE', value: S.estado.prompt3.secao, oninput: (e) => { S.estado.prompt3.secao = e.target.value; marcarSujo(); refresh(); } });
      inAj = h('input', { type: 'text', placeholder: 'Descrever de forma objetiva, sem acrescentar fatos', value: S.estado.prompt3.ajuste, oninput: (e) => { S.estado.prompt3.ajuste = e.target.value; marcarSujo(); refresh(); } });
      extra = h('div', { class: 'grade', style: 'margin-bottom:12px' },
        h('div', { class: 'campo' }, h('label', { class: 'rot' }, 'Número e título da seção'), inSec),
        h('div', { class: 'campo' }, h('label', { class: 'rot' }, 'Ajuste solicitado'), inAj));
    }
    area.addEventListener('input', () => {
      if (p.id === 'prompt3') {   // edição direta: o texto passa a ser a nova base e os campos de substituição são zerados
        S.estado.prompts.prompt3 = area.value === p.texto_base ? '' : area.value;
        S.estado.prompt3 = { secao: '', ajuste: '' }; inSec.value = ''; inAj.value = '';
      } else S.estado.prompts[p.id] = area.value === p.texto_base ? '' : area.value;
      marcarSujo(); atualizar();
    });
    frag.append(h('div', { class: 'cartao' }, h('h2', null, p.titulo),
      h('div', { class: 'ajuda', style: 'margin-bottom:12px;font-size:13.5px' }, p.intro), extra, area,
      h('div', { class: 'barra', style: 'margin:12px 0 0' }, med, num,
        h('button', { class: 'btn sutil mini', onclick: () => { S.estado.prompts[p.id] = ''; if (p.id === 'prompt3') { S.estado.prompt3 = { secao: '', ajuste: '' }; inSec.value = ''; inAj.value = ''; } marcarSujo(); area.value = p.texto_base; atualizar(); } }, 'Restaurar texto original'),
        h('button', { class: 'btn primario mini', onclick: () => copiar(area.value) }, 'Copiar prompt'))));
    setTimeout(atualizar);
  });
  frag.append(h('div', { class: 'nota' }, S.cfg.obs_prompts));
  return frag;
}
async function copiar(t) {
  try { await navigator.clipboard.writeText(t); toast('Prompt copiado para a área de transferência'); }
  catch (e) { const ta = h('textarea', { value: t }); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Prompt copiado'); }
}

// ---- Blocos jurídicos
function pgBlocos() {
  const frag = document.createDocumentFragment();
  frag.append(h('div', { class: 'nota', style: 'margin:0 0 14px' }, S.cfg.nota_blocos));
  S.cfg.blocos.forEach((b) => frag.append(h('div', { class: 'cartao' }, h('h2', null, b.titulo, h('span', { style: 'flex:1' }), h('button', { class: 'btn mini', onclick: () => copiar(b.texto) }, 'Copiar texto')),
    h('div', { class: 'bloco-txt', style: 'max-height:none' }, b.texto), h('div', { class: 'barra', style: 'margin:12px 0 0' }, h('span', { class: 'ajuda' }, 'Uso usual nas temáticas:'), (b.uso.length ? b.uso : ['—']).map((u) => h('span', { class: 'chip neutro' }, u))))));
  return frag;
}

// ---- Listas
const ROT_LISTAS = {
  classificacao: 'Classificação', tematica: 'Temática', tema_texto: 'Temática por extenso (mesma ordem da Temática)', sigilo: 'Sigilo', origem: 'Origem da comunicação',
  plataforma: 'Plataforma', ambiente: 'Ambiente (lista geral)', natureza: 'Natureza (lista geral)', sit_dil: 'Situação da diligência', tipo_idf: 'Tipo de identificador (lista geral)',
  nivel: 'Nível de atribuição', confianca: 'Grau de confiança', sim_nao: 'Sim / Não', tipo_evt: 'Tipo de evento (lista geral)', tipo_arq: 'Tipo de arquivo', sit_vit: 'Situação da vítima (lista geral)',
  providencia: 'Providências (lista geral)',
};
const ROT_CASC = { natureza: 'Temática → Natureza da ocorrência', providencia: 'Temática → Providências recomendadas', bloco: 'Temática → Blocos jurídicos (preset)', ambiente: 'Plataforma → Ambiente', tipo_evt: 'Plataforma → Tipo de evento', tipo_idf: 'Plataforma → Tipo de identificador', situacao: 'Classificação → Situação' };
function materializarListas() {
  if (!(S.estado.listas && S.estado.listas.listas)) S.estado.listas = JSON.parse(JSON.stringify({ listas: S.cfg.listas, cascatas: S.cfg.cascatas }));
}
function pgListas() {
  const L = listasEf();
  const frag = document.createDocumentFragment();
  const personalizada = !!(S.estado.listas && S.estado.listas.listas);
  frag.append(h('div', { class: 'barra' }, personalizada ? chipSit('Atenção') : h('span', { class: 'chip ok' }, 'Listas padrão'), h('span', { class: 'ajuda' }, personalizada ? 'Este caso usa listas personalizadas.' : 'Edite qualquer lista; um item por linha.'), h('span', { class: 'espaco' }),
    personalizada ? h('button', { class: 'btn mini perigo', onclick: () => { if (confirm('Restaurar todas as listas para o padrão?')) { S.estado.listas = null; marcarSujo(); renderView(true); } } }, 'Restaurar listas padrão') : null));
  const ta = (valor, aoMudar) => h('textarea', { rows: Math.min(14, Math.max(3, valor.length + 1)), value: valor.join('\n'), spellcheck: false, oninput: (e) => aoMudar(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean)) });
  const simples = Object.keys(ROT_LISTAS).map((k) => h('div', { class: 'campo' }, h('label', { class: 'rot' }, ROT_LISTAS[k]), ta(L.listas[k], (arr) => { materializarListas(); S.estado.listas.listas[k] = arr; marcarSujo(); })));
  frag.append(h('div', { class: 'cartao' }, h('h2', null, 'Listas simples'), h('div', { class: 'grade' }, simples),
    h('div', { class: 'nota' }, 'IDs de investigados, vítimas, envolvidos e elementos são gerados automaticamente a partir das abas 4 e 6.')));
  const cascs = Object.keys(ROT_CASC).map((nome) => {
    const c = L.cascatas[nome];
    return h('div', { class: 'cartao' }, h('h2', null, 'Cascata · ' + ROT_CASC[nome]),
      h('div', { class: 'grade' }, Object.keys(c).map((pai) => h('div', { class: 'campo' }, h('label', { class: 'rot' }, pai), ta(c[pai], (arr) => { materializarListas(); S.estado.listas.cascatas[nome][pai] = arr; marcarSujo(); })))));
  });
  frag.append(...cascs);
  return frag;
}

// ------------------------------------------------------------------ arquivos: salvar / abrir / exportar
async function salvar(como) {
  if (como) {
    const nome = await pedirNome(S.estado.meta.nome);
    if (nome === null) return;
    S.estado.meta.nome = nome; $('#nome-caso').value = nome; S.arquivo = null;
  }
  if (!S.estado.meta.nome.trim()) {
    const nome = await pedirNome('');
    if (nome === null) return;
    S.estado.meta.nome = nome; $('#nome-caso').value = nome;
  }
  try {
    const r = await api('/api/salvar', { estado: S.estado, arquivo: S.arquivo });
    S.arquivo = r.arquivo; S.estado.meta = r.estado.meta; S.sujo = false;
    guardarRascunho();
    atualizarSalvo(); toast('Salvo neste dispositivo (sem envio à nuvem)');
  } catch (e) { toast('Falha ao salvar: ' + e.message, true); }
}
function modal(conteudo) { const m = $('#modal'); m.replaceChildren(h('div', { class: 'dialogo' }, conteudo)); m.hidden = false; m.onclick = (e) => { if (e.target === m) fechar(); }; }
function fechar() { $('#modal').hidden = true; }
function pedirNome(inicial) {
  return new Promise((res) => {
    const inp = h('input', { type: 'text', value: inicial || '', placeholder: 'Ex.: IPJ 27-2026 — Operação X', style: 'width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--borda2);background:var(--campo)' });
    const ok = () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } fechar(); res(v); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
    modal([h('h2', null, 'Nome do caso'), h('div', { class: 'ajuda', style: 'margin-bottom:10px' }, 'O caso é salvo somente neste dispositivo. Use um nome por caso.'), inp,
      h('div', { class: 'rodape' }, h('button', { class: 'btn', onclick: () => { fechar(); res(null); } }, 'Cancelar'), h('button', { class: 'btn primario', onclick: ok }, 'Salvar'))]);
    setTimeout(() => inp.focus(), 30);
  });
}
async function abrirDialogo() {
  let casos = [];
  try { casos = await api('/api/casos'); } catch (e) { toast(e.message, true); return; }
  const lista = h('div', { class: 'lista-casos' });
  if (!casos.length) lista.append(h('div', { class: 'vazio-msg' }, 'Nenhum caso salvo ainda.'));
  casos.forEach((c) => lista.append(h('div', { class: 'li' }, h('div', { class: 'inf' }, h('strong', null, c.nome), h('small', null, [c.numero && 'IPJ ' + c.numero, c.procedimento, c.salvo_em && new Date(c.salvo_em).toLocaleString('pt-BR')].filter(Boolean).join(' · '))),
    h('button', { class: 'btn mini', title: 'Exportar este caso em JSON', onclick: () => exportarSalvo(c.arquivo) }, 'JSON'),
    h('button', { class: 'btn mini primario', onclick: async () => { fechar(); await carregar(await api('/api/caso?arquivo=' + encodeURIComponent(c.arquivo)), c.arquivo); } }, 'Abrir'),
    h('button', { class: 'btn mini perigo', onclick: async () => { if (confirm(`Excluir “${c.nome}”?`)) { await api('/api/caso?arquivo=' + encodeURIComponent(c.arquivo), undefined, 'DELETE'); fechar(); abrirDialogo(); } } }, 'Excluir'))));
  modal([h('h2', null, 'Abrir caso'), lista, h('div', { class: 'ajuda', style: 'margin-top:12px' }, 'Os casos ficam armazenados somente neste navegador/dispositivo. Exporte em JSON para guardar cópias ou levar a outro aparelho.'), h('div', { class: 'rodape' }, h('button', { class: 'btn', onclick: backupTotal }, 'Backup de todos'), h('button', { class: 'btn', onclick: () => $('#arquivo-json').click() }, 'Importar JSON…'), h('button', { class: 'btn', onclick: fechar }, 'Fechar'))]);
}
async function carregar(estado, arquivo) {
  S.estado = estado; S.arquivo = arquivo || null; S.sujo = false; S.fechados.clear();
  $('#nome-caso').value = S.estado.meta.nome || '';
  await calcular(); atualizarSalvo(); renderView();
  guardarRascunho();
}
async function novoCaso() {
  if (S.sujo && !confirm('Há alterações não salvas. Iniciar um novo caso em branco mesmo assim?')) return;
  await carregar(JSON.parse(JSON.stringify(S.cfg.estado_vazio)), null); toast('Novo caso em branco'); ir('documento');
}
function baixarJson(dados, nomeArq) {
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: nomeArq });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const nomeSeguro = (n) => (n || 'caso').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'caso';
async function exportar() {
  try {
    const dados = await api('/api/exportar', { estado: S.estado });
    baixarJson(dados, `RAIA_${nomeSeguro(S.estado.meta.nome)}_${new Date().toISOString().slice(0, 10)}.json`);
    toast('JSON exportado (todas as abas, inclusive Prompt Copilot)');
  } catch (e) { toast('Falha ao exportar: ' + e.message, true); }
}
async function exportarSalvo(arquivo) {
  const est = await api('/api/caso?arquivo=' + encodeURIComponent(arquivo));
  baixarJson(await api('/api/exportar', { estado: est }), `RAIA_${nomeSeguro(est.meta.nome)}_${new Date().toISOString().slice(0, 10)}.json`);
}
async function backupTotal() {
  const regs = await RAIADB.todos();
  if (!regs.length) { toast('Nenhum caso salvo para exportar', true); return; }
  baixarJson({ aplicacao: S.cfg.nome, tipo: 'backup', exportado_em: new Date().toISOString(), casos: regs.map((r) => ({ arquivo: r.arquivo, meta: r.meta, estado: r.estado })) }, `RAIA_backup_${new Date().toISOString().slice(0, 10)}.json`);
  toast(`Backup com ${regs.length} caso(s) exportado`);
}

// ------------------------------------------------------------------ menu "Mais"
function abrirMais() {
  const item = (rot, fn) => h('button', { class: 'btn item-mais', onclick: () => { fechar(); fn(); } }, rot);
  const escuro = document.documentElement.dataset.tema === 'escuro';
  modal([h('h2', null, 'Mais ações'), h('div', { class: 'lista-mais' },
    item('Novo caso em branco', novoCaso), item('Salvar como…', () => salvar(true)),
    item(escuro ? '☀️ Modo claro' : '🌙 Modo escuro', () => aplicarTema(escuro ? 'claro' : 'escuro')),
    promptInstalar ? item('Instalar aplicativo', () => $('#btn-instalar').click()) : null),
    h('div', { class: 'rodape' }, h('button', { class: 'btn', onclick: fechar }, 'Fechar'))]);
}

// ------------------------------------------------------------------ tema
function aplicarTema(t) { document.documentElement.dataset.tema = t; localStorage.setItem('raia:tema', t); }

// ------------------------------------------------------------------ início
async function iniciar() {
  S.cfg = await api('/api/config');
  document.title = S.cfg.nome;
  let est = null, arq = null, sujo = false;
  try { const r = JSON.parse(localStorage.getItem('raia:rascunho') || 'null'); if (r) { est = r.estado; arq = r.arquivo; sujo = !!r.sujo; } } catch (e) { /* ignora */ }
  S.estado = est ? await api('/api/importar', { conteudo: est }) : JSON.parse(JSON.stringify(S.cfg.estado_vazio));
  S.arquivo = arq;
  S.sujo = sujo;
  montarMenu();
  $('#nome-caso').value = S.estado.meta.nome || '';
  $('#nome-caso').addEventListener('input', (e) => { S.estado.meta.nome = e.target.value; marcarSujo(); });
  $('#btn-salvar').onclick = () => salvar(false);
  $('#btn-salvar-como').onclick = () => salvar(true);
  $('#btn-abrir').onclick = abrirDialogo;
  $('#btn-novo').onclick = novoCaso;
  $('#btn-mais').onclick = abrirMais;
  $('#btn-exportar').onclick = exportar;
  $('#btn-tema').onclick = () => aplicarTema(document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro');
  $('#btn-menu').onclick = () => document.body.classList.toggle('menu-aberto');
  $('#fundo-menu').onclick = () => document.body.classList.remove('menu-aberto');
  $('#arquivo-json').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const obj = JSON.parse(await f.text()); fechar();
      if (obj && obj.tipo === 'backup' && Array.isArray(obj.casos)) {
        for (const c of obj.casos) await RAIADB.salvar({ ...c.estado, meta: c.meta }, null);
        toast(`${obj.casos.length} caso(s) restaurado(s) do backup`); e.target.value = ''; return abrirDialogo();
      } await carregar(await api('/api/importar', { conteudo: obj }), null); S.sujo = true; atualizarSalvo(); toast('Arquivo importado'); }
    catch (err) { toast('Arquivo inválido: ' + err.message, true); }
    e.target.value = '';
  });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(false); } if (e.key === 'Escape') fechar(); });
  window.addEventListener('beforeunload', (e) => { if (S.sujo) { e.preventDefault(); e.returnValue = ''; } });
  const alvo = location.hash.slice(1);
  if (S.cfg.abas.some((a) => a.id === alvo)) S.aba = alvo;
  await calcular(); atualizarSalvo(); renderView();
}
iniciar().catch((e) => { document.body.prepend(h('pre', null, 'Falha ao iniciar a RAIA: ' + e.message)); });

// ------------------------------------------------------------------ PWA: instalação, offline e armazenamento persistente
let promptInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalar = e; const b = $('#btn-instalar'); if (b) b.hidden = false; });
window.addEventListener('appinstalled', () => { promptInstalar = null; $('#btn-instalar').hidden = true; toast('RAIA instalada neste dispositivo'); });
document.addEventListener('DOMContentLoaded', () => {
  $('#btn-instalar').onclick = async () => { if (!promptInstalar) return; promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $('#btn-instalar').hidden = true; };
});
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* sem offline nesta origem */ }));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
