import express from 'express'
import { authMiddleware, permissionMiddleware } from '../auth.js'
import { getPool } from '../db.js'

const router = express.Router()
const REACTIVATABLE_DETAIL_STATUSES = new Set(['DAMAGED', 'RETURNED'])

async function ensureInventoryAdjustmentTypes(pool) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM inventory_movements LIKE 'type'`)
  const columnType = String(rows?.[0]?.Type || '').toUpperCase()
  if (columnType.includes('ADJUSTMENT_IN') && columnType.includes('ADJUSTMENT_OUT')) {
    return
  }

  await pool.query(`
    ALTER TABLE inventory_movements
    MODIFY COLUMN type ENUM(
      'INITIAL',
      'PURCHASE',
      'SALE',
      'TRANSFER_IN',
      'TRANSFER_OUT',
      'ADJUSTMENT',
      'ADJUSTMENT_IN',
      'ADJUSTMENT_OUT',
      'IN',
      'OUT',
      'ADJ'
    ) NOT NULL
  `)
}

function normalizeVariantIdentifierMode(value) {
  return String(value || '').trim().toUpperCase() === 'SERIAL' ? 'SERIAL' : 'IMEI'
}

function normalizeInventorySerializedVariants(rawVariants) {
  if (!Array.isArray(rawVariants)) return []
  return rawVariants.map((variant) => ({
    variantId: Number(variant?.variantId || variant?.id || 0),
    name: String(variant?.name || '').trim(),
    sku: String(variant?.sku || '').trim().toUpperCase() || null,
    identifierMode: normalizeVariantIdentifierMode(variant?.identifierMode),
    units: Array.isArray(variant?.units)
      ? variant.units.map((unit) => ({
          id: Number(unit?.id || 0) || null,
          imei: String(unit?.imei || '').trim().toUpperCase() || null,
          serialNo: String(unit?.serialNo || unit?.serial || '').trim().toUpperCase() || null,
        })).filter(unit => unit.imei || unit.serialNo)
      : [],
  })).filter(variant => variant.variantId > 0)
}

function buildAdjustmentNotes({ baseNotes, qty, batches, imeis, serials, variants }) {
  const parts = []
  const normalizedBaseNotes = String(baseNotes || '').trim()

  if (normalizedBaseNotes) {
    parts.push(normalizedBaseNotes)
  }

  if (qty < 0 && Array.isArray(imeis) && imeis.length > 0) {
    parts.push(`IMEIs ajustados: ${imeis.join(', ')}`)
  }

  if (qty < 0 && Array.isArray(serials) && serials.length > 0) {
    parts.push(`Series ajustadas: ${serials.join(', ')}`)
  }

  if (qty > 0 && Array.isArray(imeis) && imeis.length > 0) {
    parts.push(`IMEIs ingresados: ${imeis.join(', ')}`)
  }

  if (qty > 0 && Array.isArray(serials) && serials.length > 0) {
    parts.push(`Series ingresadas: ${serials.join(', ')}`)
  }

  if (Array.isArray(batches) && batches.length > 0) {
    const batchSummary = batches
      .filter(batch => batch?.batchNo)
      .map(batch => `${batch.batchNo}${batch.expiryDate ? ` (${batch.expiryDate})` : ''}${batch.quantity ? ` x${batch.quantity}` : ''}`)
      .join(', ')

    if (batchSummary) {
      parts.push(`Lotes: ${batchSummary}`)
    }
  }

  if (Array.isArray(variants) && variants.length > 0) {
    const variantSummary = variants
      .map(variant => `${variant.name || variant.sku || `Variante ${variant.variantId}`}: ${Array.isArray(variant.units) ? variant.units.length : 0}`)
      .join(', ')
    if (variantSummary) {
      parts.push(`Variantes: ${variantSummary}`)
    }
  }

  return parts.join(' | ').slice(0, 255) || 'Ajuste manual de inventario'
}

// Listar movimientos de inventario
router.get('/movements', authMiddleware, permissionMiddleware('inventory:read'), async (req, res) => {
  try {
    const pool = await getPool()
    
    // Filtros opcionales (query params)
    const { productId, warehouseId, type, limit = 100, startDate, endDate, kardex } = req.query
    
    let query = `
      SELECT 
        im.id,
        im.created_at as date,
        im.type,
        im.quantity,
        im.reference_id,
        im.notes,
        p.name as product_name,
        p.product_code,
        p.price,
        p.cost,
        w.name as warehouse_name,
        u.name as user_name
      FROM inventory_movements im
      JOIN products p ON im.product_id = p.id
      JOIN warehouses w ON im.warehouse_id = w.id
      LEFT JOIN users u ON im.user_id = u.id
      WHERE 1=1
    `
    const params = []
    
    if (productId) {
      query += ` AND im.product_id = ?`
      params.push(productId)
    }
    
    if (warehouseId) {
      query += ` AND im.warehouse_id = ?`
      params.push(warehouseId)
    }
    
    if (type) {
      query += ` AND im.type = ?`
      params.push(type)
    }

    if (startDate) {
      query += ` AND im.created_at >= ?`
      params.push(startDate + ' 00:00:00')
    }

    if (endDate) {
      query += ` AND im.created_at <= ?`
      params.push(endDate + ' 23:59:59')
    }
    
    if (kardex === 'true') {
      query += ` ORDER BY im.created_at ASC`
      // No limit for kardex (or very high)
    } else {
      query += ` ORDER BY im.created_at DESC LIMIT ?`
      params.push(Number(limit))
    }
    
    const [rows] = await pool.query(query, params)
    return res.json(rows)
  } catch (err) {
    console.error('Inventory Movements GET error:', err)
    return res.status(500).json({ error: 'Server error' })
  }
})

// Obtener stock actual (resumen)
router.get('/stock', authMiddleware, permissionMiddleware('inventory:read'), async (req, res) => {
  try {
    const pool = await getPool()
    const { warehouseId } = req.query
    
    // 1. Obtener stock base (product_warehouse_stock)
    let query = `
      SELECT 
        i.id,
        i.product_id,
        i.quantity,
        i.warehouse_id,
        p.name as product_name,
        p.product_code,
        p.cost,
        p.price,
        p.product_type,
        w.name as warehouse_name
      FROM product_warehouse_stock i
      JOIN products p ON i.product_id = p.id
      JOIN warehouses w ON i.warehouse_id = w.id
      WHERE 1=1
    `
    const params = []
    
    if (warehouseId) {
      query += ` AND i.warehouse_id = ?`
      params.push(warehouseId)
    }
    
    query += ` ORDER BY p.name ASC`
    
    const [rows] = await pool.query(query, params)
    
    // 2. Enriquecer con detalles (IMEI, Serial, Lote) si corresponde
    // Para no hacer N queries, podemos hacer una segunda query masiva o hacerlo on-demand.
    // Dado que es un reporte, intentaremos agrupar.
    
    // Filtramos productos que requieren detalle
    const productsWithDetails = rows.filter(r => ['IMEI', 'SERIAL', 'MEDICINAL'].includes(r.product_type))
    
    if (productsWithDetails.length > 0) {
        // Extraer IDs únicos para evitar duplicados en la cláusula IN
        const productIds = [...new Set(productsWithDetails.map(r => r.product_id))]
        
        if (productIds.length > 0) {
          // Fetch IMEIs
          const [imeis] = await pool.query(
              `SELECT product_id, imei, status, warehouse_id FROM product_imeis WHERE product_id IN (?) AND status = 'AVAILABLE'`,
              [productIds]
          )
          
          // Fetch Serials
          const [serials] = await pool.query(
              `SELECT product_id, serial_no, status, warehouse_id FROM product_serials WHERE product_id IN (?) AND status = 'AVAILABLE'`,
              [productIds]
          )
          
          // Fetch Batches (Lotes) - MEDICINAL
          const [batches] = await pool.query(
              `SELECT product_id, batch_no, quantity, expiry_date, warehouse_id FROM product_batches WHERE product_id IN (?) AND quantity > 0`,
              [productIds]
          )

          // Asignar a cada row
          for (const row of rows) {
              // Filter details by the row's warehouse_id
              const currentWarehouseId = row.warehouse_id ? Number(row.warehouse_id) : 1 // Default to 1 if null
              const stockQty = Number(row.quantity || 0)

              if (row.product_type === 'IMEI') {
                  const filtered = imeis
                    .filter(x => x.product_id === row.product_id && (x.warehouse_id ? Number(x.warehouse_id) : 1) === currentWarehouseId)
                  
                  const items = filtered.map(x => x.imei)
                  const detailQty = items.length
                  
                  let detailStr = items.length > 0 ? items.join('\n') : ''
                  if (detailQty !== stockQty) {
                      detailStr += `\n[⚠️ Mismatch: ${detailQty} IMEIs vs Stock ${stockQty}]`
                  }
                  row.details = detailStr

              } else if (row.product_type === 'SERIAL') {
                  const filtered = serials
                    .filter(x => x.product_id === row.product_id && (x.warehouse_id ? Number(x.warehouse_id) : 1) === currentWarehouseId)
                  
                  const items = filtered.map(x => x.serial_no)
                  const detailQty = items.length

                  let detailStr = items.length > 0 ? items.join('\n') : ''
                  if (detailQty !== stockQty) {
                      detailStr += `\n[⚠️ Mismatch: ${detailQty} Series vs Stock ${stockQty}]`
                  }
                  row.details = detailStr

              } else if (row.product_type === 'MEDICINAL') {
                  const filtered = batches
                      .filter(x => x.product_id === row.product_id && (x.warehouse_id ? Number(x.warehouse_id) : 1) === currentWarehouseId)
                  
                  const detailQty = filtered.reduce((sum, b) => sum + Number(b.quantity), 0)
                  const items = filtered.map(x => `Lote: ${x.batch_no} (${x.quantity}) [Vence: ${x.expiry_date ? new Date(x.expiry_date).toISOString().slice(0,10) : 'N/A'}]`)
                  
                  let detailStr = items.length > 0 ? items.join('\n') : ''
                  if (detailQty !== stockQty) {
                       detailStr += `\n[⚠️ Mismatch: Lotes suman ${detailQty} vs Stock ${stockQty}]`
                  }
                  row.details = detailStr

              } else {
                  row.details = ''
              }
          }
        }
    } else {
        // Asegurar que todos tengan la propiedad details aunque sea vacía
        for (const row of rows) {
            row.details = ''
        }
    }

    return res.json(rows)
  } catch (err) {
    console.error('Inventory Stock GET error:', err)
    return res.status(500).json({ error: 'Server error' })
  }
})

import { registerMovement } from '../services/inventory.js'

// Crear movimiento manual (Ajuste)
router.post('/adjust', authMiddleware, permissionMiddleware('inventory:write'), async (req, res) => {
  try {
    const { productId, warehouseId, type, quantity, notes, batches, imeis, serials, variants } = req.body
    const debugTraceId = String(req.body?.debugTraceId || `srv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)

    // #region debug-point B:adjust-entry
    fetch('http://127.0.0.1:7777/event', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: 'stock-double-adjust',
        runId: 'pre-fix',
        hypothesisId: 'B',
        traceId: debugTraceId,
        location: 'server/routes/inventory.js:/adjust:entry',
        msg: '[DEBUG] Backend recibio POST /inventory/adjust',
        data: {
          productId,
          warehouseId,
          type,
          quantity,
          userId: req.user?.id || null,
          productType: req.body?.productType || null
        },
        ts: Date.now()
      })
    }).catch(() => {})
    // #endregion
    
    if (!productId || !warehouseId || !type || !quantity) {
      return res.status(400).json({ error: 'Faltan datos requeridos' })
    }

    // Validar tipo
    if (!['INITIAL', 'ADJUSTMENT'].includes(type)) {
      return res.status(400).json({ error: 'Tipo de movimiento inválido para ajuste manual' })
    }

    const qty = Number(quantity)
    if (qty === 0) return res.status(400).json({ error: 'La cantidad no puede ser 0' })

    const pool = await getPool()
    await ensureInventoryAdjustmentTypes(pool)
    const conn = await pool.getConnection()
    
    try {
      await conn.beginTransaction()

      const [[productRow]] = await conn.query(
        'SELECT product_type FROM products WHERE id = ? LIMIT 1',
        [productId]
      )
      const normalizedProductType = String(productRow?.product_type || req.body?.productType || '').toUpperCase()
      const normalizedVariants = normalizeInventorySerializedVariants(variants)

      // Determinar tipo real para el servicio (ADJUSTMENT_IN o ADJUSTMENT_OUT)
      // Si el usuario seleccionó INITIAL, siempre es positivo (entrada)
      // Si es ADJUSTMENT, depende del signo
      let realType = type
      let absQty = Math.abs(qty)

      if (type === 'ADJUSTMENT') {
        realType = qty > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT'
      } else if (type === 'INITIAL') {
        if (qty < 0) throw new Error('El stock inicial no puede ser negativo')
      }

      if (normalizedProductType === 'IMEI') {
        if (!Array.isArray(imeis) || imeis.length !== absQty) {
          throw new Error(`Debes ingresar exactamente ${absQty} IMEI(s) para el ajuste`)
        }
      }
      if (normalizedProductType === 'SERIAL') {
        if (!Array.isArray(serials) || serials.length !== absQty) {
          throw new Error(`Debes ingresar exactamente ${absQty} serie(s) para el ajuste`)
        }
      }
      if (normalizedProductType === 'VARIANT_SERIALIZED') {
        const variantUnitCount = normalizedVariants.reduce((sum, variant) => sum + variant.units.length, 0)
        if (variantUnitCount !== absQty) {
          throw new Error(`Debes ingresar exactamente ${absQty} unidad(es) serializadas para el ajuste`)
        }
        const imeis = normalizedVariants.flatMap(variant => variant.units.map(unit => unit.imei).filter(Boolean))
        const serialNumbers = normalizedVariants.flatMap(variant => variant.units.map(unit => unit.serialNo).filter(Boolean))
        if (new Set(imeis).size !== imeis.length) {
          throw new Error('Hay IMEIs duplicados dentro del ajuste')
        }
        if (new Set(serialNumbers).size !== serialNumbers.length) {
          throw new Error('Hay series duplicadas dentro del ajuste')
        }
      }

      const movementNotes = buildAdjustmentNotes({
        baseNotes: notes,
        qty,
        batches,
        imeis,
        serials,
        variants: normalizedVariants
      })

      // #region debug-point C:before-register-movement
      fetch('http://127.0.0.1:7777/event', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'stock-double-adjust',
          runId: 'pre-fix',
          hypothesisId: 'C',
          traceId: debugTraceId,
          location: 'server/routes/inventory.js:/adjust:before-registerMovement',
          msg: '[DEBUG] Antes de registerMovement en ajuste',
          data: {
            productId,
            warehouseId,
            inputType: type,
            realType,
            absQty,
            qty,
            productType: normalizedProductType || null
          },
          ts: Date.now()
        })
      }).catch(() => {})
      // #endregion

      await registerMovement({
        productId,
        warehouseId,
        type: realType,
        quantity: absQty,
        userId: req.user?.id,
        notes: movementNotes
      }, conn)

      // #region debug-point C:after-register-movement
      fetch('http://127.0.0.1:7777/event', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'stock-double-adjust',
          runId: 'pre-fix',
          hypothesisId: 'C',
          traceId: debugTraceId,
          location: 'server/routes/inventory.js:/adjust:after-registerMovement',
          msg: '[DEBUG] Despues de registerMovement en ajuste',
          data: {
            productId,
            warehouseId,
            realType,
            absQty
          },
          ts: Date.now()
        })
      }).catch(() => {})
      // #endregion

      // Si es una entrada (qty > 0), registrar detalles
      if (qty > 0) {
        // 1. Lotes (Medicinal)
        if (batches && Array.isArray(batches) && batches.length > 0) {
          for (const batch of batches) {
            if (batch.batchNo && batch.expiryDate && batch.quantity > 0) {
              await conn.query(
                'INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity, warehouse_id) VALUES (?, ?, ?, ?, ?)',
                [productId, batch.batchNo, batch.expiryDate, batch.quantity, warehouseId]
              )
            }
          }
        }

        // 2. IMEIs
        if (imeis && Array.isArray(imeis) && imeis.length > 0) {
          if (imeis.length !== absQty) {
             throw new Error(`La cantidad de IMEIs (${imeis.length}) no coincide con la cantidad del ajuste (${absQty})`)
          }
          for (const imei of imeis) {
            if (!imei) continue
            const [existing] = await conn.query(
              'SELECT id, product_id, status FROM product_imeis WHERE imei = ? LIMIT 1',
              [imei]
            )

            if (existing.length > 0) {
              const current = existing[0]
              const currentStatus = String(current.status || '').toUpperCase()

              if (Number(current.product_id) !== Number(productId)) {
                throw new Error(`El IMEI ${imei} ya existe en otro producto`)
              }

              if (currentStatus === 'AVAILABLE') {
                throw new Error(`El IMEI ${imei} ya existe y está disponible`)
              }

              if (!REACTIVATABLE_DETAIL_STATUSES.has(currentStatus)) {
                throw new Error(`El IMEI ${imei} ya existe con estado ${currentStatus} y no puede reingresarse por ajuste`)
              }

              await conn.query(
                'UPDATE product_imeis SET status = "AVAILABLE", warehouse_id = ? WHERE id = ?',
                [warehouseId, current.id]
              )
              continue
            }

            await conn.query(
              'INSERT INTO product_imeis (product_id, imei, status, warehouse_id) VALUES (?, ?, "AVAILABLE", ?)',
              [productId, imei, warehouseId]
            )
          }
        }

        // 3. Series
        if (serials && Array.isArray(serials) && serials.length > 0) {
          if (serials.length !== absQty) {
             throw new Error(`La cantidad de series (${serials.length}) no coincide con la cantidad del ajuste (${absQty})`)
          }
          for (const serial of serials) {
            if (!serial) continue
            const [existing] = await conn.query(
              'SELECT id, product_id, status FROM product_serials WHERE serial_no = ? LIMIT 1',
              [serial]
            )

            if (existing.length > 0) {
              const current = existing[0]
              const currentStatus = String(current.status || '').toUpperCase()

              if (Number(current.product_id) !== Number(productId)) {
                throw new Error(`La serie ${serial} ya existe en otro producto`)
              }

              if (currentStatus === 'AVAILABLE') {
                throw new Error(`La serie ${serial} ya existe y está disponible`)
              }

              if (!REACTIVATABLE_DETAIL_STATUSES.has(currentStatus)) {
                throw new Error(`La serie ${serial} ya existe con estado ${currentStatus} y no puede reingresarse por ajuste`)
              }

              await conn.query(
                'UPDATE product_serials SET status = "AVAILABLE", warehouse_id = ? WHERE id = ?',
                [warehouseId, current.id]
              )
              continue
            }

            await conn.query(
              'INSERT INTO product_serials (product_id, serial_no, status, warehouse_id) VALUES (?, ?, "AVAILABLE", ?)',
              [productId, serial, warehouseId]
            )
          }
        }

        if (normalizedProductType === 'VARIANT_SERIALIZED') {
          for (const variant of normalizedVariants) {
            for (const unit of variant.units) {
              if (variant.identifierMode === 'IMEI' && !unit.imei) {
                throw new Error(`Debes ingresar IMEI en la variante ${variant.name || variant.variantId}`)
              }
              if (variant.identifierMode === 'SERIAL' && !unit.serialNo) {
                throw new Error(`Debes ingresar serie en la variante ${variant.name || variant.variantId}`)
              }

              const identifierValue = variant.identifierMode === 'SERIAL' ? unit.serialNo : unit.imei
              const identifierColumn = variant.identifierMode === 'SERIAL' ? 'serial_no' : 'imei'
              const [existing] = await conn.query(
                `SELECT id, product_id, variant_id, status
                 FROM product_variant_units
                 WHERE ${identifierColumn} = ?
                 LIMIT 1`,
                [identifierValue]
              )

              if (existing.length > 0) {
                const current = existing[0]
                const currentStatus = String(current.status || '').toUpperCase()

                if (Number(current.product_id) !== Number(productId)) {
                  throw new Error(`${variant.identifierMode === 'SERIAL' ? 'La serie' : 'El IMEI'} ${identifierValue} ya existe en otro producto`)
                }

                if (currentStatus === 'AVAILABLE') {
                  throw new Error(`${variant.identifierMode === 'SERIAL' ? 'La serie' : 'El IMEI'} ${identifierValue} ya existe y está disponible`)
                }

                if (!REACTIVATABLE_DETAIL_STATUSES.has(currentStatus)) {
                  throw new Error(`${variant.identifierMode === 'SERIAL' ? 'La serie' : 'El IMEI'} ${identifierValue} ya existe con estado ${currentStatus} y no puede reingresarse por ajuste`)
                }

                await conn.query(
                  'UPDATE product_variant_units SET status = "AVAILABLE", warehouse_id = ?, variant_id = ? WHERE id = ?',
                  [warehouseId, variant.variantId, current.id]
                )
                continue
              }

              await conn.query(
                'INSERT INTO product_variant_units (product_id, variant_id, imei, serial_no, warehouse_id, status) VALUES (?, ?, ?, ?, ?, "AVAILABLE")',
                [productId, variant.variantId, unit.imei, unit.serialNo, warehouseId]
              )
            }
          }
        }
      }

      if (qty < 0) {
        if (normalizedProductType === 'MEDICINAL') {
          const exitBatches = (Array.isArray(batches) ? batches : [])
            .map(batch => ({
              id: Number(batch?.id || batch?.batchId || 0),
              batchNo: String(batch?.batchNo || batch?.batch_no || '').trim(),
              quantity: Number(batch?.quantity || 0),
            }))
            .filter(batch => batch.quantity > 0)

          if (exitBatches.length === 0) {
            throw new Error('Selecciona los lotes de los que sale el producto')
          }
          if (exitBatches.some(batch => !Number.isInteger(batch.id) || batch.id <= 0 || !Number.isInteger(batch.quantity))) {
            throw new Error('Las cantidades de salida por lote deben ser enteras')
          }
          if (new Set(exitBatches.map(batch => batch.id)).size !== exitBatches.length) {
            throw new Error('No puedes repetir el mismo lote en la salida')
          }

          const exitSum = exitBatches.reduce((sum, batch) => sum + batch.quantity, 0)
          if (exitSum !== absQty) {
            throw new Error(`La suma de lotes (${exitSum}) debe coincidir con la salida (${absQty})`)
          }

          for (const batch of exitBatches) {
            const [result] = await conn.query(
              `UPDATE product_batches
               SET quantity = quantity - ?
               WHERE id = ? AND product_id = ? AND warehouse_id = ? AND quantity >= ?`,
              [batch.quantity, batch.id, productId, warehouseId, batch.quantity]
            )
            if (!result.affectedRows) {
              throw new Error(`El lote ${batch.batchNo || batch.id} no tiene suficiente existencia en este almacén`)
            }
          }
        }

        if (imeis && Array.isArray(imeis) && imeis.length > 0) {
          for (const imei of imeis) {
            if (!imei) continue
            const [result] = await conn.query(
              'UPDATE product_imeis SET status = "DAMAGED" WHERE product_id = ? AND imei = ? AND warehouse_id = ? AND status = "AVAILABLE"',
              [productId, imei, warehouseId]
            )
            if (!result.affectedRows) {
              throw new Error(`El IMEI ${imei} no está disponible en el almacén seleccionado`)
            }
          }
        }

        if (serials && Array.isArray(serials) && serials.length > 0) {
          for (const serial of serials) {
            if (!serial) continue
            const [result] = await conn.query(
              'UPDATE product_serials SET status = "DAMAGED" WHERE product_id = ? AND serial_no = ? AND warehouse_id = ? AND status = "AVAILABLE"',
              [productId, serial, warehouseId]
            )
            if (!result.affectedRows) {
              throw new Error(`La serie ${serial} no está disponible en el almacén seleccionado`)
            }
          }
        }

        if (normalizedProductType === 'VARIANT_SERIALIZED') {
          for (const variant of normalizedVariants) {
            for (const unit of variant.units) {
              const identifierValue = variant.identifierMode === 'SERIAL' ? unit.serialNo : unit.imei
              if (!identifierValue) {
                throw new Error(`Falta ${variant.identifierMode === 'SERIAL' ? 'serie' : 'IMEI'} en una unidad serializada`)
              }

              let result
              if (unit.id) {
                ;[result] = await conn.query(
                  `UPDATE product_variant_units
                   SET status = "DAMAGED"
                   WHERE id = ? AND product_id = ? AND variant_id = ? AND warehouse_id = ? AND status = "AVAILABLE"`,
                  [unit.id, productId, variant.variantId, warehouseId]
                )
              } else {
                const identifierColumn = variant.identifierMode === 'SERIAL' ? 'serial_no' : 'imei'
                ;[result] = await conn.query(
                  `UPDATE product_variant_units
                   SET status = "DAMAGED"
                   WHERE product_id = ? AND variant_id = ? AND ${identifierColumn} = ? AND warehouse_id = ? AND status = "AVAILABLE"`,
                  [productId, variant.variantId, identifierValue, warehouseId]
                )
              }

              if (!result?.affectedRows) {
                throw new Error(`${variant.identifierMode === 'SERIAL' ? 'La serie' : 'El IMEI'} ${identifierValue} no está disponible en el almacén seleccionado para esa variante`)
              }
            }
          }
        }
      }

      // #region debug-point C:before-commit
      fetch('http://127.0.0.1:7777/event', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'stock-double-adjust',
          runId: 'pre-fix',
          hypothesisId: 'C',
          traceId: debugTraceId,
          location: 'server/routes/inventory.js:/adjust:before-commit',
          msg: '[DEBUG] Ajuste listo para commit',
          data: {
            productId,
            warehouseId,
            realType,
            absQty,
            qty
          },
          ts: Date.now()
        })
      }).catch(() => {})
      // #endregion
      await conn.commit()

      // #region debug-point B:adjust-success
      fetch('http://127.0.0.1:7777/event', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'stock-double-adjust',
          runId: 'pre-fix',
          hypothesisId: 'B',
          traceId: debugTraceId,
          location: 'server/routes/inventory.js:/adjust:success',
          msg: '[DEBUG] Backend completo ajuste OK',
          data: {
            productId,
            warehouseId,
            realType,
            absQty
          },
          ts: Date.now()
        })
      }).catch(() => {})
      // #endregion
      return res.json({ success: true })
    } catch (err) {
      await conn.rollback()
      // #region debug-point E:adjust-tx-error
      fetch('http://127.0.0.1:7777/event', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: 'stock-double-adjust',
          runId: 'pre-fix',
          hypothesisId: 'E',
          traceId: debugTraceId,
          location: 'server/routes/inventory.js:/adjust:tx-error',
          msg: '[DEBUG] Error en transaccion de ajuste',
          data: {
            productId,
            warehouseId,
            type,
            quantity,
            error: err?.message || 'unknown'
          },
          ts: Date.now()
        })
      }).catch(() => {})
      // #endregion
      console.error('Inventory Adjust Transaction Error:', err)
      return res.status(500).json({ error: err.message || 'Error al procesar ajuste' })
    } finally {
      conn.release()
    }
  } catch (err) {
    console.error('Inventory Adjust POST error:', err)
    return res.status(500).json({ error: 'Server error' })
  }
})

export default router
