import { useEffect, useState } from 'react'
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

function clampInt(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function clampDecimal(value: number, min: number, max: number, decimals = 1) {
  if (!Number.isFinite(value)) return min
  const factor = 10 ** decimals
  const clamped = Math.min(max, Math.max(min, value))
  return Math.round(clamped * factor) / factor
}

function formatDecimalValue(value: number, decimals = 1) {
  const rounded = clampDecimal(value, -Infinity, Infinity, decimals)
  return String(rounded)
}

function sanitizeDecimalDraft(raw: string) {
  let cleaned = raw.replace(/[^\d.,]/g, '')
  const separatorIndex = cleaned.search(/[.,]/)
  if (separatorIndex < 0) return cleaned
  const separator = cleaned[separatorIndex]
  const whole = cleaned.slice(0, separatorIndex)
  const fraction = cleaned.slice(separatorIndex + 1).replace(/[.,]/g, '')
  return `${whole}${separator}${fraction}`
}

function parseDecimalDraft(raw: string) {
  const normalized = raw.trim().replace(',', '.')
  if (!normalized || normalized === '.') return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function NumericInputField({
  label,
  value,
  onChange,
  min,
  max,
  decimals = 0,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  decimals?: 0 | 1 | 2
}) {
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState(String(value))
  const displayValue = decimals > 0 ? formatDecimalValue(value, decimals) : String(Math.round(value))

  useEffect(() => {
    if (!focused) setDraft(displayValue)
  }, [displayValue, focused])

  return (
    <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <input
        type="text"
        inputMode={decimals > 0 ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={focused ? draft : displayValue}
        onFocus={() => {
          setFocused(true)
          setDraft(displayValue)
        }}
        onChange={event => {
          const next = decimals > 0
            ? sanitizeDecimalDraft(event.target.value)
            : event.target.value.replace(/[^\d]/g, '')
          setDraft(next)

          const parsed = decimals > 0 ? parseDecimalDraft(next) : (next === '' ? null : Number(next))
          if (parsed != null && Number.isFinite(parsed)) {
            onChange(
              decimals > 0
                ? clampDecimal(parsed, min, max, decimals)
                : clampInt(parsed, min, max),
            )
          }
        }}
        onBlur={() => {
          setFocused(false)
          if (draft.trim() === '') {
            setDraft(displayValue)
            return
          }
          const parsed = decimals > 0 ? parseDecimalDraft(draft) : Number(draft)
          if (parsed == null || !Number.isFinite(parsed)) {
            setDraft(displayValue)
            return
          }
          onChange(
            decimals > 0
              ? clampDecimal(parsed, min, max, decimals)
              : clampInt(parsed, min, max),
          )
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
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
          <NumericInputField label="Ancho hoja (mm)" value={settings.pageWidthMm} onChange={value => patch({ pageWidthMm: value })} min={30} max={500} decimals={1} />
          <NumericInputField label="Alto hoja (mm)" value={settings.pageHeightMm} onChange={value => patch({ pageHeightMm: value })} min={20} max={500} decimals={1} />
          <NumericInputField label="Columnas" value={settings.columns} onChange={value => patch({ columns: value })} min={1} max={10} />
          <NumericInputField label="Filas" value={settings.rows} onChange={value => patch({ rows: value })} min={1} max={20} />
          <NumericInputField label="Ancho etiqueta (mm)" value={settings.labelWidthMm} onChange={value => patch({ labelWidthMm: value })} min={20} max={300} decimals={1} />
          <NumericInputField label="Alto etiqueta (mm)" value={settings.labelHeightMm} onChange={value => patch({ labelHeightMm: value })} min={15} max={300} decimals={1} />
          <NumericInputField label="Margen superior (mm)" value={settings.marginTopMm} onChange={value => patch({ marginTopMm: value })} min={0} max={80} decimals={1} />
          <NumericInputField label="Margen izquierdo (mm)" value={settings.marginLeftMm} onChange={value => patch({ marginLeftMm: value })} min={0} max={80} decimals={1} />
          <NumericInputField label="Separación columnas (mm)" value={settings.columnGapMm} onChange={value => patch({ columnGapMm: value })} min={0} max={40} decimals={1} />
          <NumericInputField label="Separación filas (mm)" value={settings.rowGapMm} onChange={value => patch({ rowGapMm: value })} min={0} max={40} decimals={1} />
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
        <NumericInputField label="Copias por producto" value={settings.copiesPerProduct} onChange={value => patch({ copiesPerProduct: value })} min={1} max={500} />
        <NumericInputField label="Altura barras (px)" value={settings.barcodeHeight} onChange={value => patch({ barcodeHeight: value })} min={24} max={120} />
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