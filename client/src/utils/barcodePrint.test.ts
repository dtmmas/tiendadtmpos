import { describe, expect, it } from 'vitest'
import { resolveBarcodeValue } from './barcodePrint'

describe('resolveBarcodeValue', () => {
  it('prefiere codigo de producto por defecto', () => {
    expect(resolveBarcodeValue({ name: 'X', productCode: 'ABC-1', sku: 'SKU-9' }, 'productCode')).toBe('ABC-1')
  })

  it('usa sku cuando se pide encodeSource sku', () => {
    expect(resolveBarcodeValue({ name: 'X', productCode: 'ABC-1', sku: 'SKU-9' }, 'sku')).toBe('SKU-9')
  })

  it('hace fallback cuando falta el valor principal', () => {
    expect(resolveBarcodeValue({ name: 'X', sku: 'SKU-9' }, 'productCode')).toBe('SKU-9')
  })
})