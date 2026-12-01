import mysql from 'mysql2/promise'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: path.join(serverDir, '.env') })

function fold(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

const TOOL_PATTERNS = [
  /\bmolde\b/, /\bcaja para\b/, /\bcaja super\b/, /\bcaja media\b/, /\bcaja de carton\b/,
  /\bespatula/, /\bcortador/, /\bbalanza\b/, /\bbascula\b/,
  /\becofiltro\b/, /\bunidad filtrante\b/, /\bredondel\b/, /\brodillo\b/, /\bestencil\b/,
  /\bcapacillo/, /\bbandeja\b/, /\bbase giratoria\b/, /\bbase de pastel\b/, /\bbase para pastel\b/,
  /\bbases para pastel\b/, /\bporta pastel\b/, /\banillo\b/,
  /\baro\b/, /\balfombra\b/, /\balisador\b/, /\bescuadra\b/, /\baerografo\b/, /\babrelatas\b/,
  /\balambre\b/, /\btopper\b/, /\btooper\b/, /\bvelita\b/, /\bvelas\b/, /\bvela\b/, /\bcorona\b/,
  /\bacetato\b/, /papel encerado/, /\btamizador\b/, /\bcuchilla\b/, /\bcuchillo/, /\bsierra\b/,
  /\brebanador\b/, /\bboquilla\b/, /\bduya\b/, /\bpeine\b/, /\bacoplador\b/, /\bduroport\b/,
  /\bset de duya/, /\bkit de espatula/, /\bkit mini espatula/, /\bkit de topper\b/, /\bkit cuchillo/,
  /manga desechable/, /manga repostera/, /\bextractor\b/, /\bprensa\b/, /\bdispensador\b/,
  /\batomizador\b/, /\brociador\b/, /\bbrocha\b/, /\bpincel\b/, /\btermometro\b/,
  /\bcolador\b/, /\bbatidora\b/, /\bhorno\b/, /\brefractario\b/, /\bcharola\b/,
  /\bpala\b/, /\bcuchara\b/, /\bplato\b/, /\bvaso\b/, /\bcopa\b/, /\bexhibidor\b/,
  /\bpinza\b/, /\bmedidor\b/, /\bjarra\b/, /\brack\b/, /\brejilla\b/, /\bsoporte\b/,
  /\bnivelador\b/, /\btexturizador\b/, /\bnervador\b/, /\bcortadora\b/, /\bmaquina\b/,
  /\bliston\b/, /\betiqueta\b/, /\bsticker\b/,
  /papel aluminio/, /\bfilm\b/, /\bclavo\b/, /\bflorero\b/,
  /\bcutter\b/, /\bregla\b/, /\bplantilla\b/, /\bmarcador\b/,
  /\bchispa fria/, /\bpaquete de velas\b/, /\bset copas\b/,
  /\bpaleta de silicon\b/, /\bespatulas\b/, /\bmini espatula\b/,
  /\bespumador\b/, /\bsifon\b/, /\bcontenedor\b/, /\bpelador\b/, /\bestecas\b/,
  /\bextrusor\b/, /\bbase plastica\b/, /\bsoportes?\b/, /\bset de \d+ piezas\b/,
]

const SHORT_LIFE = [
  /\bcrema\b/, /\bchantilly\b/, /\brelleno\b/, /\bmantequilla\b/, /\bleche\b/, /\bqueso\b/,
  /\bdulce de leche\b/, /\btopping\b/, /\bambiante\b/, /\bbakefil\b/, /\bdip\b/, /\bglaze\b/,
  /\bnata\b/, /\byogur/, /\bfruitfil\b/, /\bgloss\b/, /pastel basico/,
]

const LONG_LIFE = [
  /\bchocolate\b/, /\bcacao\b/, /\bcocoa\b/, /\blevadura\b/, /\bazucar\b/, /\bharina\b/,
  /\bpudding\b/, /\bchiffon\b/, /\bvelvet\b/, /polvo para hornear/, /polvo de hornear/,
  /\balmendra/, /\bnuez/, /\bcoco\b/, /\bvainilla\b/, /\bcanela\b/, /\bmaicena\b/,
  /\bfecula\b/, /\bgelatina\b/, /\bgrenetina\b/, /\besencia\b/, /\bextracto\b/,
  /\bgotitas\b/, /\bfondant\b/, /pasta de azucar/, /\bglucosa\b/, /\bmiel\b/,
  /\bbicarbonato\b/, /\bconfeti\b/, /\bchispa/, /\bsprinkle/, /\bperla\b/,
  /\bcolorante\b/, /color en gel/, /\bmatizador\b/, /papel oro/, /\bencaje\b/,
  /papel arroz/, /tinta comestible/, /\bbetun\b/, /\bfrosting\b/, /\bganache\b/,
  /\bcobertura\b/, /\bpraline\b/, /\bcaramelo\b/, /\bgomita\b/, /\bmalvavisco\b/,
  /\bbombon\b/, /\barequipe\b/, /\bcajeta\b/, /\blechera\b/, /\bmermelada\b/,
  /\bjalea\b/, /\bfruta\b/, /\bfrutas\b/, /\bconserva\b/, /\balmibar\b/,
  /\bcereza\b/, /\bdurazno\b/, /\bmango\b/, /\bmaracuya\b/, /\blimon\b/,
  /\bnaranja\b/, /\bsaborizante\b/, /\bconcentrado\b/, /\bjarabe\b/,
  /\bavellana\b/, /\bpistacho\b/, /\bpasas\b/, /\barandano\b/, /\bsaco de\b/,
  /\bunique\b/, /\bpicsa\b/, /azucar triple/, /\bglass\b/, /\bimpalpable\b/,
]

const LOT_CATEGORIES = new Set(['relleno', 'rellenos', 'cobertura', 'coberturas'])
const LOT_DEPARTMENTS = new Set(['materia prima'])

export function classifyProduct(row) {
  const name = fold(row.name)
  const category = fold(row.category)
  const department = fold(row.department)
  const isTool = TOOL_PATTERNS.some(pattern => pattern.test(name)) && !/caja de regalo/.test(name)
  const cannedOrShelf = /leche condensada|leche evaporada|leche de coco|mantequilla de mani|vinagre|esencia|colorante|color en gel|matizador|en polvo|saco de|premezcla|harina|azucar|chocolate|cocoa|cacao|levadura|perla|sprinkle|chispa de|fondant|papel arroz|papel oro|encaje|bicarbonato|guinda|angelito|en mitades|glit /
  const shelfStable = cannedOrShelf.test(name)
  const shortLife = SHORT_LIFE.some(pattern => pattern.test(name))
    && !/leche condensada|leche evaporada|leche de coco|mantequilla de mani/.test(name)
  const longLife = LONG_LIFE.some(pattern => pattern.test(name))
  const foodByGroup = LOT_CATEGORIES.has(category) || (LOT_DEPARTMENTS.has(department) && ['cocina', 'decoracion', 'relleno', 'rellenos', 'cobertura', 'coberturas'].includes(category))

  if (isTool) return { kind: 'general', reason: 'herramienta, empaque o accesorio' }
  if (shortLife) return { kind: 'lote', life: 'corto', reason: 'perecedero' }
  if (shelfStable || longLife || foodByGroup) return { kind: 'lote', life: 'largo', reason: 'insumo seco o comestible' }
  return { kind: 'general', reason: 'sin vencimiento' }
}

const apply = process.argv.includes('--apply')
const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
})

const [rows] = await conn.query(`
  SELECT p.id, p.sku, p.name, p.unit, c.name AS category, d.name AS department,
         COALESCE(SUM(pws.quantity), 0) AS stock
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN departments d ON d.id = c.department_id
  LEFT JOIN product_warehouse_stock pws ON pws.product_id = p.id
  WHERE p.description LIKE '%Vence:%'
  GROUP BY p.id
`)

const buckets = { general: [], loteCorto: [], loteLargo: [] }
for (const row of rows) {
  const result = classifyProduct(row)
  row.classification = result
  const item = `${row.department || '-'} | ${row.category || '-'} | ${row.name}`
  if (result.kind === 'general') buckets.general.push(item)
  else if (result.life === 'corto') buckets.loteCorto.push(item)
  else buckets.loteLargo.push(item)
}

console.log(JSON.stringify({
  general: buckets.general.length,
  loteCorto: buckets.loteCorto.length,
  loteLargo: buckets.loteLargo.length,
  total: rows.length,
}))

if (!apply) {
  console.log('\nLOTE CORTO')
  buckets.loteCorto.forEach(line => console.log(line))
  console.log('\nLOTE LARGO FUERA DE MATERIA PRIMA')
  buckets.loteLargo.filter(line => !line.toLowerCase().includes('materia prima')).forEach(line => console.log(line))
  console.log('\nGENERAL EN MATERIA PRIMA')
  buckets.general.filter(line => fold(line).includes('materia prima')).forEach(line => console.log(line))
  await conn.end()
  process.exit(0)
}

const [batchColumns] = await conn.query('SHOW COLUMNS FROM product_batches')
const hasWarehouse = batchColumns.some(column => column.Field === 'warehouse_id')
const shortExpiry = '2027-03-30'
const longExpiry = '2027-11-30'

await conn.beginTransaction()
let batchesCreated = 0
for (const row of rows) {
  const result = row.classification
  if (result.kind === 'general') {
    await conn.query(
      `UPDATE products SET product_type = 'GENERAL', tracking_profile = NULL, tracking_meta = NULL WHERE id = ?`,
      [row.id]
    )
    await conn.query('DELETE FROM product_batches WHERE product_id = ?', [row.id])
    continue
  }

  const meta = JSON.stringify({
    storageNotes: 'Prueba local. El vencimiento del lote es de ensayo; la fecha Vence del archivo era de captura.',
    presentation: row.unit || '',
  })
  await conn.query(
    `UPDATE products SET product_type = 'MEDICINAL', tracking_profile = 'ALIMENTO', tracking_meta = ? WHERE id = ?`,
    [meta, row.id]
  )
  await conn.query('DELETE FROM product_batches WHERE product_id = ?', [row.id])

  const quantity = Number(row.stock || 0)
  if (quantity <= 0) continue
  const batchNo = `INI-${String(row.sku || row.id).replace(/\s+/g, '').slice(0, 80)}`
  const expiry = result.life === 'corto' ? shortExpiry : longExpiry
  if (hasWarehouse) {
    await conn.query(
      'INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity, warehouse_id) VALUES (?, ?, ?, ?, 1)',
      [row.id, batchNo, expiry, quantity]
    )
  } else {
    await conn.query(
      'INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity) VALUES (?, ?, ?, ?)',
      [row.id, batchNo, expiry, quantity]
    )
  }
  batchesCreated += 1
}
await conn.commit()

const [check] = await conn.query(`
  SELECT product_type AS type, tracking_profile AS profile, COUNT(*) AS n
  FROM products
  WHERE description LIKE '%Vence:%'
  GROUP BY product_type, tracking_profile
`)
const [batchCount] = await conn.query(`
  SELECT COUNT(*) AS n FROM product_batches b
  JOIN products p ON p.id = b.product_id
  WHERE p.description LIKE '%Vence:%'
`)
console.log(JSON.stringify({ applied: check, batchesCreated, batchesInDb: batchCount[0].n }))
await conn.end()

