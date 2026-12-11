// Arma datos de ejemplo (usuarios y productos) y calcula con el APPS_SCRIPT.js ORIGINAL lo que debería devolver catalogo() y el hash de las claves.
// Sirve para comprobar que el servidor PHP da exactamente lo mismo. Uso: node datos_prueba.js /tmp/prueba
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const salida = process.argv[2] || '/tmp/prueba'; fs.mkdirSync(salida, { recursive: true });
const src = fs.readFileSync(__dirname + '/../../APPS_SCRIPT.js', 'utf8');
const sha = b => crypto.createHash('sha256').update(b).digest();
const hashClave = (clave, sal) => { let h = sha(Buffer.from(sal + '|' + clave, 'utf8')); for (let i = 0; i < 999; i++) h = sha(h); return h.toString('hex'); };
const { SCHEMA, CFG } = JSON.parse(fs.readFileSync(__dirname + '/../config_negocio.json', 'utf8'));

// --- productos de ejemplo según la planilla de despacho
const productos = []; let n = 1;
CFG.DESPACHO_PLANILLA.forEach(([t, lista], gi) => lista.forEach((nombre, i) => {
  const seccion = gi === 0 ? 'TERMINADOS' : gi === 3 ? 'LAMINADOS' : 'CONGELADOS';
  productos.push({ codigo: String(n++) + (n % 5 === 0 ? '.0' : ''), nombre, categoria: gi === 0 ? 'PROPIOS' : gi === 1 ? 'CARNICOS' : 'CONGELADO', unidad: /LONGANIZA|PATE|CHULETA|COSTILLAR/.test(nombre) ? 'KG' : (n % 3 ? 'UN' : 'KG'),
    precio: 1000 + n * 37, orden: n, activo: 'TRUE', seccion, nombre_inv: '', orden_inv: i + 1, inv_oculto: n % 17 === 0 ? 'TRUE' : '', nombre_vis: n % 13 === 0 ? 'Nombre visible ' + n : '' });
}));
productos.push({ codigo: '?ZZ', nombre: 'COSTILLAR RARO', categoria: 'PROPIOS', unidad: 'UN', precio: 5000, orden: 900, activo: 'TRUE', seccion: 'TERMINADOS', nombre_inv: '', orden_inv: '', inv_oculto: '', nombre_vis: '' });
productos.push({ codigo: '900', nombre: 'PULPA ESTRELLA', categoria: 'CARNES', unidad: 'KG', precio: 0, orden: 901, activo: 'TRUE', seccion: 'CAMARA', nombre_inv: '', orden_inv: 3, inv_oculto: '', nombre_vis: '' });
productos.push({ codigo: '33', nombre: 'TRUTRO CUARTO', categoria: 'CARNES', unidad: 'KG', precio: 2500, orden: 902, activo: 'TRUE', seccion: 'CAMARA', nombre_inv: '', orden_inv: 4, inv_oculto: '', nombre_vis: '' });
productos.push({ codigo: '901', nombre: 'PRODUCTO INACTIVO', categoria: 'PROPIOS', unidad: 'UN', precio: 1, orden: 903, activo: 'FALSE', seccion: 'TERMINADOS', nombre_inv: '', orden_inv: 99, inv_oculto: '', nombre_vis: '' });
productos.push({ codigo: '902', nombre: 'SIN SECCION', categoria: 'OTROS', unidad: 'UN', precio: 1, orden: 904, activo: 'TRUE', seccion: '', nombre_inv: '', orden_inv: '', inv_oculto: '', nombre_vis: '' });

const sal = 'abc123sal';
const usuarios = [
  { usuario: 'ADMIN', nombre: 'Administrador', rol: 'ADMIN', rut: '11.111.111-1', correo: 'admin@naranjo.cl', clave_hash: hashClave('Clave2026', sal), sal, cambiar_clave: 'FALSE', activo: 'TRUE', intentos: 0 },
  { usuario: 'JAVIER', nombre: 'Javier Robles', rol: 'VENDEDOR', rut: '12.345.678-5', terminales: 'NARANJOT10', emite_antes: 'VI', clave_hash: hashClave('ABC234', sal), sal, cambiar_clave: 'TRUE', activo: 'TRUE', intentos: 0 },
  { usuario: 'IVAN', nombre: 'Iván Aguilera', rol: 'VENDEDOR', rut: '9.876.543-3', terminales: 'NARANJOT2', clave_hash: hashClave('1234', 'otra'), sal: 'otra', cambiar_clave: 'FALSE', activo: 'TRUE', deposita: 'TRUE', intentos: 0 },
  { usuario: 'BODEGA1', nombre: 'Bodeguero', rol: 'BODEGA', correo: 'bodega@naranjo.cl', clave_hash: hashClave('bodega', 's3'), sal: 's3', cambiar_clave: 'FALSE', activo: 'TRUE', intentos: 0 },
  { usuario: 'EXVEND', nombre: 'Ex vendedor', rol: 'VENDEDOR', rut: '7.654.321-6', clave_hash: hashClave('xx11', 's4'), sal: 's4', cambiar_clave: 'FALSE', activo: 'FALSE', intentos: 0 },
  { usuario: 'SUPERMERCADOS', nombre: 'Supermercados', rol: 'VENDEDOR', terminales: 'SUPERMERCADO', activo: 'TRUE', intentos: 0 },
  { usuario: 'REEMP', nombre: 'Reemplazo', rol: 'REEMPLAZO', rut: '8.765.432-K', clave_hash: hashClave('rr22', 's5'), sal: 's5', cambiar_clave: 'FALSE', activo: 'TRUE', intentos: 0 },
];
const dep = [{ id: 'd1', fecha: '2026-12-01', vendedor: 'JAVIER', banco: 'BICE', monto: 1000 }];

// --- lo que da el servidor ORIGINAL
const ctx = { console, Utilities: { formatDate: () => '2026-12-11', getUuid: () => 'x-y-z' }, SpreadsheetApp: {}, CacheService: {}, LockService: {}, PropertiesService: {}, ScriptApp: {}, Logger: { log() {} } };
vm.createContext(ctx); vm.runInContext(src + '\n;globalThis.__x={catalogo,read_:(n)=>n,hashClave_}', ctx);
const filas = { USUARIOS: usuarios, PRODUCTOS: productos, DEPOSITOS: dep };
vm.runInContext(`read_ = function(n){ const F = ${JSON.stringify(filas)}; return (F[n]||[]).map(r => { const o = Object.assign({}, r); SCHEMA[n].forEach(c => { if (o[c] === undefined) o[c] = ''; }); return o; }); }; auth_ = () => ({}); hoy_ = () => '2026-12-11';
  FRESCO_ = false; MEMO_ = {};`, ctx);
// read_ del original aplica correcciones a PRODUCTOS (kilos/packs); las reproducimos llamando a filaObj_ con las filas ya armadas
vm.runInContext(`read_ = function(n){ const F = ${JSON.stringify(filas)}; const head = SCHEMA[n]; return (F[n]||[]).map((r,i) => filaObj_(n, head, head.map(c => r[c] === undefined ? '' : r[c]), i)); };`, ctx);
const esperado = JSON.parse(JSON.stringify(vm.runInContext('catalogo("t")', ctx)));
fs.writeFileSync(salida + '/esperado_catalogo.json', JSON.stringify(esperado));
const tabla = (t, rows) => ({ tabla: t, cols: SCHEMA[t], filas: rows.map(r => SCHEMA[t].map(c => r[c] === undefined || r[c] === '' ? null : r[c])) });
fs.writeFileSync(salida + '/semilla.json', JSON.stringify([tabla('USUARIOS', usuarios), tabla('PRODUCTOS', productos), tabla('DEPOSITOS', dep)]));
console.log('productos', productos.length, 'catalogo.productos', esperado.productos.length, 'vendedores', esperado.vendedores.length);
