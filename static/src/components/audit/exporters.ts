import type { AuditReport } from './types';

const download = (name: string, content: string, type: string) => downloadBlob(name, new Blob([content], { type: `${type};charset=utf-8` }));

const downloadBlob = (name: string, blob: Blob) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Neutralise spreadsheet formula injection: cells starting with = + - @ (or control chars) are prefixed with an apostrophe.
 *  Legitimate numbers (e.g. -12.5 or +55) are left untouched. */
export const safeCell = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  let s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return s;
};

// UTF-8 BOM so Excel opens accents correctly; ';' is the Excel delimiter in pt-BR locales, ',' elsewhere.
export const csv = (rows: unknown[][], delimiter = ';') =>
  '\ufeff' + rows.map((r) => r.map((v) => `"${safeCell(v).replace(/"/g, '""')}"`).join(delimiter)).join('\r\n');

const host = (r: AuditReport) => {
  try { return new URL(r.target?.final_url || r.target?.url || r.target?.input_url || '').hostname.replace(/[^a-z0-9.-]/gi, '_'); } catch { return 'auditoria'; }
};

const pt = (lang: string) => lang === 'pt-BR';
const delim = (lang: string) => (pt(lang) ? ';' : ',');

export const exportJson = (r: AuditReport) =>
  download(`datatrust-${host(r)}-${r.audit_id || r.scan_id}.json`, JSON.stringify(r, null, 2), 'application/json');

export const exportFindingsCsv = (r: AuditReport, lang = 'pt-BR') =>
  download(`datatrust-${host(r)}-achados.csv`, csv([
    pt(lang) ? ['id', 'regra', 'titulo', 'estado', 'prioridade', 'confianca', 'categoria', 'responsavel_sugerido', 'evidencias', 'paginas', 'o_que_encontramos', 'o_que_pedir']
      : ['id', 'rule_id', 'title', 'status', 'priority', 'confidence', 'category', 'suggested_owner', 'evidence_ids', 'pages', 'what_we_found', 'what_to_ask'],
    ...r.findings.map((f) => [f.id, f.rule_id, f.localized?.title ?? f.title, f.localized?.status_label ?? f.status, f.localized?.priority ?? f.severity,
      f.confidence, f.category, f.localized?.owner_label ?? '', f.evidence_ids.join(' '), f.pages.join(' '), f.localized?.found ?? f.description, f.localized?.ask ?? '']),
  ], delim(lang)), 'text/csv');

export const exportEvidenceCsv = (r: AuditReport, lang = 'pt-BR') =>
  download(`datatrust-${host(r)}-evidencias.csv`, csv([
    pt(lang) ? ['id', 'tipo', 'fase', 'pagina', 'horario', 't_ms', 'confianca', 'fornecedor', 'url_ou_script', 'dominio', 'terceiro', 'depois_do_clique', 'linha_html', 'cookie', 'dominio_cookie', 'chave_storage', 'mascarado']
      : ['id', 'source_type', 'phase', 'page_url', 'timestamp', 't_ms', 'confidence', 'vendor', 'request_url', 'domain', 'third_party', 'after_interaction', 'html_line', 'cookie_name', 'cookie_domain', 'storage_key', 'redacted'],
    ...r.evidence.map((e) => [e.id, e.source_type, e.phase, e.page_url, e.timestamp, e.t_ms, e.confidence, e.vendor_hint,
      e.request_url || e.script_url, e.domain, e.third_party, e.after_interaction, e.html_line, e.cookie_name, e.cookie_domain, e.storage_key, e.redaction?.redacted ?? false]),
  ], delim(lang)), 'text/csv');

export const summaryText = (r: AuditReport, lang = 'pt-BR') => {
  const o = r.scores?.overall;
  const L = pt(lang);
  const v = r.visibility;
  const vf = v?.lists?.findings;
  // exports carry only the records the server released; the line states the plan visibility explicitly
  const visLine = v ? (L ? `Visibilidade do plano: ${v.percent}% — ${vf ? `${vf.released} de ${vf.total} achados` : `${v.released_details} de ${v.total_details} detalhes`}`
    : `Plan visibility: ${v.percent}% — ${vf ? `${vf.released} of ${vf.total} findings` : `${v.released_details} of ${v.total_details} details`}`) : null;
  return [
    `DataTrust Audit — ${r.target?.final_url || r.target?.url}`,
    `${L ? 'auditoria' : 'audit'}: ${r.audit_id || r.scan_id} | ${L ? 'estado' : 'status'}: ${r.status} | ${L ? 'motor' : 'engine'} ${r.engine_version} | ${L ? 'pontuação' : 'scoring'} ${r.scoring_version}`,
    `${L ? 'Nota' : 'Score'}: ${o?.score ?? (L ? 'N/D' : 'N/A')}${o?.score == null && o?.null_reason ? ` (${o.null_reason})` : ''}`,
    ...(visLine ? [visLine] : []),
    '',
    ...r.findings.map((f) => `[${f.id}] [${f.localized?.status_label ?? f.status}] [${f.localized?.priority ?? f.severity}] ${f.localized?.title ?? f.title} — ${L ? 'evidências' : 'evidence'}: ${f.evidence_ids.slice(0, 8).join(', ') || (L ? 'nenhuma' : 'none')}`),
    '',
    r.disclaimer || '',
  ].join('\n');
};

// ── Excel and PDF (libraries loaded only when used, so the report page stays light) ──────────────
const findingRows = (r: AuditReport, lang: string) => [
  pt(lang) ? ['ID', 'Regra', 'Título', 'Estado', 'Prioridade', 'Confiança', 'Categoria', 'Responsável sugerido', 'Evidências', 'Páginas', 'O que encontramos', 'O que pedir']
    : ['ID', 'Rule', 'Title', 'Status', 'Priority', 'Confidence', 'Category', 'Suggested owner', 'Evidence', 'Pages', 'What we found', 'What to ask'],
  ...r.findings.map((f) => [f.id, f.rule_id, f.localized?.title ?? f.title, f.localized?.status_label ?? f.status, f.localized?.priority ?? f.severity,
    f.confidence, f.category, f.localized?.owner_label ?? '', f.evidence_ids.join(' '), f.pages.join(' '), f.localized?.found ?? f.description, f.localized?.ask ?? '']),
];

const evidenceRows = (r: AuditReport, lang: string) => [
  pt(lang) ? ['ID', 'Tipo', 'Fase', 'Página', 'Horário', 'Fornecedor', 'URL ou script', 'Domínio', 'Terceiro', 'Depois do clique', 'Cookie', 'Chave de storage', 'Mascarado']
    : ['ID', 'Type', 'Phase', 'Page', 'Timestamp', 'Vendor', 'Request or script', 'Domain', 'Third party', 'After interaction', 'Cookie', 'Storage key', 'Redacted'],
  ...r.evidence.map((e) => [e.id, e.source_type, e.phase, e.page_url, e.timestamp, e.vendor_hint, e.request_url || e.script_url, e.domain,
    e.third_party, e.after_interaction, e.cookie_name, e.storage_key, e.redaction?.redacted ?? false]),
];

/** Every cell is written as text (or number/boolean) after safeCell: no formulas reach the workbook. */
const sheetCells = (rows: unknown[][]) => rows.map((row) => row.map((v) => (typeof v === 'number' || typeof v === 'boolean' ? v : safeCell(v))));

export async function exportXlsx(r: AuditReport, lang = 'pt-BR') {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const summary = summaryText(r, lang).split('\n').map((line) => [line]);
  const add = (rows: unknown[][], name: string, widths: number[]) => {
    const ws = XLSX.utils.aoa_to_sheet(sheetCells(rows));
    ws['!cols'] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add(summary, pt(lang) ? 'Resumo' : 'Summary', [120]);
  add(findingRows(r, lang), pt(lang) ? 'Achados' : 'Findings', [10, 24, 50, 16, 12, 12, 16, 20, 24, 40, 60, 60]);
  add(evidenceRows(r, lang), pt(lang) ? 'Evidências' : 'Evidence', [10, 14, 10, 40, 22, 16, 60, 24, 10, 12, 20, 20, 10]);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true }) as ArrayBuffer;
  downloadBlob(`datatrust-${host(r)}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

export async function exportPdf(r: AuditReport, lang = 'pt-BR') {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const L = pt(lang);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
  doc.text('DataTrust Audit', 40, 46);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  const head = summaryText(r, lang).split('\n\n')[0].split('\n');
  let y = 66;
  for (const line of head) { for (const part of doc.splitTextToSize(line, W - 80)) { doc.text(part, 40, y); y += 14; } }
  const rows = findingRows(r, lang);
  autoTable(doc, {
    startY: y + 8,
    head: [[rows[0][0], rows[0][2], rows[0][3], rows[0][4], rows[0][7], rows[0][11]].map(String)],
    body: rows.slice(1).map((x) => [x[0], x[2], x[3], x[4], x[7], x[11]].map((v) => safeCell(v))),
    styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: { 0: { cellWidth: 50 }, 1: { cellWidth: 230 }, 2: { cellWidth: 80 }, 3: { cellWidth: 70 }, 4: { cellWidth: 90 } },
    margin: { left: 40, right: 40 },
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(`${L ? 'Página' : 'Page'} ${i}/${pages} · ${r.disclaimer ? r.disclaimer.slice(0, 160) : ''}`, 40, doc.internal.pageSize.getHeight() - 20);
  }
  downloadBlob(`datatrust-${host(r)}.pdf`, doc.output('blob'));
}
