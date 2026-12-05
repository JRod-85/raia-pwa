/* RAIA — interface enxuta: preencher o essencial → gerar a IPJ. Dados somente neste dispositivo. */
'use strict';
const C = RAIACore;
let D = null;               // dados.json (listas, blocos, prompt)
let S = null;               // estado do caso
let arquivo = null;         // chave do caso no armazenamento local
let pagina = 'caso';
let sujo = false, tSalvar = 0, tPend = 0, pendencias = [], seq = 0;
let instalar = null;

const PASSOS = [['caso', 'Caso'], ['envolvidos', 'Envolvidos'], ['elementos', 'Elementos'], ['condutas', 'Condutas'], ['conclusao', 'Conclusão'], ['ipj', 'IPJ']];
const $ = (s) => document.querySelector(s);
const view = $('#view');

function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v; else if (k === 'spellcheck') el.spellcheck = v === true || v === 'true'; else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) el.append(f.nodeType ? f : document.createTextNode(String(f)));
  return el;
}
function toast(msg, erro) {
  const t = h('div', { class: 'toast' + (erro ? ' erro' : '') }, msg); $('#toasts').append(t); setTimeout(() => t.remove(), erro ? 5000 : 2200);
}

/* ---------- estado ---------- */
function perfil() { try { return JSON.parse(localStorage.getItem('raia:perfil')) || {}; } catch (e) { return {}; } }
function novoEstado() { const e = C.vazio(); Object.assign(e.analista, perfil()); return e; }
function marcar() {
  sujo = true; $('#estado-salvo').textContent = 'Alterações não salvas'; $('#estado-salvo').className = 'salvo sujo';
  clearTimeout(tSalvar); tSalvar = setTimeout(() => salvar(true), 1500);
  atualizarPendencias();
}
function atualizarPendencias() {
  clearTimeout(tPend);
  tPend = setTimeout(() => {
    pendencias = C.compor(S).pendencias;
    const p = $('#pilula'), n = pendencias.length;
    p.textContent = n ? `${n} pendência${n > 1 ? 's' : ''}` : 'IPJ completa'; p.className = 'pilula ' + (n ? 'pend' : 'ok');
    PASSOS.forEach(([id]) => { const d = document.querySelector(`.passo[data-id="${id}"] .dot`); if (d) d.className = 'dot ' + (id === 'ipj' ? (n ? 'pend' : 'ok') : (pendencias.some((x) => x.p === id) ? 'pend' : 'ok')); });
  }, 200);
}
function nomeAuto() {
  const c = S.caso; return S.meta.nome.trim() || (c.numero ? `IPJ ${c.numero}` : c.procedimento || 'Caso sem nome');
}
async function salvar(auto) {
  try {
    if (!S.meta.nome.trim()) S.meta.nome = nomeAuto();
    const r = await RAIADB.salvar(S, arquivo); arquivo = r.arquivo; S.meta = r.estado.meta; $('#nome-caso').value = S.meta.nome;
    sujo = false; $('#estado-salvo').textContent = 'Salvo neste dispositivo'; $('#estado-salvo').className = 'salvo';
    if (!auto) toast('Caso salvo neste dispositivo');
  } catch (e) { toast('Não foi possível salvar: ' + (e.message || e), true); }
}
function baixar(blob, nome) {
  const a = h('a', { href: URL.createObjectURL(blob), download: nome }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const slug = (n) => (n || 'caso').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'caso';
async function copiar(texto, msg) {
  try { await navigator.clipboard.writeText(texto); } catch (e) {
    const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = texto; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast(msg || 'Copiado');
}

/* ---------- campos ---------- */
function campo(rotulo, obj, k, o = {}) {
  const tipo = o.tipo || 'text'; let el;
  const ao = (v) => { obj[k] = v; marcar(); if (o.render) render(); };
  if (tipo === 'textarea') el = h('textarea', { rows: o.linhas || 4, spellcheck: true, oninput: (e) => ao(e.target.value) }, obj[k] || '');
  else if (tipo === 'select') {
    const ops = [...(o.opcoes || [])]; if (obj[k] && !ops.includes(obj[k])) ops.unshift(obj[k]);
    el = h('select', { onchange: (e) => ao(e.target.value) }, h('option', { value: '' }, ''), ops.map((x) => h('option', { value: x, selected: x === obj[k] }, x)));
  } else {
    const id = 'dl' + (++seq);
    el = h('input', { type: tipo === 'combo' ? 'text' : tipo, value: obj[k] || '', list: tipo === 'combo' ? id : null, autocomplete: 'off', inputmode: o.modo,
      oninput: (e) => ao(e.target.value), onchange: (e) => { if (tipo === 'date' || tipo === 'time') ao(e.target.value); } });
    if (tipo === 'combo') el = h('div', { style: 'display:contents' }, el, h('datalist', { id }, (o.opcoes || []).map((x) => h('option', { value: x }))));
  }
  return h('label', { class: 'campo' + (o.largo ? ' largo' : '') }, h('span', {}, rotulo), el);
}
const secao = (titulo, extra, ...filhos) => h('section', { class: 'secao' }, titulo ? h('h2', {}, titulo, extra || '') : null, ...filhos);
const lixo = (fn, titulo) => h('button', { class: 'btn sutil mini perigo', title: titulo || 'Remover', 'aria-label': titulo || 'Remover', onclick: fn }, '✕');
function remover(lista, item) { const i = lista.indexOf(item); if (i >= 0) lista.splice(i, 1); marcar(); render(); }
const nomesPessoas = () => S.pessoas.map((p) => (p.nome || '').trim()).filter(Boolean);

/* ---------- páginas ---------- */
function pgCaso() {
  const c = S.caso;
  const bl = C.blocosEfetivos(S).map((b) => b.titulo);
  const alvo = Array.isArray(S.blocos) ? S.blocos : bl;
  return h('div', {},
    secao('Documento', null, h('div', { class: 'grade' },
      campo('Nº da IPJ', c, 'numero'), campo('Procedimento', c, 'procedimento'), campo('Autoridade policial', c, 'autoridade'),
      campo('Temática', c, 'tematica', { tipo: 'select', opcoes: D.temas.map((t) => t.nome), render: true }),
      campo('Sigilo', c, 'sigilo', { tipo: 'select', opcoes: D.sigilo }), campo('Data', c, 'data', { tipo: 'date' }))),
    secao('Fatos', null, h('div', { class: 'grade' },
      campo('Origem da comunicação', c, 'origem', { tipo: 'combo', opcoes: D.origem }), campo('Plataforma', c, 'plataforma', { tipo: 'combo', opcoes: D.plataforma }),
      campo('Período — início', c, 'periodo_inicio', { tipo: 'date' }), campo('Período — fim', c, 'periodo_fim', { tipo: 'date' }),
      campo('Natureza', c, 'natureza', { tipo: 'combo', opcoes: C.opcoesNatureza(S), largo: true }),
      campo('Descrição dos fatos', c, 'descricao', { tipo: 'textarea', linhas: 6, largo: true })),
      h('details', {}, h('summary', {}, 'Mais detalhes'), h('div', { class: 'grade' },
        campo('Identificação da comunicação', c, 'identificacao'), campo('Data de recebimento', c, 'data_recebimento', { tipo: 'date' }),
        campo('Ambiente', c, 'ambiente'), campo('Localidade aparente', c, 'localidade'),
        campo('Delimitação do recorte', c, 'delimitacao', { tipo: 'textarea', linhas: 3, largo: true }),
        campo('Metodologia e ferramentas', c, 'metodologia', { tipo: 'textarea', linhas: 3, largo: true }),
        campo('Limitações', c, 'limitacoes', { tipo: 'textarea', linhas: 3, largo: true })))),
    secao('Diligências', h('button', { class: 'btn mini', onclick: () => { S.diligencias.push({ id: C.uid(), diligencia: '', data: '', situacao: 'Realizada', resultado: '' }); marcar(); render(); } }, '+ Adicionar'),
      S.diligencias.length ? S.diligencias.map((d) => h('div', { class: 'cartao' },
        h('div', { class: 'topo-cartao' }, h('span', {}), lixo(() => remover(S.diligencias, d))),
        h('div', { class: 'grade' }, campo('Diligência', d, 'diligencia', { largo: true }), campo('Data', d, 'data', { tipo: 'date' }),
          campo('Situação', d, 'situacao', { tipo: 'select', opcoes: D.situacao_diligencia }), campo('Resultado', d, 'resultado', { tipo: 'textarea', linhas: 2, largo: true })))) : h('div', { class: 'vazio' }, '—')),
    secao('Contextualização', null, h('div', { class: 'chips' }, D.blocos.map((b) => {
      const on = alvo.includes(b.titulo);
      return h('button', { class: 'chip' + (on ? ' on' : ''), onclick: () => { const cur = new Set(alvo); on ? cur.delete(b.titulo) : cur.add(b.titulo); S.blocos = D.blocos.map((x) => x.titulo).filter((t) => cur.has(t)); marcar(); render(); } }, b.titulo);
    })), h('div', { style: 'margin-top:10px' }, Array.isArray(S.blocos) ? h('button', { class: 'btn sutil mini', onclick: () => { S.blocos = null; marcar(); render(); } }, 'Restaurar seleção da temática') : null)));
}

function cartaoPessoa(p) {
  const inv = p.papel === 'Investigado';
  const ctas = inv ? h('div', { class: 'sub' },
    p.contas.map((x) => h('div', { class: 'linha' },
      campo('Plataforma', x, 'plataforma', { tipo: 'combo', opcoes: D.plataforma }), campo('Tipo', x, 'tipo', { tipo: 'select', opcoes: ['Usuário / perfil', 'ID de conta', 'Telefone', 'E-mail', 'IP', 'URL de perfil', 'Dispositivo (IMEI / série)', 'Chave PIX / dado financeiro', 'Outro'] }),
      campo('Identificador', x, 'valor'), lixo(() => remover(p.contas, x)))),
    h('button', { class: 'btn mini', onclick: () => { p.contas.push({ id: C.uid(), plataforma: S.caso.plataforma || '', tipo: 'Usuário / perfil', valor: '' }); marcar(); render(); } }, '+ Identificador')) : null;
  return h('div', { class: 'cartao' },
    h('div', { class: 'topo-cartao' }, h('span', { class: 'tag' + (inv ? '' : ' vit') }, p.papel), lixo(() => { if (confirm('Remover este envolvido?')) { S.condutas = S.condutas.filter((c) => c.pessoa !== p.id); remover(S.pessoas, p); } })),
    inv ? h('div', { class: 'grade' }, campo('Nome completo', p, 'nome', { largo: true }), campo('CPF', p, 'cpf', { modo: 'numeric' }), campo('Nascimento', p, 'nascimento', { tipo: 'date' }),
      campo('Filiação', p, 'filiacao'), campo('Endereço', p, 'endereco'), campo('Observações', p, 'obs', { tipo: 'textarea', linhas: 2, largo: true }))
      : h('div', { class: 'grade' }, campo('Nome', p, 'nome', { largo: true }), campo('Idade', p, 'idade', { modo: 'numeric' }), campo('Situação', p, 'situacao', { tipo: 'select', opcoes: D.situacao_vitima })),
    ctas);
}
function pgEnvolvidos() {
  const add = (papel) => { S.pessoas.push({ id: C.uid(), papel, nome: '', cpf: '', nascimento: '', filiacao: '', endereco: '', obs: '', idade: '', situacao: papel === 'Vítima' ? 'Possível vítima' : '', contas: [] }); marcar(); render(); };
  return h('div', {},
    h('div', { class: 'barra' }, h('button', { class: 'btn primario', onclick: () => add('Investigado') }, '+ Investigado'), h('button', { class: 'btn', onclick: () => add('Vítima') }, '+ Vítima')),
    S.pessoas.length ? S.pessoas.map(cartaoPessoa) : h('div', { class: 'vazio' }, '—'),
    secao('Grupos e canais', h('button', { class: 'btn mini', onclick: () => { S.grupos.push({ id: C.uid(), nome: '', plataforma: S.caso.plataforma || '', obs: '' }); marcar(); render(); } }, '+ Adicionar'),
      S.grupos.map((g) => h('div', { class: 'linha' }, campo('Nome', g, 'nome'), campo('Plataforma', g, 'plataforma', { tipo: 'combo', opcoes: D.plataforma }), campo('Observações', g, 'obs'), lixo(() => remover(S.grupos, g))))));
}

function cartaoElemento(e, num) {
  return h('div', { class: 'cartao' },
    h('div', { class: 'topo-cartao' }, h('span', { class: 'tag' }, num ? `Elemento ${num}` : 'Elemento'), lixo(() => remover(S.elementos, e))),
    h('div', { class: 'grade' }, campo('Data', e, 'data', { tipo: 'date' }), campo('Hora', e, 'hora', { tipo: 'time' }), campo('Plataforma', e, 'plataforma', { tipo: 'combo', opcoes: D.plataforma }),
      campo('Autor', e, 'autor', { tipo: 'combo', opcoes: nomesPessoas() }), campo('Destinatário ou grupo', e, 'destinatario', { tipo: 'combo', opcoes: nomesPessoas() }),
      campo('Conteúdo literal', e, 'conteudo', { tipo: 'textarea', linhas: 3, largo: true })));
}
function cartaoArquivo(r, num, ordem) {
  return h('div', { class: 'cartao' },
    h('div', { class: 'topo-cartao' }, h('span', { class: 'tag' }, 'Arquivo'), lixo(() => remover(S.arquivos, r))),
    h('div', { class: 'grade' }, campo('Nome', r, 'nome'), campo('Tipo', r, 'tipo', { tipo: 'select', opcoes: D.tipo_arquivo }), campo('Tamanho', r, 'tamanho'),
      h('label', { class: 'campo' }, h('span', {}, 'Elemento'), h('select', { onchange: (ev) => { r.elemento = ev.target.value; marcar(); } },
        h('option', { value: '' }, ''), ordem.lista.map((e) => h('option', { value: e.id, selected: e.id === r.elemento }, `Elemento ${ordem.num[e.id]}`)))),
      h('label', { class: 'campo largo' }, h('span', {}, 'SHA-256'), h('input', { class: 'hash', value: r.hash || '', 'data-hash': r.id, oninput: (ev) => { r.hash = ev.target.value; marcar(); } }),
        h('div', { class: 'prog', 'data-prog': r.id, hidden: !r._calc }, h('i', {}))),
      h('label', { class: 'marca-lista' }, h('input', { type: 'checkbox', checked: !!r.figura, onchange: (ev) => { r.figura = ev.target.checked; marcar(); } }), h('span', {}, 'Inserir figura'))));
}
function pgElementos() {
  const ordem = C.ordenarElementos(S);
  return h('div', {},
    h('div', { class: 'barra' },
      h('button', { class: 'btn primario', onclick: () => { S.elementos.push({ id: C.uid(), data: '', hora: '', plataforma: S.caso.plataforma || '', autor: '', destinatario: '', conteudo: '' }); marcar(); render(); } }, '+ Elemento'),
      h('button', { class: 'btn', onclick: modalConversa }, 'Colar conversa'),
      h('button', { class: 'btn', onclick: () => $('#arquivo-midia').click() }, 'Anexar arquivos')),
    S.elementos.length ? S.elementos.map((e) => cartaoElemento(e, ordem.num[e.id])) : h('div', { class: 'vazio' }, '—'),
    S.arquivos.length ? secao('Arquivos', null, S.arquivos.map((r) => cartaoArquivo(r, 0, ordem))) : null);
}

function pgCondutas() {
  const inv = S.pessoas.filter((p) => p.papel === 'Investigado');
  const ordem = C.ordenarElementos(S);
  if (!inv.length) return h('div', { class: 'vazio' }, '—');
  inv.forEach((p) => { if (!S.condutas.some((c) => c.pessoa === p.id)) S.condutas.push({ id: C.uid(), pessoa: p.id, data: '', descricao: '', elementos: [] }); });
  return h('div', {}, inv.map((p) => secao(p.nome || 'Investigado', h('button', { class: 'btn mini', onclick: () => { S.condutas.push({ id: C.uid(), pessoa: p.id, data: '', descricao: '', elementos: [] }); marcar(); render(); } }, '+ Conduta'),
    S.condutas.filter((c) => c.pessoa === p.id).map((c) => h('div', { class: 'cartao' },
      h('div', { class: 'topo-cartao' }, h('span', {}), lixo(() => remover(S.condutas, c))),
      h('div', { class: 'grade' }, campo('Descrição da conduta', c, 'descricao', { tipo: 'textarea', linhas: 3, largo: true }), campo('Data', c, 'data', { tipo: 'date' })),
      ordem.lista.length ? h('div', { class: 'sub' }, h('div', { class: 'chips' }, ordem.lista.map((e) => {
        const on = c.elementos.includes(e.id);
        return h('button', { class: 'chip' + (on ? ' on' : ''), title: [C.dataBr(e.data), e.hora, e.autor].filter(Boolean).join(' · '), onclick: () => { c.elementos = on ? c.elementos.filter((x) => x !== e.id) : [...c.elementos, e.id]; marcar(); render(); } }, `Elemento ${ordem.num[e.id]}`);
      }))) : null)))));
}

function pgConclusao() {
  const cn = S.conclusao, ops = [...new Set([...C.opcoesProvidencia(S), ...cn.providencias])];
  const nat = [['preliminar', 'Preliminar'], ['nao_exaustiva', 'Não exaustiva'], ['complementacao', 'Sujeita a complementação']];
  return h('div', {},
    secao('Providências recomendadas', null, ops.map((x) => h('label', { class: 'marca-lista' },
      h('input', { type: 'checkbox', checked: cn.providencias.includes(x), onchange: (ev) => { cn.providencias = ev.target.checked ? [...cn.providencias, x] : cn.providencias.filter((y) => y !== x); marcar(); } }), h('span', {}, x))),
      h('div', { class: 'grade', style: 'margin-top:10px' }, campo('Outras providências (uma por linha)', cn, 'outras', { tipo: 'textarea', linhas: 3, largo: true }))),
    secao('Fecho', null, h('div', { class: 'chips', style: 'margin-bottom:14px' }, nat.map(([k, r]) => {
      const on = cn.natureza.includes(k);
      return h('button', { class: 'chip' + (on ? ' on' : ''), onclick: () => { cn.natureza = on ? cn.natureza.filter((x) => x !== k) : [...cn.natureza, k]; marcar(); render(); } }, r);
    })), h('div', { class: 'grade' }, campo('Medida cautelar a ser avaliada', cn, 'medida_cautelar', { largo: true }),
      h('label', { class: 'campo largo' }, h('span', {}, 'Encerramento'), h('textarea', { rows: 3, placeholder: D.encerramento_padrao, spellcheck: true, oninput: (e) => { cn.encerramento = e.target.value; marcar(); } }, cn.encerramento || '')))));
}

function pgIpj() {
  const doc = C.compor(S);
  const nome = `IPJ_${slug(S.caso.numero || S.meta.nome)}`;
  return h('div', {},
    h('div', { class: 'barra' },
      h('button', { class: 'btn destaque', onclick: () => baixar(RAIADocx.gerar(doc), nome + '.docx') }, 'Baixar .docx'),
      h('button', { class: 'btn', onclick: () => copiar(doc.texto, 'Texto da IPJ copiado') }, 'Copiar texto'),
      h('button', { class: 'btn', onclick: () => modalPrompt(doc) }, 'Prompt Copilot'),
      h('button', { class: 'btn', onclick: exportarJson }, 'Exportar JSON')),
    doc.pendencias.length ? h('div', { class: 'pend-lista' }, doc.pendencias.map((p) => h('button', { onclick: () => (p.p === 'perfil' ? modalPerfil() : ir(p.p)) }, p.x))) : null,
    (() => { const d = h('div'); d.innerHTML = C.renderHtml(doc); return d; })());
}

const PAGINAS = { caso: pgCaso, envolvidos: pgEnvolvidos, elementos: pgElementos, condutas: pgCondutas, conclusao: pgConclusao, ipj: pgIpj };
function render() {
  const y = window.scrollY;
  view.replaceChildren(PAGINAS[pagina]());
  $('#passos').replaceChildren(...PASSOS.map(([id, nome]) => h('button', { class: 'passo' + (id === pagina ? ' ativo' : ''), 'data-id': id, onclick: () => ir(id) }, h('span', { class: 'dot' }), nome)));
  const i = PASSOS.findIndex(([id]) => id === pagina);
  $('#btn-voltar').style.visibility = i === 0 ? 'hidden' : 'visible'; $('#btn-avancar').style.visibility = i === PASSOS.length - 1 ? 'hidden' : 'visible';
  window.scrollTo(0, y); atualizarPendencias();
  const at = document.querySelector('.passo.ativo'); if (at && at.scrollIntoView) at.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function ir(id) { pagina = id; render(); window.scrollTo(0, 0); }

/* ---------- janelas ---------- */
function janela(titulo, corpo, botoes) {
  const m = $('#modal'); m.hidden = false;
  const fechar = () => { m.hidden = true; m.replaceChildren(); };
  m.replaceChildren(h('div', { class: 'janela', role: 'dialog', 'aria-label': titulo }, h('h2', {}, titulo, h('button', { class: 'btn sutil mini', onclick: fechar, 'aria-label': 'Fechar' }, '✕')), corpo,
    botoes ? h('div', { class: 'rodape-j' }, botoes(fechar)) : null));
  m.onmousedown = (ev) => { if (ev.target === m) fechar(); };
  return fechar;
}
function modalPerfil() {
  const p = { ...S.analista };
  janela('Perfil do analista', h('div', { class: 'grade' }, campo('Nome', p, 'nome'), campo('Cargo', p, 'cargo'), campo('Matrícula', p, 'matricula'), campo('Unidade', p, 'unidade'), campo('Cidade/UF', p, 'cidade')),
    (fechar) => [h('button', { class: 'btn', onclick: fechar }, 'Cancelar'), h('button', { class: 'btn primario', onclick: () => {
      Object.assign(S.analista, p); localStorage.setItem('raia:perfil', JSON.stringify(p)); marcar(); fechar(); if (pagina === 'ipj') render();
    } }, 'Salvar')]);
}
function modalPrompt(doc) {
  const t = C.prompt(doc);
  janela('Prompt Copilot', h('textarea', { class: 'cod', readonly: true }, t), (fechar) => [h('button', { class: 'btn', onclick: fechar }, 'Fechar'), h('button', { class: 'btn primario', onclick: () => copiar(t, 'Prompt copiado') }, 'Copiar')]);
}
function modalConversa() {
  const o = { plataforma: S.caso.plataforma || '', texto: '' };
  janela('Colar conversa', h('div', { class: 'grade' }, campo('Plataforma', o, 'plataforma', { tipo: 'combo', opcoes: D.plataforma }), campo('Conversa exportada', o, 'texto', { tipo: 'textarea', linhas: 10, largo: true })),
    (fechar) => [h('button', { class: 'btn', onclick: fechar }, 'Cancelar'), h('button', { class: 'btn primario', onclick: () => {
      const r = C.parseConversa(o.texto);
      if (!r.length) { toast('Nenhuma mensagem reconhecida', true); return; }
      r.forEach((m) => S.elementos.push({ id: C.uid(), data: m.data, hora: m.hora, plataforma: o.plataforma, autor: m.autor, destinatario: '', conteudo: m.conteudo }));
      marcar(); fechar(); render(); toast(`${r.length} elemento(s) adicionado(s)`);
    } }, 'Importar')]);
}
async function modalAbrir() {
  const lista = await RAIADB.listar(); const caixa = h('div', { class: 'lista-casos' });
  const fechar = janela('Abrir', h('div', {}, caixa, h('div', { class: 'rodape-j' }, h('button', { class: 'btn', onclick: () => { fechar(); $('#arquivo-json').click(); } }, 'Importar JSON'))));
  const pinta = (ls) => caixa.replaceChildren(...(ls.length ? ls.map((c) => h('div', { class: 'item' },
    h('div', { onclick: async () => { try { S = await RAIADB.abrir(c.arquivo); arquivo = c.arquivo; fechar(); iniciar(); } catch (e) { toast('Falha ao abrir', true); } } },
      h('strong', {}, c.nome), h('small', {}, [c.numero, c.procedimento, c.salvo_em && new Date(c.salvo_em).toLocaleString('pt-BR')].filter(Boolean).join(' · '))),
    h('button', { class: 'btn sutil mini perigo', onclick: async () => { if (confirm(`Excluir "${c.nome}" deste dispositivo?`)) { await RAIADB.excluir(c.arquivo); pinta((await RAIADB.listar())); if (c.arquivo === arquivo) arquivo = null; } } }, 'Excluir'))) : [h('div', { class: 'vazio' }, '—')]));
  pinta(lista);
}

/* ---------- arquivos, exportação, importação ---------- */
async function anexar(files) {
  for (const f of files) {
    const r = { id: C.uid(), elemento: '', nome: f.name, tipo: C.tipoPorNome(f.name), tamanho: C.tamanhoTexto(f.size), hash: '', figura: false, _calc: true };
    S.arquivos.push(r);
    if (pagina === 'elementos') render();
    C.sha256Arquivo(f, (p) => { const b = document.querySelector(`[data-prog="${r.id}"] i`); if (b) b.style.width = Math.round(p * 100) + '%'; }).then((hx) => {
      r.hash = hx; delete r._calc; marcar();
      const i = document.querySelector(`[data-hash="${r.id}"]`); if (i) i.value = hx; const pr = document.querySelector(`[data-prog="${r.id}"]`); if (pr) pr.hidden = true;
    }).catch(() => { delete r._calc; toast('Não foi possível ler ' + f.name, true); });
  }
  marcar();
}
function exportarJson() {
  const j = C.exportar(S);
  baixar(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' }), `${slug(S.meta.nome || nomeAuto())}.json`); toast('JSON exportado');
}
async function backupTotal() {
  const todos = await RAIADB.todos();
  baixar(new Blob([JSON.stringify({ app: 'RAIA', backup: true, exportado_em: new Date().toISOString(), casos: todos }, null, 2)], { type: 'application/json' }), 'RAIA_backup.json');
}
async function importar(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j && j.backup && Array.isArray(j.casos)) {
      for (const c of j.casos) { await RAIADB.salvar(C.normalizar({ ...c.estado, meta: c.meta }), null); }
      toast(`${j.casos.length} caso(s) importado(s)`); return;
    }
    S = C.normalizar(j); arquivo = null; S.meta.nome = S.meta.nome || file.name.replace(/\.json$/i, ''); iniciar(); marcar(); toast('Caso importado');
  } catch (e) { toast('Arquivo inválido', true); }
}
function novoCaso() {
  if (sujo && !confirm('Há alterações não salvas. Iniciar um novo caso mesmo assim?')) return;
  S = novoEstado(); arquivo = null; pagina = 'caso'; iniciar();
}
function iniciar() {
  $('#nome-caso').value = S.meta.nome || ''; $('#estado-salvo').textContent = ''; sujo = false; render();
}
function alternarTema() {
  const t = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
  document.documentElement.dataset.tema = t; localStorage.setItem('raia:tema', t);
}
function menu() {
  const m = $('#menu-mais'); const itens = [['Novo caso', novoCaso], ['Abrir…', modalAbrir], ['Salvar como…', () => { arquivo = null; S.meta.nome = ''; $('#nome-caso').value = ''; salvar(); }], null,
    ['Exportar JSON', exportarJson], ['Backup de todos os casos', backupTotal], null, ['Perfil do analista', modalPerfil],
    [document.documentElement.dataset.tema === 'escuro' ? 'Modo claro' : 'Modo escuro', alternarTema]];
  if (instalar) itens.push(['Instalar aplicativo', async () => { instalar.prompt(); await instalar.userChoice; instalar = null; }]);
  m.replaceChildren(...itens.map((i) => (i ? h('button', { onclick: () => { m.hidden = true; i[1](); } }, i[0]) : h('hr'))));
}

/* ---------- inicialização ---------- */
async function main() {
  D = await (await fetch('dados.json')).json(); C.init(D);
  S = novoEstado(); iniciar();
  $('#nome-caso').addEventListener('input', (e) => { S.meta.nome = e.target.value; marcar(); });
  $('#btn-salvar').onclick = () => salvar(false);
  $('#btn-mais').onclick = (e) => { e.stopPropagation(); const m = $('#menu-mais'); if (m.hidden) menu(); m.hidden = !m.hidden; };
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) $('#menu-mais').hidden = true; });
  $('#btn-voltar').onclick = () => ir(PASSOS[Math.max(0, PASSOS.findIndex(([id]) => id === pagina) - 1)][0]);
  $('#btn-avancar').onclick = () => ir(PASSOS[Math.min(PASSOS.length - 1, PASSOS.findIndex(([id]) => id === pagina) + 1)][0]);
  $('#arquivo-json').onchange = (e) => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ''; };
  $('#arquivo-midia').onchange = (e) => { anexar([...e.target.files]); e.target.value = ''; };
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(false); } });
  window.addEventListener('beforeunload', (e) => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar = e; });
  if (!perfil().nome && !localStorage.getItem('raia:perfil-visto')) { localStorage.setItem('raia:perfil-visto', '1'); modalPerfil(); }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
main().catch((e) => { view.textContent = 'Falha ao iniciar: ' + e.message; });
