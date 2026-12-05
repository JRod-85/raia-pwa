/* RAIA — gerador mínimo de .docx (sem dependências). Recebe o documento composto por RAIACore.compor. */
(function (root) {
  'use strict';
  const enc = new TextEncoder();
  const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const T = 9071; // largura útil (A4, margens 3 cm / 2 cm), em twips

  const run = (t, o = {}) => {
    const parts = String(t).split('\n');
    const rpr = (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : '') + (o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : '');
    return `<w:r>${rpr ? '<w:rPr>' + rpr + '</w:rPr>' : ''}` + parts.map((s, i) => (i ? '<w:br/>' : '') + `<w:t xml:space="preserve">${X(s)}</w:t>`).join('') + '</w:r>';
  };
  const par = (inner, o = {}) => `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${o.antes || 0}" w:after="${o.depois === undefined ? 120 : o.depois}" w:line="${o.linha || 276}" w:lineRule="auto"/>` +
    `${o.ind ? `<w:ind ${o.ind}/>` : ''}<w:jc w:val="${o.jc || 'both'}"/></w:pPr>${inner}</w:p>`;

  function celula(txt, w, o = {}) {
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fundo ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fundo}"/>` : ''}</w:tcPr>` +
      par(run(txt, { b: o.b, mono: o.mono, sz: o.sz || 18 }), { jc: 'left', depois: 40, antes: 40, linha: 240 }) + '</w:tc>';
  }
  function tabela(cols, rows, pesos, o = {}) {
    const soma = pesos.reduce((a, b) => a + b, 0), ws = pesos.map((p) => Math.floor((p / soma) * T));
    const borda = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('');
    let x = `<w:tbl><w:tblPr><w:tblW w:w="${T}" w:type="dxa"/><w:tblBorders>${borda}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid>${ws.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
    if (cols) x += `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${cols.map((c, i) => celula(c, ws[i], { fundo: 'D9D9D9', b: true })).join('')}</w:tr>`;
    rows.forEach((r) => { x += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => celula(c, ws[i], { mono: (o.mono || []).includes(i), sz: (o.mono || []).includes(i) ? 15 : 18, fundo: o.kv && i === 0 ? 'EDEDED' : '', b: o.kv && i === 0 })).join('')}</w:tr>`; });
    return x + '</w:tbl>' + par('', { depois: 120 });
  }

  function corpo(doc) {
    const o = [];
    doc.abertura.forEach((l, i) => o.push(par(run(l, { b: i === 0 }), { jc: 'center', depois: i === 2 ? 240 : 80 })));
    doc.secoes.forEach((s) => {
      o.push(par(run(`${s.n}. ${s.titulo}`, { b: true }), { jc: 'left', antes: 240, depois: 120, keep: true }));
      s.blocos.forEach((b) => {
        if (b.t === 'p') o.push(par((b.b ? run(b.b, { b: true }) : '') + run(b.x), { ind: 'w:firstLine="709"' }));
        else if (b.t === 'h') o.push(par(run(b.x, { b: true, i: true }), { jc: 'left', antes: 120, keep: true }));
        else if (b.t === 'li') o.push(par(run('•\t' + b.x), { ind: 'w:left="567" w:hanging="283"', depois: 60 }));
        else if (b.t === 'fig') o.push(par(run(b.x, { b: true }), { jc: 'center', antes: 120 }));
        else if (b.t === 'kv') o.push(tabela(null, b.rows, [2, 5], { kv: true }));
        else if (b.t === 'tab') o.push(tabela(b.cols, b.rows, b.w || b.cols.map(() => 1), { mono: b.mono }));
      });
    });
    o.push(par('', { depois: 240 }));
    doc.fecho.forEach((l, i) => o.push(par(run(l, { b: i === 2 }), { jc: i === 0 ? 'left' : 'center', depois: i === 1 ? 360 : 40, ind: i === 0 ? 'w:firstLine="709"' : '' })));
    return o.join('');
  }

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ARQ = (doc) => ({
    '[Content_Types].xml': HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels': HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/styles.xml': HEAD + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault></w:docDefaults>` +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>',
    'word/document.xml': HEAD + `<w:document ${NS}><w:body>${corpo(doc)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });

  /* zip sem compressão */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(arquivos) {
    const partes = [], central = []; let pos = 0;
    const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const [nome, conteudo] of Object.entries(arquivos)) {
      const nb = enc.encode(nome), db = enc.encode(conteudo), crc = crc32(db);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, db.length, true); lh.setUint32(22, db.length, true); lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
      partes.push(new Uint8Array(lh.buffer), nb, db);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, db.length, true); ch.setUint32(24, db.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, pos, true);
      central.push(new Uint8Array(ch.buffer), nb);
      pos += 30 + nb.length + db.length;
    }
    const tam = central.reduce((a, b) => a + b.length, 0), n = Object.keys(arquivos).length;
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, n, true); fim.setUint16(10, n, true); fim.setUint32(12, tam, true); fim.setUint32(16, pos, true);
    return new Blob([...partes, ...central, new Uint8Array(fim.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  root.RAIADocx = { gerar: (doc) => zip(ARQ(doc)), arquivos: ARQ, zip };
})(typeof window !== 'undefined' ? window : globalThis);
