import { useEffect, useMemo, useState } from 'react'
import BarcodePrintFields from './BarcodePrintFields'
import {
  applyPaperPreset,
  createBarcodeSvg,
  loadBarcodePrintSettings,
  normalizeBarcodePrintSettings,
  printBarcodeLabels,
  resolveBarcodeValue,
  saveBarcodePrintSettings,
  type BarcodePrintItem,
  type BarcodePrintSettings,
} from '../utils/barcodePrint'

type Props = {
  open: boolean
  items: BarcodePrintItem[]
  currency: string
  companyName?: string
  onClose: () => void
}

export default function BarcodePrintModal({ open, items, currency, companyName, onClose }: Props) {
  const [settings, setSettings] = useState<BarcodePrintSettings>(() => loadBarcodePrintSettings())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSettings(loadBarcodePrintSettings())
    setError(null)
  }, [open])

  const primaryItem = items[0]
  const encodedPreview = primaryItem ? resolveBarcodeValue(primaryItem, settings.encodeSource) : ''
  const previewSvg = useMemo(
    () => (encodedPreview ? createBarcodeSvg(encodedPreview, settings) : ''),
    [encodedPreview, settings],
  )

  const missingCodeCount = items.filter(item => !resolveBarcodeValue(item, settings.encodeSource)).length

  if (!open) return null

  const updateSettings = (next: BarcodePrintSettings) => {
    const normalized = normalizeBarcodePrintSettings(next)
    const withPreset =
      next.paperPresetId !== settings.paperPresetId
        ? applyPaperPreset(next.paperPresetId, normalized)
        : normalized
    setSettings(withPreset)
    saveBarcodePrintSettings(withPreset)
  }

  const handlePrint = () => {
    setError(null)
    const ok = printBarcodeLabels(items, settings, currency, companyName)
    if (!ok) {
      setError(
        missingCodeCount > 0
          ? 'No hay código de producto o SKU para generar el código de barras. Completa el código en el producto.'
          : 'No se pudo preparar la impresión. Vuelve a intentar; si el navegador bloquea ventanas emergentes, permite temporales para este sitio.',
      )
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-print-modal-title"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        zIndex: 250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(920px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--modal)',
          border: '1px solid var(--border)',
          borderRadius: 18,
          padding: 18,
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.28)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', marginBottom: 14 }}>
          <div>
            <h3 id="barcode-print-modal-title" style={{ margin: 0 }}>Código de barras e impresión</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
              {items.length === 1
                ? `Producto: ${items[0].name}`
                : `${items.length} productos seleccionados`}
            </div>
          </div>
          <button type="button" className="small-btn" onClick={onClose}>Cerrar</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(260px, 0.9fr)', gap: 16 }}>
          <BarcodePrintFields settings={settings} onChange={updateSettings} />
          <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 14, background: 'var(--bg)', display: 'grid', gap: 10, alignContent: 'start' }}>
            <div style={{ fontWeight: 700 }}>Vista previa</div>
            {primaryItem?.name && settings.showProductName && (
              <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{primaryItem.name}</div>
            )}
            <div style={{ minHeight: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', borderRadius: 10, padding: 8 }}>
              {previewSvg ? (
                <div dangerouslySetInnerHTML={{ __html: previewSvg }} />
              ) : (
                <div style={{ color: '#b91c1c', fontSize: 13, textAlign: 'center' }}>
                  Sin código disponible para codificar.
                </div>
              )}
            </div>
            {settings.showCodeText && encodedPreview && (
              <div style={{ fontFamily: 'Consolas, Monaco, monospace', fontWeight: 700, fontSize: 13 }}>{encodedPreview}</div>
            )}
            {missingCodeCount > 0 && (
              <div style={{ fontSize: 12, color: '#b45309' }}>
                {missingCodeCount} producto(s) sin código/SKU para imprimir con la configuración actual.
              </div>
            )}
          </div>
        </div>

        {error && <div style={{ color: '#dc2626', marginTop: 12, fontSize: 13 }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" className="secondary-btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="primary-btn" onClick={handlePrint} disabled={!encodedPreview && missingCodeCount === items.length}>
            Imprimir etiquetas
          </button>
        </div>
      </div>
    </div>
  )
}