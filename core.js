/* RAIA — núcleo: modelo do caso, composição da IPJ, SHA-256 e leitura de conversas.
 * Roda 100% no dispositivo: nenhuma informação é enviada a servidores. */
(function (root) {
  'use strict';
  let D = null;
  const S = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const uid = () => Math.random().toString(36).slice(2, 9);
  const pad = (n) => String(n).padStart(2, '0');
  const NI = 'não informado';
  const NATUREZA = ['preliminar', 'nao_exaustiva', 'complementacao'];

  function init(d) { D = d; }
  function hoje() { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }
  function dataBr(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(S(iso)); return m ? `${m[3]}/${m[2]}/${m[1]}` : S(iso); }

  function vazio() {
    return {
      v: 2, meta: { nome: '', criado_em: '', salvo_em: '' },
      caso: { numero: '', procedimento: '', autoridade: '', tematica: '', sigilo: 'RESTRITO', data: hoje(), origem: '', identificacao: '', data_recebimento: '',
        plataforma: '', ambiente: '', periodo_inicio: '', periodo_fim: '', localidade: '', natureza: '', descricao: '', delimitacao: '', metodologia: '', limitacoes: '' },
      analista: { nome: '', cargo: '', matricula: '', unidade: '', cidade: '' },
      blocos: null, pessoas: [], grupos: [], elementos: [], arquivos: [], diligencias: [], condutas: [],
      conclusao: { providencias: [], outras: '', medida_cautelar: '', encerramento: '', natureza: NATUREZA.slice() },
    };
  }
  const txt = (o) => { const r = {}; if (isObj(o)) for (const k in o) if (typeof o[k] === 'string' || typeof o[k] === 'number') r[k] = String(o[k]); return r; };
  const lin = (a, fn) => (Array.isArray(a) ? a.filter(isObj).map((r) => ({ ...txt(r), id: S(r.id) || uid(), ...(fn ? fn(r) : {}) })) : []);

  function normalizar(inp) {
    let e = isObj(inp) ? inp : {};
    if (isObj(e.estado) && !e.caso && !e.documento) e = { ...e.estado, meta: e.meta || e.estado.meta };
    if (e.documento && !e.caso) e = migrar(e);
    const b = vazio();
    Object.assign(b.meta, txt(e.meta));
    Object.assign(b.caso, txt(e.caso));
    Object.assign(b.analista, txt(e.analista));
    b.blocos = Array.isArray(e.blocos) ? e.blocos.map(S).filter(Boolean) : null;
    b.pessoas = lin(e.pessoas, (r) => ({ papel: r.papel === 'Vítima' ? 'Vítima' : 'Investigado', contas: lin(r.contas) }));
    b.grupos = lin(e.grupos);
    b.elementos = lin(e.elementos);
    b.arquivos = lin(e.arquivos, (r) => ({ figura: !!r.figura }));
    b.diligencias = lin(e.diligencias);
    b.condutas = lin(e.condutas, (r) => ({ elementos: Array.isArray(r.elementos) ? r.elementos.map(String) : [] }));
    const c = isObj(e.conclusao) ? e.conclusao : {};
    Object.assign(b.conclusao, txt(c));
    b.conclusao.providencias = Array.isArray(c.providencias) ? c.providencias.map(S).filter(Boolean) : [];
    b.conclusao.natureza = Array.isArray(c.natureza) ? c.natureza.filter((x) => NATUREZA.includes(x)) : NATUREZA.slice();
    return b;
  }

  /* ---------- migração do formato 1 (planilha) ---------- */
  function migrar(o) {
    const n = vazio(); const doc = o.documento || {}, f = o.fatos || {}, c = o.conclusao || {};
    n.meta = { ...n.meta, ...txt(o.meta) };
    for (const k of ['numero', 'procedimento', 'autoridade', 'tematica', 'sigilo', 'data']) if (S(doc[k])) n.caso[k] = S(doc[k]);
    for (const k of ['origem', 'identificacao', 'data_recebimento', 'plataforma', 'ambiente', 'periodo_inicio', 'periodo_fim', 'localidade', 'natureza', 'descricao', 'delimitacao', 'metodologia', 'limitacoes']) n.caso[k] = S(f[k]);
    for (const [k, k2] of [['analista', 'nome'], ['cargo', 'cargo'], ['matricula', 'matricula'], ['unidade', 'unidade'], ['cidade', 'cidade']]) n.analista[k2] = S(doc[k]);
    const blocos = (doc.blocos || []).map((b) => S(b && b.titulo)).filter(Boolean);
    if (blocos.length) n.blocos = blocos;
    const idMap = {}; let ni = 0, nv = 0;
    (o.envolvidos || []).forEach((l) => {
      if (!S(l.nome) && !S(l.cpf)) return;
      const vit = S(l.classificacao) === 'Vítima';
      const id = uid(); idMap[vit ? `VITIMA_${pad(++nv)}` : `INV_${pad(++ni)}`] = id;
      n.pessoas.push({ id, papel: vit ? 'Vítima' : 'Investigado', nome: S(l.nome), cpf: S(l.cpf), nascimento: S(l.nascimento), idade: S(l.idade),
        filiacao: S(l.filiacao), endereco: S(l.endereco), situacao: S(l.situacao), obs: [S(l.alcunhas) && 'Alcunhas: ' + S(l.alcunhas), S(l.fundamentos)].filter(Boolean).join('. '), contas: [] });
    });
    (o.identificadores || []).forEach((l) => {
      if (!S(l.valor)) return;
      const p = n.pessoas.find((x) => x.id === idMap[S(l.atribuido)]);
      if (S(l.tipo) === 'Grupo / canal' || !p) n.grupos.push({ id: uid(), nome: S(l.valor), plataforma: S(l.plataforma), obs: S(l.base) });
      else p.contas.push({ id: uid(), plataforma: S(l.plataforma), tipo: S(l.tipo) || 'Usuário / perfil', valor: S(l.valor), nivel: S(l.nivel), confianca: S(l.confianca) });
    });
    const nomeDe = (ref) => { const p = n.pessoas.find((x) => x.id === idMap[S(ref)]); return p ? p.nome : S(ref); };
    const eMap = {}; let ne = 0;
    (o.mensagens || []).forEach((l) => {
      if (!['data', 'conteudo', 'autor'].some((k) => S(l[k]))) return;
      const id = uid(); eMap[`E${pad(++ne)}`] = id;
      n.elementos.push({ id, data: S(l.data), hora: S(l.hora), plataforma: S(l.plataforma), autor: nomeDe(l.autor), destinatario: nomeDe(l.destinatario) || S(l.grupo), conteudo: S(l.conteudo) });
    });
    (o.arquivos || []).forEach((l) => {
      if (!S(l.nome) && !S(l.hash)) return;
      n.arquivos.push({ id: uid(), elemento: eMap[S(l.elemento)] || '', nome: S(l.nome), tipo: S(l.tipo), tamanho: S(l.tamanho), hash: S(l.hash), figura: S(l.figura) === 'Sim' });
    });
    (o.diligencias || []).forEach((l) => {
      if (!S(l.diligencia)) return;
      n.diligencias.push({ id: uid(), diligencia: S(l.diligencia), data: S(l.data), situacao: S(l.situacao) || 'Realizada', resultado: S(l.resultado) });
    });
    (o.condutas || []).forEach((l) => {
      if (!S(l.descricao)) return;
      const els = S(l.suporte).split(/[;,\s]+/).map((x) => eMap[x]).filter(Boolean);
      const dt = /^\d{4}-\d{2}-\d{2}$/.test(S(l.data)) ? S(l.data) : '';
      for (const r of ['inv1', 'inv2', 'inv3']) if (idMap[S(l[r])]) n.condutas.push({ id: uid(), pessoa: idMap[S(l[r])], data: dt, descricao: S(l.descricao), elementos: els });
    });
    n.conclusao.providencias = (c.providencias || []).map((p) => [S(p.providencia), S(p.detalhe)].filter(Boolean).join(': ')).filter(Boolean);
    n.conclusao.medida_cautelar = S(c.medida_cautelar); n.conclusao.encerramento = S(c.encerramento);
    n.conclusao.natureza = [S(c.preliminar) === 'Sim' && 'preliminar', S(c.nao_exaustiva) === 'Sim' && 'nao_exaustiva', S(c.complementacao) === 'Sim' && 'complementacao'].filter(Boolean);
    if (!n.caso.limitacoes && S(c.limitacoes)) n.caso.limitacoes = S(c.limitacoes);
    return n;
  }

  /* ---------- apoio ---------- */
  const tema = (est) => (D.temas.find((t) => t.nome === est.caso.tematica) || null);
  function blocosEfetivos(est) {
    if (Array.isArray(est.blocos)) return est.blocos.map((t) => D.blocos.find((b) => b.titulo === t)).filter(Boolean);
    return D.blocos.filter((b) => b.uso.includes(est.caso.tematica));
  }
  const opcoesNatureza = (est) => D.natureza[est.caso.tematica] || [...new Set(Object.values(D.natureza).flat())];
  const opcoesProvidencia = (est) => D.providencia[est.caso.tematica] || [...new Set(Object.values(D.providencia).flat())];
  const fim = (s) => { s = S(s); return !s || /[.!?…:;]["”)]?$/.test(s) ? s : s + '.'; };
  const juntar = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]);
  const cmpEl = (a, b) => (S(a.e.data) || '9999').localeCompare(S(b.e.data) || '9999') || S(a.e.hora).localeCompare(S(b.e.hora)) || a.i - b.i;
  function ordenarElementos(est) {
    const lista = est.elementos.map((e, i) => ({ e, i })).filter((x) => ['data', 'conteudo', 'autor'].some((k) => S(x.e[k]))).sort(cmpEl);
    const num = {}; lista.forEach((x, k) => { num[x.e.id] = k + 1; });
    return { lista: lista.map((x) => x.e), num };
  }
  const rotElementos = (ns) => { ns = [...new Set(ns)].sort((a, b) => a - b); return !ns.length ? '' : ns.length === 1 ? `Elemento ${ns[0]}` : `Elementos ${juntar(ns.map(String))}`; };

  /* ---------- composição da IPJ ---------- */
  function compor(estIn) {
    const est = normalizar(estIn), c = est.caso, a = est.analista, pend = [];
    const P = (x, p) => pend.push({ x, p });
    const val = (x, rot, p) => { if (S(x)) return S(x); if (rot) P(rot + ' não informado', p); return NI; };
    const inv = est.pessoas.filter((p) => p.papel === 'Investigado' && S(p.nome));
    const vit = est.pessoas.filter((p) => p.papel === 'Vítima' && S(p.nome));
    const tm = tema(est);
    const { lista: els, num } = ordenarElementos(est);
    const secoes = [];
    const sec = (titulo, blocos) => secoes.push({ n: secoes.length + 1, titulo, blocos });

    sec('DADOS DO DOCUMENTO', [{ t: 'kv', rows: [
      ['Número IPJ', val(c.numero, 'Número da IPJ', 'caso')], ['Procedimento', val(c.procedimento, 'Procedimento', 'caso')],
      ['Unidade', val(a.unidade, 'Unidade', 'perfil')], ['Analista', val(a.nome, 'Analista', 'perfil')],
      ['Data do documento', c.data ? dataBr(c.data) : val('', 'Data do documento', 'caso')],
      ['Temática', val(c.tematica, 'Temática', 'caso')], ['Sigilo', val(c.sigilo, 'Sigilo', 'caso')]] }]);

    const nomesInv = inv.map((p) => S(p.nome));
    if (!nomesInv.length) P('Nenhum investigado cadastrado', 'envolvidos');
    sec('APRESENTAÇÃO', [{ t: 'p', x: `Em cumprimento à determinação da Autoridade Policial, procedeu-se à elaboração de Informação de Polícia Judiciária (IPJ) para análise de dados obtidos no contexto do procedimento ${S(c.procedimento) || NI}, visando à identificação e descrição de elementos informativos relacionados a possíveis infrações penais relacionadas a ${tm ? tm.texto : NI}, envolvendo ${nomesInv.length ? nomesInv.join(', ') : NI}.` }]);

    const bl = blocosEfetivos(est);
    sec('CONTEXTUALIZAÇÃO', bl.length ? bl.map((b) => ({ t: 'p', b: b.titulo + ': ', x: b.texto })) : [{ t: 'p', x: 'Sem blocos de contextualização selecionados.' }]);

    const f = [];
    if (S(c.origem)) f.push(`Trata-se de comunicação oriunda de ${S(c.origem)}${S(c.identificacao) ? ', identificada como ' + S(c.identificacao) : ''}${c.data_recebimento ? ', recebida em ' + dataBr(c.data_recebimento) : ''}.`);
    else P('Origem da comunicação não informada', 'caso');
    if (c.periodo_inicio && c.periodo_fim) f.push(`Os fatos reportados situam-se no período de ${dataBr(c.periodo_inicio)} a ${dataBr(c.periodo_fim)}.`);
    else if (c.periodo_inicio) f.push(`Os fatos reportados situam-se a partir de ${dataBr(c.periodo_inicio)}.`);
    else if (c.periodo_fim) f.push(`Os fatos reportados situam-se até ${dataBr(c.periodo_fim)}.`);
    else P('Período dos fatos não informado', 'caso');
    if (S(c.plataforma)) f.push(`Os fatos teriam ocorrido na plataforma ${S(c.plataforma)}${S(c.ambiente) ? ' (' + S(c.ambiente).toLowerCase() + ')' : ''}${S(c.localidade) ? ', com localidade aparente em ' + S(c.localidade) : ''}.`);
    else P('Plataforma não informada', 'caso');
    if (S(c.natureza)) f.push(`A natureza da ocorrência registrada é: ${S(c.natureza)}.`);
    const bf = [{ t: 'p', x: f.join(' ') || NI }];
    if (S(c.descricao)) bf.push({ t: 'p', x: fim(c.descricao) }); else P('Descrição dos fatos não informada', 'caso');
    sec('RESUMO DOS FATOS', bf);

    const dl = est.diligencias.filter((d) => S(d.diligencia));
    sec('DILIGÊNCIAS REALIZADAS', dl.length ? [{ t: 'tab', cols: ['Diligência', 'Situação', 'Data', 'Resultado'], w: [3, 1.4, 1.2, 3.4],
      rows: dl.map((d) => [S(d.diligencia), S(d.situacao) || 'Realizada', d.data ? dataBr(d.data) : '—', S(d.resultado) || '—']) }]
      : [{ t: 'p', x: 'Não foram registradas diligências até a data desta informação.' }]);

    const b6 = [];
    if (inv.length || vit.length) b6.push({ t: 'p', x: 'A qualificação dos envolvidos e a atribuição dos identificadores digitais seguem os dados constantes dos registros analisados, na forma registrada pelo analista.' });
    if (inv.length) {
      b6.push({ t: 'h', x: 'Investigados' });
      b6.push({ t: 'tab', cols: ['Nome', 'CPF', 'Nascimento', 'Filiação', 'Endereço', 'Observações'], w: [2.2, 1.5, 1.3, 2, 2.4, 2],
        rows: inv.map((p) => [S(p.nome), S(p.cpf) || '—', p.nascimento ? dataBr(p.nascimento) : '—', S(p.filiacao) || '—', S(p.endereco) || '—', S(p.obs) || '—']) });
      const ids = [];
      inv.forEach((p) => (p.contas || []).filter((x) => S(x.valor)).forEach((x) => ids.push({ p, x })));
      if (ids.length) {
        const temNivel = ids.some(({ x }) => S(x.nivel) || S(x.confianca));
        b6.push({ t: 'h', x: 'Identificadores digitais' });
        b6.push({ t: 'tab', cols: ['Identificador', 'Tipo', 'Plataforma', 'Atribuído a'].concat(temNivel ? ['Nível / confiança'] : []), w: temNivel ? [2.4, 1.8, 1.6, 2, 2.2] : [2.8, 2, 2, 2.2],
          rows: ids.map(({ p, x }) => [S(x.valor), S(x.tipo) || 'Usuário / perfil', S(x.plataforma) || '—', S(p.nome)].concat(temNivel ? [[S(x.nivel), S(x.confianca)].filter(Boolean).join(' / ') || '—'] : [])) });
      }
    }
    const gr = est.grupos.filter((g) => S(g.nome));
    if (gr.length) { b6.push({ t: 'h', x: 'Grupos e canais' }); b6.push({ t: 'tab', cols: ['Nome', 'Plataforma', 'Observações'], w: [3, 2, 4], rows: gr.map((g) => [S(g.nome), S(g.plataforma) || '—', S(g.obs) || '—']) }); }
    b6.push({ t: 'h', x: 'Vítimas' });
    if (vit.length) b6.push({ t: 'tab', cols: ['Nome', 'Idade', 'Situação'], w: [4, 1.5, 3], rows: vit.map((p) => [S(p.nome), S(p.idade) || '—', S(p.situacao) || '—']) });
    else b6.push({ t: 'p', x: 'Não foram identificadas vítimas no recorte analisado.' });
    sec('IDENTIFICAÇÃO DOS ENVOLVIDOS', b6);

    const b7 = [];
    if (S(c.delimitacao)) b7.push({ t: 'h', x: 'Delimitação do recorte' }, { t: 'p', x: fim(c.delimitacao) });
    if (S(c.metodologia)) b7.push({ t: 'h', x: 'Metodologia' }, { t: 'p', x: fim(c.metodologia) });
    if (els.length) {
      b7.push({ t: 'p', x: 'Os elementos analisados, em ordem cronológica, são os seguintes.' });
      els.forEach((e) => {
        const meta = [e.data ? dataBr(e.data) : '', S(e.hora), S(e.plataforma)].filter(Boolean).join(', ');
        const quem = S(e.autor) ? (S(e.destinatario) ? `${S(e.autor)}, dirigindo-se a ${S(e.destinatario)}` : S(e.autor)) : (S(e.destinatario) ? `Mensagem dirigida a ${S(e.destinatario)}` : '');
        b7.push({ t: 'p', b: `Elemento ${num[e.id]}`, x: `${meta ? ' (' + meta + ')' : ''}: ${quem ? quem + (S(e.conteudo) ? ': ' : '.') : ''}${S(e.conteudo) ? '“' + S(e.conteudo) + '”.' : ''}` });
      });
    } else P('Nenhum elemento (mensagem ou evento) registrado', 'elementos');
    const cb = [];
    inv.forEach((p) => {
      const cs = est.condutas.filter((x) => x.pessoa === p.id && S(x.descricao));
      if (!cs.length) { P(`Conduta não descrita para ${S(p.nome)}`, 'condutas'); return; }
      cb.push({ t: 'p', b: S(p.nome) + ': ', x: cs.map((x) => {
        const ref = [x.data ? dataBr(x.data) : '', rotElementos((x.elementos || []).map((i) => num[i]).filter(Boolean))].filter(Boolean).join('; ');
        const d = fim(S(x.descricao));
        return ref ? d.replace(/([.!?…:;]["”)]?)$/, ` (${ref})$1`) : d;
      }).join(' ') });
    });
    if (cb.length) b7.push({ t: 'h', x: 'Condutas por investigado' }, ...cb);
    const arq = est.arquivos.filter((r) => S(r.nome) || S(r.hash));
    if (arq.length) {
      b7.push({ t: 'h', x: 'Arquivos examinados' });
      b7.push({ t: 'tab', cols: ['Elemento', 'Arquivo', 'Tipo', 'Tamanho', 'SHA-256'], w: [1.2, 2.4, 1.2, 1.2, 3.6], mono: [4],
        rows: arq.map((r) => [num[r.elemento] ? `Elemento ${num[r.elemento]}` : '—', S(r.nome) || '—', S(r.tipo) || '—', S(r.tamanho) || '—', S(r.hash) || '—']) });
      arq.filter((r) => r.figura).forEach((r) => b7.push({ t: 'fig', x: `[INSERIR FIGURA: ${num[r.elemento] ? 'Elemento ' + num[r.elemento] : 'Arquivo'} — ${S(r.nome)}]` }));
    }
    if (!b7.length) b7.push({ t: 'p', x: NI + '.' });
    sec('ANÁLISE TÉCNICA DA MATERIALIDADE', b7);

    const cn = est.conclusao;
    const nat = NATUREZA.filter((k) => cn.natureza.includes(k)).map((k) => ({ preliminar: 'preliminar', nao_exaustiva: 'não exaustiva', complementacao: 'sujeita a complementação por novas diligências' }[k]));
    const b8 = [];
    b8.push({ t: 'p', x: `Registra-se, em síntese, o conteúdo apurado até a presente data no âmbito do procedimento ${S(c.procedimento) || NI}${nat.length ? `, consignando-se que a análise é ${juntar(nat)}` : ''}.` });
    if (S(c.limitacoes)) b8.push({ t: 'p', x: 'Limitações: ' + fim(c.limitacoes) });
    const prov = cn.providencias.concat(S(cn.outras).split('\n').map(S).filter(Boolean));
    if (prov.length) { b8.push({ t: 'h', x: 'Providências recomendadas' }); prov.forEach((x) => b8.push({ t: 'li', x: fim(x) })); }
    else P('Nenhuma providência recomendada', 'conclusao');
    if (S(cn.medida_cautelar)) b8.push({ t: 'p', x: `Avaliação, pela autoridade competente, de medida cautelar: ${fim(cn.medida_cautelar)}` });
    sec('CONSIDERAÇÕES FINAIS', b8);

    sec('ENCERRAMENTO', [{ t: 'p', x: S(cn.encerramento) || D.encerramento_padrao }]);

    const abertura = [`INFORMAÇÃO DE POLÍCIA JUDICIÁRIA Nº ${S(c.numero) || '___'}`, 'Ao Delegado de Polícia Federal', val(c.autoridade, 'Autoridade policial', 'caso')];
    const fecho = ['É a informação.', [S(a.cidade), c.data ? dataBr(c.data) : ''].filter(Boolean).join(', ') || NI, S(a.nome) || NI,
      [S(a.cargo), S(a.matricula) && 'Matrícula ' + S(a.matricula)].filter(Boolean).join(' — ') || NI];
    if (!S(a.cidade)) P('Cidade/UF não informada', 'perfil');
    if (!S(a.cargo) || !S(a.matricula)) P('Cargo ou matrícula não informados', 'perfil');
    const redig = [c.descricao, c.delimitacao, c.metodologia, c.limitacoes, cn.outras, cn.medida_cautelar].concat(est.condutas.map((x) => x.descricao), est.diligencias.map((x) => x.resultado));
    if (redig.some((t) => D.termos_vedados.some((v) => S(t).toLowerCase().includes(v)))) P('Há menção a artigo, lei, crime ou tipificação em texto redigido — descreva a conduta pelos fatos', 'caso');
    const doc = { abertura, secoes, fecho, pendencias: pend };
    doc.texto = renderTexto(doc);
    return doc;
  }

  /* ---------- renderizadores ---------- */
  function renderTexto(doc) {
    const o = [...doc.abertura, ''];
    doc.secoes.forEach((s) => {
      o.push(`${s.n}. ${s.titulo}`, '');
      s.blocos.forEach((b, i) => {
        if (b.t === 'p') o.push((b.b || '') + b.x, '');
        else if (b.t === 'h') o.push(b.x, '');
        else if (b.t === 'li') { o.push('- ' + b.x); if (!s.blocos[i + 1] || s.blocos[i + 1].t !== 'li') o.push(''); }
        else if (b.t === 'fig') o.push(b.x, '');
        else if (b.t === 'kv') o.push(...b.rows.map((r) => `${r[0]}: ${r[1]}`), '');
        else if (b.t === 'tab') o.push(b.cols.join(' | '), ...b.rows.map((r) => r.join(' | ')), '');
      });
    });
    o.push(...doc.fecho);
    return o.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function renderHtml(doc) {
    const h = ['<div class="folha">'];
    h.push(`<p class="ab t">${esc(doc.abertura[0])}</p><p class="ab">${esc(doc.abertura[1])}</p><p class="ab">${esc(doc.abertura[2])}</p>`);
    doc.secoes.forEach((s) => {
      h.push(`<h3>${s.n}. ${esc(s.titulo)}</h3>`);
      s.blocos.forEach((b) => {
        if (b.t === 'p') h.push(`<p>${b.b ? '<b>' + esc(b.b) + '</b>' : ''}${esc(b.x)}</p>`);
        else if (b.t === 'h') h.push(`<h4>${esc(b.x)}</h4>`);
        else if (b.t === 'li') h.push(`<p class="li">• ${esc(b.x)}</p>`);
        else if (b.t === 'fig') h.push(`<p class="fig">${esc(b.x)}</p>`);
        else if (b.t === 'kv') h.push('<table class="kv">' + b.rows.map((r) => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('') + '</table>');
        else if (b.t === 'tab') h.push('<div class="rolar"><table><tr>' + b.cols.map((x) => `<th>${esc(x)}</th>`).join('') + '</tr>' +
          b.rows.map((r) => '<tr>' + r.map((x, i) => `<td${(b.mono || []).includes(i) ? ' class="mono"' : ''}>${esc(x)}</td>`).join('') + '</tr>').join('') + '</table></div>');
      });
    });
    h.push('<div class="fecho">' + doc.fecho.map((x) => `<p>${esc(x)}</p>`).join('') + '</div></div>');
    return h.join('');
  }

  const prompt = (doc) => D.prompt.join('\n') + '\n' + doc.texto;

  function exportar(estIn) {
    const est = normalizar(estIn), doc = compor(est), ord = ordenarElementos(est);
    return {
      app: 'Relatório policial Assistido por Inteligência Artificial - RAIA', versao_esquema: 2, exportado_em: new Date().toISOString(),
      caso: est.meta.nome || '', estado: est,
      ipj: { texto: doc.texto, abertura: doc.abertura, secoes: doc.secoes, fecho: doc.fecho, pendencias: doc.pendencias.map((p) => p.x) },
      elementos_ordem_cronologica: ord.lista.map((e) => ({ numero: ord.num[e.id], ...e })),
      blocos_juridicos: { selecionados: blocosEfetivos(est).map((b) => b.titulo), catalogo: D.blocos },
      prompt_copilot: { texto: prompt(doc) },
    };
  }

  /* ---------- conversa colada ---------- */
  const RX_A = /^\[?(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),?\s+(\d{1,2}:\d{2})(?::\d{2})?\]?\s*[-–]?\s*([^:]{1,60}?):\s?(.*)$/;
  const RX_B = /^\[?(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),?\s+(\d{1,2}:\d{2})(?::\d{2})?\]?\s*[-–]?\s*(.*)$/;
  function parseConversa(texto) {
    const out = []; let ult = null;
    const dt = (d, m, y) => `${y.length === 2 ? '20' + y : y}-${pad(+m)}-${pad(+d)}`;
    String(texto || '').replace(/[‎ ]/g, ' ').split(/\r?\n/).forEach((ln) => {
      let m = RX_A.exec(ln);
      if (m) { ult = { data: dt(m[1], m[2], m[3]), hora: m[4].padStart(5, '0'), autor: S(m[5]), conteudo: m[6] }; out.push(ult); return; }
      m = RX_B.exec(ln);
      if (m) { ult = { data: dt(m[1], m[2], m[3]), hora: m[4].padStart(5, '0'), autor: '', conteudo: S(m[5]) }; out.push(ult); return; }
      if (ult && ln.trim()) ult.conteudo += '\n' + ln;
    });
    return out.map((x) => ({ ...x, conteudo: S(x.conteudo) }));
  }

  /* ---------- SHA-256 incremental ---------- */
  const K = new Uint32Array(64), H0 = new Uint32Array(8);
  (function () {
    const pr = []; for (let n = 2; pr.length < 64; n++) if (pr.every((p) => n % p)) pr.push(n);
    pr.forEach((p, i) => { K[i] = Math.floor((Math.cbrt(p) % 1) * 4294967296); if (i < 8) H0[i] = Math.floor((Math.sqrt(p) % 1) * 4294967296); });
  })();
  function Sha() {
    const h = Uint32Array.from(H0), w = new Uint32Array(64), buf = new Uint8Array(64); let n = 0, total = 0;
    const rr = (x, k) => (x >>> k) | (x << (32 - k));
    function bloco(b, o) {
      for (let i = 0; i < 16; i++) w[i] = (b[o + 4 * i] << 24) | (b[o + 4 * i + 1] << 16) | (b[o + 4 * i + 2] << 8) | b[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], c = w[i - 2];
        w[i] = (w[i - 16] + (rr(a, 7) ^ rr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rr(c, 17) ^ rr(c, 19) ^ (c >>> 10))) | 0;
      }
      let a = h[0], b2 = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b2) ^ (a & c) ^ (b2 & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b2; b2 = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b2; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    }
    return {
      update(u8) {
        total += u8.length; let i = 0;
        if (n) { while (n < 64 && i < u8.length) buf[n++] = u8[i++]; if (n === 64) { bloco(buf, 0); n = 0; } }
        for (; i + 64 <= u8.length; i += 64) bloco(u8, i);
        while (i < u8.length) buf[n++] = u8[i++];
      },
      hex() {
        const bits = total * 8, r = new Uint8Array(((n + 9 + 63) >> 6) << 6); r.set(buf.subarray(0, n)); r[n] = 0x80;
        const dv = new DataView(r.buffer); dv.setUint32(r.length - 8, Math.floor(bits / 4294967296)); dv.setUint32(r.length - 4, bits >>> 0);
        for (let o = 0; o < r.length; o += 64) bloco(r, o);
        return Array.from(h, (x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
      },
    };
  }
  async function sha256Arquivo(file, progresso) {
    const sha = Sha(), T = 4 << 20;
    for (let o = 0; o < file.size; o += T) {
      sha.update(new Uint8Array(await file.slice(o, o + T).arrayBuffer()));
      if (progresso) progresso(Math.min(1, (o + T) / file.size));
    }
    return sha.hex();
  }
  const sha256Bytes = (u8) => { const s = Sha(); s.update(u8); return s.hex(); };
  function tamanhoTexto(b) {
    const f = (v, u) => v.toFixed(v < 10 ? 2 : 1).replace('.', ',') + ' ' + u;
    return b < 1024 ? b + ' bytes' : b < 1048576 ? f(b / 1024, 'KB') : b < 1073741824 ? f(b / 1048576, 'MB') : f(b / 1073741824, 'GB');
  }
  function tipoPorNome(nome) {
    const e = S((/\.([^.]+)$/.exec(nome) || [])[1]).toLowerCase();
    if (['mp4', 'mov', 'avi', 'mkv', 'webm', '3gp', 'wmv'].includes(e)) return 'Vídeo';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'bmp'].includes(e)) return 'Fotografia';
    if (['mp3', 'ogg', 'opus', 'wav', 'm4a', 'aac'].includes(e)) return 'Áudio';
    if (['pdf', 'doc', 'docx', 'odt', 'txt', 'rtf', 'xls', 'xlsx', 'csv'].includes(e)) return 'Documento';
    if (['zip', 'rar', '7z', 'json', 'db', 'sqlite'].includes(e)) return 'Banco de dados';
    return 'Outro';
  }

  root.RAIACore = { init, vazio, normalizar, compor, renderHtml, renderTexto, prompt, exportar, parseConversa, sha256Arquivo, sha256Bytes, tamanhoTexto, tipoPorNome,
    dataBr, hoje, uid, blocosEfetivos, opcoesNatureza, opcoesProvidencia, ordenarElementos, rotElementos, dados: () => D };
})(typeof window !== 'undefined' ? window : globalThis);
