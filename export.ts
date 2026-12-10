export interface ExportColumn<T> {
  header: string
  value: (row: T) => string | number | null | undefined
  /** número: exportado como número no Excel (ex.: valores em R$) */
  numeric?: boolean
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** CSV com ";" e BOM UTF-8 (abre corretamente no Excel em português) */
export function exportCsv<T>(rows: T[], columns: ExportColumn<T>[], fileName: string) {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return ''
    const s = typeof v === 'number' ? v.toString().replace('.', ',') : String(v)
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map((c) => esc(c.header)).join(';')]
  for (const r of rows) lines.push(columns.map((c) => esc(c.value(r))).join(';'))
  download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${fileName}.csv`)
}

export async function exportXlsx<T>(rows: T[], columns: ExportColumn<T>[], fileName: string, sheet = 'Relatório') {
  const header = columns.map((c) => ({ value: c.header, fontWeight: 'bold' as const }))
  const data = rows.map((r) =>
    columns.map((c) => {
      const v = c.value(r)
      if (v === null || v === undefined || v === '') return null
      if (c.numeric) return { value: Number(v), type: Number, format: '#,##0.00' }
      return { value: String(v), type: String }
    }),
  )
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const blob = await writeXlsxFile([header, ...data], { sheet }).toBlob()
  download(blob, `${fileName}.xlsx`)
}
