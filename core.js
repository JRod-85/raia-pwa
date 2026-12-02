/* RAIA — núcleo de regras no navegador (porte fiel de raia/core.py).
 * Roda 100% no dispositivo: nenhuma informação é enviada a servidores. */
(function (root) {
  'use strict';
  let CFG = null;
  const TABELAS_ABA = ['diligencias', 'envolvidos', 'identificadores', 'mensagens', 'arquivos', 'condutas'];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const S = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const raw = (v) => (v === null || v === undefined ? '' : String(v));
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

  function init(cfg) { CFG = cfg; }
  const estadoVazio = () => clone(CFG.estado_vazio);

  // ------------------------------------------------------------ estado
  function mescla(dst, src) {
    for (const [k, v] of Object.entries(src || {})) {
      if (k in dst && isObj(dst[k]) && isObj(v)) mescla(dst[k], v); else dst[k] = v;
    }
  }
  function normalizar(estado) {
    const base = estadoVazio();
    if (!isObj(estado)) return base;
    const parcial = {};
    for (const [k, v] of Object.entries(estado)) if (!TABELAS_ABA.includes(k)) parcial[k] = clone(v);
    mescla(base, parcial);
    for (const aba of TABELAS_ABA) {
      const spec = CFG.tabelas[aba];
      base[aba] = (Array.isArray(estado[aba]) ? estado[aba] : []).slice(0, CFG.limites[aba]).map((lin0) => {
        const lin = isObj(lin0) ? lin0 : {};
        const o = {};
        for (const c of spec.campos) o[c.k] = c.tipo === 'textarea' ? raw(lin[c.k]) : S(lin[c.k]);
        return o;
      });
    }
    const nb = CFG.limites.blocos;
    let bl = (Array.isArray(base.documento.blocos) ? base.documento.blocos : []).map((b) => (isObj(b) ? b : {})).slice(0, nb);
    while (bl.length < nb) bl.push({});
    base.documento.blocos = bl.map((b) => ({ titulo: S(b.titulo), texto: raw(b.texto) }));
    const np = CFG.limites.providencias;
    let pv = (Array.isArray(base.conclusao.providencias) ? base.conclusao.providencias : []).map((p) => (isObj(p) ? p : {})).slice(0, np);
    while (pv.length < np) pv.push({});
    base.conclusao.providencias = pv.map((p) => ({ providencia: S(p.providencia), detalhe: raw(p.detalhe) }));
    return base;
  }

  // ------------------------------------------------------------ listas
  function listasEfetivas(estado) {
    const p = estado.listas;
    if (isObj(p) && p.listas && p.cascatas) return { listas: p.listas, cascatas: p.cascatas };
    return { listas: clone(CFG.listas), cascatas: clone(CFG.cascatas) };
  }
  function temaTexto(estado, ls) {
    const t = S(estado.documento.tematica);
    if (!t) return '';
    const i = ls.listas.tematica.indexOf(t);
    return i >= 0 && ls.listas.tema_texto[i] !== undefined ? ls.listas.tema_texto[i] : '';
  }
  function textoBloco(titulo, proprio) {
    titulo = S(titulo);
    const b = CFG.blocos.find((x) => x.titulo === titulo);
    if (b) return [b.texto, 'catalogo'];
    return S(proprio) || titulo ? [proprio, 'proprio'] : ['', ''];
  }

  // ------------------------------------------------------------ IDs e situação
  const ativa = (aba, lin) => CFG.tabelas[aba].chave_ativa.some((k) => S(lin[k]));
  const pad = (n) => String(n).padStart(2, '0');
  function gerarIds(estado) {
    const ids = {};
    for (const aba of TABELAS_ABA) {
      const spec = CFG.tabelas[aba]; const out = []; let cont = 0, ci = 0, cv = 0;
      for (const lin of estado[aba]) {
        if (aba === 'envolvidos') {
          const c = S(lin.classificacao);
          if (c === 'Investigado') { ci++; out.push('INV_' + pad(ci)); }
          else if (c) { cv++; out.push('VITIMA_' + pad(cv)); } else out.push('');
        } else if (ativa(aba, lin)) { cont++; out.push(spec.prefixo + pad(cont)); } else out.push('');
      }
      ids[aba] = out;
    }
    return ids;
  }
  function situacaoLinhas(estado, ids) {
    const sit = {};
    const idsEnv = new Set(ids.envolvidos.filter(Boolean));
    const idsEle = new Set(ids.mensagens.filter(Boolean));
    sit.diligencias = estado.diligencias.map((l) => (!ativa('diligencias', l) ? '' : !(S(l.data) && S(l.diligencia) && S(l.situacao)) ? 'Incompleto' : '✓'));
    sit.envolvidos = estado.envolvidos.map((l) => {
      const c = S(l.classificacao);
      if (!c) return '';
      return !S(l.nome) || !S(l.fundamentos) || (c === 'Vítima' && !S(l.idade)) ? 'Incompleto' : '✓';
    });
    sit.identificadores = estado.identificadores.map((l) => {
      if (!ativa('identificadores', l)) return '';
      if (!S(l.tipo) || !S(l.valor)) return 'Incompleto';
      if (!S(l.atribuido) && S(l.tipo) !== 'Grupo / canal') return 'Sem vínculo';
      if ((S(l.nivel) || S(l.confianca)) && !S(l.base)) return 'Sem base';
      return '✓';
    });
    sit.mensagens = estado.mensagens.map((l) => {
      if (!ativa('mensagens', l)) return '';
      if (!S(l.data) || !S(l.conteudo)) return 'Incompleto';
      const a = S(l.autor);
      return (a.startsWith('INV_') || a.startsWith('VITIMA_')) && !idsEnv.has(a) ? 'ID inexistente' : '✓';
    });
    sit.arquivos = estado.arquivos.map((l) => {
      if (!ativa('arquivos', l)) return '';
      if (!(S(l.elemento) && S(l.nome) && S(l.descricao))) return 'Incompleto';
      if (!idsEle.has(S(l.elemento))) return 'Elemento inexistente';
      return !S(l.hash) ? 'Sem hash' : '✓';
    });
    sit.condutas = estado.condutas.map((l) => (!ativa('condutas', l) ? '' : !(S(l.inv1) && S(l.descricao) && S(l.suporte)) ? 'Incompleto' : '✓'));
    return sit;
  }
  const contemVedado = (t) => { const x = S(t).toLowerCase(); return CFG.termos_vedados.some((v) => x.includes(v)); };

  function situacaoCampos(estado, blocosEf) {
    const d = estado.documento, f = estado.fatos, c = estado.conclusao;
    const od = ['numero', 'autoridade', 'procedimento', 'unidade', 'analista', 'cargo', 'matricula', 'cidade', 'data', 'tematica', 'sigilo'];
    const of = ['origem', 'periodo_inicio', 'periodo_fim', 'plataforma', 'localidade', 'natureza', 'descricao'];
    const sit = { documento: {}, fatos: {} };
    od.forEach((k) => { sit.documento[k] = !S(d[k]) ? 'Pendente' : '✓'; });
    of.forEach((k) => { sit.fatos[k] = !S(f[k]) ? 'Pendente' : '✓'; });
    sit.blocos = blocosEf.map((b) => (!b.titulo && !b.texto ? '' : !b.titulo || !b.texto ? 'Incompleto' : '✓'));
    sit.providencias = c.providencias.map((p) => (!S(p.providencia) && !S(p.detalhe) ? '' : !S(p.providencia) ? 'Incompleto' : '✓'));
    return sit;
  }

  // ------------------------------------------------------------ Conferência
  function conferencia(estado, ids, sl, sc, blocosEf) {
    const d = estado.documento, f = estado.fatos;
    const n = (lst, ...vals) => lst.filter((x) => vals.includes(x)).length;
    const linhas = [];
    const add = (aba, verif, qtde, ruim) => linhas.push({ n: linhas.length + 1, aba, verificacao: verif, qtde: Math.trunc(qtde), resultado: qtde === 0 ? 'OK' : ruim });
    const ini = S(f.periodo_inicio), fim = S(f.periodo_fim), emi = S(d.data);
    add('1 Documento', 'Campos obrigatórios pendentes ou incompletos', n([...Object.values(sc.documento), ...sc.blocos], 'Pendente', 'Incompleto'), 'Pendente');
    add('2 Fatos', 'Campos obrigatórios pendentes', n(Object.values(sc.fatos), 'Pendente'), 'Pendente');
    add('2 Fatos', 'Período dos fatos com data final anterior à inicial', ini && fim && fim < ini ? 1 : 0, 'Pendente');
    add('1 Documento', 'Data de emissão anterior ao fim do período dos fatos', emi && fim && emi < fim ? 1 : 0, 'Atenção');
    add('1 Documento', 'Contextualização sem nenhum bloco institucional informado', blocosEf.every((b) => !b.titulo && !b.texto) ? 1 : 0, 'Atenção');
    add('3 Diligências', 'Nenhuma diligência registrada', ids.diligencias.some(Boolean) ? 0 : 1, 'Atenção');
    add('3 Diligências', 'Diligências incompletas', n(sl.diligencias, 'Incompleto'), 'Pendente');
    add('4 Envolvidos', 'Nenhum investigado cadastrado', estado.envolvidos.some((e) => S(e.classificacao) === 'Investigado') ? 0 : 1, 'Pendente');
    add('4 Envolvidos', 'Envolvidos com cadastro incompleto', n(sl.envolvidos, 'Incompleto'), 'Pendente');
    add('5 Identificadores', 'Identificadores incompletos', n(sl.identificadores, 'Incompleto'), 'Pendente');
    add('5 Identificadores', 'Identificadores sem vínculo a investigado ou sem base de atribuição', n(sl.identificadores, 'Sem vínculo', 'Sem base'), 'Atenção');
    add('6 Mensagens e Eventos', 'Nenhum elemento registrado', ids.mensagens.some(Boolean) ? 0 : 1, 'Pendente');
    add('6 Mensagens e Eventos', 'Elementos incompletos ou com autor inexistente no cadastro', n(sl.mensagens, 'Incompleto', 'ID inexistente'), 'Pendente');
    let fora = 0;
    if (ini && fim) fora = estado.mensagens.filter((m) => S(m.data) && (S(m.data) < ini || S(m.data) > fim)).length;
    add('6 Mensagens e Eventos', 'Elementos com data fora do período dos fatos', fora, 'Atenção');
    add('7 Arquivos e Mídias', 'Arquivos incompletos ou vinculados a elemento inexistente', n(sl.arquivos, 'Incompleto', 'Elemento inexistente'), 'Pendente');
    add('7 Arquivos e Mídias', 'Arquivos sem hash informado', n(sl.arquivos, 'Sem hash'), 'Atenção');
    add('8 Condutas', 'Nenhuma conduta registrada', ids.condutas.some(Boolean) ? 0 : 1, 'Pendente');
    add('8 Condutas', 'Condutas incompletas (sem investigado, descrição ou elementos de suporte)', n(sl.condutas, 'Incompleto'), 'Pendente');
    const ved = (contemVedado(f.descricao) ? 1 : 0) + (contemVedado(f.delimitacao) ? 1 : 0)
      + estado.condutas.filter((x) => contemVedado(x.descricao)).length + estado.arquivos.filter((x) => contemVedado(x.descricao)).length
      + estado.mensagens.filter((x) => contemVedado(x.contexto)).length + estado.diligencias.filter((x) => contemVedado(x.diligencia)).length
      + estado.diligencias.filter((x) => contemVedado(x.resultado)).length;
    add('2 Fatos', 'Menção a artigo, lei, crime ou tipificação em textos redigidos pelo analista', ved, 'Atenção');
    add('9 Conclusão', 'Providências recomendadas incompletas', n(sc.providencias, 'Incompleto'), 'Pendente');
    add('9 Conclusão', 'Nenhuma providência recomendada', estado.conclusao.providencias.some((p) => S(p.providencia)) ? 0 : 1, 'Atenção');
    return { linhas, pendencias: linhas.filter((x) => x.resultado === 'Pendente').length, atencoes: linhas.filter((x) => x.resultado === 'Atenção').length };
  }

  function painelInicio(estado, ids, conf) {
    const env = estado.envolvidos;
    const cnt = (a) => ids[a].filter(Boolean).length;
    const contagens = {
      'Investigados': env.filter((e) => S(e.classificacao) === 'Investigado').length,
      'Vítimas': env.filter((e) => S(e.classificacao) === 'Vítima').length,
      'Identificadores': cnt('identificadores'), 'Diligências': cnt('diligencias'), 'Elementos': cnt('mensagens'),
      'Arquivos': cnt('arquivos'), 'Condutas': cnt('condutas'),
      'Providências': estado.conclusao.providencias.filter((p) => S(p.providencia)).length,
    };
    const abas = {};
    for (const [id, titulo] of CFG.mapa) {
      if (['conferencia', 'prompts', 'blocos'].includes(id)) { abas[id] = '—'; continue; }
      const rs = conf.linhas.filter((x) => x.aba === titulo).map((x) => x.resultado);
      abas[id] = rs.includes('Pendente') ? 'Pendente' : rs.includes('Atenção') ? 'Atenção' : '✓';
    }
    const banner = conf.pendencias > 0 ? { nivel: 'pendente', texto: `● ${conf.pendencias} pendência(s) impeditiva(s) — resolver antes de acionar o Copilot` }
      : conf.atencoes > 0 ? { nivel: 'atencao', texto: `● Apto, com ${conf.atencoes} ponto(s) de atenção — avaliar na aba Conferência` }
        : { nivel: 'ok', texto: '✓ Dados prontos para o Copilot' };
    return { contagens, abas, banner };
  }

  // ------------------------------------------------------------ datas, fecho, prompts
  function dataBr(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(S(iso));
    if (!m) return S(iso);
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? `${m[3]}/${m[2]}/${m[1]}` : S(iso);
  }
  function fecho(estado) {
    const d = estado.documento;
    return {
      local_data: !(S(d.cidade) && S(d.data)) ? '' : `${S(d.cidade)}, ${dataBr(d.data)}`,
      signatario: S(d.analista),
      cargo_matricula: !S(d.cargo) ? '' : S(d.cargo) + (S(d.matricula) ? ` – Matrícula ${S(d.matricula)}` : ''),
    };
  }
  const tamanhoTexto = (t) => { const ls = t.split('\n'); return ls.reduce((a, l) => a + [...l].length, 0) + ls.length; };
  function promptsEfetivos(estado) {
    return CFG.prompts.map((p) => {
      const base = p.linhas.join('\n');
      let texto = base, editado = false;
      if (S(estado.prompts[p.id])) { texto = estado.prompts[p.id]; editado = texto !== base; }
      let gerado = texto;
      if (p.id === 'prompt3') {
        const sec = S(estado.prompt3.secao), aj = S(estado.prompt3.ajuste);
        if (sec) gerado = gerado.replace('[NÚMERO E TÍTULO DA SEÇÃO]', () => sec);
        if (aj) gerado = gerado.replace('[DESCREVER O AJUSTE DE FORMA OBJETIVA, SEM ACRESCENTAR FATOS]', () => aj);
      }
      const tamanho = tamanhoTexto(gerado);
      return {
        id: p.id, titulo: p.titulo,
        intro: (p.intro || '').replace(/\s*Intervalo a copiar:[^.]*\.\s*$/, '').replace('Anexar o arquivo ao Copilot', 'Anexar o arquivo JSON exportado ao Copilot'),
        texto: gerado, texto_base: base, editado, tamanho, limite_excedido: tamanho > 8000,
      };
    });
  }

  // ------------------------------------------------------------ cálculo geral
  function calcular(estadoIn) {
    const estado = normalizar(estadoIn);
    const ls = listasEfetivas(estado);
    const ids = gerarIds(estado);
    const sl = situacaoLinhas(estado, ids);
    const blocosEf = estado.documento.blocos.map((b) => { const [txt, origem] = textoBloco(b.titulo, b.texto); return { titulo: S(b.titulo), texto: txt, origem }; });
    const sc = situacaoCampos(estado, blocosEf);
    const conf = conferencia(estado, ids, sl, sc, blocosEf);
    const inicio = painelInicio(estado, ids, conf);
    const ctx = { investigados: [], vitimas: [], elementos: ids.mensagens.filter(Boolean) };
    ids.envolvidos.forEach((i, k) => {
      if (i.startsWith('INV_')) ctx.investigados.push({ id: i, nome: S(estado.envolvidos[k].nome) });
      else if (i) ctx.vitimas.push({ id: i, nome: S(estado.envolvidos[k].nome) });
    });
    ctx.envolvidos = [...ctx.investigados, ...ctx.vitimas];
    const tem = S(estado.documento.tematica);
    return {
      ids, situacao_linhas: sl, situacao_campos: sc, ctx, tema_texto: temaTexto(estado, ls), blocos: blocosEf,
      blocos_previstos: ls.cascatas.bloco[tem] || [], conferencia: conf, inicio, fecho: fecho(estado), prompts: promptsEfetivos(estado),
    };
  }

  // ------------------------------------------------------------ remoção com remapeamento
  function removerLinha(estadoIn, aba, indice) {
    const estado = normalizar(estadoIn);
    if (!TABELAS_ABA.includes(aba) || !(indice >= 0 && indice < estado[aba].length)) return estado;
    const ant = gerarIds(estado);
    estado[aba].splice(indice, 1);
    const nov = gerarIds(estado);
    const mapa = (a) => {
      let antigos = ant[a];
      if (a === aba) antigos = [...antigos.slice(0, indice), ...antigos.slice(indice + 1)];
      const m = {};
      antigos.forEach((x, i) => { if (x) m[x] = nov[a][i]; });
      if (a === aba) m[ant[a][indice]] = '';
      return m;
    };
    if (aba === 'envolvidos') {
      const m = mapa('envolvidos'); const rem = (v) => (S(v) in m ? m[S(v)] : v);
      estado.identificadores.forEach((l) => { l.atribuido = rem(l.atribuido); });
      estado.mensagens.forEach((l) => { l.autor = rem(l.autor); l.destinatario = rem(l.destinatario); });
      estado.condutas.forEach((l) => ['inv1', 'inv2', 'inv3', 'vit1', 'vit2'].forEach((k) => { l[k] = rem(l[k]); }));
    } else if (aba === 'mensagens') {
      const m = mapa('mensagens');
      estado.arquivos.forEach((l) => { const v = S(l.elemento); if (v in m) l.elemento = m[v]; });
      estado.condutas.forEach((l) => {
        const t = l.suporte.replace(/\bE\d+\b/g, (x) => (x in m ? m[x] : x));
        l.suporte = t.replace(/(;\s*){2,}/g, '; ').replace(/^[ ;]+|[ ;]+$/g, '');
      });
    }
    return estado;
  }

  // ------------------------------------------------------------ exportação
  function isoLocal() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0'), off = -d.getTimezoneOffset(), s = off >= 0 ? '+' : '-', a = Math.abs(off);
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${s}${p(Math.floor(a / 60))}:${p(a % 60)}`;
  }
  const dBr = (v) => (v ? dataBr(v) : '');
  function exportar(estadoIn) {
    const estado = normalizar(estadoIn);
    const c = calcular(estado);
    const { ids, situacao_linhas: sl } = c;
    const d = estado.documento, f = estado.fatos, cc = estado.conclusao;
    const ls = listasEfetivas(estado);
    const nomes = {}; c.ctx.envolvidos.forEach((i) => { nomes[i.id] = i.nome; });
    const titulos = Object.fromEntries(CFG.abas.map((a) => [a.id, a.titulo]));
    const abas = {};
    abas['Início'] = { titulo: 'IPJ · Planilha-fonte para redação assistida', situacao: c.inicio.banner.texto, contagens: c.inicio.contagens,
      situacao_por_aba: Object.fromEntries(Object.entries(c.inicio.abas).map(([k, v]) => [titulos[k], v])) };
    abas['1 Documento'] = {
      'A · Cabeçalho e dados do documento (seção 1)': {
        'Número da IPJ': d.numero, 'Autoridade policial destinatária': d.autoridade, 'Procedimento': d.procedimento, 'Unidade': d.unidade,
        'Analista': d.analista, 'Cargo do analista': d.cargo, 'Matrícula': d.matricula, 'Cidade / UF de emissão': d.cidade,
        'Data do documento': dBr(d.data), 'Temática': d.tematica, 'Sigilo': d.sigilo },
      'B · Apresentação (seção 2)': { 'Temática por extenso (usada no texto)': c.tema_texto },
      'C · Contextualização (seção 3) — blocos jurídicos': c.blocos.map((b, i) => ({ 'Bloco jurídico': b.titulo, 'Texto institucional': b.texto, 'Situação': c.situacao_campos.blocos[i] })).filter((_, i) => c.blocos[i].titulo || c.blocos[i].texto),
    };
    abas['2 Fatos'] = {
      'A · Origem e circunstâncias': {
        'Origem da comunicação': f.origem, 'Identificação da comunicação': f.identificacao, 'Data de recebimento': dBr(f.data_recebimento),
        'Período dos fatos — início': dBr(f.periodo_inicio), 'Período dos fatos — fim': dBr(f.periodo_fim), 'Plataforma principal': f.plataforma,
        'Ambiente': f.ambiente, 'Localidade aparente': f.localidade, 'Natureza da ocorrência': f.natureza },
      'B · Descrição dos fatos': { 'Descrição dos fatos': f.descricao },
      'C · Delimitação e metodologia (seção 7)': { 'Delimitação do recorte analisado': f.delimitacao, 'Metodologia e ferramentas': f.metodologia, 'Limitações conhecidas': f.limitacoes },
    };
    const chaveAba = { diligencias: '3 Diligências', envolvidos: '4 Envolvidos', identificadores: '5 Identificadores', mensagens: '6 Mensagens e Eventos', arquivos: '7 Arquivos e Mídias', condutas: '8 Condutas' };
    const refs = ['atribuido', 'autor', 'destinatario', 'inv1', 'inv2', 'inv3', 'vit1', 'vit2'];
    for (const [aba, titulo] of Object.entries(chaveAba)) {
      const regs = [];
      estado[aba].forEach((lin, i) => {
        if (!ids[aba][i]) return;
        const r = {};
        for (const [rot, k] of CFG.colunas_exportacao[aba]) r[rot] = k === null ? ids[aba][i] : (CFG.datas.includes(k) && S(lin[k]) ? dataBr(lin[k]) : lin[k]);
        r['Conferência'] = sl[aba][i];
        if (['identificadores', 'mensagens', 'condutas'].includes(aba)) {
          for (const [rot, k] of CFG.colunas_exportacao[aba]) if (refs.includes(k) && nomes[S(lin[k])]) r[`${rot} — nome`] = nomes[S(lin[k])];
        }
        regs.push(r);
      });
      abas[titulo] = regs;
    }
    abas['9 Conclusão'] = {
      'A · Parâmetros das considerações finais': { 'Análise preliminar': cc.preliminar, 'Análise não exaustiva': cc.nao_exaustiva,
        'Sujeita a complementação por novas diligências': cc.complementacao, 'Limitações adicionais': cc.limitacoes },
      'B · Providências recomendadas (lista da seção 8)': cc.providencias.map((p, i) => ({ 'Providência recomendada': p.providencia, 'Detalhamento': p.detalhe, 'Situação': c.situacao_campos.providencias[i] })).filter((x) => x['Situação']),
      'Medida cautelar a ser avaliada pela autoridade': cc.medida_cautelar,
      'C · Encerramento (seção 9) e fecho': { 'Texto de encerramento': cc.encerramento, 'Local e data': c.fecho.local_data, 'Signatário': c.fecho.signatario, 'Cargo e matrícula': c.fecho.cargo_matricula },
    };
    abas['Conferência'] = {
      linhas: c.conferencia.linhas.map((x) => ({ '#': x.n, 'Aba': x.aba, 'Verificação': x.verificacao, 'Qtde': x.qtde, 'Resultado': x.resultado })),
      'Total de pendências impeditivas': c.conferencia.pendencias, 'Total de pontos de atenção': c.conferencia.atencoes,
    };
    abas['Prompt Copilot'] = {};
    c.prompts.forEach((p) => { abas['Prompt Copilot'][p.id.replace('prompt', 'Prompt ')] = { 'título': p.titulo, 'orientação': p.intro, texto: p.texto, tamanho_aproximado: p.tamanho }; });
    abas['Prompt Copilot']['Observação'] = CFG.obs_prompts;
    abas['Blocos Jurídicos'] = CFG.blocos.map((b) => ({ 'Título do bloco': b.titulo, 'Texto institucional (reproduzido na seção 3)': b.texto, 'Uso usual nas temáticas': b.uso.join('; ') || '—' }));
    abas['Listas'] = { listas: ls.listas, cascatas: ls.cascatas };
    const bruto = {}; for (const [k, v] of Object.entries(estado)) if (k !== 'meta') bruto[k] = v;
    return { aplicacao: CFG.nome, versao_esquema: CFG.versao_esquema, exportado_em: isoLocal(), caso: estado.meta.nome || '', abas, estado: bruto };
  }

  function estadoDeArquivo(obj) {
    if (isObj(obj) && isObj(obj.estado)) {
      const meta = obj.meta || { nome: obj.caso || '' };
      return normalizar({ ...obj.estado, meta: { ...(obj.estado.meta || {}), ...meta } });
    }
    return normalizar(obj);
  }

  root.RAIACore = { init, estadoVazio, normalizar, calcular, removerLinha, exportar, estadoDeArquivo, gerarIds, dataBr };
  if (typeof module !== 'undefined') module.exports = root.RAIACore;
})(typeof window !== 'undefined' ? window : globalThis);
