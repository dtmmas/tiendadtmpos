import {
  BARCODE_PAPER_PRESETS,
  applyPaperPreset,
  type BarcodeEncodeSource,
  type BarcodeFormatOption,
  type BarcodePaperPresetId,
  type BarcodePrintSettings,
} from '../utils/barcodePrint'

type Props = {
  settings: BarcodePrintSettings
  onChange: (next: BarcodePrintSettings) => void
  compact?: boolean
}

function numberField(
  label: string,
  value: number,
  onChange: (value: number) => void,
  min = 0,
  max = 999,
  step = 1,
) {
  return (
    <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
        style={{ width: '100%', boxSizing: 'border-box' }}
      />
    </label>
  )
}

export default function BarcodePrintFields({ settings, onChange, compact = false }: Props) {
  const gridColumns = compact ? '1fr' : 'repeat(2, minmax(0, 1fr))'

  const patch = (partial: Partial<BarcodePrintSettings>) => onChange({ ...settings, ...partial })

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
        <span style={{ fontWeight: 600 }}>Tipo de hoja / etiquetas</span>
        <select
          value={settings.paperPresetId}
          onChange={event => onChange(applyPaperPreset(event.target.value as BarcodePaperPresetId, settings))}
          style={{ width: '100%', boxSizing: 'border-box' }}
        >
          {BARCODE_PAPER_PRESETS.map(preset => (
            <option key={preset.id} value={preset.id}>{preset.label}</option>
          ))}
        </select>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {BARCODE_PAPER_PRESETS.find(preset => preset.id === settings.paperPresetId)?.description}
        </span>
      </label>

      {settings.paperPresetId === 'custom' && (
        <div style={{ display: 'grid', gridTemplateColumns: gridColumns, gap: 10 }}>
          {numberField('Ancho hoja (mm)', settings.pageWidthMm, value => patch({ pageWidthMm: value }), 30, 500)}
          {numberField('Alto hoja (mm)', settings.pageHeightMm, value => patch({ pageHeightMm: value }), 20, 500)}
          {numberField('Columnas', settings.columns, value => patch({ columns: value }), 1, 10)}
          {numberField('Filas', settings.rows, value => patch({ rows: value }), 1, 20)}
          {numberField('Ancho etiqueta (mm)', settings.labelWidthMm, value => patch({ labelWidthMm: value }), 20, 300)}
          {numberField('Alto etiqueta (mm)', settings.labelHeightMm, value => patch({ labelHeightMm: value }), 15, 300)}
          {numberField('Margen superior (mm)', settings.marginTopMm, value => patch({ marginTopMm: value }), 0, 80)}
          {numberField('Margen izquierdo (mm)', settings.marginLeftMm, value => patch({ marginLeftMm: value }), 0, 80)}
          {numberField('Separación columnas (mm)', settings.columnGapMm, value => patch({ columnGapMm: value }), 0, 40)}
          {numberField('Separación filas (mm)', settings.rowGapMm, value => patch({ rowGapMm: value }), 0, 40)}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: gridColumns, gap: 10 }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>Codificar desde</span>
          <select
            value={settings.encodeSource}
            onChange={event => patch({ encodeSource: event.target.value as BarcodeEncodeSource })}
          >
            <option value="productCode">Código de producto</option>
            <option value="sku">SKU</option>
            <option value="auto">Código de producto o SKU</option>
          </select>
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
          <span style={{ fontWeight: 600 }}>Formato de barras</span>
          <select
            value={settings.barcodeFormat}
            onChange={event => patch({ barcodeFormat: event.target.value as BarcodeFormatOption })}
          >
            <option value="auto">Automático</option>
            <option value="CODE128">CODE128 (alfanumérico)</option>
            <option value="CODE39">CODE39</option>
            <option value="EAN13">EAN-13 (solo números)</option>
          </select>
        </label>
        {numberField('Copias por producto', settings.copiesPerProduct, value => patch({ copiesPerProduct: value }), 1, 500)}
        {numberField('Altura barras (px)', settings.barcodeHeight, value => patch({ barcodeHeight: value }), 24, 120)}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: 8, fontSize: 13 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={settings.showProductName} onChange={event => patch({ showProductName: event.target.checked })} />
          Mostrar nombre
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={settings.showCodeText} onChange={event => patch({ showCodeText: event.target.checked })} />
          Mostrar código legible
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={settings.showPrice} onChange={event => patch({ showPrice: event.target.checked })} />
          Mostrar precio
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={settings.showSkuSecondary} onChange={event => patch({ showSkuSecondary: event.target.checked })} />
          Línea secundaria (SKU / código)
        </label>
      </div>
    </div>
  )
}