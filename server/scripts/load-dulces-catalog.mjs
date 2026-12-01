import fs from 'fs'
import path from 'path'
import mysql from 'mysql2/promise'
import dotenv from 'dotenv'
import { fileURLToPath } from 'url'

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const uploadsDir = path.join(serverDir, 'uploads')
const sqlPath = process.argv[2] || 'C:/Users/DTM/Downloads/tblproductos.sql'
const requiredDatabase = process.argv[3] || ''
const IMPORT_NOTE = 'Importacion catalogo dulcesm'
const STORE_WAREHOUSE_ID = 1
const BODEGA_WAREHOUSE_ID = 3

dotenv.config({ path: path.join(serverDir, '.env') })

function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[.]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function foldSupplier(value) {
  return fold(value).replace(/\bs\s+a\b/g, 'sa').replace(/\s+/g, ' ').trim()
}

function foldBrand(value) {
  const key = fold(value)
  if (key === 'gen' || key === 'generico') return 'generico'
  return key
}

function foldComponent(value) {
  const key = fold(value)
  if (key === 'heramientas' || key === 'herramientas') return 'herramientas'
  return key || 'general'
}

function cleanText(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (!max || text.length <= max) return text
  return text.slice(0, max)
}

function pickDisplay(values, max, fallback) {
  const counts = new Map()
  for (const value of values) {
    const name = cleanText(value, max)
    if (!name) continue
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  let best = fallback
  let bestScore = -1
  for (const [name, count] of counts) {
    const caps = (name.match(/[A-ZÁÉÍÓÚÑ]/g) || []).length
    const score = count * 1000 + caps * 10 + Math.min(name.length, 80)
    if (score > bestScore) {
      best = name
      bestScore = score
    }
  }
  return cleanText(best || fallback, max)
}

function sniffImage(buffer) {
  if (!buffer || buffer.length < 8) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg'
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png'
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

function fileSafe(value) {
  const safe = String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
  return safe || 'producto'
}

const UNIT_BY_KEY = new Map([
  ['unidad', { code: 'UND', name: 'UNIDAD' }],
  ['paquete', { code: 'PAQ', name: 'PAQUETE' }],
  ['set', { code: 'SET', name: 'SET' }],
  ['libra', { code: 'LIB', name: 'LIBRA' }],
  ['litro', { code: 'LT', name: 'LITRO' }],
  ['manga', { code: 'MNG', name: 'MANGA' }],
  ['kit', { code: 'KIT', name: 'KIT' }],
  ['saco', { code: 'SAC', name: 'SACO' }],
  ['pachon', { code: 'PCHN', name: 'PACHON' }],
  ['rollo', { code: 'RLL', name: 'ROLLO' }],
  ['juego', { code: 'JGO', name: 'JUEGO' }],
  ['onza', { code: 'ONZ', name: 'ONZA' }],
  ['caja', { code: 'CJA', name: 'CAJA' }],
  ['par', { code: 'PAR', name: 'PARES' }],
  ['pares', { code: 'PAR', name: 'PARES' }],
  ['metro', { code: 'MTS', name: 'METROS' }],
  ['metros', { code: 'MTS', name: 'METROS' }],
])

function unitFor(raw) {
  const key = fold(raw)
  if (UNIT_BY_KEY.has(key)) return UNIT_BY_KEY.get(key)
  const letters = key.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 8) || 'UND'
  const name = cleanText(raw, 64) || 'UNIDAD'
  return { code: letters, name: name.toUpperCase() }
}

const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  multipleStatements: true,
  charset: 'utf8mb4',
  connectTimeout: 20000,
})

try {
  await conn.query('SET NAMES utf8mb4')
  const [dbRows] = await conn.query('SELECT DATABASE() AS dbName')
  const activeDatabase = String(dbRows?.[0]?.dbName || '')
  if (!requiredDatabase || activeDatabase !== requiredDatabase) {
    throw new Error(`Carga cancelada. La base activa es "${activeDatabase || '(ninguna)'}" y se esperaba "${requiredDatabase || '(sin confirmar)'}".`)
  }
  const sql = fs.readFileSync(sqlPath)
  await conn.query(sql.toString('utf8'))

  const [summaryRows] = await conn.query(`
    SELECT COUNT(*) AS total,
           SUM(imagen IS NOT NULL AND OCTET_LENGTH(imagen) > 0) AS withImage
    FROM tblproductos
  `)
  const [sourceRows] = await conn.query(`
    SELECT strProductoCodigo, strProductoNombre, strProductoDescripcion, strProductoMedida,
           intProductoInicial, intInventariominimo, intProductoActual, intProductoActual_bodega,
           decProductoCosto, decProductoPrecio, decProductoPrecio2, decProductoPrecio3,
           strProveedorNombre, imagen, dateVencimiento, strTipoProducto, strMarca, strComponente
    FROM tblproductos
  `)

  const usedSkus = new Set()
  const [existingProducts] = await conn.query('SELECT id, sku, product_code, name, product_type FROM products')
  const existingBySku = new Map()
  for (const product of existingProducts) {
    if (product.sku) existingBySku.set(String(product.sku), product)
    if (product.product_code) existingBySku.set(String(product.product_code), product)
    if (product.sku) usedSkus.add(String(product.sku))
    if (product.product_code) usedSkus.add(String(product.product_code))
  }

  const prepared = []
  const skipped = []
  for (const row of sourceRows) {
    const baseSku = cleanText(row.strProductoCodigo, 80)
    const name = cleanText(row.strProductoNombre, 160)
    if (!baseSku || !name) {
      skipped.push({ sku: baseSku || '(vacio)', reason: 'codigo o nombre vacio' })
      continue
    }

    let sku = baseSku
    let suffix = 2
    while (usedSkus.has(sku)) {
      const current = existingBySku.get(sku)
      const sameImportedProduct = current && fold(current.name) === fold(name)
      if (sameImportedProduct) break
      const extra = `-${suffix}`
      sku = `${baseSku.slice(0, 80 - extra.length)}${extra}`
      suffix += 1
    }
    usedSkus.add(sku)

    const descriptionBase = cleanText(row.strProductoDescripcion, 4000)
    const expires = cleanText(row.dateVencimiento, 25)
    const description = expires
      ? cleanText(`${descriptionBase}${descriptionBase ? ' | ' : ''}Vence: ${expires}`, 4000)
      : descriptionBase

    prepared.push({
      sku,
      renamed: sku !== baseSku,
      name,
      description,
      unit: unitFor(row.strProductoMedida),
      initialStock: Math.max(0, Number(row.intProductoInicial) || 0),
      minStock: Math.max(0, Number(row.intInventariominimo) || 0),
      storeStock: Math.max(0, Number(row.intProductoActual) || 0),
      bodegaStock: Math.max(0, Number(row.intProductoActual_bodega) || 0),
      cost: Number(row.decProductoCosto) || 0,
      price: Number(row.decProductoPrecio) || 0,
      price2: Number(row.decProductoPrecio2) || 0,
      price3: Number(row.decProductoPrecio3) || 0,
      supplierKey: foldSupplier(row.strProveedorNombre) || 'sin proveedor',
      supplierRaw: row.strProveedorNombre,
      brandKey: foldBrand(row.strMarca) || 'generico',
      brandRaw: row.strMarca,
      categoryKey: fold(row.strTipoProducto) || 'general',
      categoryRaw: row.strTipoProducto,
      componentKey: foldComponent(row.strComponente),
      componentRaw: row.strComponente,
      image: sniffImage(row.imagen) ? { ext: sniffImage(row.imagen), buffer: row.imagen } : null,
      imageRejected: row.imagen && row.imagen.length > 0 && !sniffImage(row.imagen),
    })
  }

  function groupedDisplay(items, keyName, rawName, max, fallback) {
    const groups = new Map()
    for (const item of items) {
      const key = item[keyName]
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(item[rawName])
    }
    const displays = new Map()
    for (const [key, values] of groups) {
      const preferred = key === 'generico' ? 'Generico' : pickDisplay(values, max, fallback)
      displays.set(key, preferred)
    }
    return displays
  }

  const departmentNames = groupedDisplay(prepared, 'componentKey', 'componentRaw', 120, 'General')
  const categoryNames = groupedDisplay(prepared, 'categoryKey', 'categoryRaw', 120, 'General')
  const brandNames = groupedDisplay(prepared, 'brandKey', 'brandRaw', 120, 'Generico')
  const supplierNames = groupedDisplay(prepared, 'supplierKey', 'supplierRaw', 160, 'Sin proveedor')

  const [departments] = await conn.query('SELECT id, name FROM departments')
  const [categories] = await conn.query('SELECT id, name, department_id FROM categories')
  const [brands] = await conn.query('SELECT id, name FROM brands')
  const [suppliers] = await conn.query('SELECT id, name FROM suppliers')
  const [units] = await conn.query('SELECT id, code, name FROM units')

  const departmentIdByKey = new Map(departments.map(row => [fold(row.name), row.id]))
  const brandIdByKey = new Map()
  for (const row of brands) brandIdByKey.set(foldBrand(row.name), row.id)
  const supplierIdByKey = new Map()
  for (const row of suppliers) supplierIdByKey.set(foldSupplier(row.name), row.id)
  const unitByCode = new Map(units.map(row => [String(row.code).toUpperCase(), row]))
  const categoryIdByKey = new Map()
  for (const row of categories) {
    categoryIdByKey.set(`${row.department_id || 0}|${fold(row.name)}`, row.id)
  }

  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true })

  const stats = {
    source: Number(summaryRows[0].total || 0),
    sourceImages: Number(summaryRows[0].withImage || 0),
    inserted: 0,
    updated: 0,
    skipped: skipped.length,
    renamed: 0,
    imagesSaved: 0,
    imagesRejected: 0,
    departmentsCreated: 0,
    categoriesCreated: 0,
    brandsCreated: 0,
    suppliersCreated: 0,
    unitsCreated: 0,
    storeStock: 0,
    bodegaStock: 0,
  }

  await conn.beginTransaction()

  async function ensureDepartment(key) {
    if (departmentIdByKey.has(key)) return departmentIdByKey.get(key)
    const name = departmentNames.get(key) || 'General'
    const [result] = await conn.query('INSERT INTO departments (name) VALUES (?)', [name])
    departmentIdByKey.set(key, result.insertId)
    stats.departmentsCreated += 1
    return result.insertId
  }

  async function ensureCategory(categoryKey, componentKey) {
    const departmentId = await ensureDepartment(componentKey)
    const mapKey = `${departmentId}|${categoryKey}`
    if (categoryIdByKey.has(mapKey)) return categoryIdByKey.get(mapKey)
    const name = categoryNames.get(categoryKey) || 'General'
    const [result] = await conn.query(
      'INSERT INTO categories (name, parent_id, department_id) VALUES (?, NULL, ?)',
      [name, departmentId]
    )
    categoryIdByKey.set(mapKey, result.insertId)
    stats.categoriesCreated += 1
    return result.insertId
  }

  async function ensureBrand(key) {
    if (brandIdByKey.has(key)) return brandIdByKey.get(key)
    const name = brandNames.get(key) || 'Generico'
    const [result] = await conn.query('INSERT INTO brands (name) VALUES (?)', [name])
    brandIdByKey.set(key, result.insertId)
    stats.brandsCreated += 1
    return result.insertId
  }

  async function ensureSupplier(key) {
    if (supplierIdByKey.has(key)) return supplierIdByKey.get(key)
    const name = supplierNames.get(key) || 'Sin proveedor'
    const [result] = await conn.query('INSERT INTO suppliers (name) VALUES (?)', [name])
    supplierIdByKey.set(key, result.insertId)
    stats.suppliersCreated += 1
    return result.insertId
  }

  async function ensureUnit(unit) {
    const code = cleanText(unit.code, 16).toUpperCase()
    if (unitByCode.has(code)) return code
    await conn.query('INSERT INTO units (code, name) VALUES (?, ?)', [code, cleanText(unit.name, 64) || code])
    unitByCode.set(code, { code, name: unit.name })
    stats.unitsCreated += 1
    return code
  }

  const usedFiles = new Set()
  for (const item of prepared) {
    const existing = existingBySku.get(item.sku)
    const categoryId = await ensureCategory(item.categoryKey, item.componentKey)
    const brandId = await ensureBrand(item.brandKey)
    const supplierId = await ensureSupplier(item.supplierKey)
    const unitCode = await ensureUnit(item.unit)
    const totalStock = item.storeStock + item.bodegaStock
    if (item.renamed) stats.renamed += 1
    if (item.imageRejected) stats.imagesRejected += 1

    let imageUrl = null
    if (item.image) {
      let filename = `dulces-${fileSafe(item.sku)}.${item.image.ext}`
      let n = 2
      while (usedFiles.has(filename)) {
        filename = `dulces-${fileSafe(item.sku)}-${n}.${item.image.ext}`
        n += 1
      }
      usedFiles.add(filename)
      fs.writeFileSync(path.join(uploadsDir, filename), item.image.buffer)
      imageUrl = `/uploads/${filename}`
      stats.imagesSaved += 1
    }

    const values = [
      item.name, item.sku, item.sku, categoryId, brandId, supplierId,
      item.price, item.price2, item.price3, item.cost, item.cost, item.cost,
      totalStock, item.initialStock, item.minStock, unitCode, item.description || null,
      imageUrl, 'GENERAL',
    ]

    let productId
    if (existing && fold(existing.name) === fold(item.name)) {
      productId = existing.id
      await conn.query(
        `UPDATE products
         SET name=?, sku=?, product_code=?, category_id=?, brand_id=?, supplier_id=?,
             price=?, price2=?, price3=?, cost=?, avg_cost=?, last_cost=?,
             stock=?, initial_stock=?, min_stock=?, unit=?, description=?,
             image_url=COALESCE(?, image_url), product_type=?
         WHERE id=?`,
        [...values, productId]
      )
      stats.updated += 1
    } else if (existing) {
      stats.skipped += 1
      skipped.push({ sku: item.sku, reason: `codigo ya usado por ${existing.name}` })
      continue
    } else {
      const [result] = await conn.query(
        `INSERT INTO products
          (name, sku, product_code, category_id, brand_id, supplier_id,
           price, price2, price3, cost, avg_cost, last_cost,
           stock, initial_stock, min_stock, unit, description, image_url, product_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        values
      )
      productId = result.insertId
      existingBySku.set(item.sku, { id: productId, sku: item.sku, name: item.name, product_type: 'GENERAL' })
      stats.inserted += 1
    }

    await conn.query(
      `INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`,
      [productId, STORE_WAREHOUSE_ID, item.storeStock]
    )
    if (item.bodegaStock > 0) {
      await conn.query(
        `INSERT INTO product_warehouse_stock (product_id, warehouse_id, quantity)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`,
        [productId, BODEGA_WAREHOUSE_ID, item.bodegaStock]
      )
    }
    stats.storeStock += item.storeStock
    stats.bodegaStock += item.bodegaStock

    if (imageUrl) {
      const [images] = await conn.query('SELECT id FROM product_images WHERE product_id = ? LIMIT 1', [productId])
      if (images.length === 0) {
        await conn.query(
          'INSERT INTO product_images (product_id, image_url, sort_order, is_primary) VALUES (?, ?, 0, 1)',
          [productId, imageUrl]
        )
      } else {
        await conn.query(
          'UPDATE product_images SET image_url = ?, is_primary = 1 WHERE id = ?',
          [imageUrl, images[0].id]
        )
      }
    }

    if (!existing) {
      if (item.initialStock > 0) {
        await conn.query(
          `INSERT INTO inventory_movements (product_id, warehouse_id, type, quantity, notes)
           VALUES (?, ?, 'INITIAL', ?, ?)`,
          [productId, STORE_WAREHOUSE_ID, item.initialStock, IMPORT_NOTE]
        )
      }
    }
  }

  await conn.commit()
  console.log(JSON.stringify({ stats, skipped: skipped.slice(0, 30), skippedCount: skipped.length }, null, 2))
} catch (error) {
  try { await conn.rollback() } catch { /* no transaction yet */ }
  console.error(error)
  process.exitCode = 1
} finally {
  await conn.end()
}
