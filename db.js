/* RAIA — armazenamento local (IndexedDB). Os casos ficam somente neste dispositivo/navegador. */
(function (root) {
  'use strict';
  const NOME = 'raia', LOJA = 'casos';
  let dbp = null;
  function abrirDb() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const rq = indexedDB.open(NOME, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(LOJA, { keyPath: 'arquivo' });
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return dbp;
  }
  async function tx(modo, fn) {
    const db = await abrirDb();
    return new Promise((res, rej) => {
      const t = db.transaction(LOJA, modo); const st = t.objectStore(LOJA);
      const r = fn(st);
      t.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
      t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  const slug = (n) => (n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+|[._-]+$/g, '').slice(0, 80) || 'caso');
  const agora = () => RAIACore_isoLocal();
  function RAIACore_isoLocal() { return new Date().toISOString(); }

  async function listar() {
    const todos = (await tx('readonly', (s) => s.getAll())) || [];
    return todos.sort((a, b) => (b.meta.salvo_em || '').localeCompare(a.meta.salvo_em || ''))
      .map((r) => ({ arquivo: r.arquivo, nome: r.meta.nome || r.arquivo, salvo_em: r.meta.salvo_em || '', procedimento: ((r.estado.caso || r.estado.documento || {}).procedimento) || '', numero: ((r.estado.caso || r.estado.documento || {}).numero) || '' }));
  }
  async function obter(arquivo) { return tx('readonly', (s) => s.get(arquivo)); }
  async function salvar(estado, arquivo) {
    const est = RAIACore.normalizar(estado);
    est.meta.nome = (est.meta.nome || '').trim() || 'Caso sem nome';
    est.meta.salvo_em = agora();
    if (!est.meta.criado_em) est.meta.criado_em = est.meta.salvo_em;
    let chave = arquivo;
    if (!chave) {                       // caso novo: nunca sobrescreve outro caso de mesmo nome
      const existentes = new Set((await listar()).map((c) => c.arquivo));
      const base = slug(est.meta.nome); chave = base; let n = 2;
      while (existentes.has(chave)) chave = base + '-' + n++;
    }
    const { meta, ...resto } = est;
    await tx('readwrite', (s) => s.put({ arquivo: chave, meta, estado: resto }));
    return { arquivo: chave, salvo_em: meta.salvo_em, estado: est };
  }
  async function abrir(arquivo) {
    const r = await obter(arquivo);
    if (!r) throw new Error('caso não encontrado');
    return RAIACore.normalizar({ ...r.estado, meta: r.meta });
  }
  async function excluir(arquivo) { await tx('readwrite', (s) => s.delete(arquivo)); }
  async function todos() { return (await tx('readonly', (s) => s.getAll())) || []; }
  root.RAIADB = { listar, salvar, abrir, excluir, todos };
})(window);
