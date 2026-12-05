import JsBarcode from 'jsbarcode'
import { formatMoney } from './currency'

export type BarcodeEncodeSource = 'productCode' | 'sku' | 'auto'
export type BarcodeFormatOption = 'auto' | 'CODE128' | 'CODE39' | 'EAN13'

export type BarcodePrintItem = {
  id?: number
  name: string
  productCode?: string
  sku?: string
  price?: number
}

export type BarcodePaperPresetId =
  | 'thermal-58'
  | 'thermal-80'
  | 'a4-3x8'
  | 'a4-2x7'
  | 'a4-letter'
  | 'custom'

export type BarcodePrintSettings = {
  paperPresetId: BarcodePaperPresetId
  pageWidthMm: number
  pageHeightMm: number
  marginTopMm: number
  marginLeftMm: number
  columns: number
  rows: number
  labelWidthMm: number
  labelHeightMm: number
  columnGapMm: number
  rowGapMm: number
  encodeSource: BarcodeEncodeSource
  barcodeFormat: BarcodeFormatOption
  showProductName: boolean
  showCodeText: boolean
  showPrice: boolean
  showSkuSecondary: boolean
  copiesPerProduct: number
  barcodeHeight: number
  barcodeWidth: number
  fontSizePt: number
}

export const BARCODE_PRINT_SETTINGS_KEY = 'dtmpos.barcodePrintSettings'

export const BARCODE_PAPER_PRESETS: Array<{
  id: BarcodePaperPresetId
  label: string
  description: string
  settings: Omit<BarcodePrintSettings, 'encodeSource' | 'barcodeFormat' | 'showProductName' | 'showCodeText' | 'showPrice' | 'showSkuSecondary' | 'copiesPerProduct' | 'barcodeHeight' | 'barcodeWidth' | 'fontSizePt'>
}> = [
  {
    id: 'thermal-58',
    label: 'Térmica 58 mm (1 etiqueta)',
    description: 'Rollo típico de 58 mm de ancho.',
    settings: {
      paperPresetId: 'thermal-58',
      pageWidthMm: 58,
      pageHeightMm: 32,
      marginTopMm: 2,
      marginLeftMm: 2,
      columns: 1,
      rows: 1,
      labelWidthMm: 54,
      labelHeightMm: 28,
      columnGapMm: 0,
      rowGapMm: 0,
    },
  },
  {
    id: 'thermal-80',
    label: 'Térmica 80 mm (1 etiqueta)',
    description: 'Rollo de 80 mm, etiqueta ancha.',
    settings: {
      paperPresetId: 'thermal-80',
      pageWidthMm: 80,
      pageHeightMm: 40,
      marginTopMm: 2,
      marginLeftMm: 2,
      columns: 1,
      rows: 1,
      labelWidthMm: 76,
      labelHeightMm: 36,
      columnGapMm: 0,
      rowGapMm: 0,
    },
  },
  {
    id: 'a4-3x8',
    label: 'A4 — 3 columnas × 8 filas',
    description: 'Hoja A4 con 24 etiquetas (~70×37 mm).',
    settings: {
      paperPresetId: 'a4-3x8',
      pageWidthMm: 210,
      pageHeightMm: 297,
      marginTopMm: 12,
      marginLeftMm: 5,
      columns: 3,
      rows: 8,
      labelWidthMm: 66,
      labelHeightMm: 33,
      columnGapMm: 2,
      rowGapMm: 0,
    },
  },
  {
    id: 'a4-2x7',
    label: 'A4 — 2 columnas × 7 filas',
    description: 'Etiquetas más grandes en A4 (14 por hoja).',
    settings: {
      paperPresetId: 'a4-2x7',
      pageWidthMm: 210,
      pageHeightMm: 297,
      marginTopMm: 10,
      marginLeftMm: 8,
      columns: 2,
      rows: 7,
      labelWidthMm: 95,
      labelHeightMm: 38,
      columnGapMm: 4,
      rowGapMm: 2,
    },
  },
  {
    id: 'a4-letter',
    label: 'Carta US — 3 × 10',
    description: 'Hoja carta 216×279 mm, 30 etiquetas.',
    settings: {
      paperPresetId: 'a4-letter',
      pageWidthMm: 216,
      pageHeightMm: 279,
      marginTopMm: 10,
      marginLeftMm: 5,
      columns: 3,
      rows: 10,
      labelWidthMm: 66,
      labelHeightMm: 25,
      columnGapMm: 3,
      rowGapMm: 0,
    },
  },
  {
    id: 'custom',
    label: 'Personalizado',
    description: 'Define tamaño de hoja y etiquetas manualmente.',
    settings: {
      paperPresetId: 'custom',
      pageWidthMm: 210,
      pageHeightMm: 297,
      marginTopMm: 10,
      marginLeftMm: 10,
      columns: 2,
      rows: 5,
      labelWidthMm: 90,
      labelHeightMm: 50,
      columnGapMm: 4,
      rowGapMm: 4,
    },
  },
]

const DEFAULT_SETTINGS: BarcodePrintSettings = {
  ...BARCODE_PAPER_PRESETS[0].settings,
  encodeSource: 'productCode',
  barcodeFormat: 'auto',
  showProductName: true,
  showCodeText: true,
  showPrice: false,
  showSkuSecondary: true,
  copiesPerProduct: 1,
  barcodeHeight: 42,
  barcodeWidth: 2,
  fontSizePt: 9,
}

function clampNumber(value: number, min: number, max: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function roundMm(value: number) {
  return Math.round(value * 10) / 10
}

export function loadBarcodePrintSettings(): BarcodePrintSettings {
  try {
    const raw = localStorage.getItem(BARCODE_PRINT_SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<BarcodePrintSettings>
    return normalizeBarcodePrintSettings({ ...DEFAULT_SETTINGS, ...parsed })
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveBarcodePrintSettings(settings: BarcodePrintSettings) {
  try {
    localStorage.setItem(BARCODE_PRINT_SETTINGS_KEY, JSON.stringify(normalizeBarcodePrintSettings(settings)))
  } catch {}
}

export function normalizeBarcodePrintSettings(input: BarcodePrintSettings): BarcodePrintSettings {
  return {
    paperPresetId: input.paperPresetId || 'thermal-58',
    pageWidthMm: roundMm(clampNumber(input.pageWidthMm, 30, 500, 58)),
    pageHeightMm: roundMm(clampNumber(input.pageHeightMm, 20, 500, 32)),
    marginTopMm: roundMm(clampNumber(input.marginTopMm, 0, 80, 2)),
    marginLeftMm: roundMm(clampNumber(input.marginLeftMm, 0, 80, 2)),
    columns: Math.round(clampNumber(input.columns, 1, 10, 1)),
    rows: Math.round(clampNumber(input.rows, 1, 20, 1)),
    labelWidthMm: roundMm(clampNumber(input.labelWidthMm, 20, 300, 54)),
    labelHeightMm: roundMm(clampNumber(input.labelHeightMm, 15, 300, 28)),
    columnGapMm: roundMm(clampNumber(input.columnGapMm, 0, 40, 0)),
    rowGapMm: roundMm(clampNumber(input.rowGapMm, 0, 40, 0)),
    encodeSource: input.encodeSource === 'sku' || input.encodeSource === 'auto' ? input.encodeSource : 'productCode',
    barcodeFormat:
      input.barcodeFormat === 'CODE128' || input.barcodeFormat === 'CODE39' || input.barcodeFormat === 'EAN13'
        ? input.barcodeFormat
        : 'auto',
    showProductName: input.showProductName !== false,
    showCodeText: input.showCodeText !== false,
    showPrice: Boolean(input.showPrice),
    showSkuSecondary: input.showSkuSecondary !== false,
    copiesPerProduct: clampNumber(input.copiesPerProduct, 1, 500, 1),
    barcodeHeight: clampNumber(input.barcodeHeight, 24, 120, 42),
    barcodeWidth: clampNumber(input.barcodeWidth, 1, 4, 2),
    fontSizePt: clampNumber(input.fontSizePt, 6, 16, 9),
  }
}

export function applyPaperPreset(presetId: BarcodePaperPresetId, current?: BarcodePrintSettings): BarcodePrintSettings {
  const preset = BARCODE_PAPER_PRESETS.find(item => item.id === presetId) || BARCODE_PAPER_PRESETS[0]
  const base = current ?? { ...DEFAULT_SETTINGS }
  return normalizeBarcodePrintSettings({
    ...base,
    ...preset.settings,
    paperPresetId: preset.id,
  })
}

export function resolveBarcodeValue(item: BarcodePrintItem, source: BarcodeEncodeSource): string {
  const productCode = String(item.productCode || '').trim()
  const sku = String(item.sku || '').trim()
  if (source === 'sku') return sku || productCode
  if (source === 'auto') return productCode || sku
  return productCode || sku
}

function pickBarcodeFormat(value: string, option: BarcodeFormatOption): string {
  const normalized = String(value || '').trim()
  if (option === 'CODE128' || option === 'CODE39' || option === 'EAN13') return option
  if (/^\d{13}$/.test(normalized)) return 'EAN13'
  if (/^\d{12}$/.test(normalized)) return 'EAN13'
  if (/^\d{8}$/.test(normalized)) return 'EAN8'
  return 'CODE128'
}

export function createBarcodeSvg(
  value: string,
  settings: Pick<BarcodePrintSettings, 'barcodeFormat' | 'barcodeHeight' | 'barcodeWidth' | 'fontSizePt'>,
): string {
  const normalized = String(value || '').trim()
  if (!normalized) return ''
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const format = pickBarcodeFormat(normalized, settings.barcodeFormat)
  const payload = format === 'EAN13' && /^\d{12}$/.test(normalized) ? `0${normalized}` : normalized
  try {
    JsBarcode(svg, payload, {
      format,
      width: settings.barcodeWidth,
      height: settings.barcodeHeight,
      displayValue: false,
      margin: 0,
      fontSize: settings.fontSizePt,
    })
  } catch {
    try {
      JsBarcode(svg, normalized, {
        format: 'CODE128',
        width: settings.barcodeWidth,
        height: settings.barcodeHeight,
        displayValue: false,
        margin: 0,
      })
    } catch {
      return ''
    }
  }
  return svg.outerHTML
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function buildLabelHtml(
  item: BarcodePrintItem,
  settings: BarcodePrintSettings,
  currency: string,
): string {
  const encodedValue = resolveBarcodeValue(item, settings.encodeSource)
  const barcodeSvg = createBarcodeSvg(encodedValue, settings)
  if (!barcodeSvg) {
    return `<div class="label label-error">Sin código para imprimir</div>`
  }

  const secondaryLine = settings.showSkuSecondary
    ? settings.encodeSource === 'sku'
      ? (item.productCode ? `Código: ${item.productCode}` : '')
      : (item.sku ? `SKU: ${item.sku}` : '')
    : ''

  return `
    <div class="label">
      ${settings.showProductName ? `<div class="label-name">${escapeHtml(item.name)}</div>` : ''}
      <div class="label-barcode">${barcodeSvg}</div>
      ${settings.showCodeText ? `<div class="label-code">${escapeHtml(encodedValue)}</div>` : ''}
      ${secondaryLine ? `<div class="label-secondary">${escapeHtml(secondaryLine)}</div>` : ''}
      ${settings.showPrice ? `<div class="label-price">${escapeHtml(formatMoney(item.price ?? 0, currency))}</div>` : ''}
    </div>
  `
}

export function expandLabelsForPrint(items: BarcodePrintItem[], settings: BarcodePrintSettings): BarcodePrintItem[] {
  const copies = Math.max(1, settings.copiesPerProduct)
  const expanded: BarcodePrintItem[] = []
  for (const item of items) {
    for (let index = 0; index < copies; index += 1) {
      expanded.push(item)
    }
  }
  return expanded
}

export function buildBarcodePrintDocumentHtml(
  items: BarcodePrintItem[],
  settings: BarcodePrintSettings,
  currency: string,
  companyName?: string,
): string {
  const normalized = normalizeBarcodePrintSettings(settings)
  const labels = expandLabelsForPrint(items, normalized).map(item => buildLabelHtml(item, normalized, currency))
  const labelsPerPage = Math.max(1, normalized.columns * normalized.rows)
  const pages: string[] = []

  for (let offset = 0; offset < labels.length; offset += labelsPerPage) {
    const chunk = labels.slice(offset, offset + labelsPerPage)
    while (chunk.length < labelsPerPage) {
      chunk.push('<div class="label label-empty"></div>')
    }
    pages.push(`<div class="sheet"><div class="label-grid">${chunk.join('')}</div></div>`)
  }

  if (pages.length === 0) {
    pages.push('<div class="sheet"><div class="label-grid"><div class="label label-error">No hay etiquetas</div></div></div>')
  }

  const pageSize =
    normalized.columns === 1 && normalized.rows === 1 && normalized.paperPresetId.startsWith('thermal')
      ? `${normalized.pageWidthMm}mm ${normalized.pageHeightMm}mm`
      : normalized.pageWidthMm === 210 && normalized.pageHeightMm === 297
        ? 'A4 portrait'
        : normalized.pageWidthMm === 216 && normalized.pageHeightMm === 279
          ? 'letter portrait'
          : `${normalized.pageWidthMm}mm ${normalized.pageHeightMm}mm`

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Códigos de barras${companyName ? ` — ${escapeHtml(companyName)}` : ''}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; }
    .sheet {
      width: ${normalized.pageWidthMm}mm;
      min-height: ${normalized.pageHeightMm}mm;
      padding: ${normalized.marginTopMm}mm ${normalized.marginLeftMm}mm;
      page-break-after: always;
      break-after: page;
    }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    .label-grid {
      display: grid;
      grid-template-columns: repeat(${normalized.columns}, ${normalized.labelWidthMm}mm);
      grid-auto-rows: ${normalized.labelHeightMm}mm;
      gap: ${normalized.rowGapMm}mm ${normalized.columnGapMm}mm;
      justify-content: start;
      align-content: start;
    }
    .label {
      width: ${normalized.labelWidthMm}mm;
      height: ${normalized.labelHeightMm}mm;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 1.2mm;
      border: 0.2mm dashed transparent;
    }
    .label-empty { visibility: hidden; }
    .label-error { color: #b91c1c; font-size: 10pt; border-color: #fecaca; }
    .label-name {
      font-size: ${Math.max(6, normalized.fontSizePt)}pt;
      font-weight: 700;
      line-height: 1.15;
      max-height: 2.4em;
      overflow: hidden;
      width: 100%;
      margin-bottom: 0.6mm;
    }
    .label-barcode {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      overflow: hidden;
    }
    .label-barcode svg { max-width: 100%; height: auto; }
    .label-code {
      font-size: ${normalized.fontSizePt}pt;
      font-weight: 700;
      font-family: Consolas, Monaco, monospace;
      margin-top: 0.4mm;
      word-break: break-all;
    }
    .label-secondary {
      font-size: ${Math.max(6, normalized.fontSizePt - 1)}pt;
      color: #475569;
      margin-top: 0.2mm;
    }
    .label-price {
      font-size: ${Math.max(7, normalized.fontSizePt)}pt;
      font-weight: 800;
      margin-top: 0.3mm;
    }
    @page {
      size: ${pageSize};
      margin: 0;
    }
    @media print {
      body { background: #fff; }
      .label { border-color: transparent; }
    }
  </style>
</head>
<body>
  ${pages.join('')}
</body>
</html>`
}

function schedulePrint(targetWindow: Window) {
  const runPrint = () => {
    try {
      targetWindow.focus()
      targetWindow.print()
    } catch {}
  }
  if (targetWindow.document.readyState === 'complete') {
    setTimeout(runPrint, 200)
    return
  }
  targetWindow.addEventListener('load', () => setTimeout(runPrint, 200), { once: true })
}

function printHtmlDocument(html: string): boolean {
  if (typeof document === 'undefined') return false

  const iframe = document.createElement('iframe')
  iframe.setAttribute('title', 'Impresión de etiquetas')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;'
  document.body.appendChild(iframe)

  const frameWindow = iframe.contentWindow
  const frameDoc = iframe.contentDocument || frameWindow?.document
  if (frameWindow && frameDoc) {
    try {
      frameDoc.open()
      frameDoc.write(html)
      frameDoc.close()
      schedulePrint(frameWindow)
      const cleanup = () => {
        try {
          iframe.remove()
        } catch {}
      }
      frameWindow.addEventListener('afterprint', cleanup, { once: true })
      setTimeout(cleanup, 120_000)
      return true
    } catch {
      iframe.remove()
    }
  } else {
    iframe.remove()
  }

  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const blobUrl = URL.createObjectURL(blob)
    const printWindow = window.open(blobUrl, '_blank', 'width=900,height=700')
    if (!printWindow) {
      URL.revokeObjectURL(blobUrl)
      return false
    }
    printWindow.addEventListener(
      'load',
      () => {
        URL.revokeObjectURL(blobUrl)
        schedulePrint(printWindow)
      },
      { once: true },
    )
    return true
  } catch {
    return false
  }
}

export function printBarcodeLabels(
  items: BarcodePrintItem[],
  settings: BarcodePrintSettings,
  currency: string,
  companyName?: string,
): boolean {
  const printable = items.filter(item => resolveBarcodeValue(item, settings.encodeSource))
  if (printable.length === 0) return false

  const html = buildBarcodePrintDocumentHtml(printable, settings, currency, companyName)
  return printHtmlDocument(html)
}