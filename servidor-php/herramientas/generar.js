// Genera schema.sql (MySQL), schema_sqlite.sql (solo pruebas) y config_negocio.json desde APPS_SCRIPT.js
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync(__dirname + '/../../APPS_SCRIPT.js', 'utf8');
const toma = (nombre) => { const i = src.indexOf('const ' + nombre + ' ='); let d = 0, j = src.indexOf('=', i) + 1, ini = -1;
  for (; j < src.length; j++) { const c = src[j]; if ('{['.includes(c)) { if (ini < 0) ini = j; d++; } else if ('}]'.includes(c)) { d--; if (d === 0) break; } }
  return src.slice(ini, j + 1); };
const SCHEMA = vm.runInNewContext('(' + toma('SCHEMA') + ')');
const CFG = vm.runInNewContext('(' + toma('CFG') + ')');
const SECC = vm.runInNewContext('(' + toma('SECCIONES_INV') + ')');
const extra = {}; ['FORMAS_APP','BANCOS','BANCOS_CHEQUE','DIAS_RA_','CLI_TIPO_'].forEach(n => extra[(n==='DIAS_RA_'?n:n.replace(/_$/,''))] = vm.runInNewContext('(' + toma(n) + ')'));
const NUM = new Set(['precio','orden','salida','retorno','salida_un','retorno_un','total','cantidad','neto','monto','intentos','orden_inv','b20000','b10000','b5000','b2000','b1000','monedas','m500','m100','m50','m10','caja_chica','pagadas_n','pagadas_monto','dias_prom']);
const TEXTO = new Set(['obs','lineas','pagos','resumen_json','nota','motivo','adjuntos','folios','cobranzas','alias','archivo_url','respaldo','terminales','documento','reemplazo','cliente_excel','metodo','recepcion']);
const IDX = ['fecha','folio_key','vendedor','usuario','token','codigo','fecha_gasto','rut','clave','op','lote'];
let my = '-- Generado por herramientas/generar.js desde APPS_SCRIPT.js. Importar en phpMyAdmin (base lstcl_naranjo).\nSET NAMES utf8mb4;\n\n';
let sl = '';
for (const t of Object.keys(SCHEMA)) {
  const cols = SCHEMA[t];
  const def = c => NUM.has(c) ? 'DECIMAL(18,4) NULL' : TEXTO.has(c) ? 'TEXT NULL' : 'VARCHAR(255) NULL';
  const defl = c => NUM.has(c) ? 'REAL' : 'TEXT';
  my += `CREATE TABLE IF NOT EXISTS \`${t}\` (\n  \`_id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,\n` + cols.map(c => `  \`${c}\` ${def(c)}`).join(',\n');
  const ix = cols.filter(c => IDX.includes(c));
  if (ix.length) my += ',\n' + ix.map(c => `  KEY \`i_${c}\` (\`${c}\`${TEXTO.has(c) ? '(100)' : ''})`).join(',\n');
  my += '\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n';
  sl += `CREATE TABLE IF NOT EXISTS "${t}" ("_id" INTEGER PRIMARY KEY AUTOINCREMENT, ` + cols.map(c => `"${c}" ${defl(c)}`).join(', ') + ');\n';
}
my += 'CREATE TABLE IF NOT EXISTS `_intentos` (`clave` VARCHAR(60) PRIMARY KEY, `n` INT, `hasta` BIGINT) ENGINE=InnoDB;\n';
sl += 'CREATE TABLE IF NOT EXISTS "_intentos" ("clave" TEXT PRIMARY KEY, "n" INTEGER, "hasta" INTEGER);\n';
my += 'CREATE TABLE IF NOT EXISTS `_candados` (`nombre` VARCHAR(60) PRIMARY KEY, `hasta` BIGINT) ENGINE=InnoDB;\n';
fs.writeFileSync(__dirname + '/../schema.sql', my);
fs.writeFileSync(__dirname + '/schema_sqlite.sql', sl);
fs.writeFileSync(__dirname + '/../config_negocio.json', JSON.stringify({ CFG, SCHEMA, SECCIONES_INV: SECC, NUM: [...NUM], ...extra }, null, 1));
console.log(Object.keys(SCHEMA).length + ' tablas');
