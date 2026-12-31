/* ============================================================
   Rendiciones Naranjo — app (frontend)
   Todos los datos pasan por Apps Script (CONFIG.APPS_SCRIPT_URL).
   ============================================================ */

/* ---------- utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clp = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const kg = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nomR = v => String(v.vendedor || '').indexOf('DIST:') === 0 ? (v.nombre || v.vendedor) : v.vendedor;   // v183: distribuidores se rinden como un vendedor (usuario virtual DIST:<NOMBRE>)
// v184: Resumen por categoría (Vendedores / Supermercados / Distribuidores / Bodega) con tarjeta simple; al tocarla abre el detalle completo (abrirVendedor)
const GRUPOS_RES = [   // [título, filtro, clase de color]
  ['Vendedores', v => !/^(DIST:|SUPERMERCADOS$|DISTRIBUIDOR$|SALA$|CONSUMO$|SIN_CLASIFICAR$)/.test(v.vendedor), 'g1'],
  ['Distribuidores', v => /^DIST:/.test(v.vendedor), 'g3'],
  ['Venta en bodega y consumo', v => /^(SALA|CONSUMO)$/.test(v.vendedor), 'g4'],
  ['Sin clasificar (cliente fuera de la lista)', v => v.vendedor === 'SIN_CLASIFICAR', 'g5']];
const difClsR = (v, r) => !v.kilos.salida || !r.hayDetalle ? '' : v.kilos.alerta ? (v.kilos.diferencia > 0 ? 'pos' : 'neg') : '';
function cardRes(v, r) {
  const difCls = x => difClsR(x, r);
  const falta = v.efectivoContado !== null && v.efectivoContado !== undefined && v.efectivoDif;
  const chips = [v.pendientes ? `<button type="button" class="chip cu" data-detallar="${esc(v.vendedor)}" title="Detallar sus folios">${v.pendientes} por detallar ›</button>` : v.documentos ? '<span class="chip ok">Detallado</span>' : '<span class="chip">Sin folios</span>'].join('');
  // v467: alertas del vendedor (rojo = revisar, ámbar = falta algo): resumen en la cabecera y lista plegable
  const kg = x => String(Math.round(Math.abs(x) * 100) / 100).replace('.', ',');
  const al = [];
  if (v.sinRetorno) al.push(['warn', 'Falta registrar retorno', `${v.sinRetorno} producto${v.sinRetorno > 1 ? 's' : ''}`]);
  if (r.hayDetalle && v.kilos.alerta) al.push(['bad', `Diferencia de kilos: ${v.kilos.diferencia > 0 ? 'faltan' : 'sobran'}`, `${kg(v.kilos.diferencia)} kg`]);
  if (falta) al.push(['bad', `Efectivo ${v.efectivoDif < 0 ? 'falta' : 'sobra'}`, clp(Math.abs(v.efectivoDif))]);
  else if (v.efectivoContado === null && !v.pendientes && v.efectivoEntregar > 0) al.push(['warn', 'Falta contar el efectivo', '']);
  if (v.gastoPorReponer > 0) al.push(['warn', 'Falta reponer gastos', clp(v.gastoPorReponer)]);
  if (v.devSinCliente) al.push(['warn', 'Devoluciones sin cliente', String(v.devSinCliente)]);
  if (v.depositoExceso) al.push(['bad', 'Depositó más que el efectivo', clp(v.depositoExceso)]);
  else if (v.depositoDif) al.push(['bad', 'El depósito no cuadra con los folios', '']);
  const hayBad = al.some(x => x[0] === 'bad');
  const aviso = al.length ? `<span class="chip ${hayBad ? 'bad' : 'warn'}">${al.length} alerta${al.length > 1 ? 's' : ''}</span>` : '';
  const alH = al.length ? `<details class="rsal2"><summary>Ver ${al.length === 1 ? 'la alerta' : 'las ' + al.length + ' alertas'}</summary>${al.map(([c, t, x]) => `<div class="rsa ${c}"><i></i><span>${esc(t)}</span><b>${esc(x)}</b></div>`).join('')}</details>` : '';
  return `<div class="vcard rs clic" data-ver="${esc(v.vendedor)}" role="button" tabindex="0" aria-label="Ver detalle de ${esc(nomR(v))}"><div class="row"><b class="grow">${esc(nomR(v))}</b><span class="chips">${chips}${aviso}</span></div>
    <div class="rs3"><div><span>Venta</span><b>${clp(v.venta)}</b></div><div><span>Debe entregar</span><b>${clp(v.debeEntregar !== undefined ? v.debeEntregar : v.efectivoEntregar)}</b></div><div><span>Crédito</span><b>${clp(v.credito)}</b></div></div>${alH}</div>`;
}
const soloDigitos = v => Number(String(v).replace(/\D/g, '')) || 0;
const nk = n => String(Math.round((Number(String(n).replace(',', '.')) || 0) * 100) / 100).replace('.', ',');
const dec = v => Number(String(v).replace(',', '.')) || 0;

/* v134: los campos de monto muestran puntos de miles mientras se escribe (123456 → 123.456), en toda la app.
   Solo inputs "in n" con inputmode numeric; se excluyen folios y N° de cheque/NC. Todo el código lee con soloDigitos, así que los puntos no molestan. */
const MONTO_SEL = 'input.in.n[inputmode="numeric"]:not(#adF):not(#anF):not([data-nc]):not([data-c])';
const conPuntos = v => { const d = String(v).replace(/\D/g, '').replace(/^0+(?=\d)/, ''); return d.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
document.addEventListener('input', e => {
  const i = e.target; if (!i.matches || !i.matches(MONTO_SEL)) return;
  const antes = i.value, pos = i.selectionStart, dig = (antes.slice(0, pos).match(/\d/g) || []).length, nuevo = conPuntos(antes);
  if (nuevo === antes) return;
  i.value = nuevo;
  let c = 0, k = 0; while (k < nuevo.length && c < dig) { if (/\d/.test(nuevo[k])) c++; k++; }
  try { i.setSelectionRange(k, k); } catch (_) {}
}, true);
// valores que ya vienen puestos al dibujar una pantalla u hoja
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(nd => {
  if (nd.nodeType !== 1) return;
  (nd.matches(MONTO_SEL) ? [nd] : Array.from(nd.querySelectorAll(MONTO_SEL))).forEach(i => { if (i.value && /^\d+$/.test(i.value)) i.value = conPuntos(i.value); });
}))).observe(document.documentElement, { childList: true, subtree: true });
const fechaLarga = iso => { const d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }); };
const sumarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const FL = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', DEP_EFECTIVO: 'Depósito en efectivo', CHEQUE: 'Cheque', CREDITO: 'Crédito', NOTA_CREDITO: 'Nota de crédito' };
const CATS = { PROPIOS: 'Productos propios', CARNICOS: 'Cárnicos', CONGELADOS: 'Congelados', LACTEOS: 'Lácteos', LAMINADOS: 'Laminados, quesos y verduras', REVISAR: 'Por clasificar' };
const ROL = { ADMIN: 'Administración', SUPERVISOR: 'Supervisión', RENDICION: 'Rendición', BODEGA: 'Bodega', VENDEDOR: 'Vendedor', GERENCIA: 'Gerencia', REEMPLAZO: 'Reemplazo', STOCK: 'Consulta de stock' };

/** Pestañas del rol (todos los vendedores tienen Depósito, por si hace falta). */
const tabsRol = () => TABS[S.sess.rol] || [];
const vendDeposita = () => true;
const IC = {
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  receipt: '<path d="M5 3v18l2-1.5L9 21l2-1.5L13 21l2-1.5L17 21l2-1.5V3l-2 1.5L15 3l-2 1.5L11 3 9 4.5 7 3z"/><path d="M9 9h6M9 13h6"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18"/>',
  stack: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5" opacity=".5"/>',
  clip: '<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
  camera: '<path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/>',
  store: '<path d="M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5c2.2.7 3.5 2.6 3.5 5.5"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
  dots: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  out: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M7 9h4M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3"/>'
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

let cargando = 0;
function busy(on) {
  cargando += on ? 1 : -1;
  let b = $('.load');
  if (cargando > 0 && !b) { b = document.createElement('div'); b.className = 'load'; document.body.appendChild(b); }
  if (cargando <= 0 && b) { b.remove(); cargando = 0; }
}
function toast(msg, err) {
  $$('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' e' : ''); t.setAttribute('role', 'status');
  t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), err ? 5500 : 2600);
}
const skeleton = n => '<div class="sk t"></div><div class="sk s"></div>' + Array.from({ length: n }, () => '<div class="sk"></div>').join('');
function render(el, html) {
  if (el._vid !== undefined && el._vid !== S.vistaId) throw new Error('vista vieja');      // la persona ya cambió de día o pantalla: lo que llega tarde no se dibuja ni activa nada
  el.innerHTML = html;
  if (S.silencio) return;                       // actualización por detrás: sin animación ni salto
  el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  animarMontos(el);
}
/** Los totales de las tarjetas resumen "suben" desde cero al abrir la pantalla (solo se ve, el valor final es el real). */
function animarMontos(raiz) {
  return;       // v83: el conteo animado redibujaba el texto en cada cuadro y se sentía pegado
  $$('.kpis b', raiz).forEach(el => {
    const txt = el.textContent.trim(), m = txt.match(/^\$([\d.]+)$/); if (!m) return;
    const fin = Number(m[1].replace(/\./g, '')); if (!(fin > 0)) return;
    const t0 = performance.now(), dur = 650, tk = el._tk = (el._tk || 0) + 1;
    const paso = t => { if (el._tk !== tk) return; const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = k < 1 ? clp(fin * e) : txt; if (k < 1) requestAnimationFrame(paso); };
    el.textContent = '$0'; requestAnimationFrame(paso);
  });
}

/* ---------- fotos y archivos de respaldo ---------- */
const ADJ = { GASTOS: 1, COBRANZA: 1, PROVEEDORES: 1, DEPOSITOS: 1, DEVOLUCIONES: 1 };
/** Achica las fotos (máx. 1600 px, JPEG) para que suban rápido con datos móviles. */
async function prepararArchivo(f) {
  let blob = f, nombre = f.name || 'archivo', tipo = f.type || 'application/octet-stream';
  if (/^image\/(jpe?g|png|webp|heic|heif)/i.test(tipo)) {
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
      if (b) { blob = b; tipo = 'image/jpeg'; nombre = nombre.replace(/\.\w+$/, '') + '.jpg'; }
    } catch (e) { /* si el navegador no puede leerla, se sube tal cual */ }
  }
  if (blob.size > 15 * 1024 * 1024) throw new Error(`"${nombre}" pesa más de 15 MB.`);
  const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
  return { nombre, mimeType: tipo, data };
}
async function subirArchivos(tabla, id, files) {
  let n = 0;
  for (const f of files) {
    n++; toast(`Subiendo ${files.length > 1 ? n + ' de ' + files.length : 'archivo'}…`);
    const a = await prepararArchivo(f);
    await api('subirAdjunto', S.sess.token, Object.assign({ tabla, id }, a));
  }
  if (n) toast(n === 1 ? 'Archivo guardado' : n + ' archivos guardados');
}
const chipsAdj = (adj, tabla, id, editable) => (adj || []).map((a, i) =>
  `<a class="chip cu" href="${esc(a.url)}" target="_blank" rel="noopener" title="Ver archivo">${icon('clip')}${i + 1}</a>`).join(' ') +
  (editable ? ` <button type="button" class="chip ${(adj || []).length ? '' : 'warn'}" data-adj="${esc(id)}" data-tabla="${tabla}" title="Adjuntar foto o archivo">${icon('camera')} ${(adj || []).length ? 'Agregar' : 'Falta foto · Adjuntar'}</button>` : '');
/** Un solo input oculto para "adjuntar después" en cualquier fila. */
function activarAdjuntarDespues(cont, alTerminar) {
  let inp = $('#adjLater');
  if (!inp) { inp = document.createElement('input'); inp.type = 'file'; inp.id = 'adjLater'; inp.accept = 'image/*,application/pdf'; inp.multiple = true; inp.className = 'sr'; document.body.appendChild(inp); }
  cont.addEventListener('click', e => { const b = e.target.closest('[data-adj]'); if (!b) return;
    if (String(b.dataset.adj).indexOf('pend_') === 0) return toast('Este registro aún no se envía. Podrás adjuntar el archivo cuando se envíe.', true);
    inp.value = ''; inp.onchange = async () => { const fs = [...inp.files]; if (!fs.length) return;
      try { await subirArchivos(b.dataset.tabla, b.dataset.adj, fs); } finally { alTerminar(); } };
    inp.click(); });
}
const campoArchivos = id => `<div><label class="f">Foto o archivo de respaldo</label>
  <label class="btn ghost block" style="font-weight:600">${icon('camera')}<span id="${id}L">Tomar foto o elegir archivo</span>
  <input type="file" id="${id}" accept="image/*,application/pdf" multiple class="sr"></label></div>`;
function enlazarCampoArchivos(id) {
  const i = $('#' + id); if (!i) return;
  i.onchange = () => { $('#' + id + 'L').textContent = i.files.length ? (i.files.length === 1 ? i.files[0].name : i.files.length + ' archivos listos') : 'Tomar foto o elegir archivo'; };
}

/* ---------- conexión con el servidor ----------
   Velocidad: las consultas (no los guardados) se guardan en el teléfono. Al volver a una pantalla se muestra
   al instante lo último que se vio y, por detrás, se pide lo nuevo; si cambió, la pantalla se actualiza sola
   (salvo que la persona ya esté escribiendo). Cualquier guardado borra lo guardado para no mostrar datos viejos. */
const LECTURA = new Set(['getCanal', 'getCajaChica', 'getPozoMonedas', 'listarClientes', 'getAvance', 'listaUsuarios', 'catalogo', 'misDocumentos', 'getDespacho', 'getInventario', 'getSaldosClientes', 'historialCreditos', 'listarTerminales',
  'getResumen', 'getInspeccion', 'efectivoParaDepositar', 'historial', 'listarMov', 'listarDevoluciones', 'getConteoEfectivo', 'porCobrar', 'listarCheques', 'listarUsuariosAdmin', 'getKpis', 'getSugerido', 'listarAdelantos', 'listarAnulaciones', 'anulacionesPendientes']);
const MSG = { login: 'Ingresando…', catalogo: 'Preparando la app…', importarDTE: 'Importando ventas de Mi DTE…', importarDetalle: 'Importando detalle de productos…',
  cerrarRendicion: 'Generando el archivo de rendición…', vistaPreviaRendicion: 'Armando el borrador…', informeVentaDiario: 'Armando el reporte de venta diario…', generarPlanillaInventario: 'Armando la planilla de inventario…',
  subirAdjunto: 'Subiendo archivo…', getResumen: 'Calculando la rendición…', getInventario: 'Calculando el inventario…', getSaldosClientes: 'Calculando saldos…', historialCreditos: 'Armando el historial de créditos…',
  misDocumentos: 'Cargando folios…', getInspeccion: 'Preparando el detalle…', xlsx: 'Preparando el lector de Excel…', getDespacho: 'Cargando despacho…', listarMov: 'Cargando…', listarDevoluciones: 'Cargando devoluciones…', getConteoEfectivo: 'Cargando el conteo…', porCobrar: 'Buscando lo que hay por cobrar…', listarCheques: 'Cargando los cheques…', listarUsuariosAdmin: 'Cargando usuarios…', listarPrecios: 'Cargando los precios…', guardarPrecios: 'Guardando los precios…', guardarUsuario: 'Guardando el usuario…', restablecerClave: 'Generando la clave…', marcarCheque: 'Guardando…', cargarCreditos: 'Cargando la lista de créditos…', generarPlanillaPorCobrar: 'Armando la planilla por cobrar…', reintentarRut: 'Buscando RUT…', historial: 'Cargando historial…', getKpis: 'Calculando los indicadores…', getSugerido: 'Calculando la carga sugerida…' };
const textoBoton = fn => /^(guardar|save|resolver|asignar)/.test(fn) ? 'Guardando…' : /^importar/.test(fn) ? 'Importando…' : /^borrar/.test(fn) ? 'Borrando…'
  : /^cerrar/.test(fn) ? 'Cerrando…' : /^(generar|vista)/.test(fn) ? 'Generando…' : /^subir/.test(fn) ? 'Subiendo…' : fn === 'login' ? 'Ingresando…' : 'Procesando…';

const CACHE = new Map();
try { Object.entries(JSON.parse(localStorage.getItem('rn_cache') || '{}')).forEach(([k, v]) => CACHE.set(k, v)); } catch (e) {}
let tGuardarCache = 0;
function guardarCache() {
  clearTimeout(tGuardarCache);
  tGuardarCache = setTimeout(() => {
    const ult = [...CACHE.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, 60);
    try { localStorage.setItem('rn_cache', JSON.stringify(Object.fromEntries(ult))); }
    catch (e) { try { localStorage.removeItem('rn_cache'); } catch (e2) {} }
  }, 400);
}
function olvidarCache(todo) {
  if (todo) CACHE.clear();
  else CACHE.forEach((v, k) => { if (!/^listaUsuarios\|/.test(k)) v.viejo = true; });     // tras guardar algo: se muestran al instante y se actualizan por detrás
  guardarCache();
}
const claveApi = (fn, args) => fn + '|' + JSON.stringify(args);
/* v135: tras guardar o borrar algo, las listas que muestran ese dato se piden de nuevo al servidor (no se usa la copia guardada, que aún no lo trae:
   por eso antes «Cobrado hoy»/«Gastos» no mostraban lo recién registrado y al agregar otro aparecía el anterior). */
const LISTAS_TRAS_ESCRIBIR = /^(getDespacho|getCajaChica|getPozoMonedas|listarMov|porCobrar|efectivoParaDepositar|listarDevoluciones|getConteoEfectivo|listarAdelantos|listarAnulaciones|anulacionesPendientes)\|/;
const ESCRITURAS_DE_LISTA = new Set(['guardarCajaChica', 'borrarCajaChica', 'guardarDepositoMonedas', 'borrarDepositoMonedas', 'guardarMov', 'borrarMov', 'editarCobranza', 'guardarCobro', 'guardarDeposito', 'guardarDevolucion', 'borrarDevolucion', 'adelantarFolio', 'borrarAdelanto', 'editarAdelanto', 'solicitarAnulacion', 'borrarAnulacion', 'guardarConteoEfectivo']);
/* v315: sin internet NO se borra la copia (queda marcada vieja y se le superpone lo pendiente): así Cobranza etc. siguen abriendo en ruta.
   Con internet se borra para pedir lo fresco y se vuelve a precargar por detrás, para que la copia exista si después se pierde la señal. */
function purgarListas() {
  const enLinea = typeof EN_LINEA === 'undefined' || EN_LINEA;
  Array.from(CACHE.keys()).forEach(k => { if (LISTAS_TRAS_ESCRIBIR.test(k)) { if (enLinea) CACHE.delete(k); else CACHE.get(k).viejo = true; } });
  guardarCache();
  if (enLinea && S.sess && (S.sess.rol === 'VENDEDOR' || S.sess.rol === 'BODEGA')) setTimeout(() => { try { precargar(S.sess.rol === 'VENDEDOR' ? ['COBRANZA', 'GASTOS', 'folios', 'depositos', 'devoluciones'] : ['devoluciones']); } catch (e) {} }, 1500);
}
const FRESCURA = 30e3;      // si lo guardado tiene menos de 20 s no se vuelve a pedir al servidor

// indicador "trabajando": barra arriba + aviso abajo con el mensaje; el botón tocado muestra su propio "Guardando…"
let ultimoClic = null;
document.addEventListener('click', e => { const b = e.target.closest('button, .btn'); if (b) ultimoClic = { el: b, t: Date.now() }; }, true);
const AVISOS = new Map(); let nAviso = 0;
function pintarAviso() {
  let p = $('.working');
  const txt = [...AVISOS.values()].pop();
  if (!txt) { if (p) { p.classList.add('out'); setTimeout(() => p.isConnected && !AVISOS.size && p.remove(), 180); } return; }
  if (!p) { p = document.createElement('div'); p.className = 'working'; p.setAttribute('role', 'status'); p.innerHTML = '<span class="spin"></span><span></span>'; document.body.appendChild(p); }
  p.classList.remove('out'); p.lastChild.textContent = txt;
}
/** v172: aviso verde corto cuando algo quedó guardado: así se sabe que ya se puede cambiar de pestaña (se ve junto al aviso «Guardando…»). */
let tListo = 0;
function listo(txt) {
  let p = $('.listo'); if (!p) { p = document.createElement('div'); p.className = 'listo'; p.setAttribute('role', 'status'); document.body.appendChild(p); }
  p.textContent = txt; p.classList.remove('out'); clearTimeout(tListo);
  tListo = setTimeout(() => { p.classList.add('out'); setTimeout(() => p.isConnected && p.classList.contains('out') && p.remove(), 200); }, 2600);
}
function trabajando(fn, escritura) {
  busy(true);
  const id = ++nAviso, timers = [];
  const decir = t => { AVISOS.set(id, t); pintarAviso(); };
  let btn = null;
  if (escritura && ultimoClic && Date.now() - ultimoClic.t < 900 && ultimoClic.el.isConnected && !ultimoClic.el.classList.contains('busy')) {
    btn = ultimoClic.el; ultimoClic = null;
    btn._html = btn.innerHTML; btn._w = btn.style.minWidth;
    btn.style.minWidth = btn.offsetWidth + 'px';
    btn.classList.add('busy'); btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span>' + textoBoton(fn);
  }
  // si el botón ya muestra "Guardando…", el aviso de abajo solo aparece si se demora
  if (!btn || MSG[fn]) timers.push(setTimeout(() => decir(MSG[fn] || (escritura ? textoBoton(fn) : 'Cargando…')), btn ? 1500 : escritura ? 150 : 500));
  timers.push(setTimeout(() => decir('Sigue trabajando… Google a veces tarda unos segundos.'), 6000));
  timers.push(setTimeout(() => decir('Está tardando más de lo normal. No cierres la app.'), 16000));
  return () => {
    busy(false); timers.forEach(clearTimeout); AVISOS.delete(id); pintarAviso();
    if (btn && btn.classList.contains('busy')) { btn.innerHTML = btn._html; btn.style.minWidth = btn._w || ''; btn.classList.remove('busy'); btn.disabled = false; }
  };
}

/** Deja el botón con un giro y un texto («Registrando…») hasta que se llame a lo que devuelve; así quien toca ve que está trabajando. */
function botonOcupado(b, texto) {
  const h = b.innerHTML, w = b.style.minWidth;
  b.style.minWidth = b.offsetWidth + 'px'; b.classList.add('busy'); b.disabled = true;
  b.innerHTML = '<span class="spin"></span>' + texto;
  return () => { if (!b.isConnected) return; b.innerHTML = h; b.style.minWidth = w; b.classList.remove('busy'); b.disabled = false; };
}
/** v319: si el servidor se pone lento, cada teléfono seguía pidiendo (refresco, precarga, ping) y las peticiones que se cortan en el teléfono siguen corriendo en Google:
    se acumulaban y el servidor no se recuperaba. Ahora, tras una falla, lo automático se pausa (1 min → 2 → 4, máx. 5) y nada automático sale si ya hay algo pidiéndose. */
let FALLOS = 0, FRIO = 0, ENVUELO = 0, ULTIMO_FALLO = '';
const frio = () => Date.now() < FRIO || ENVUELO > 0;
/** v324: las consultas salen de a 3 como máximo (antes una pantalla lanzaba ~10 a la vez y el servidor las atendía todas lentas). Los guardados no esperan turno. */
let SLOTS = 0; const ESPERA = [];
async function llamar(fn, args, extra) {
  if (extra && extra.op) return llamar1(fn, args, extra);
  if (SLOTS < 3) SLOTS++; else await new Promise(r => ESPERA.push(r));
  try { return await llamar1(fn, args, extra); }
  finally { const s = ESPERA.shift(); if (s) s(); else SLOTS--; }
}
/** v329: consulta idempotente con «cobertura»: si la primera no responde en 6 s se lanza otra igual y vale la que responda primero (la otra se cancela).
    Las pegadas de Google al abrir la app duraban 15 s (hasta cortarse); así bajan a ~7 s. `c2` es el cancelador del intento: abortarlo cancela ambas. */
function fetchCubierto(cuerpo, c2) {
  return new Promise((ok, ko) => {
    const cs = []; let vivas = 0, fin = false, h = null;
    const lanzar = () => {
      const c = new AbortController(); cs.push(c); vivas++;
      fetch(CONFIG.APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: cuerpo, signal: c.signal })
        .then(r => { if (fin) return; fin = true; clearTimeout(h); cs.forEach(x => { if (x !== c) x.abort(); }); ok(r); })
        .catch(e => { vivas--; if (!fin && vivas === 0) { fin = true; clearTimeout(h); ko(e); } });
    };
    c2.signal.addEventListener('abort', () => { cs.forEach(x => x.abort()); });
    lanzar();
    h = setTimeout(() => { if (!fin) lanzar(); }, 6000);
  });
}
async function llamar1(fn, args, extra) {
  let r; const t0 = Date.now(); ENVUELO++; const blando = fn === 'archivoRendicion', ctl = new AbortController(), reloj = setTimeout(() => ctl.abort(), blando ? 12000 : extra && extra.op ? 45000 : 60000);
  // v327: las primeras peticiones al abrir la app a veces se quedan detenidas en la entrada de Google (no llegan a ejecutarse: Ejecuciones no las muestra) y esperaban 60 s.
  // Las consultas (que no escriben) se cortan a los 15 s y se piden de nuevo (hasta 3 intentos); la segunda suele responder en 2 s. Los guardados no se reintentan aquí.
  const idem = !(extra && extra.op) && !blando && fn !== 'login' && (fn === 'batch' || fn === 'ping' || LECTURA.has(fn));
  const cubre = idem && (fn === 'batch' || fn === 'ping' || fn === 'catalogo');   // v329: consultas baratas: si a los 6 s no responde, se lanza una segunda en paralelo
  try {
    let res;
    for (let intento = 1; ; intento++) {
      const c2 = new AbortController(), t2 = setTimeout(() => c2.abort(), blando ? 12000 : idem ? 15000 : extra && extra.op ? 45000 : 60000);
      try { res = await (cubre ? fetchCubierto(JSON.stringify(Object.assign({ fn, args }, extra || {})), c2) : fetch(CONFIG.APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ fn, args }, extra || {})), signal: c2.signal })); clearTimeout(t2); break; }
      catch (e3) { clearTimeout(t2); if (!(idem && intento < 3 && e3 && e3.name === 'AbortError' && !ctl.signal.aborted)) throw e3; }
    }
    const txt = await res.text();
    try { r = JSON.parse(txt); }
    catch (e2) {   // v317: llegó una respuesta que no es de la app (Google devolvió una página de error): el internet funciona
      const m = (txt.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 160);
      const er = new Error('El servidor de Google respondió con un error (no es tu internet)' + (m ? ': ' + m : '') + '. Espera un minuto e intenta de nuevo.'); er.red = true; er.servidor = true; throw er;
    }
  } catch (e) {
    if (blando) { const er0 = new Error('sin respuesta'); er0.red = true; er0.blando = true; throw er0; }   // v325: el botón «Ver borrador» no debe marcar la app sin conexión
    FALLOS++; FRIO = Date.now() + Math.min(300e3, 60e3 * Math.pow(2, Math.min(FALLOS - 1, 3)));
    if (e.servidor) throw e;
    EN_LINEA = false; pintarRed();
    ULTIMO_FALLO = (e && e.name === 'AbortError' ? 'sin respuesta en ' + Math.round((Date.now() - t0) / 1000) + ' s' : 'el navegador no pudo conectar (' + ((e && e.message) || 'error') + ') a los ' + Math.round((Date.now() - t0) / 1000) + ' s') + ' · ' + fn;
    const er = new Error('Sin conexión con el servidor. Revisa tu internet e intenta de nuevo. [' + ULTIMO_FALLO + ']'); er.red = true; throw er;
  } finally { clearTimeout(reloj); ENVUELO--; }
  FALLOS = 0; FRIO = 0;
  if (!EN_LINEA) { EN_LINEA = true; pintarRed(); setTimeout(sincronizar, 50); }
  if (!r.ok) { if (String(r.error).indexOf('OCUPADO') === 0) { FALLOS++; FRIO = Date.now() + 60e3 * Math.min(FALLOS, 4); } throw new Error(r.error); }
  return r.data;
}
const EN_CURSO = new Map();
function pedir(fn, args, key, extra) {                    // si ya se está pidiendo lo mismo, se reutiliza esa respuesta
  if (EN_CURSO.has(key)) return EN_CURSO.get(key);
  const p = llamar(fn, args, extra).then(d => { if (LECTURA.has(fn)) { CACHE.set(key, { t: Date.now(), d }); guardarCache(); } return d; })
    .finally(() => EN_CURSO.delete(key));
  EN_CURSO.set(key, p); return p;
}
const copia = d => d === undefined ? d : JSON.parse(JSON.stringify(d));   // v311: undefined no es JSON
/** Pide varias consultas en UNA sola llamada al servidor y deja cada respuesta en la caché. Devuelve cuántas se guardaron. */
async function pedirLote(items) {
  items = items.filter(x => LECTURA.has(x[0]));
  if (!items.length) return 0;
  const res = await llamar('batch', [items.map(x => [x[0], x[1]])]);
  let n = 0;
  res.forEach((r, i) => { if (r && r.ok) { CACHE.set(claveApi(items[i][0], items[i][1]), { t: Date.now(), d: r.data }); n++; } });
  if (n) guardarCache();
  return n;
}
let VENCIDA = false;
/** v231: el servidor ya no reconoce la sesión (p. ej. se limpiaron las sesiones). NO se cierra: lo ya visto sigue disponible, lo que se anota queda
    en el teléfono y se envía al volver a ingresar con la clave (ver abrirReingreso). Así nadie queda fuera de la app en ruta. */
function sesionVencida() {
  if (!VENCIDA) { VENCIDA = true; pintarRed(); toast('Tu sesión venció. Sigue trabajando: lo que anotes se envía cuando vuelvas a ingresar.', true); }
  else pintarRed();
}
function abrirReingreso() {
  if ($('#reiov')) return;
  let ult = ''; try { ult = localStorage.getItem('rn_ident') || ''; } catch (e) {}
  const ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'reiov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Ingresar de nuevo"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Ingresar de nuevo</div>
    <p class="muted" style="margin:4px 0 10px">Tus cambios guardados en el teléfono no se pierden: se envían apenas ingreses.</p>
    <label class="f" for="rid">RUT o correo</label><input id="rid" class="in" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(ult)}">
    <label class="f" for="rpw" style="margin-top:10px">Clave</label><input id="rpw" class="in pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Tu clave"></div>
    <div class="foot"><button class="btn ghost" id="rcx">Ahora no</button><span class="grow"></span><button class="btn cu" id="rgo">Ingresar</button></div></div>`;
  document.body.appendChild(ov);
  $('#rcx', ov).onclick = () => cerrarHoja(ov);
  const go = async () => {
    const id = $('#rid', ov).value.trim(), pw = $('#rpw', ov).value;
    if (!id || !pw) return toast('Escribe tu RUT o correo y tu clave.', true);
    const fin = botonOcupado($('#rgo', ov), 'Ingresando…');
    try {
      const n = await api('login', id, pw, hoyCL());
      if (n.cambiarClave) { fin(); return toast('Tu clave es temporal: cierra sesión con Salir y entra para crear la tuya.', true); }
      if (n.usuario !== S.sess.usuario) { fin(); return toast('Ese ingreso es de otra persona. Usa tu propio RUT y clave.', true); }
      try { localStorage.setItem('rn_ident', id); } catch (e) {}
      S.sess.token = n.token; try { localStorage.setItem('rn_sess', JSON.stringify(S.sess)); } catch (e) {}
      VENCIDA = false; CACHE.forEach(e => { e.viejo = true; }); pintarRed(); cerrarHoja(ov); toast('Listo, sesión renovada');
      setTimeout(sincronizar, 50);
      if (!S.cat || $('#rei')) iniciar().catch(e => sinConexionInicio(e)); else ir(S.tab, true);
    } catch (e) { fin(); }
  };
  $('#rgo', ov).onclick = go; $('#rpw', ov).onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('#rpw', ov).focus(), 100);
}
function errorApi(e) {
  const m = String(e.message || e);
  if (m.indexOf('SESION') >= 0) {
    if (S.sess && !/desactivado/i.test(m)) return sesionVencida();       // v231: la sesión no se cierra: se sigue trabajando con lo guardado y se vuelve a ingresar con internet
    return salir(true);
  }
  toast(m.replace('SESION: ', ''), true);
}

async function api(fn, ...args) {
  if (fn === 'borrarAdelanto' && String(args[1]).indexOf('pend_') === 0) { const id = String(args[1]); PEND = PEND.filter(p => 'pend_' + p.op !== id); guardarPend(); return true; }
  if (S.sess && COLA_FN.has(fn)) return escribir(fn, args);
  if ((fn === 'borrarMov' && String(args[2]).indexOf('pend_') === 0) || ((fn === 'borrarDevolucion' || fn === 'borrarAdelanto') && String(args[1]).indexOf('pend_') === 0)) {
    const id = String(args[fn === 'borrarMov' ? 2 : 1]); PEND = PEND.filter(p => 'pend_' + p.op !== id); guardarPend(); return true;       // aún no se había enviado: solo se cancela
  }
  const lectura = LECTURA.has(fn), key = claveApi(fn, args);
  if (lectura && S.leidas) S.leidas.set(key, [fn, args]);       // lo que usa la pantalla actual (para el refresco automático)
  if (lectura && CACHE.has(key) && (Date.now() - CACHE.get(key).t < 12 * 3600e3 || !EN_LINEA || VENCIDA)) {
    const e = CACHE.get(key);
    if (EN_LINEA && !VENCIDA && (e.viejo || Date.now() - e.t > FRESCURA)) revalidar(fn, args, key);
    return superponer(fn, args, copia(e.d));
  }
  if (VENCIDA && fn !== 'login') { const er = new Error('Tu sesión venció: toca el aviso de arriba para ingresar de nuevo.'); er.red = true; throw er; }
  if (!lectura) olvidarCache(false);
  const fin = trabajando(fn, !lectura);
  try { return superponer(fn, args, copia(await pedir(fn, args, key))); }
  catch (e) {
    if (e.blando || fn === 'getMismoDia') throw e;   // v328 / v456: opcional: sin aviso si no responde o el servidor aún no la conoce
    //: «Ver borrador» es opcional: si no responde, sin aviso
    if (e.red && fn === 'listarAdelantos') return superponer(fn, args, []);
    if (e.red && lectura) { toast('Sin conexión: esta pantalla todavía no se había abierto con internet.' + (ULTIMO_FALLO ? ' [' + ULTIMO_FALLO + ']' : ''), true); throw e; }
    errorApi(e); throw e; }
  finally { fin(); }
}

/* ---------- modo sin conexión ----------
   Lo que se guarda sin internet queda en el teléfono (cola persistente, sobrevive aunque se cierre la app) y se envía solo, en orden,
   cuando vuelve la conexión. Las pantallas ya vistas se muestran desde la memoria del teléfono con lo pendiente superpuesto.
   El servidor reconoce los reenvíos (`op`) para no duplicar registros. */
const COLA_FN = new Set(['guardarDetalle', 'guardarVarios', 'guardarMov', 'borrarMov', 'guardarCobro', 'guardarDevolucion', 'saveDespacho', 'guardarDeposito', 'guardarConteoEfectivo', 'adelantarFolio', 'borrarAdelanto', 'solicitarAnulacion', 'borrarAnulacion']);
let EN_LINEA = navigator.onLine !== false, sincronizando = false;
let PEND = []; try { PEND = JSON.parse(localStorage.getItem('rn_cola') || '[]'); } catch (e) {}
const idOp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pendDe = () => PEND.filter(p => S.sess && p.usuario === S.sess.usuario);
const pendActivos = () => pendDe().filter(p => !p.error);
function guardarPend() {
  try { localStorage.setItem('rn_cola', JSON.stringify(PEND)); }
  catch (e) { toast('El teléfono no tiene espacio para guardar más cambios sin conexión.', true); }
  pintarRed();
}
const RECIEN = new Map();      // firma de la última escritura -> {t, p}: dos toques seguidos al mismo botón no duplican nada
function escribir(fn, args) {
  let firma; try { firma = fn + '|' + (S.sess ? S.sess.usuario : '') + '|' + JSON.stringify(args.slice(1)); } catch (e) { return escribir1(fn, args); }
  const r = RECIEN.get(firma);
  if (r && Date.now() - r.t < 4000) return r.p;
  const p = escribir1(fn, args); RECIEN.set(firma, { t: Date.now(), p });
  p.catch(() => RECIEN.delete(firma));
  if (RECIEN.size > 60) for (const [k, v] of RECIEN) if (Date.now() - v.t > 4000) RECIEN.delete(k);
  return p;
}
async function escribir1(fn, args) {
  const resto = args.slice(1), op = idOp(); let enviado = false;
  if (EN_LINEA && !VENCIDA && !pendActivos().length) {
    const key = claveApi(fn, args), fin = trabajando(fn, true);
    try { const r = copia(await pedir(fn, args, key, { op })); olvidarCache(false); if (ESCRITURAS_DE_LISTA.has(fn)) purgarListas(); listo('Guardado ✓ · ya puedes cambiar de pestaña'); return r; }
    catch (e) { if (!e.red) { errorApi(e); throw e; } enviado = true; }        // se cortó: puede haber llegado o no; el reenvío lo comprueba
    finally { fin(); }
  }
  PEND.push({ op, fn, args: resto, usuario: S.sess.usuario, t: Date.now(), enviado, error: '' });
  guardarPend(); olvidarCache(false);
  listo(VENCIDA ? 'Guardado en el teléfono ✓ · se envía cuando vuelvas a ingresar' : EN_LINEA ? 'Guardado ✓ · se envía solo, puedes seguir' : 'Guardado en el teléfono ✓ · se envía cuando haya internet');
  if (EN_LINEA && !VENCIDA) setTimeout(sincronizar, 50);
  return { _pendiente: true, id: 'pend_' + op };
}
let ADEL_UNO = false;
async function sincronizar() {
  if (sincronizando || VENCIDA || !S.sess || !pendActivos().length) return;
  sincronizando = true; pintarRed(); let enviados = 0, rechazados = 0;
  try {
    for (;;) {
      const x = pendActivos()[0]; if (!x) break;
      // v99: los folios adelantados seguidos van todos en UNA llamada (antes una por folio, cada una con su espera y su cruce con Mi DTE)
      const grupo = (x.fn === 'adelantarFolio' && !ADEL_UNO) ? pendActivos().filter(p => p.fn === 'adelantarFolio').slice(0, 100) : [];
      if (grupo.length > 1) {
        try {
          const r = await llamar('adelantarVarios', [S.sess.token, grupo.map(g => g.args)], { op: grupo[0].op, rep: !!grupo[0].enviado });
          grupo.forEach((g, i) => {
            const ri = (r && r.resultados || [])[i];
            if (ri && ri.ok === false) { g.error = String(ri.error || 'No se pudo anotar'); rechazados++; }
            else { PEND = PEND.filter(p => p !== g); enviados++; }
          });
          guardarPend();
        } catch (e) {
          if (e.red) { grupo.forEach(g => { g.enviado = true; }); guardarPend(); break; }
          if (String(e.message).indexOf('SESION') >= 0) { guardarPend(); sincronizando = false; sesionVencida(); return; }
          if (/desconocid/i.test(String(e.message))) { ADEL_UNO = true; continue; }      // servidor antiguo: uno por uno, como antes
          grupo.forEach(g => { g.error = String(e.message || e).replace('SESION: ', ''); rechazados++; }); guardarPend();
        }
        continue;
      }
      // v181: los detalles de folio pendientes también van juntos (guardarDetalleVarios). Solo los del detalle rápido (sin descuento).
      const gd = (x.fn === 'guardarDetalle' && !COLA_UNO) ? pendActivos().filter(p => p.fn === 'guardarDetalle' && !p.args[3]).slice(0, 50) : [];
      if (gd.length > 1 && !x.args[3]) {
        try {
          const r = await llamar('guardarDetalleVarios', [S.sess.token, gd.map(g => ({ fecha: g.args[0], folio_key: g.args[1], pagos: g.args[2] }))], { op: gd[0].op, rep: !!gd[0].enviado });
          gd.forEach((g, i) => { const ri = (r && r.resultados || [])[i];
            if (ri && ri.ok === false) { g.error = String(ri.error || 'No se pudo guardar'); rechazados++; } else { PEND = PEND.filter(p => p !== g); enviados++; } });
          guardarPend();
        } catch (e) {
          if (e.red) { gd.forEach(g => { g.enviado = true; }); guardarPend(); break; }
          if (String(e.message).indexOf('SESION') >= 0) { guardarPend(); sincronizando = false; sesionVencida(); return; }
          if (/desconocid/i.test(String(e.message))) { COLA_UNO = true; continue; }
          gd.forEach(g => { g.error = String(e.message || e).replace('SESION: ', ''); rechazados++; }); guardarPend();
        }
        continue;
      }
      try { await llamar(x.fn, [S.sess.token].concat(x.args), { op: x.op, rep: !!x.enviado }); PEND = PEND.filter(p => p !== x); enviados++; guardarPend(); }
      catch (e) {
        if (e.red) { x.enviado = true; guardarPend(); break; }                      // sigue sin conexión: se intenta más tarde
        if (String(e.message).indexOf('SESION') >= 0) { guardarPend(); sincronizando = false; sesionVencida(); return; }
        x.error = String(e.message || e).replace('SESION: ', ''); rechazados++; guardarPend();    // el servidor lo rechazó (p. ej. el día ya se cerró): queda para que se revise
      }
    }
  } finally { sincronizando = false; pintarRed(); }
  if (enviados) {
    olvidarCache(false);
    listo(enviados === 1 ? 'Enviado ✓ · todo al día' : 'Enviados ' + enviados + ' cambios ✓ · todo al día');
    if (!$('.ov') && !S.tocado && S.sess) ir(S.tab, true);
  }
  if (rechazados) abrirPendientes(true);
}
/** Aplica sobre lo que se ve (guardado en el teléfono) los cambios que aún no llegaron al servidor. */
function docLocal(d, lineas) {
  const aprob = (d.descuentos || []).filter(x => x.estado === 'APROBADO').reduce((a, x) => a + x.monto, 0);
  const ls = lineas.map(l => Object.assign({}, l, { monto: soloDigitos(l.monto) })), pagado = ls.reduce((a, l) => a + l.monto, 0);
  return Object.assign({}, d, { estado: 'DETALLADO', pagos: ls, pagado, diferencia: d.total - pagado - aprob, sinEnviar: true });
}
/* Folios detallados en esta sesión con el guardado rápido: se recuerdan hasta que el servidor confirme que ya los tiene, así los contadores
   ("faltan N") nunca retroceden mientras la cola va guardando por detrás. */
const LOCAL = new Map();
const kLocal = (f, k) => f + '\u0001' + k;
const mismasLineas = (a, b) => JSON.stringify((a || []).map(l => [l.forma, l.banco || '', soloDigitos(l.monto)])) === JSON.stringify((b || []).map(l => [l.forma, l.banco || '', soloDigitos(l.monto)]));
function superponerLocal(args, data) {
  if (!LOCAL.size || !data || !data.docs) return;
  LOCAL.forEach((lineas, k) => {
    const [f, key] = k.split('\u0001'); if (f !== args[1]) return;
    const i = data.docs.findIndex(d => d.folio_key === key); if (i < 0) return;
    const enCola = COLA.some(x => x.fecha === f && x.d.folio_key === key);
    if (!enCola && data.docs[i].estado === 'DETALLADO' && mismasLineas(data.docs[i].pagos, lineas)) LOCAL.delete(k);        // el servidor ya lo tiene
    else data.docs[i] = docLocal(data.docs[i], lineas);
  });
}
function superponer(fn, args, data) {
  if (fn === 'misDocumentos') superponerLocal(args, data);
  const ps = pendActivos(); if (!ps.length || !data) return data;
  try {
    if (fn === 'misDocumentos') {
      ps.forEach(p => {
        if (p.fn === 'guardarDetalle' && p.args[0] === args[1]) { const i = data.docs.findIndex(d => d.folio_key === p.args[1]); if (i >= 0) data.docs[i] = docLocal(data.docs[i], p.args[2]); }
        if (p.fn === 'guardarVarios' && p.args[0] === args[1]) p.args[1].forEach(it => { const i = data.docs.findIndex(d => d.folio_key === it.folio_key); if (i < 0) return;
          const d = data.docs[i], aprob = (d.descuentos || []).filter(x => x.estado === 'APROBADO').reduce((a, x) => a + x.monto, 0);
          data.docs[i] = docLocal(d, [Object.assign({}, it, { referencia: '', monto: d.total - aprob })]); });
      });
    } else if (fn === 'listarMov') {
      ps.forEach(p => {
        if (p.fn === 'guardarMov' && p.args[0] === args[1] && p.args[1] === args[2]) data.push(Object.assign({}, p.args[2], { id: 'pend_' + p.op, fecha: p.args[1], monto: soloDigitos(p.args[2].monto), adjuntos: [], sinEnviar: true,
          vendedor: p.args[2].vendedor || (S.sess.rol === 'VENDEDOR' ? S.sess.usuario : '') }));
        if (p.fn === 'guardarCobro' && args[1] === 'COBRANZA' && p.args[0] === args[2]) {      // v135: un cobro hecho con «Cobrar a un cliente» se ve al tiro en «Cobrado hoy», aunque aún no llegue al servidor
          const pg = (Array.isArray(p.args[2]) ? p.args[2] : [p.args[2]]).map(x => ({ forma: x.forma, banco: x.banco || '', resto: soloDigitos(x.monto) }));
          (p.args[3] || []).forEach((it, k) => { let falta = soloDigitos(it.monto);
            pg.forEach((x, j) => { const m = pg.length === 1 ? falta : Math.min(x.resto, falta); if (!(m > 0)) return; x.resto -= m; falta -= m;
              data.push({ id: 'pend_' + p.op + '_' + k + '_' + j, fecha: p.args[0], cliente: (p.args[1] || {}).cliente || '', rut: (p.args[1] || {}).rut || '', folio: String(it.folio || ''), monto: m, forma: x.forma, banco: x.banco, adjuntos: [], sinEnviar: true,
                vendedor: S.sess.rol === 'VENDEDOR' ? S.sess.usuario : '' }); }); });
        }
        if (p.fn === 'borrarMov' && p.args[0] === args[1]) data = data.filter(r => r.id !== p.args[1]);
      });
    } else if (fn === 'listarAdelantos') {
      ps.forEach(p => {
        if (p.fn === 'adelantarFolio' && p.args[0] === args[1] && (S.sess.rol === 'VENDEDOR' || p.args[5] === args[2])) {
          const pg = p.args[4] || [], fol = String(p.args[2]).replace(/\D/g, '').replace(/^0+/, '');
          data = data.filter(x => !(String(x.folio) === fol && x.tipo === (/bol/i.test(p.args[1]) ? 'Boleta' : 'Factura')));
          data.unshift({ id: 'pend_' + p.op, tipo: /bol/i.test(p.args[1]) ? 'Boleta' : 'Factura', folio: fol, monto: soloDigitos(p.args[3]), nc: pg.filter(l => l.forma === 'NOTA_CREDITO').reduce((t, l) => t + (Number(l.monto) || 0), 0), forma: pg.filter(l => l.forma !== 'NOTA_CREDITO').length > 1 ? 'MIXTO' : ((pg.filter(l => l.forma !== 'NOTA_CREDITO')[0] || {}).forma || 'NOTA_CREDITO'), banco: (pg.filter(l => l.forma !== 'NOTA_CREDITO')[0] || {}).banco || '', estado: 'ESPERANDO', nota: '', sinEnviar: true });
        }
        if (p.fn === 'borrarAdelanto') data = data.filter(x => x.id !== p.args[0]);
      });
    } else if (fn === 'listarAnulaciones') {
      ps.forEach(p => {
        if (p.fn === 'solicitarAnulacion' && p.args[0] === args[1] && (S.sess.rol === 'VENDEDOR' || p.args[9] === args[2])) {
          const ls = p.args[4] || [], fol = String(p.args[2]).replace(/\D/g, '').replace(/^0+/, '');
          data.unshift({ id: 'pend_' + p.op, tipo: /bol/i.test(p.args[1]) ? 'Boleta' : 'Factura', folio: fol, modo: p.args[3], lineas: ls, monto: p.args[3] === 'COMPLETO' ? soloDigitos(p.args[5]) : ls.reduce((a, l) => a + soloDigitos(l.monto), 0),
            estado: 'PENDIENTE', sinEnviar: true, motivo: p.args[6] || '' });
        }
        if (p.fn === 'borrarAnulacion') data = data.filter(x => x.id !== p.args[0]);
      });
    } else if (fn === 'listarDevoluciones') {
      ps.forEach(p => { if (p.fn === 'guardarDevolucion' && p.args[0] === args[1]) { const o = p.args[1], pr = (S.cat.productos || []).find(x => String(x.codigo) === String(o.codigo)) || {};
        data.push(Object.assign({}, o, { id: 'pend_' + p.op, fecha: p.args[0], cantidad: Number(o.cantidad) || 0, monto: soloDigitos(o.monto) || Math.round((Number(o.cantidad) || 0) * (Number(pr.precio) || 0)), producto: pr.nombre || o.codigo, unidad: pr.unidad || 'UN', adjuntos: [], sinEnviar: true })); } });
    } else if (fn === 'porCobrar' && data.clientes) {
      ps.filter(p => p.fn === 'guardarCobro').forEach(p => p.args[3].forEach(it => data.clientes.forEach(c => c.facturas.forEach(f => { if (f.folio_key === it.folio_key) { const q = Math.min(f.saldo, soloDigitos(it.monto)); f.saldo -= q; c.deuda -= q; } }))));
      data.clientes = data.clientes.filter(c => c.facturas.some(f => f.saldo > 0));
      data.clientes.forEach(c => { c.facturas = c.facturas.filter(f => f.saldo > 0); });
    }
  } catch (e) { /* si algo no calza, se muestra lo guardado tal cual */ }
  return data;
}
const fechaDe = p => String(p.args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(String(a))) || '');
const notaRinde = r => r && r.rinde ? ' · se rinde el ' + String(r.rinde).split('-').reverse().join('-') : '';
const NOMBRE_TABLA = { COBRANZA: 'Cobranza', GASTOS: 'Gasto', PROVEEDORES: 'Proveedor', DEPOSITOS: 'Depósito', CONSUMO: 'Consumo' };
function descPend(x) {
  const a = x.args;
  switch (x.fn) {
    case 'guardarDetalle': return 'Forma de pago del folio ' + String(a[1]).replace(/^[A-Za-z]+-/, '');
    case 'guardarVarios': return 'Forma de pago de ' + a[1].length + ' folios';
    case 'guardarMov': return (NOMBRE_TABLA[a[0]] || a[0]) + ' ' + clp(soloDigitos(a[2].monto)) + (a[2].cliente ? ' · ' + a[2].cliente : a[2].concepto ? ' · ' + a[2].concepto : a[2].proveedor ? ' · ' + a[2].proveedor : '');
    case 'borrarMov': return 'Borrar un registro de ' + (NOMBRE_TABLA[a[0]] || a[0]);
    case 'guardarCobro': return 'Cobro a ' + a[1].cliente + ' · ' + clp(a[3].reduce((t, i) => t + soloDigitos(i.monto), 0));
    case 'guardarDevolucion': return 'Devolución (' + String(a[1].tipo || '').toLowerCase() + ')';
    case 'saveDespacho': return 'Despacho de ' + a[1];
    case 'adelantarFolio': return 'Folio adelantado ' + a[2] + ' · ' + clp(soloDigitos(a[3]));
    case 'borrarAdelanto': return 'Quitar un folio adelantado';
    case 'guardarDeposito': return 'Depósito ' + clp(soloDigitos(a[1].monto));
    case 'guardarConteoEfectivo': return 'Conteo de efectivo';
  }
  return x.fn;
}
function pintarRed() {
  const el = $('#redbar'); if (!el) return;
  const n = pendActivos().length, err = pendDe().filter(p => p.error).length, plural = k => k + ' cambio' + (k > 1 ? 's' : '');
  let txt = '', cls = '';
  if (VENCIDA && S.sess) { txt = 'Tu sesión venció · toca aquí para ingresar de nuevo' + (n ? ' (' + plural(n) + ' por enviar)' : ''); cls = 'err'; }
  else if (!EN_LINEA) { txt = 'Sin conexión' + (n ? ' · ' + plural(n) + ' por enviar · toca para reintentar' : ' · puedes seguir trabajando'); cls = 'off'; }
  else if (sincronizando) { txt = 'Enviando ' + plural(n) + '…'; cls = 'sync'; }
  else if (n) { txt = plural(n) + ' por enviar · toca para reintentar'; cls = 'sync'; }
  else if (err) { txt = plural(err) + ' no se pudo enviar · tocar para revisar'; cls = 'err'; }
  el.hidden = !txt; el.className = 'redbar ' + cls; el.textContent = txt;
}
/** Lista de lo pendiente: lo que espera conexión y lo que el servidor rechazó (con opción de reintentar o descartar). */
function abrirPendientes(soloSiHayErrores) {
  const xs = pendDe(); if (!xs.length || $('#pendov')) return;
  const ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'pendov';
  const pintar = () => { const ys = pendDe();
    $('.body', ov).innerHTML = `<div style="font-weight:700;font-size:19px">Cambios por enviar</div>
      <p class="muted" style="margin:4px 0 10px">Se guardaron en este teléfono y se envían solos cuando hay internet. Si el servidor rechaza alguno (por ejemplo, si el día ya se cerró), queda aquí para que lo revises.</p>
      ${ys.length ? ys.map(p => `<div class="cfac"><div class="row" style="gap:8px"><span class="grow"><b>${esc(descPend(p))}</b><div class="muted">${fcorta(fechaDe(p))}</div>
        ${p.error ? `<div style="color:var(--bad)">${esc(p.error)}</div>` : '<div class="muted">Esperando conexión</div>'}</span>
        ${p.error && p.fn === 'adelantarFolio' && fechaDe(p) < hoyCL() ? `<button class="btn cu sm" data-h="${esc(p.op)}">Usar la fecha de hoy</button>` : ''}${p.error ? `<button class="btn ghost sm" data-r="${esc(p.op)}">Reintentar</button>` : ''}<button class="btn ghost sm" data-d="${esc(p.op)}">Descartar</button></div></div>`).join('') : '<div class="alert ok">No queda nada pendiente.</div>'}`; };
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Cambios por enviar"><div class="grip"></div><div class="body"></div>
    <div class="foot"><button class="btn ghost" id="pcx">Cerrar</button><span class="grow"></span><button class="btn cu" id="pcs">Enviar ahora</button></div></div>`;
  document.body.appendChild(ov); pintar();
  $('#pcx', ov).onclick = () => cerrarHoja(ov);
  $('#pcs', ov).onclick = () => { pendDe().forEach(p => { p.error = ''; }); guardarPend(); sincronizar(); setTimeout(pintar, 600); };
  ov.onclick = e => {
    if (e.target === ov) return cerrarHoja(ov);
    const r = e.target.closest('[data-r]'), d = e.target.closest('[data-d]'), h = e.target.closest('[data-h]');
    if (h) { const p = PEND.find(x => x.op === h.dataset.h); if (p && confirm('¿Anotar este folio con la fecha de hoy (' + fcorta(hoyCL()) + ') en vez de ' + fcorta(fechaDe(p)) + '?')) { p.args[0] = hoyCL(); p.error = ''; guardarPend(); sincronizar(); setTimeout(pintar, 600); } return; }
    if (r) { const p = PEND.find(x => x.op === r.dataset.r); if (p) { p.error = ''; guardarPend(); sincronizar(); setTimeout(pintar, 600); } }
    if (d && confirm('¿Descartar este cambio? No se enviará al servidor.')) { PEND = PEND.filter(x => x.op !== d.dataset.d); guardarPend(); pintar(); if (!pendDe().length) setTimeout(() => cerrarHoja(ov), 400); }
  };
}
window.addEventListener('online', () => { EN_LINEA = true; pintarRed(); sincronizar(); });
window.addEventListener('offline', () => { EN_LINEA = false; pintarRed(); });
/* Precalentamiento: el servidor de Google se "duerme" si nadie lo usa y el primer pedido tarda varios segundos.
   Se le avisa apenas se abre la app (mientras la persona escribe su clave), al volver a ella y cada 4 minutos mientras está abierta. */
let ultimoCalor = 0;
function calentar() {
  if (!EN_LINEA || document.hidden || frio() || Date.now() - ultimoCalor < 90e3) return;
  ultimoCalor = Date.now();
  try { fetch(CONFIG.APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'ping', args: [] }) }).catch(() => {}); } catch (e) {}
}
calentar();
setInterval(calentar, 240e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { calentar(); if (pendActivos().length) sincronizar(); else if (!EN_LINEA) llamar('ping', []).catch(() => {}); } });
setInterval(() => { if (!S.sess || (Date.now() < FRIO && !pendActivos().length)) return; if (pendActivos().length) sincronizar(); else if (!EN_LINEA) llamar('ping', []).catch(() => {}); }, 20000);
/* ---------- refresco automático (v107) ----------
   Cada 15 s, con la app a la vista, se vuelve a pedir (UNA sola llamada) lo que muestra la pantalla actual. Si algo cambió porque otra
   persona registró algo, la pantalla se redibuja sola. No lo hace mientras alguien escribe, con una ventana abierta, con cambios sin enviar o en Importar. */
let AUTO_BUSY = false, ULTIMO_USO = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(ev => window.addEventListener(ev, () => { ULTIMO_USO = Date.now(); }, { passive: true, capture: true }));
/** Redibuja la pantalla actual sin que la persona pierda dónde estaba: mantiene el alto (la página no se achica y no salta arriba),
    devuelve el scroll a donde estaba y vuelve a abrir los desplegables que tenía abiertos. */
function redibujarQuieto() {
  const main = $('#main'), y = window.scrollY, h = main.offsetHeight;
  const abiertos = $$('details[open]', main).map(d => (($('summary', d) || {}).textContent || '').trim()).filter(Boolean);
  main.style.minHeight = h + 'px';
  ir(S.tab, true);
  const volver = () => {
    $$('details:not([open])', main).forEach(d => { if (abiertos.indexOf((($('summary', d) || {}).textContent || '').trim()) >= 0) d.open = true; });
    if (Date.now() - ULTIMO_USO > 700 && Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  };
  [0, 150, 400, 900, 1800].forEach(t => setTimeout(volver, t));
  setTimeout(() => { main.style.minHeight = ''; }, 2200);
}
async function refrescoAuto() {
  if (AUTO_BUSY || !S.sess || document.hidden || !EN_LINEA || frio() || S.tocado || Date.now() - ULTIMO_USO < 5000 || $('.ov') || S.impPendiente || sincronizando || pendActivos().length) return;
  const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  if (S.tab === 'importar' || !S.leidas || !S.leidas.size) return;
  const vista = S.vistaId, items = [...S.leidas.values()].filter(x => x[0] !== 'catalogo' && CACHE.has(claveApi(x[0], x[1])));
  if (!items.length) return;
  AUTO_BUSY = true;
  try {
    const antes = items.map(x => JSON.stringify(CACHE.get(claveApi(x[0], x[1])).d));
    await pedirLote(items);
    const cambio = items.some((x, i) => { const e = CACHE.get(claveApi(x[0], x[1])); return e && JSON.stringify(e.d) !== antes[i]; });
    if (cambio && vista === S.vistaId && !S.tocado && !$('.ov') && !pendActivos().length) redibujarQuieto();
  } catch (e) { /* sin red o servidor viejo: se intenta en el próximo ciclo */ }
  finally { AUTO_BUSY = false; }
}
setInterval(refrescoAuto, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(refrescoAuto, 600); });
/** Pide por detrás la versión nueva de algo que se mostró desde la memoria del teléfono. */
function revalidar(fn, args, key) {
  if (frio()) return;
  const antes = JSON.stringify(CACHE.get(key).d), vista = S.vistaId;
  busy(true);
  pedir(fn, args, key).then(d => {
    if (JSON.stringify(d) === antes) return;
    if (fn === 'catalogo') { S.cat = copia(d); return; }
    if (vista === S.vistaId && !S.tocado && !$('.ov') && S.sess && fn !== 'listaUsuarios') ir(S.tab, true);
  }).catch(e => { if (String(e.message).indexOf('SESION') >= 0) errorApi(e); })
    .finally(() => busy(false));
}
/** Deja listas en memoria las pantallas vecinas para que abran al instante: todas en UNA llamada al servidor. */
function precargar(tabs) {
  const tok = S.sess && S.sess.token, F = S.fecha, esV = S.sess && S.sess.rol === 'VENDEDOR';
  const q = { folios: ['misDocumentos', [tok, F, S.vend]], inventario: ['getInventario', [tok, F]], resumen: ['getResumen', [tok, F]],
    saldos: ['getSaldosClientes', [tok]], cheques: ['listarCheques', [tok]], depositos: ['efectivoParaDepositar', [tok, F, esV ? '' : S.vend]],
    despacho: (S.vend || (S.cat.vendedores[0] || {}).usuario) ? ['getDespacho', [tok, F, S.vend || S.cat.vendedores[0].usuario]] : null,
    devoluciones: ['listarDevoluciones', [tok, F]], efectivo: ['getConteoEfectivo', [tok, F]],
    historial: ['historial', [tok]] };
  const lista = [];
  tabs.forEach(t => {
    if (t === 'COBRANZA') { lista.push(['porCobrar', [tok]]); lista.push(['listarClientes', [tok]]); }
    const x = q[t] || (/^[A-Z]+$/.test(t) ? ['listarMov', [tok, t, F]] : null);
    if (!x) return;
    const e = CACHE.get(claveApi(x[0], x[1]));
    if (e && !e.viejo && Date.now() - e.t < FRESCURA * 3) return;          // ya está reciente
    lista.push(x);
  });
  if (lista.length && !PRECARGANDO && !frio()) { PRECARGANDO = true; pedirLote(lista).catch(() => {}).finally(() => { PRECARGANDO = false; }); }
}
let PRECARGANDO = false;

/* ---------- tamaño de letra (v80) ---------- */
// Toda la interfaz está en píxeles, por eso el tamaño se cambia con zoom. En tablets arranca en "Grande" (se ve de más lejos y al aire libre).
const LETRAS = [['Normal', 1], ['Grande', 1.15], ['Muy grande', 1.3]];
const letraIdx = () => { let v = null; try { v = localStorage.getItem('rn_letra'); } catch (e) {}
  if (v !== null && LETRAS[Number(v)]) return Number(v);
  const tablet = Math.min(screen.width, screen.height) >= 600 && matchMedia('(pointer:coarse)').matches; return tablet ? 1 : 0; };
function aplicarLetra() { document.documentElement.style.zoom = LETRAS[letraIdx()][1] === 1 ? '' : String(LETRAS[letraIdx()][1]); const b = $('#letra'); if (b) b.title = 'Tamaño de letra: ' + LETRAS[letraIdx()][0]; const t = $('#letraT'); if (t) t.textContent = LETRAS[letraIdx()][0]; }
function cambiarLetra() { const i = (letraIdx() + 1) % LETRAS.length; try { localStorage.setItem('rn_letra', String(i)); } catch (e) {} aplicarLetra(); toast('Letra: ' + LETRAS[i][0]); }
try { aplicarLetra(); } catch (e) {}

/* ---------- estado ---------- */
const S = { sess: null, cat: null, fecha: null, tab: null, vend: '', filtro: 'pend', vistaId: 0, tocado: false, silencio: false };
const hoyCL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
try { S.sess = JSON.parse(localStorage.getItem('rn_sess') || 'null'); } catch (e) {}

const TABS = {
  VENDEDOR: [['hoy', 'Hoy', 'home'], ['folios', 'Mis folios', 'list'], ['COBRANZA', 'Cobranza', 'cash'], ['depositos', 'Depósitos', 'bank'], ['GASTOS', 'Gastos', 'receipt']],
  BODEGA: [['despacho', 'Despacho', 'box'], ['devoluciones', 'Devoluciones', 'undo']],
  RENDICION: [['resumen', 'Resumen del día', 'home'], ['efectivo', 'Conteo de efectivo', 'cash'], ['importar', 'Importar Mi DTE', 'upload'], ['folios', 'Detallar ventas', 'list'],
    ['despacho', 'Despacho y kilos', 'box'], ['devoluciones', 'Devoluciones', 'undo'], ['clihel', 'Clientes helados', 'users'],
    ['super', 'Supermercados', 'store'], ['distrib', 'Distribuidores', 'users'], ['buscar', 'Buscar folio', 'list'], ['COBRANZA', 'Cobranza', 'cash'], ['deudores', 'Deudores', 'users'], ['saldos', 'Política de créditos', 'users'], ['histcred', 'Historial de créditos', 'list'], ['cheques', 'Cheques', 'doc'], ['notascred', 'Notas de crédito', 'undo'],
    ['depositos', 'Depósitos', 'bank'], ['GASTOS', 'Gastos', 'receipt'], ['bancos', 'Bancos', 'bank'], ['cajachica', 'Caja chica', 'cash'], ['pozo', 'Pozo de monedas', 'cash'], ['PROVEEDORES', 'Proveedores', 'store'], ['CONSUMO', 'Consumo', 'box'], ['informes', 'Informes', 'doc'], ['historial', 'Historial', 'chart']]
};
TABS.SUPERVISOR = TABS.RENDICION.slice();
TABS.ADMIN = TABS.SUPERVISOR.concat([['datos', 'Indicadores de gestión', 'chart'], ['usuarios', 'Usuarios', 'users']]);

TABS.STOCK = [['inventario', 'Stock', 'box']];
TABS.GERENCIA = [['datos', 'Indicadores de gestión', 'chart'], ['resumen', 'Resumen del día', 'home'], ['buscar', 'Buscar folio', 'list'], ['super', 'Supermercados', 'store'], ['distrib', 'Distribuidores', 'users'], ['saldos', 'Política de créditos', 'users'], ['histcred', 'Historial de créditos', 'list'], ['cheques', 'Cheques', 'doc'], ['notascred', 'Notas de crédito', 'undo'], ['bancos', 'Bancos', 'bank'], ['clihel', 'Clientes helados', 'users'], ['informes', 'Informes', 'doc'], ['historial', 'Historial', 'chart']];   // solo lectura
// En oficina, las pantallas se agrupan por tarea (barra lateral en computador, barra inferior en el celular)
const GRUPOS = [['g-hoy', 'Hoy', ['importar', 'resumen', 'efectivo'], 'home'], ['g-ventas', 'Ventas', ['buscar', 'folios', 'super', 'distrib'], 'upload'],
  ['g-cobro', 'Créditos', ['COBRANZA', 'deudores', 'saldos', 'histcred', 'cheques', 'notascred'], 'cash'],
  ['g-caja', 'Caja', ['depositos', 'bancos', 'GASTOS', 'cajachica', 'pozo', 'PROVEEDORES', 'CONSUMO'], 'bank'], ['g-bodega', 'Bodega', ['despacho', 'devoluciones', 'clihel'], 'box'], ['g-mas', 'Informes', ['datos', 'informes', 'historial', 'usuarios'], 'dots']];
const ICO_GRUPO = { 'g-hoy': 'home', 'g-ventas': 'receipt', 'g-cobro': 'cash', 'g-caja': 'bank', 'g-bodega': 'box', 'g-mas': 'chart' };
const grupoDe = t => GRUPOS.find(g => g[2].indexOf(t) >= 0);

/* ===== VER COMO (solo ADMIN): saltar entre usuarios para ver cómo ven la app los demás ===== */
try { S_ADMIN = JSON.parse(localStorage.getItem('rn_admin') || 'null'); } catch (e) { S_ADMIN = null; }
var S_ADMIN;
const ROL_TXT = { ADMIN: 'Administración', SUPERVISOR: 'Supervisión', RENDICION: 'Encargada de rendición', GERENCIA: 'Gerencia', VENDEDOR: 'Vendedores', BODEGA: 'Bodega', REEMPLAZO: 'Mi usuario', STOCK: 'Consulta de stock' };
function montarProbar() {
  const v = $('#probar'); if (v) v.remove();
  if (!S.sess || !(S_ADMIN || S.sess.rol === 'ADMIN')) return;
  if (S_ADMIN && S_ADMIN.rol === 'REEMPLAZO' && !S.sess.reemplazo && S.sess.rol !== 'VENDEDOR') return;
  const b = document.createElement('button'); b.id = 'probar'; b.type = 'button';
  b.title = S_ADMIN ? (S_ADMIN.rol === 'REEMPLAZO' ? 'Reemplazando a ' : 'Viendo como ') + S.sess.nombre + ' · toca para cambiar' : 'Ver como… (solo administración)';
  b.className = S_ADMIN ? 'viendo' : '';
  b.innerHTML = S_ADMIN ? `<span class="ic">${esc(S.sess.nombre.charAt(0))}</span><b>${esc(S.sess.nombre.split(' ')[0])}</b>` : '<span class="ic">A</span>';
  b.onclick = abrirProbar; document.body.appendChild(b);
}
async function abrirProbar() {
  const adm = S_ADMIN || S.sess, ov = document.createElement('div'); ov.className = 'ov', reemp = adm.rol === 'REEMPLAZO';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${reemp ? 'Reemplazar a' : 'Ver como'}"><div class="grip"></div><div class="body">
    <h3 style="margin-top:0">${reemp ? '¿A quién reemplazas?' : 'Ver como…'}</h3><p class="muted">${reemp ? 'Trabajas con los datos de ese vendedor. Queda anotado que lo hiciste tú. Para salir de este vendedor, elige tu usuario.' : 'Entras como esa persona para ver su pantalla, sin pedir su clave. Lo que registres queda a su nombre. Para volver, elige tu usuario.'}</p>
    <div id="pul"><div class="sk" style="height:46px"></div></div></div><div class="foot"><button class="btn ghost grow" id="pcx">Cerrar</button></div></div>`;
  document.body.appendChild(ov);
  $('#pcx', ov).onclick = () => cerrarHoja(ov); ov.onclick = e => { if (e.target === ov) cerrarHoja(ov); };
  let us; try { us = reemp ? (await api('vendedoresReemplazo', adm.token)).map(v => Object.assign({ activo: true, rol: 'VENDEDOR' }, v)).concat([{ usuario: adm.usuario, nombre: adm.nombre + ' (yo)', rol: 'REEMPLAZO', activo: true }]) : await api('listarUsuariosAdmin', adm.token); } catch (e) { cerrarHoja(ov); return; }
  const orden = reemp ? ['VENDEDOR', 'REEMPLAZO'] : ['ADMIN', 'SUPERVISOR', 'RENDICION', 'GERENCIA', 'STOCK', 'VENDEDOR', 'BODEGA'];
  us = us.filter(u => u.activo).sort((x, y) => orden.indexOf(x.rol) - orden.indexOf(y.rol) || x.nombre.localeCompare(y.nombre));
  $('#pul', ov).innerHTML = orden.map(r => { const g = us.filter(u => u.rol === r); return g.length ? `<div class="sg" style="margin:10px 0 4px;color:var(--ink-2)">${ROL_TXT[r]}</div>` +
    g.map(u => `<button class="urow ${S.sess.usuario === u.usuario ? 'on' : ''}" data-u="${esc(u.usuario)}"><span class="grow"><b>${esc(u.nombre)}</b><small>${esc(u.usuario)}${u.terminales ? ' · ' + esc(u.terminales) : ''}</small></span>${S.sess.usuario === u.usuario ? '<span class="chip ok">Actual</span>' : '<span class="go">›</span>'}</button>`).join('') : ''; }).join('');
  $('#pul', ov).onclick = async e => {
    const bt = e.target.closest('.urow'); if (!bt || bt.classList.contains('on')) return;
    bt.disabled = true; await cambiarA(bt.dataset.u, adm); cerrarHoja(ov);
  };
}
async function cambiarA(usuario, adm) {
  try {
    if (S_ADMIN && usuario === S_ADMIN.usuario) {                          // volver a mi propio usuario
      api('logout', S.sess.token).catch(() => {});
      S.sess = S_ADMIN; S_ADMIN = null; try { localStorage.removeItem('rn_admin'); localStorage.setItem('rn_sess', JSON.stringify(S.sess)); } catch (e) {}
    } else {
      const s = await api(adm.rol === 'REEMPLAZO' ? 'reemplazarA' : 'entrarComo', adm.token, usuario, hoyCL());
      if (!S_ADMIN) { S_ADMIN = { token: adm.token, usuario: adm.usuario, nombre: adm.nombre, rol: adm.rol, puedeAutorizar: adm.puedeAutorizar }; try { localStorage.setItem('rn_admin', JSON.stringify(S_ADMIN)); } catch (e) {} }
      else if (S.sess.token !== adm.token) api('logout', S.sess.token).catch(() => {});
      const lote = s.lote || []; delete s.lote;
      lote.forEach(x => CACHE.set(claveApi(x.fn, x.args), { t: Date.now(), d: x.data })); if (lote.length) guardarCache();
      S.sess = s; try { localStorage.setItem('rn_sess', JSON.stringify(s)); } catch (e) {}
    }
    montarProbar();
    S.tab = null; S.vend = ''; S.filtro = 'pend'; S.grupos = null; S.ultimoDeGrupo = {};
    await iniciar();
    if (S.sess.rol !== 'REEMPLAZO') toast(S.sess.reemplazo ? 'Ahora reemplazas a ' + S.sess.nombre : 'Ahora ves la app como ' + S.sess.nombre + ' (' + S.sess.rol + ')');
  } catch (e) { /* api ya mostró el motivo */ }
}


/* v203: usuario de reemplazo: elige a qué vendedor reemplaza y trabaja con sus datos */
async function pantallaReemplazo() {
  document.body.classList.remove('has-bottom', 'oficina', 'solo-leer');
  const pb = $('#probar'); if (pb) pb.remove();
  $('#app').innerHTML = `<main><div class="card" style="max-width:520px;margin:24px auto"><h2 style="margin-top:0">¿A quién reemplazas hoy?</h2>
    <p class="muted">Vas a ver y registrar con los datos de ese vendedor. Queda anotado que lo hiciste tú.</p>
    <div id="rvl"><div class="sk" style="height:46px"></div></div><button class="btn ghost" id="rvo" type="button" style="margin-top:14px">Salir</button></div></main>`;
  $('#rvo').onclick = () => salir();
  let vs; try { vs = await api('vendedoresReemplazo', S.sess.token); } catch (e) { return; }
  const adm = S.sess;
  $('#rvl').innerHTML = vs.length ? vs.map(v => `<button class="urow" type="button" data-u="${esc(v.usuario)}"><span class="grow"><b>${esc(v.nombre)}</b></span><span class="go">›</span></button>`).join('') : '<p class="muted">No hay vendedores activos.</p>';
  $('#rvl').onclick = async e => { const bt = e.target.closest('.urow'); if (!bt) return; bt.disabled = true; await cambiarA(bt.dataset.u, adm); bt.disabled = false; };
}
function salir(expirada) {
  if (!expirada && pendActivos().length && !confirm('Tienes ' + pendActivos().length + ' cambio(s) guardados en el teléfono que aún no se envían. Si sales, se enviarán cuando vuelvas a ingresar con tu usuario. ¿Salir igual?')) return;
  if (!expirada && S.sess) api('logout', S.sess.token).catch(() => {});
  if (S_ADMIN) { if (!expirada) api('logout', S_ADMIN.token).catch(() => {}); S_ADMIN = null; }
  LOCAL.clear();
  const pb = $('#probar'); if (pb) pb.remove();
  S.sess = null; S.cat = null; S.tab = null; S.fecha = '';
  olvidarCache(false);
  try { localStorage.removeItem('rn_sess'); localStorage.removeItem('rn_admin'); if (!expirada) localStorage.removeItem('rn_fecha'); } catch (e) {}
  document.body.classList.remove('has-bottom');
  pantallaLogin();
}

/* ---------- ingreso ---------- */
/** Cada persona entra con su RUT (o correo) y su clave; el rol ya viene asignado por la administración. */
function pantallaLogin() {
  const app = $('#app'); let ult = ''; try { ult = localStorage.getItem('rn_ident') || ''; } catch (e) {}
  render(app, `<div class="login"><img class="logo" src="icon-192.png" alt="Cecinas Naranjo" width="96" height="96">
    <h1>Rendiciones</h1><p class="lead">Ingresa con tu RUT o correo y tu clave.</p>
    <label class="f" for="lid">RUT o correo</label>
    <input id="lid" class="in" autocomplete="off" name="rn-id" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="12.345.678-5" value="${esc(ult)}">
    <label class="f" for="lpw" style="margin-top:12px">Clave</label>
    <div class="row" style="gap:8px"><input id="lpw" class="in grow pw" type="text" name="rn-clave" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Tu clave">
      <button type="button" class="btn ghost sm" id="lver" aria-label="Mostrar u ocultar la clave">Ver</button></div>
    <button class="btn cu block" style="margin-top:14px" id="go">Ingresar</button>
    <p class="muted" style="margin-top:14px">Si olvidaste tu clave o es tu primera vez, pide a la administración que te dé una clave temporal.</p></div>`);
  $('#lver').onclick = () => { const p = $('#lpw'); p.classList.toggle('ver'); $('#lver').textContent = p.classList.contains('ver') ? 'Ocultar' : 'Ver'; };
  const go = async () => {
    const id = $('#lid').value.trim(), pw = $('#lpw').value;
    if (!id || !pw) return toast('Escribe tu RUT o correo y tu clave.', true);
    try {
      const s = await api('login', id, pw, hoyCL());
      try { localStorage.setItem('rn_ident', id); } catch (e) {}
      if (s.cambiarClave) return pantallaNuevaClave(id, pw, s.nombre);
      entrar(s);
    } catch (e) { const p = $('#lpw'); p.value = ''; p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); }
  };
  $('#go').onclick = go; $('#lpw').onkeydown = $('#lid').onkeydown = e => { if (e.key === 'Enter') go(); };
  ($('#lid').value ? $('#lpw') : $('#lid')).focus();
}
function entrar(s) {
  const lote = s.lote || []; delete s.lote;
  lote.forEach(x => CACHE.set(claveApi(x.fn, x.args), { t: Date.now(), d: x.data }));      // catálogo y primera pantalla ya vienen listos
  if (lote.length) guardarCache();
  S.sess = s; try { localStorage.setItem('rn_sess', JSON.stringify(s)); } catch (e) {}
  iniciar();
}
/** Primera entrada o clave restablecida: la persona crea su propia clave. */
function pantallaNuevaClave(ident, temporal, nombre) {
  render($('#app'), `<div class="login"><img class="logo" src="icon-192.png" alt="" width="96" height="96">
    <h1>Hola, ${esc(String(nombre || '').split(' ')[0])}</h1><p class="lead">Crea tu clave personal. Solo tú debes conocerla: con ella se registra todo lo que hagas en la app.</p>
    <label class="f" for="np1">Clave nueva (mínimo 4 caracteres)</label><input id="np1" class="in pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <label class="f" for="np2" style="margin-top:12px">Repite la clave</label><input id="np2" class="in pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <button class="btn cu block" style="margin-top:14px" id="npg">Guardar y entrar</button>
    <button class="btn ghost block" style="margin-top:8px" id="npc">Cancelar</button></div>`);
  $('#npc').onclick = () => pantallaLogin();
  const go = async () => {
    const a = $('#np1').value, b = $('#np2').value;
    if (a.length < 4) return toast('La clave debe tener al menos 4 caracteres.', true);
    if (a !== b) return toast('Las dos claves no son iguales.', true);
    try { await api('cambiarClaveInicial', ident, temporal, a); const s = await api('login', ident, a, hoyCL()); toast('Clave guardada'); entrar(s); } catch (e) { /* api ya mostró el motivo */ }
  };
  $('#npg').onclick = go; $('#np2').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#np1').focus();
}
/** Cambiar la propia clave estando dentro de la app. */
function abrirMiClave() {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Cambiar mi clave"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Cambiar mi clave</div>
    <label class="f" for="mc0">Clave actual</label><input id="mc0" class="in pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <label class="f" for="mc1" style="margin-top:10px">Clave nueva (mínimo 4 caracteres)</label><input id="mc1" class="in pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <label class="f" for="mc2" style="margin-top:10px">Repite la clave nueva</label><input id="mc2" class="in pw" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"></div>
    <div class="foot"><button class="btn ghost" id="mcx">Cancelar</button><span class="grow"></span><button class="btn cu" id="mcg">Guardar</button></div></div>`;
  document.body.appendChild(ov);
  $('#mcx', ov).onclick = () => cerrarHoja(ov);
  $('#mcg', ov).onclick = async () => {
    const a = $('#mc0', ov).value, b = $('#mc1', ov).value, c = $('#mc2', ov).value;
    if (!a) return toast('Escribe tu clave actual.', true);
    if (b.length < 4) return toast('La clave nueva debe tener al menos 4 caracteres.', true);
    if (b !== c) return toast('Las claves nuevas no son iguales.', true);
    await api('cambiarMiClave', S.sess.token, a, b); toast('Clave cambiada'); cerrarHoja(ov);
  };
  $('#mc0', ov).focus();
}


/* ---------- cambiar de día (v100) ---------- */
function pintarDia() {
  const f = S.fecha, hoy = hoyCL(), dt = $('#dtxt'), p = $('#dpill'), inp = $('#fecha');
  if (inp) inp.value = f;
  const corta = new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[,.]/g, '');
  if (dt) dt.textContent = f === hoy ? 'Hoy · ' + corta : corta;      // v112: siempre se ve qué día es
  if (p) p.classList.toggle('otro', f !== hoy);
  document.body.classList.toggle('otro-dia', f !== hoy);   // v176: toda la parte de arriba en naranjo
  guardarFecha();
}
/** v415: si la app quedó abierta de un día para otro y se estaba mirando «hoy», pasa sola al día nuevo
    (antes seguía en el día de ayer y lo que se anotaba, p. ej. folios adelantados, quedaba con fecha de ayer). */
function avanzarDia() {
  const hoy = hoyCL();
  if (!S.hoyVisto) S.hoyVisto = hoy;
  if (S.hoyVisto === hoy) return false;
  const eraHoy = S.fecha === S.hoyVisto;
  S.hoyVisto = hoy;
  if (!S.sess || !eraHoy) return false;      // si miraba otro día a propósito, se queda ahí
  S.fecha = hoy;
  pintarDia(); if (S.tab && $('#main')) { try { ir(S.tab, true); } catch (e) {} } toast('Cambió el día: ahora estás en hoy');
  return true;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) avanzarDia(); });
setInterval(() => avanzarDia(), 60000);
/** v112: el día que se está mirando se recuerda (por usuario) para que recargar la app no vuelva a hoy. */
function guardarFecha() {
  try { if (!S.sess) return; if (S.fecha === hoyCL()) localStorage.removeItem('rn_fecha'); else localStorage.setItem('rn_fecha', JSON.stringify({ u: S.sess.usuario, f: S.fecha })); } catch (e) {}
}
function fechaGuardada() {
  try { const o = JSON.parse(localStorage.getItem('rn_fecha') || 'null'); if (o && S.sess && o.u === S.sess.usuario && /^\d{4}-\d{2}-\d{2}$/.test(o.f) && o.f < hoyCL()) return o.f; } catch (e) {}
  return '';
}
function abrirFecha(cambiar) {
  const ya = $('#fpop'); if (ya) { ya.remove(); return; }
  const hoy = hoyCL(), pill = $('#dpill'), pop = document.createElement('div'); pop.id = 'fpop'; pop.className = 'fpop';
  let mes = S.fecha.slice(0, 7);          // mes que muestra el calendario (AAAA-MM)
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const cerrar = () => { pop.remove(); document.removeEventListener('click', fuera, true); document.removeEventListener('keydown', tecla); };
  const fuera = e => { if (!pop.contains(e.target) && !pill.contains(e.target)) cerrar(); };
  const tecla = e => { if (e.key === 'Escape') cerrar(); };
  const elegir = f => { cerrar(); if (f !== S.fecha) cambiar(f); };
  const pinta = () => {
    const [A, M] = mes.split('-').map(Number), pri = new Date(A, M - 1, 1), ini = (pri.getDay() + 6) % 7, dias = new Date(A, M, 0).getDate();
    const sig = new Date(A, M, 1), hayMasAdelante = sig.toISOString().slice(0, 7) <= hoy.slice(0, 7) && `${sig.getFullYear()}-${String(sig.getMonth() + 1).padStart(2, '0')}` <= hoy.slice(0, 7);
    let celdas = ''; for (let i = 0; i < ini; i++) celdas += '<i></i>';
    for (let d = 1; d <= dias; d++) {
      const f = `${A}-${String(M).padStart(2, '0')}-${String(d).padStart(2, '0')}`, fut = f > hoy;
      celdas += `<button type="button" class="fd ${f === S.fecha ? 'on' : ''} ${f === hoy ? 'hoy' : ''}" data-f="${f}" ${fut ? 'disabled' : ''}>${d}</button>`;
    }
    pop.innerHTML = `<div class="fm"><button type="button" data-m="-1" aria-label="Mes anterior">‹</button><b>${MESES[M - 1]} ${A}</b><button type="button" data-m="1" aria-label="Mes siguiente" ${hayMasAdelante ? '' : 'disabled'}>›</button></div>
      <div class="fs"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div><div class="fg">${celdas}</div>`;
  };
  pop.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.f) return elegir(b.dataset.f);
    if (b.dataset.m) { const d = new Date(+mes.slice(0, 4), +mes.slice(5) - 1 + Number(b.dataset.m), 1); mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; pinta(); }
  };
  pinta(); (pill.closest('.dwrap') || pill.parentNode).appendChild(pop);
  setTimeout(() => { document.addEventListener('click', fuera, true); document.addEventListener('keydown', tecla); }, 0);
}

/* ---------- estructura ---------- */
async function iniciar() {
  const app = $('#app');
  if (S.sess.rol === 'REEMPLAZO') return pantallaReemplazo();       // v203: primero elige a quién reemplaza
  app.innerHTML = `<main>${skeleton(4)}</main>`;
  try { S.cat = await api('catalogo', S.sess.token); }
  catch (e) { const kc = claveApi('catalogo', [S.sess.token]); if (VENCIDA && CACHE.has(kc)) S.cat = copia(CACHE.get(kc).d); else throw e; }
  S.fecha = S.fecha || fechaGuardada() || hoyCL(); S.hoyVisto = hoyCL();
  const tabs = tabsRol();
  S.tab = S.tab && tabs.some(t => t[0] === S.tab) ? S.tab : tabs[0][0];
  const unica = tabs.length === 1;          // una sola pantalla, sin menú
  const abajo = !unica && (S.sess.rol === 'VENDEDOR' || S.sess.rol === 'BODEGA' || tabs.length <= 4);
  const grupos = !unica && !abajo ? GRUPOS.map(g => [g[0], g[1], g[2].filter(t => tabs.some(x => x[0] === t)), g[3]]).filter(g => g[2].length) : null;
  S.grupos = grupos; S.ultimoDeGrupo = S.ultimoDeGrupo || {};
  document.body.classList.toggle('solo-leer', S.sess.rol === 'GERENCIA' || S.sess.rol === 'STOCK');
  document.body.classList.toggle('has-bottom', abajo || !!grupos);
  document.body.classList.toggle('oficina', !!grupos);
  const txtDia = f => f === hoyCL() ? 'Hoy' : new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[,.]/g, '');
  // v100: el día se cambia tocando la píldora (abre una hoja con Hoy / Ayer / Anteayer / otra fecha); ya no hay flechas de día en día
  const dia = `<div class="dwrap"><button type="button" class="dpill" id="dpill" aria-label="Cambiar el día que estás viendo">${icon('cal')}<span id="dtxt">${txtDia(S.fecha)}</span><i class="dcar" aria-hidden="true"></i></button><input type="date" id="fecha" value="${S.fecha}" hidden></div>`;
  const diaC = dia;
  const cuenta = `<button class="icon-btn" id="refr" aria-label="Actualizar la información">${icon('refresh')}<span>Actualizar</span></button><button class="icon-btn" id="mclv" aria-label="Cambiar mi clave">${icon('key')}<span>Clave</span></button><button class="icon-btn" id="letra" aria-label="Tamaño de letra"><b style="font-size:17px;line-height:1">Aa</b><span id="letraT"></span></button><button class="icon-btn" id="out" aria-label="Salir">${icon('out')}<span>Salir</span></button>`;
  const ref = t => tabs.find(x => x[0] === t) || [];
  if (grupos) {
    app.innerHTML = `<div class="shell">
      <aside class="side"><div class="brand bside"><img src="logo-96.png" alt="" width="84" height="84"><div><b>Cecinas<br>Naranjo</b><small>${esc(S.sess.nombre)}</small></div></div>
        <nav id="side">${grupos.map(g => `<div class="nvg" data-g="${g[0]}"><button class="sgh" data-gh="${g[0]}" type="button"><em class="gic">${icon(ICO_GRUPO[g[0]] || g[3])}</em><span>${g[1]}</span><i aria-hidden="true">›</i></button><div class="sgi"><div class="sgw">${g[2].map(t => `<button data-t="${t}"><span>${ref(t)[1]}</span></button>`).join('')}</div></div></div>`).join('')}</nav>
        <div class="sbase"><button type="button" id="sbClv">${icon('key')}<span>Cambiar mi clave</span></button><button type="button" id="sbOut">${icon('out')}<span>Salir</span></button></div></aside>
      <div class="col">
        <div class="topbar"><div class="brand mini"><img src="logo-96.png" alt="" width="34" height="34"><b>Naranjo</b></div><div class="sp"></div>${dia}${cuenta}</div>
        <div id="redbar" class="redbar" role="status" hidden></div>
        <div class="otrodia" id="otrodia" hidden><span></span><button type="button" id="hoyBtn">Volver a hoy</button></div>
        <nav class="sub" id="sub"></nav>
        <main id="main"></main></div></div>
      <nav class="bottom" id="nav">${grupos.map(g => `<button data-g="${g[0]}">${icon(g[3])}${g[1]}</button>`).join('')}</nav>`;
  } else {
    app.innerHTML = `<header>
      <div class="hbar"><div class="brand"><img src="logo-96.png" alt="" width="42" height="42"><div><small>Naranjo</small><b>${esc((S.sess.nombre || '').split(' ')[0])}</b></div></div>
        ${diaC}<button class="icon-btn only" id="refr" aria-label="Actualizar la información">${icon('refresh')}</button><button class="icon-btn only" id="menub" aria-label="Menú" aria-haspopup="true" aria-expanded="false">${icon('dots')}</button></div>
      <div class="menu" id="menu" hidden><button id="letra"><b style="font-size:17px;width:22px;display:inline-block">Aa</b>Tamaño de letra: <span id="letraT"></span></button><button id="mclv">${icon('key')}Cambiar mi clave</button><button id="out">${icon('out')}Salir</button></div>
      <div id="redbar" class="redbar" role="status" hidden></div>
      <div class="progress" aria-hidden="true"><i id="prog"></i></div>
      <div class="otrodia" id="otrodia" hidden><span></span><button type="button" id="hoyBtn">Volver a hoy</button></div>
    </header>
    <main id="main"></main>
    ${abajo ? `<nav class="bottom" id="nav">${tabs.map(t => `<button data-t="${t[0]}">${icon(t[2])}${t[1]}</button>`).join('')}</nav>` : ''}`;
  }
  $('#refr').onclick = () => actualizarTodo();
  $('#letra').onclick = cambiarLetra; aplicarLetra();
  $('#out').onclick = () => salir(); $('#mclv').onclick = abrirMiClave; if ($('#sbOut')) { $('#sbOut').onclick = () => salir(); $('#sbClv').onclick = abrirMiClave; } $('#redbar').onclick = () => VENCIDA ? abrirReingreso() : (pendActivos().length ? reintentarYa() : abrirPendientes()); pintarRed();
  let tFecha = 0;
  const cambiarFecha = f => {       // la fecha y la pantalla cambian juntas: al instante se ve "cargando" y las respuestas del día anterior se descartan
    S.fecha = f; pintarDia();
    S.vistaId++; const mm = $('#main'); mm.onclick = null; mm.replaceChildren(); const sk = document.createElement('div'); sk.className = 'vm'; sk.innerHTML = skeleton(4); mm.appendChild(sk);
    const od = $('#otrodia'); if (od) { od.hidden = f === hoyCL(); if (f !== hoyCL()) $('span', od).innerHTML = `Estás viendo <b>${fechaLarga(f)}</b>`; }
    clearTimeout(tFecha); tFecha = setTimeout(() => ir(S.tab), 200);
  };
  const mb = $('#menub');
  if (mb) {
    mb.onclick = e => { e.stopPropagation(); const mn = $('#menu'); mn.hidden = !mn.hidden; mb.setAttribute('aria-expanded', String(!mn.hidden)); };
    if (!window._menuCierra) { window._menuCierra = true; document.addEventListener('click', () => { const mn = $('#menu'); if (mn) { mn.hidden = true; const b = $('#menub'); if (b) b.setAttribute('aria-expanded', 'false'); } }); }
  }
  $('#dpill').onclick = () => abrirFecha(cambiarFecha); pintarDia();
  $('#hoyBtn').onclick = () => cambiarFecha(hoyCL());
  if ($('#nav')) $('#nav').onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) return ir(b.dataset.t);
    const g = grupos.find(x => x[0] === b.dataset.g); ir(S.ultimoDeGrupo[g[0]] || g[2][0]); };
  if ($('#sub')) $('#sub').onclick = e => { const b = e.target.closest('button'); if (b) ir(b.dataset.t); };
  if ($('#side')) $('#side').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.gh) { const gr = b.closest('.nvg'), abre = !gr.classList.contains('abierto'); $$('#side .nvg').forEach(x => x.classList.remove('abierto')); if (abre) gr.classList.add('abierto'); return; } if (b.dataset.t) ir(b.dataset.t); };
  // si la persona escribe algo, no se le cambia la pantalla por una actualización de fondo
  $('#main').addEventListener('input', () => { S.tocado = true; });
  ir(S.tab);
  sincronizar();
  montarProbar();
  if (S.sess.rol === 'VENDEDOR' || S.sess.rol === 'BODEGA') setTimeout(() => precargar(tabs.map(t => t[0])), 2500);      // deja lista cada pantalla para poder trabajar sin conexión
  else setTimeout(() => cargarXLSX(true).catch(() => {}), 3000);       // oficina: el lector de Excel queda listo antes de importar (si no, la primera importación espera su descarga)
}
/** Botón "Actualizar": envía lo pendiente, olvida lo guardado en el teléfono y vuelve a pedir todo al servidor (por ejemplo, tras importar de Mi DTE). */
/** v351: el botón de la barra roja / «reintentar»: borra la pausa automática y envía lo pendiente al tiro. */
async function reintentarYa() {
  if (sincronizando) { abrirPendientes(); return; }
  FALLOS = 0; FRIO = 0; EN_LINEA = navigator.onLine !== false; pintarRed();
  toast('Reintentando…');
  try { await llamar('ping', []); } catch (e) { toast('Todavía no se puede conectar con el servidor' + (ULTIMO_FALLO ? ' (' + ULTIMO_FALLO + ')' : '') + '. Tus cambios siguen guardados en el equipo.', true); pintarRed(); return; }
  EN_LINEA = true; pintarRed();
  await sincronizar();
  if (pendDe().some(p => p.error)) abrirPendientes(true);
}
async function actualizarTodo() {
  const b = $('#refr');
  if (b) { if (b.classList.contains('girando')) return; b.classList.add('girando'); b.disabled = true; }
  FALLOS = 0; FRIO = 0;
  try {
    if (!EN_LINEA) {                          // no se rinde al tiro: hace el intento de conectarse (puede que el aviso de red esté atrasado)
      toast('Conectando…');
      let fallo = null; await Promise.all([llamar('ping', []).catch(x => { fallo = x; }), new Promise(r => setTimeout(r, 900))]); if (fallo) throw fallo;
    }
    if (pendActivos().length) await sincronizar();
    const cat = await api('catalogo', S.sess.token);      // v230: primero se confirma que hay servidor; recién ahí se borra la copia guardada (sin internet no se pierde lo que ya se veía)
    olvidarCache(true);
    S.cat = cat;
    ir(S.tab);
    toast('Información actualizada');
  } catch (e) { toast(e && e.red ? 'Todavía no hay conexión. Se intentará de nuevo solo cuando vuelva.' : 'No se pudo actualizar. Revisa tu conexión.', true); }
  finally { if (b) { b.classList.remove('girando'); b.disabled = false; } }
}
function ir(t, silencioso) {
  // Importación a medias (subió un informe y falta el otro): no se pierde sin avisar
  if (S.impPendiente && S.tab === 'importar') {
    if (silencioso) return;
    if (!confirm('Tienes archivos subidos que todavía no se importan (falta el otro informe o falta presionar Importar). Si sales, se pierden. ¿Salir igual?')) return;
    S.impPendiente = false;
  }
  S.tab = t;
  const tabs = tabsRol();
  if (S.grupos) {
    const g = S.grupos.find(x => x[2].indexOf(t) >= 0);
    S.ultimoDeGrupo[g[0]] = t;
    $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.g === g[0]));
    $$('#side button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    $$('#side .nvg').forEach(x => { const act = x.dataset.g === g[0]; x.classList.toggle('act', act); x.classList.toggle('abierto', act); });
    const sub = $('#sub');
    sub.hidden = g[2].length < 2;
    sub.innerHTML = g[2].map(x => `<button data-t="${x}" class="${x === t ? 'on' : ''}">${(tabs.find(y => y[0] === x) || [])[1]}</button>`).join('');
    const on = $('#sub .on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } else $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  const od = $('#otrodia'), hoy = hoyCL();
  if (od) { od.hidden = S.fecha === hoy; if (S.fecha !== hoy) $('span', od).innerHTML = `Estás viendo <b>${fechaLarga(S.fecha)}</b>`; }
  const main = $('#main');
  if (silencioso && main.firstElementChild && main.firstElementChild.classList.contains('sale')) return;      // está saliendo la pantalla anterior: la nueva ya viene
  main.onclick = null;
  const id = ++S.vistaId; S.tocado = false;
  if (!silencioso || !S.leidas) S.leidas = new Map();
  const y = window.scrollY;
  // dirección de la transición: al ir a una pestaña de la derecha el contenido entra desde la derecha, y al revés
  const ni = tabs.findIndex(x => x[0] === t), pi = S.idxAnt === undefined ? ni : S.idxAnt;
  const dir = silencioso || ni === pi || ni < 0 || pi < 0 ? '' : ni > pi ? 'r' : 'l';
  if (!silencioso && ni >= 0) S.idxAnt = ni;
  let m = main.firstElementChild;          // cada carga tiene su propio contenedor: si llega tarde, no pisa la pantalla nueva
  const nuevo = !silencioso || !m || !m.classList.contains('vm');
  const salir = nuevo && m && m.classList.contains('vm') && m._tab !== t && !m.querySelector('.sk');
  const v = { hoy: vHoy, folios: vFolios, despacho: vDespacho, resumen: vResumen, importar: vImportar, depositos: vDepositos, inventario: vInventario, saldos: vSaldos, deudores: vDeudores, histcred: vHistCred, buscar: vBuscar, cheques: vCheques, notascred: vNotasCredito, super: m => vCanal(m, 'SUPERMERCADOS'), distrib: m => vCanal(m, 'DISTRIBUIDORES'), cajachica: vCajaChica, pozo: vPozo, bancos: vBancos, usuarios: vUsuarios, datos: vDatos, devoluciones: vDevoluciones, helados: vHelados, clihel: vClientesHelados, efectivo: vEfectivo, historial: vHistorial, informes: vInformes }[t] || vMov;
  const arrancar = () => {
    if (id !== S.vistaId) return;           // la persona ya fue a otra parte durante la salida
    if (nuevo) { m = document.createElement('div'); m.className = 'vm'; main.replaceChildren(m); m.innerHTML = skeleton(4); if (!silencioso) window.scrollTo({ top: 0, behavior: 'instant' }); }
    m._vid = id; m._tab = t; if (dir) m.dataset.dir = dir; else delete m.dataset.dir;
    S.silencio = !!silencioso;
    corre();
  };
  const corre = () => {
  Promise.resolve(v(m, t)).catch(() => {
    if (!silencioso && m.querySelector('.sk')) m.innerHTML = `<div class="empty"><b>No se pudo cargar</b>Revisa tu conexión.${ULTIMO_FALLO ? `<br><span class="muted" style="font-size:13px">Detalle: ${esc(ULTIMO_FALLO)}</span>` : ''}<br><button class="btn ghost sm" style="margin-top:10px" onclick="ir(S.tab)">Reintentar</button></div>`;
  }).finally(() => {
    S.silencio = false;
    if (silencioso) window.scrollTo(0, y);
    else setTimeout(() => {
      // primero las otras pestañas de la misma sección; después la primera pestaña de cada una de las demás secciones
      const delGrupo = S.grupos ? (S.grupos.find(x => x[2].indexOf(t) >= 0) || [0, 0, []])[2] : tabs.map(x => x[0]);
      const otras = S.grupos ? S.grupos.filter(g => g[2].indexOf(t) < 0).map(g => g[2][0]) : [];
      precargar(delGrupo.filter(x => x !== t).concat(otras).filter(x => x !== 'saldos' && x !== 'historial' && x !== 'cheques').slice(0, 3));
    }, 250);
  });  };
  if (salir && !(window.matchMedia && matchMedia('(min-width:900px)').matches)) { m.classList.add('sale'); setTimeout(arrancar, 60); } else arrancar();
}
const progreso = p => { const i = $('#prog'); if (i) i.style.width = Math.round(p * 100) + '%'; };
const NO_RUTA = u => /^(SUPERMERCADOS?|SALA|DISTRIBUIDOR|CONSUMO|HELADOS)$/i.test(u) || String(u).indexOf('DIST:') === 0;
const opcVend = (sel, todos, soloRuta, conHel) => (todos ? '<option value="">Todos los vendedores</option>' : '') +
  S.cat.vendedores.filter(v => !soloRuta || !NO_RUTA(v.usuario)).concat(conHel && S.cat.heladosOn && (soloRuta || !S.cat.vendedores.some(v => v.usuario === 'HELADOS')) ? [{ usuario: 'HELADOS', nombre: 'Helados' }] : []).concat(!soloRuta && String(sel || '').indexOf('DIST:') === 0 && !S.cat.vendedores.some(v => v.usuario === sel) ? [{ usuario: sel, nombre: 'Distribuidor ' + String(sel).slice(5).toLowerCase() }] : [])
    .map(v => `<option value="${esc(v.usuario)}" ${v.usuario === sel ? 'selected' : ''}>${esc(v.nombre)}</option>`).join('');

/* ============ HOY (inicio del vendedor): qué hacer y cómo va el día ============ */
async function vHoy(m) {
  const tok = S.sess.token, F = S.fecha, pri = (S.sess.nombre || '').split(' ')[0];
  const [r, cob, gas, ads, devs] = await Promise.all([api('misDocumentos', tok, F, S.vend), api('listarMov', tok, 'COBRANZA', F), api('listarMov', tok, 'GASTOS', F), api('listarAdelantos', tok, F, S.sess.usuario).catch(() => []), api('listarDevoluciones', tok, F).catch(() => [])]);
  const adRev = ads.filter(x => x.estado === 'REVISAR').length, nAd = ads.length, aplAd = ads.filter(x => x.estado === 'APLICADO').length;
  const docs = r.docs, cerrada = r.estadoDia === 'CERRADA', hechos = docs.filter(d => d.estado === 'DETALLADO'), pend = docs.length - hechos.length;
  const por = fs => hechos.reduce((a, d) => a + d.pagos.filter(p => fs.indexOf(p.forma) >= 0).reduce((b, p) => b + p.monto, 0), 0);
  const tot = docs.reduce((a, d) => a + d.total, 0), ef = por(['EFECTIVO']), tr = por(['TRANSFERENCIA', 'DEP_EFECTIVO']), ch = por(['CHEQUE']), cr = por(['CREDITO']);
  const sumaM = xs => xs.reduce((a, x) => a + (Number(x.monto) || 0), 0), pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const p = docs.length ? hechos.length / docs.length : 0;
  const dep = vendDeposita();
  const gb = (n, cls) => n ? `<span class="bd ${cls || ''}">${n}</span>` : '';
  const tiles = [
    ['folios', 'receipt', 'Mis folios', !docs.length ? '' : pend ? `<span class="bd">${pend}</span>` : '<span class="bd ok">Listo</span>'],
    ['COBRANZA', 'cash', 'Cobranza', gb(cob.length, 'ok')],
    ['GASTOS', 'fuel', 'Gastos', gb(gas.length, 'ok')],
    ['deudores', 'users', 'Quién me debe', '']];
  if (nAd) tiles.push(['anotados', 'receipt', 'Anotados', adRev ? `<span class="bd">${adRev} por revisar</span>` : `<span class="bd ok">${nAd}</span>`]);
  if (dep) tiles.push(['depositos', 'bank', 'Depósito', '']);
  const devSin = devs.filter(x => !x.cliente).length;
  if (devs.length) tiles.push(['devs', 'box', 'Devoluciones', devSin ? `<span class="bd">${devSin} sin cliente</span>` : '<span class="bd ok">Listo</span>']);
  render(m, `<h2>Hola, ${esc(pri)}</h2>
    ${cerrada ? '<div class="alert">La rendición de este día está cerrada. Solo lectura.</div>' : ''}
    <button class="bigbtn" id="hanota" ${cerrada ? 'disabled' : ''}>${icon('plus')}<span class="grow"><b>Anotar folio</b><small>${nAd ? pl(nAd, 'anotado', 'anotados') + ' hoy' : 'Funciona sin internet'}</small></span><i class="go" aria-hidden="true">›</i></button>
    <div class="htiles${tiles.length % 2 ? ' odd' : ''}">${tiles.map(x => `<button class="htile" data-t="${x[0]}">${x[3]}${icon(x[1])}<b>${x[2]}</b><i class="go" aria-hidden="true">›</i></button>`).join('')}</div>
    ${hechos.length ? `<div class="hvend"><span>Vendido hoy</span><b>${clp(tot)}</b></div>
      <details class="mas"><summary>Ver desglose</summary><div class="kpis"><div><span>Efectivo</span><b>${clp(ef)}</b></div>
      <div><span>Transferencias</span><b>${clp(tr)}</b></div>${ch ? `<div><span>Cheques</span><b>${clp(ch)}</b></div>` : ''}<div><span>A crédito</span><b>${clp(cr)}</b></div></div></details>` : ''}`);
  m.onclick = e => {
    if (e.target.closest('#hanota')) return abrirAdelanto(S.sess.usuario, () => { olvidarCache(false); ir(S.tab, true); });
    const b = e.target.closest('.htile'); if (b && b.dataset.t === 'anotados') return abrirAnotados(S.sess.usuario, () => { olvidarCache(false); ir(S.tab, true); });
    if (b && b.dataset.t === 'devs') return abrirDevolucionesVendedor(() => { olvidarCache(false); ir(S.tab, true); });
    if (b) ir(b.dataset.t);
  };
}

/* ============ FOLIOS ============ */
/** Hoja para anotar folios por adelantado (tipo, N°, monto y cómo pagó: una forma o varias). Funciona sin conexión: queda en el teléfono y se envía sola. */
const _svg = d => '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const ICO_AD = {
  Boleta: _svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  Factura: _svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>'),
  EFECTIVO: _svg('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>'),
  TRANSFERENCIA: _svg('<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>'),
  CREDITO: _svg('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M9 15h2"/>'),
  CHEQUE: _svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 15h6M15 11l1.5 1.5L19 9.5"/>')
};
const FORMAS_AD = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CREDITO', 'Crédito'], ['CHEQUE', 'Cheque']];
/* v207: elegir el cliente de una boleta (Mi DTE las trae genéricas). Hoja con buscador sobre la lista de clientes del DTE; también acepta un nombre que no esté. alElegir({nombre, rut}) */
const esBoletaGen = d => /bol/i.test(String(d.tipo || '')) && (/^66666666/.test(String(d.rut || '').replace(/[^0-9kK]/g, '')) || /^\s*CLIENTE\s+BOLETA\s*$/i.test(String(d.cliente || '')));
async function elegirClienteBoleta(alElegir, alCancelar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Cliente de la boleta"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">¿A quién corresponde la boleta?</div>
    <p class="muted" style="margin:2px 0 8px">Escribe el nombre o el RUT del cliente.</p>
    <input class="in" id="cbq" autocomplete="off" placeholder="Buscar cliente…"><div id="cbr" style="margin-top:8px;max-height:46vh;overflow:auto"></div>
    <div class="row" style="margin-top:10px"><button class="btn ghost" id="cbX" type="button">Cancelar</button></div></div></div>`;
  document.body.appendChild(ov);
  let elegido = false;
  const cerrar = () => cerrarHoja(ov), cancelar = () => { cerrar(); if (!elegido && alCancelar) alCancelar(); };
  $('#cbX', ov).onclick = cancelar; ov.onclick = e => { if (e.target === ov) cancelar(); };
  let clientes = [];
  const q = $('#cbq', ov), res = $('#cbr', ov);
  const buscar = () => { const t = normBus(q.value); let xs = clientes;
    if (t) xs = xs.filter(c => normBus(c.nombre).includes(t) || normBus(c.rut).includes(t)); xs = xs.slice(0, 30);
    res.innerHTML = xs.map((c, i) => `<button type="button" class="cli" data-i="${i}" style="width:100%;text-align:left"><b>${esc(c.nombre)}</b>${c.rut ? `<small>${esc(c.rut)}</small>` : ''}</button>`).join('')
      + (q.value.trim().length >= 3 ? `<button type="button" class="cli" data-libre="1" style="width:100%;text-align:left"><b>Usar «${esc(q.value.trim().toUpperCase())}»</b><small>cliente que no está en la lista</small></button>` : '')
      || '<div class="muted">Escribe para buscar.</div>';
    res._xs = xs; };
  q.oninput = buscar; buscar(); q.focus();
  res.onclick = e => { const b = e.target.closest('.cli'); if (!b) return;
    const c = b.dataset.libre ? { nombre: q.value.trim().toUpperCase(), rut: '' } : res._xs[Number(b.dataset.i)];
    elegido = true; cerrar(); alElegir(c); };
  try { clientes = (await pedir('listarClientes', [S.sess.token], claveApi('listarClientes', [S.sess.token])) || []).slice(); } catch (e) { try { clientes = (await api('listarClientes', S.sess.token) || []).slice(); } catch (x) { clientes = []; } }
  buscar();
}
/** v490: una boleta a crédito necesita razón social. Si el documento es boleta genérica, pide el cliente (de la lista o escrito) y lo guarda. Devuelve true si ya quedó con cliente. */
function exigirClienteBoleta(d) {
  if (!esBoletaGen(d)) return Promise.resolve(true);
  return new Promise(res => {
    elegirClienteBoleta(async c => {
      try {
        await api('asignarClienteDoc', S.sess.token, d.folio_key, c.nombre, c.rut);
        d.cliente = c.nombre; d.rut = c.rut || ''; olvidarCache(false); purgarListas();
        const t = $('.ctit'); if (t) t.textContent = d.cliente; const bb = $('#cbB'); if (bb) bb.remove();
        res(true);
      } catch (x) { toast((x && x.message) || 'No se pudo indicar el cliente. Revisa tu conexión.', true); res(false); }
    }, () => { toast('La boleta a crédito necesita razón social.', true); res(false); });
  });
}
/** Botón «Indicar cliente» del detalle de un folio que es boleta genérica. Devuelve el HTML; engancharClienteBoleta lo activa. */
function htmlClienteBoleta(d) {
  if (!esBoletaGen(d)) return '';
  return `<div class="cbol" style="margin:6px 0 2px"><button type="button" class="btn ghost sm" id="cbB">Indicar a quién corresponde la boleta</button></div>`;
}
function engancharClienteBoleta(ov, d, cerrada) {
  const b = $('#cbB', ov); if (!b) return;
  if (cerrada) { b.hidden = true; return; }
  b.onclick = () => elegirClienteBoleta(async c => {
    try {
      await api('asignarClienteDoc', S.sess.token, d.folio_key, c.nombre, c.rut);
      d.cliente = c.nombre; d.rut = c.rut || ''; olvidarCache(false); purgarListas();
      const t = $('.ctit', ov); if (t) t.textContent = d.cliente; b.remove(); toast('Cliente de la boleta: ' + c.nombre);
    } catch (x) { toast(x.message || 'No se pudo indicar el cliente', true); }
  });
}
/** v429: la encargada elige a qué rendición va el folio (vendedor, Helados o venta en bodega). Solo oficina que puede escribir. */
function htmlMoverFolio(d) {
  if (!['RENDICION', 'SUPERVISOR', 'ADMIN'].includes(S.sess.rol) || !d.folio_key) return '';
  const vs = S.cat.vendedores.filter(v => !/^(SUPERMERCADOS?|DISTRIBUIDOR|CONSUMO)$/i.test(v.usuario) && String(v.usuario).indexOf('DIST:') !== 0);
  const cur = d.destinoManual || '';
  const ops = [`<option value="">Automático (según el cliente y el terminal)</option>`]
    .concat(vs.map(v => `<option value="${esc(v.usuario)}"${cur === v.usuario ? ' selected' : ''}>${v.usuario === 'SALA' ? 'Venta en bodega' : esc(v.nombre)}</option>`))
    .concat(S.cat.heladosOn ? [`<option value="HELADOS"${cur === 'HELADOS' ? ' selected' : ''}>Helados</option>`] : []);
  return `<label class="f" style="margin:6px 0 2px;font-size:13px">Rendir este folio en
    <select class="in" id="mvF">${ops.join('')}</select></label>
    <div style="margin:8px 0 2px;font-size:13px"><span class="muted">Cambiar la fecha de este folio</span>
      <div class="row" style="gap:8px;margin-top:4px"><input class="in" type="date" id="mvD" max="${hoyCL()}" value="${esc(d.fecha || '')}" style="flex:1"><button type="button" class="btn ghost sm" id="mvDb">Cambiar fecha</button></div></div>`;
}
function engancharMoverFolio(ov, d, cerrada) {
  const s = $('#mvF', ov); if (!s) return;
  const bd = $('#mvDb', ov), fd = $('#mvD', ov);
  if (bd) { if (cerrada) { bd.disabled = true; fd.disabled = true; } else bd.onclick = async () => {
    const nf = fd.value;
    if (!nf || nf === d.fecha) { toast('Elige una fecha distinta a la actual', true); return; }
    const ok = await confirmarHoja('¿Cambiar la fecha del folio ' + d.folio + ' al ' + fechaLarga(nf) + '?', 'Ahora está en ' + esc(fechaLarga(d.fecha)) + '. Se mueven el documento, sus kilos y sus pagos. Los dos días deben estar abiertos.', 'Sí, cambiar');
    if (!ok) return;
    bd.disabled = true;
    try {
      await api('moverFolioDia', S.sess.token, d.folio_key, nf);
      olvidarCache(false); purgarListas(); cerrarHoja(ov);
      toast('Folio ' + d.folio + ' ahora tiene fecha ' + fechaLarga(nf)); ir(S.tab, true);
    } catch (x) { toast(x.message || 'No se pudo cambiar la fecha del folio', true); bd.disabled = false; }
  }; }
  if (cerrada) { s.disabled = true; return; }
  s.onchange = async () => {
    const nuevo = s.value, antes = d.destinoManual || '';
    s.disabled = true;
    try {
      const r = await api('asignarFolioDestino', S.sess.token, d.folio_key, nuevo);
      d.destinoManual = nuevo; olvidarCache(false); purgarListas();
      toast(nuevo ? 'Folio ' + d.folio + ' → ' + r.nombre : 'Folio ' + d.folio + ' vuelve a la regla automática');
    } catch (x) { s.value = antes; toast(x.message || 'No se pudo cambiar', true); }
    s.disabled = false;
  };
}
function abrirAdelanto(vend, alCerrar, edit) {
  let tipo = '', ncOn = false, ncPrev = null, cli = null, lineas = [{ forma: '', banco: '', monto: '', ch: {} }];     // v196: ni el tipo ni la forma de pago vienen elegidos: se elige cada vez
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Anotar folio"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:18px">${edit ? 'Corregir folio anotado' : 'Anotar un folio'}</div>
    <p class="muted" style="margin:0 0 8px;font-size:13px">${edit ? 'Cambia lo que esté mal y guarda: se vuelve a cruzar con Mi DTE.' : 'Se detalla solo cuando llegue de Mi DTE.'}</p>
    <div class="adp" id="adp1"><div class="adh"><i>1</i>¿Qué documento emitiste?</div>
      <div class="adt" id="adT"><button type="button" data-t="Boleta">${ICO_AD.Boleta}<span>Boleta</span></button><button type="button" data-t="Factura">${ICO_AD.Factura}<span>Factura</span></button></div></div>
    <div class="adp" id="adp2"><div class="adh"><i>2</i>Número y monto</div>
      <div class="grid g2"><label class="f" style="margin:0">N° de folio<input class="in n" id="adF" maxlength="5" inputmode="numeric" autocomplete="off" placeholder="Ej: 57443"></label>
        <label class="f" style="margin:0">Monto total $<input class="in n" id="adM" inputmode="numeric" autocomplete="off" placeholder="Total del documento"></label></div>
      <div id="adCl" hidden style="margin-top:8px"><button type="button" class="adnc" id="adClB">Indicar a quién corresponde la boleta</button><div id="adClN" class="muted" style="margin-top:4px"></div></div>
      <button type="button" class="adnc" id="adNcB">+ Lleva nota de crédito</button>
      <div id="adNcW" hidden style="margin-top:6px"><label class="f" style="margin:0">Monto de la nota de crédito $<input class="in n" id="adN" inputmode="numeric" autocomplete="off"></label><div class="muted" id="adNi" style="margin-top:4px"></div><div id="adNcD" style="margin-top:8px"></div></div></div>
    <div class="adp" id="adp3"><div id="adPW"><div class="adh"><i>3</i>¿Cómo pagó el cliente?</div>
      <div id="adPg"></div>
      <button type="button" class="adnc" id="adMas">+ Pagó con más de una forma (pago mixto)</button></div>
      <div class="muted" id="adSinPago" hidden>La nota de crédito cubre todo el folio: no hay pago que anotar.</div></div>
    <div id="adL" style="margin-top:12px"></div></div>
    <div class="foot"><button class="btn ghost" id="adX" type="button">${edit ? 'Cancelar' : 'Listo'}</button><span class="grow"></span><button class="btn cu" id="adS" type="button">${edit ? 'Guardar cambios' : 'Guardar y anotar otro'}</button></div></div>`;
  document.body.appendChild(ov);
  let cambios = false;
  const cerrar = () => { cerrarHoja(ov); if (cambios && alCerrar) alCerrar(); };
  $('#adX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const total = () => Number($('#adM', ov).value.replace(/\D/g, '')) || 0;
  const ncM = () => ncOn ? Number($('#adN', ov).value.replace(/\D/g, '')) || 0 : 0;
  const aPagar = () => total() - ncM();         // lo que se paga de verdad: el total menos la nota de crédito
  const resto = () => { const e = $('#adRest', ov); if (!e) return; const r = aPagar() - lineas.reduce((a, l) => a + (Number(String(l.monto).replace(/\D/g, '')) || 0), 0);
    e.textContent = !total() ? 'Escribe primero el monto total.' : r === 0 ? 'Cuadra ✓' : r > 0 ? 'Faltan ' + clp(r) : 'Sobran ' + clp(-r); e.className = 'muted ' + (r === 0 && total() ? 'okt' : ''); };
  function pintarNC() {
    const t = total(), nc = ncM(); $('#adNcW', ov).hidden = !ncOn;
    { const nd = $('#adNcD', ov); if (ncOn && !nd.innerHTML) nd.innerHTML = camposNC(ncPrev, 'a'); else if (!ncOn) nd.innerHTML = ''; } $('#adNcB', ov).textContent = ncOn ? '− Quitar la nota de crédito' : '+ Lleva nota de crédito';
    $('#adNi', ov).innerHTML = !ncOn ? '' : !nc ? 'Escribe cuánto se acredita (puede ser el total).' : nc > t ? '<span class="bad">La nota de crédito no puede ser mayor al total.</span>' : nc === t ? 'Nota de crédito por el total: no hay pago.' : 'Se paga ' + clp(t - nc) + ' (total − nota de crédito).';
    const sp = ncOn && nc > 0 && nc === t; $('#adPW', ov).hidden = sp; $('#adSinPago', ov).hidden = !sp; resto(); pasos();
  }
  $('#adNcB', ov).onclick = () => { ncOn = !ncOn; if (!ncOn) $('#adN', ov).value = ''; pintarNC(); if (ncOn) setTimeout(() => $('#adN', ov).focus(), 30); };
  $('#adN', ov).addEventListener('input', pintarNC);
  function pasos() {
    const ok = (id, v) => $('#' + id, ov).classList.toggle('ok', !!v);
    ok('adp1', tipo); ok('adp2', $('#adF', ov).value.trim() && total() && (!ncOn || ncM()));
    ok('adp3', (ncOn && ncM() && ncM() === total()) || lineas.every(l => l.forma && (l.forma !== 'TRANSFERENCIA' || l.banco)));
  }
  $('#adF', ov).addEventListener('input', pasos);
  function pintarPagos() {
    const n = lineas.length;
    $('#adPg', ov).innerHTML = lineas.map((l, i) => `<div class="adln" data-i="${i}">
      ${n > 1 ? `<div class="row" style="margin:6px 0 2px"><b>Pago ${i + 1}</b><span class="grow"></span><button type="button" class="btn ghost sm" data-q>Quitar</button></div>` : ''}
      <div class="adt" data-fs>${FORMAS_AD.map(([f, nm]) => `<button type="button" data-f="${f}" class="${l.forma === f ? 'on' : ''}">${ICO_AD[f] || ''}<span>${nm}</span></button>`).join('')}</div>
      ${l.forma === 'TRANSFERENCIA' ? `<div class="adh sub">¿A qué banco?</div><div class="adt b3" data-bs>${['BICE', 'ESTADO', 'SANTANDER', 'ITAU'].map(b => `<button type="button" data-b="${b}" class="${l.banco === b ? 'on' : ''}">${b.charAt(0) + b.slice(1).toLowerCase()}</button>`).join('')}</div>` : ''}
      ${l.forma === 'CHEQUE' ? camposCheque(l.ch, 'ad' + i) : ''}
      ${n > 1 ? `<label class="f" style="margin:8px 0 0">Monto de este pago $<input class="in n" data-m inputmode="numeric" value="${esc(l.monto)}"></label>` : ''}</div>`).join('') + (n > 1 ? '<div id="adRest"></div>' : '');
    $$('.cheque', ov).forEach(avisoTipoCheque); resto(); pasos();
    $('#adMas', ov).hidden = n >= 4;
  }
  $('#adPg', ov).onclick = e => { const bx = e.target.closest('.adln'); if (!bx) return; const l = lineas[Number(bx.dataset.i)];
    const f = e.target.closest('[data-f]'), b = e.target.closest('[data-b]');
    if (e.target.closest('[data-q]')) { lineas.splice(Number(bx.dataset.i), 1); pintarPagos(); }
    else if (f) { l.forma = f.dataset.f; if (l.forma !== 'TRANSFERENCIA') l.banco = ''; pintarPagos(); }
    else if (b) { l.banco = b.dataset.b; pintarPagos(); } };
  $('#adPg', ov).addEventListener('input', e => { const bx = e.target.closest('.adln'); if (!bx) return; const l = lineas[Number(bx.dataset.i)];
    if (e.target.matches('[data-m]')) { l.monto = e.target.value.replace(/\D/g, ''); resto(); }
    else if (e.target.dataset.c) l.ch[e.target.dataset.c] = e.target.value; });
  $('#adPg', ov).addEventListener('change', e => { const bx = e.target.closest('.adln'); if (bx && e.target.dataset.c) lineas[Number(bx.dataset.i)].ch[e.target.dataset.c] = e.target.value; });
  $('#adM', ov).addEventListener('input', pintarNC);
  $('#adMas', ov).onclick = () => { if (lineas.length === 1) { const t = aPagar(); if (t && !lineas[0].monto) lineas[0].monto = String(t); } lineas.push({ forma: '', banco: '', monto: '', ch: {} }); pintarPagos(); };
  const pintarCli = () => { $('#adCl', ov).hidden = tipo !== 'Boleta'; $('#adClB', ov).textContent = cli ? '− Quitar el cliente' : 'Indicar a quién corresponde la boleta';
    $('#adClN', ov).innerHTML = cli ? 'Cliente: <b>' + esc(cli.nombre) + '</b>' + (cli.rut ? ' · ' + esc(cli.rut) : '') : ''; };
  $('#adClB', ov).onclick = () => { if (cli) { cli = null; pintarCli(); } else elegirClienteBoleta(c => { cli = c; pintarCli(); }); };
  $('#adT', ov).onclick = e => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.t; if (tipo !== 'Boleta') cli = null; pintarCli(); $$('#adT button', ov).forEach(y => y.classList.toggle('on', y.dataset.t === tipo)); pasos(); } };
  async function lista() {
    if (edit) return;
    let ls = []; try { ls = await api('listarAdelantos', S.sess.token, S.fecha, vend); } catch (e) {}
    const n = { A: 0, E: 0, R: 0 }; ls.forEach(x => { if (!x.sinEnviar) n[x.estado === 'APLICADO' ? 'A' : x.estado === 'REVISAR' ? 'R' : 'E']++; });
    $('#adL', ov).innerHTML = ls.length ? `<div class="adres"><div class="grow"><b>Anotados hoy: ${ls.length}</b><div class="muted">${n.A} detallados${n.E ? ' · ' + n.E + ' esperando Mi DTE' : ''}${n.R ? ' · <span class="bad">' + n.R + ' para revisar</span>' : ''}</div></div>
      <button class="btn ghost sm" id="adVer" type="button">Ver anotados ›</button></div>` : '';
    const v = $('#adVer', ov); if (v) v.onclick = () => abrirAnotados(vend, () => { cambios = true; lista(); });
  }
  $('#adS', ov).onclick = async () => {
    const f = $('#adF', ov).value.trim(), m = total(), nc = ncM(), ap = m - nc;
    if (!tipo) return toast('Elige si es Boleta o Factura.', true);
    if (!f) return toast('Escribe el N° de folio.', true);
    if (!m) return toast('Escribe el monto.', true);
    if (ncOn && !nc) return toast('Escribe el monto de la nota de crédito o quítala.', true);
    if (nc > m) return toast('La nota de crédito no puede ser mayor al total.', true);
    let ncd = null; if (nc) { const r = leerNC($('#adNcD .ncdet', ov)); if (r.error) return toast(r.error, true); ncd = r.nc; }
    if (tipo === 'Boleta' && !cli && ap > 0 && lineas.some(l => l.forma === 'CREDITO')) { toast('La boleta a crédito necesita razón social. Elige el cliente o escribe su nombre.', true); return elegirClienteBoleta(c => { cli = c; pintarCli(); toast('Cliente elegido. Toca Guardar de nuevo.'); }); }
    const pagos = [];
    for (let i = 0; ap > 0 && i < lineas.length; i++) { const l = lineas[i];
      if (!l.forma) return toast(lineas.length > 1 ? 'Elige la forma del pago ' + (i + 1) + '.' : 'Elige cómo pagó.', true);
      if (l.forma === 'TRANSFERENCIA' && !l.banco) return toast('Elige el banco de la transferencia.', true);
      const monto = lineas.length === 1 ? ap : Number(String(l.monto).replace(/\D/g, '')) || 0;
      if (!monto) return toast('Falta el monto del pago ' + (i + 1) + '.', true);
      let p = { forma: l.forma, banco: l.banco, monto };
      if (l.forma === 'CHEQUE') { const r = leerCheque($('[data-cheque=ad' + i + ']', ov)); if (r.error) return toast(r.error, true); p = Object.assign(p, r.datos); }
      pagos.push(p); }
    if (nc) pagos.push({ forma: 'NOTA_CREDITO', banco: '', monto: nc, nc: ncd });
    if (pagos.reduce((a, p) => a + p.monto, 0) !== m) return toast('Los pagos no suman el monto del folio (' + clp(m) + ').', true);
    const b = $('#adS', ov); b.disabled = true;
    if (edit) {
      try { const r = await api('editarAdelanto', S.sess.token, edit.id, tipo, f, String(m), pagos, tipo === 'Boleta' && cli ? cli.nombre : '', tipo === 'Boleta' && cli ? cli.rut : '');
        cambios = true; toast(r.estado === 'APLICADO' ? 'Folio ' + f + ' corregido y detallado' : r.estado === 'REVISAR' ? r.nota : 'Folio corregido. Se detalla solo cuando llegue de Mi DTE.', r.estado === 'REVISAR'); cerrar();
      } catch (x) { toast(x.message || 'No se pudo corregir', true); } finally { b.disabled = false; }
      return;
    }
    try {
      const r = await api('adelantarFolio', S.sess.token, S.fecha, tipo, f, String(m), pagos, vend, tipo === 'Boleta' && cli ? cli.nombre : '', tipo === 'Boleta' && cli ? cli.rut : ''); cambios = true;
      toast(r._pendiente ? 'Guardado en el teléfono. Se envía solo cuando vuelva internet.' : r.estado === 'APLICADO' ? 'Folio ' + f + ' detallado' : r.estado === 'REVISAR' ? r.nota : 'Anotado. Se detalla solo cuando llegue de Mi DTE.', r.estado === 'REVISAR');
      $('#adF', ov).value = ''; $('#adM', ov).value = ''; $('#adN', ov).value = ''; ncOn = false; ncPrev = null; $('#adNcD', ov).innerHTML = ''; tipo = ''; cli = null; pintarCli(); $$('#adT button', ov).forEach(y => y.classList.remove('on'));
      lineas = [{ forma: '', banco: '', monto: '', ch: {} }]; pintarNC(); pintarPagos(); await lista(); $('#adF', ov).focus();
    } finally { b.disabled = false; }
  };
  if (edit) {
    tipo = edit.tipo; $('#adF', ov).value = edit.folio; $('#adM', ov).value = String(edit.monto);
    $$('#adT button', ov).forEach(y => y.classList.toggle('on', y.dataset.t === tipo));
    const pg = edit.pagos || [], nc0 = pg.filter(p => p.forma === 'NOTA_CREDITO').reduce((a, p) => a + (Number(p.monto) || 0), 0), pp = pg.filter(p => p.forma !== 'NOTA_CREDITO');
    if (nc0) { ncOn = true; $('#adN', ov).value = String(nc0); ncPrev = (pg.find(p => p.forma === 'NOTA_CREDITO') || {}).nc || null; }
    if (pp.length) lineas = pp.map(p => ({ forma: p.forma, banco: p.forma === 'TRANSFERENCIA' ? (p.banco || '') : '', monto: pp.length > 1 ? String(p.monto) : '',
      ch: p.forma === 'CHEQUE' ? { banco: p.banco || '', cheque_numero: p.cheque_numero || '', cheque_fecha: p.cheque_fecha || '', cheque_titular: p.cheque_titular || '' } : {} }));
    if (tipo === 'Boleta' && edit.cliente) cli = { nombre: edit.cliente, rut: edit.rut || '' };
  }
  pintarCli(); pintarNC(); pintarPagos(); lista(); setTimeout(() => $('#adF', ov).focus(), 250);
}
/* ============ ANOTADOS (v222): la lista de folios adelantados, aparte de la hoja de anotar ============ */
function abrirAnotados(vend, alCerrar) {
  const ov = document.createElement('div'); ov.className = 'ov'; let cambios = false, filtro = '', datos = [];
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Folios anotados"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:18px">Folios anotados</div><div id="anC" class="muted" style="margin:2px 0 8px"></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px"><select class="in" id="anF" style="width:auto"><option value="">Todos</option><option value="R">Para revisar</option><option value="E">Esperando Mi DTE</option><option value="A">Detallados</option></select>
      <button class="btn ghost sm" id="anRe" type="button" hidden>Volver a cruzar con Mi DTE</button></div>
    <div id="anL"></div><div id="anA"></div></div>
    <div class="foot"><button class="btn ghost" id="anX" type="button">Cerrar</button><span class="grow"></span><button class="btn cu" id="anN" type="button">+ Anotar folio</button></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => { cerrarHoja(ov); if (cambios && alCerrar) alCerrar(); };
  $('#anX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const FTXT = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', CREDITO: 'Crédito', CHEQUE: 'Cheque', MIXTO: 'Pago mixto', NOTA_CREDITO: 'Nota de crédito' };
  const ESTADO = { ESPERANDO: ['Esperando Mi DTE', 'a'], APLICADO: ['Detallado ✓', 'ok'], REVISAR: ['Revisar', 'bad'] };
  const hh = t => { const m = String(t || '').match(/(\d{2}:\d{2})/); return m ? m[1] : ''; };
  const orden = x => x.sinEnviar ? 0 : x.estado === 'REVISAR' ? 1 : x.estado === 'ESPERANDO' ? 2 : 3;
  const cl = x => x.sinEnviar ? '' : x.estado === 'APLICADO' ? 'A' : x.estado === 'REVISAR' ? 'R' : 'E';
  function pintar() {
    const n = { A: 0, E: 0, R: 0 }; datos.forEach(x => { if (cl(x)) n[cl(x)]++; });
    $('#anC', ov).innerHTML = datos.length ? `${datos.length} anotados · <span class="ok">${n.A} detallados</span>${n.E ? ' · ' + n.E + ' esperando Mi DTE' : ''}${n.R ? ' · <span class="bad">' + n.R + ' para revisar</span>' : ''}` : 'Aún no hay folios anotados este día.';
    $('#anRe', ov).hidden = !(n.E || n.R);
    const ls = datos.filter(x => !filtro || cl(x) === filtro).sort((a, b) => orden(a) - orden(b));
    $('#anL', ov).innerHTML = ls.length ? ls.map(x => { const [t, c] = x.sinEnviar ? ['Guardado en el teléfono · se envía al volver internet', 'b'] : (ESTADO[x.estado] || [x.estado, '']);
      const pasos = x.sinEnviar ? '' : `<details class="muted" style="font-size:.85em"><summary style="cursor:pointer">Ver pasos</summary>① Anotado${hh(x.anotado) ? ' ' + hh(x.anotado) : ''} · ${x.llego ? '② Llegó en Mi DTE' + (x.docCliente ? ' (' + esc(x.docCliente) + ', ' + clp(x.docTotal) + ')' : '') : '② Aún no llega de Mi DTE'} · ${x.estado === 'APLICADO' ? '③ Detallado ✓' + (hh(x.resuelto) ? ' ' + hh(x.resuelto) : '') : x.estado === 'REVISAR' ? '③ No se pudo detallar' : '③ Pendiente'}</details>`;
      const ncb = x.estado === 'REVISAR' && x.llego && x.docTotal > x.monto && x.docEstado !== 'DETALLADO' && /^Anotaste/.test(x.nota || '');
      return `<div class="dfila" style="align-items:center;flex-wrap:wrap" data-id="${esc(x.id)}">
      <span class="grow"><b>${esc(x.tipo)} ${esc(x.folio)}</b> · ${clp(x.monto)}${x.nc ? ' · <span class="bad">con nota de crédito ' + clp(x.nc) + '</span>' : ''} · ${esc(x.forma === 'NOTA_CREDITO' ? 'sin pago' : FTXT[x.forma] || x.forma)}${x.forma === 'TRANSFERENCIA' && x.banco ? ' ' + esc(x.banco) : ''}
      <div class="dvst ${c}">${t}</div>${pasos}${x.nota ? `<div class="${x.estado === 'REVISAR' ? 'bad' : 'muted'}" style="font-size:13px">${esc(x.nota)}</div>` : ''}${ncb ? `<button class="btn sm" data-nc type="button" style="margin-top:6px">Registrar ${clp(x.docTotal - x.monto)} como nota de crédito</button>` : ''}</span>
      ${x.sinEnviar || /ya estaba detallado/i.test(x.nota || '') ? '' : '<button class="btn ghost sm" data-ed type="button">Editar</button><button class="btn ghost sm" data-del type="button">Quitar</button>'}</div>`; }).join('') : '<div class="muted">Nada en esta vista.</div>';
  }
  async function cargar() { try { datos = await api('listarAdelantos', S.sess.token, S.fecha, vend); } catch (e) { datos = []; } pintar(); }
  $('#anF', ov).onchange = e => { filtro = e.target.value; pintar(); };
  $('#anN', ov).onclick = () => abrirAdelanto(vend, () => { cambios = true; cargar(); });
  $('#anRe', ov).onclick = async e => { const b = e.currentTarget; b.disabled = true; try { const r = await api('reintentarAdelantos', S.sess.token); cambios = true; toast(r.aplicados ? r.aplicados + ' folio' + (r.aplicados > 1 ? 's' : '') + ' detallado' + (r.aplicados > 1 ? 's' : '') : 'Nada nuevo para cruzar.'); await cargar(); } catch (x) { toast(x.message || 'No se pudo', true); } finally { b.disabled = false; } };
  $('#anL', ov).onclick = async e => {
    const f = e.target.closest('.dfila'); if (!f) return; const id = f.dataset.id;
    if (e.target.closest('[data-ed]')) { const it = datos.find(x => String(x.id) === String(id)); if (it) abrirAdelanto(vend, () => { cambios = true; cargar(); }, it); return; }
    const nc = e.target.closest('[data-nc]'); if (nc) { nc.disabled = true; try { const r = await api('aplicarAdelantoConNC', S.sess.token, id); cambios = true; toast('Listo: ' + clp(r.diferencia) + ' quedó como nota de crédito por emitir.'); await cargar(); } catch (x) { toast(x.message || 'No se pudo', true); nc.disabled = false; } return; }
    const b = e.target.closest('[data-del]'); if (!b) return;
    const it = datos.find(x => String(x.id) === String(id)) || {};
    const ya = it.estado === 'APLICADO';
    if (!await confirmarHoja('¿Quitar este folio anotado?', `<b>${esc(it.tipo || '')} ${esc(it.folio || '')}</b>${it.monto ? ' · <b>' + clp(it.monto) + '</b>' : ''}<br>${ya ? 'Ya se detalló con lo que anotaste: al quitarlo, el folio vuelve a «por detallar» y se borran sus pagos.' : 'Se saca de tu lista de folios anotados.'}<br>Si te equivocas, la oficina lo puede recuperar.`, 'Sí, quitar')) return;
    b.disabled = true;
    try { await api('borrarAdelanto', S.sess.token, id); cambios = true; await cargar(); } catch (x) { toast(x.message || 'No se pudo', true); b.disabled = false; } };
  // v225: cobranza, gastos y depósitos que registró ese día
  (async () => {
    let r; try { r = await api('getInspeccion', S.sess.token, S.fecha, vend); } catch (e) { return; }
    const v = r && r.vendedores && r.vendedores[0]; if (!v) return;
    const sec = (tit, ls, linea) => ls && ls.length ? `<div class="anxs"><div class="anxh"><span class="grow">${tit} · ${ls.length}</span><span>${clp(ls.reduce((a, x) => a + (x.monto || 0), 0))}</span></div>`
      + ls.map(x => `<div class="dfila" style="align-items:center"><span class="grow">${linea(x)}</span><b>${clp(x.monto)}</b></div>`).join('') + '</div>' : '';
    const h = sec('Cobranza', v.cobranza, x => `<b>${esc(x.cliente)}</b>${x.rut ? `<span class="rutl">RUT ${esc(x.rut)}</span>` : ''}<div class="muted" style="font-size:.85em">${esc((x.folio ? 'Folio ' + x.folio + ' · ' : '') + textoPago(x))}</div>`)
      + sec('Gastos', v.gastos, x => `<b>${esc(x.concepto)}</b>${x.respaldo ? `<div class="muted" style="font-size:.85em">Boleta ${esc(x.respaldo)}</div>` : ''}`)
      + sec('Depósitos de efectivo', v.depositos, x => `<b>${esc(x.banco)}</b>${x.referencia ? `<div class="muted" style="font-size:.85em">Op. ${esc(x.referencia)}</div>` : ''}`);
    if (h) $('#anA', ov).innerHTML = '<div class="anxsep">Además registró hoy</div>' + h;
  })();
  cargar();
}

/* ============ ANULAR FOLIO / NOTA DE CRÉDITO (v72) ============ */
const MOTIVOS_AN = ['Error en un producto', 'Cobré de más', 'El cliente devolvió producto', 'Documento mal emitido', 'Otro'];
function abrirAnulacion(vend, docs, alCerrar) {
  let tipo = 'Factura', modo = 'COMPLETO', lineas = [{ codigo: '', cantidad: '', monto: '' }], vuelve = false;
  try { tipo = localStorage.getItem('rn_adl_tipo') || tipo; } catch (e) {}
  const prods = (S.cat.productos || []).filter(p => p.codigo !== '' && p.codigo != null).slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Anular folio"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Anular folio o nota de crédito</div>
    <p class="muted" style="margin:2px 0 10px">Supervisión lo aprueba. Una vez aprobado, ese monto ya no lo rindes y los kilos se descuentan de lo facturado. Funciona también sin internet.</p>
    <div class="seg" id="anT"><button type="button" data-t="Boleta">Boleta</button><button type="button" data-t="Factura">Factura</button></div>
    <label class="f" style="margin:10px 0 0">N° del folio que se anula<input class="in n" id="anF" inputmode="numeric" autocomplete="off"></label>
    <div id="anI" class="muted" style="margin:4px 0 0;min-height:20px"></div>
    <div class="muted" style="margin-top:10px;font-weight:700">¿Qué se anula?</div>
    <div class="seg" id="anM"><button type="button" data-m="COMPLETO">Folio completo</button><button type="button" data-m="PARCIAL">Por partes</button></div>
    <div id="anC"></div>
    <label class="f" style="margin:12px 0 0">Motivo<select class="in" id="anMo"><option value="">Elige…</option>${MOTIVOS_AN.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
    <label class="f" style="margin:10px 0 0">N° del folio nuevo que lo reemplaza (si lo hay)<input class="in n" id="anR" inputmode="numeric" autocomplete="off"></label>
    <div class="muted" style="margin-top:10px;font-weight:700">¿El producto volvió a la bodega?</div>
    <div class="seg" id="anV"><button type="button" data-v="0">No (va en otra factura)</button><button type="button" data-v="1">Sí, volvió</button></div>
    <div id="anL" style="margin-top:14px"></div></div>
    <div class="foot"><button class="btn ghost" id="anX" type="button">Listo</button><span class="grow"></span><button class="btn cu" id="anS" type="button">Enviar para aprobar</button></div></div>`;
  document.body.appendChild(ov);
  let cambios = false;
  const cerrar = () => { cerrarHoja(ov); if (cambios && alCerrar) alCerrar(); };
  $('#anX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const keyDoc = () => { const f = $('#anF', ov).value.replace(/\D/g, '').replace(/^0+/, ''); return (docs || []).find(d => String(d.folio).replace(/^0+/, '') === f && (tipo === 'Boleta') === /bol/i.test(d.tipo)); };
  function info() {
    const d = keyDoc(), e = $('#anI', ov);
    e.innerHTML = d ? `${esc(d.cliente)} · <b>${clp(d.total)}</b>` : ($('#anF', ov).value ? 'Aún no llega de Mi DTE: escribe el monto total.' : '');
    pintarC();
  }
  function pintarC() {
    const d = keyDoc(), c = $('#anC', ov);
    if (modo === 'COMPLETO') { c.innerHTML = d ? `<p class="muted" style="margin:8px 0 0">Se anula todo el folio por <b>${clp(d.total)}</b>.</p>`
      : `<label class="f" style="margin:8px 0 0">Monto total del folio $<input class="in n" id="anTot" inputmode="numeric" autocomplete="off"></label>`; return; }
    c.innerHTML = lineas.map((l, i) => { const p = prods.find(x => String(x.codigo) === String(l.codigo)); return `<div class="adln" data-i="${i}">
      <div class="row" style="margin:8px 0 2px"><b>Producto ${i + 1}</b><span class="grow"></span>${lineas.length > 1 ? '<button type="button" class="btn ghost sm" data-q>Quitar</button>' : ''}</div>
      <select class="in" data-k="codigo" aria-label="Producto"><option value="">Elige el producto…</option>${prods.map(x => `<option value="${esc(x.codigo)}" ${String(x.codigo) === String(l.codigo) ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
      <div class="grid g2" style="margin-top:6px"><label class="f" style="margin:0">${p && p.unidad === 'UN' ? 'Unidades' : 'Kilos'}<input class="in n" data-k="cantidad" inputmode="decimal" value="${esc(l.cantidad)}"></label>
        <label class="f" style="margin:0">Monto $<input class="in n" data-k="monto" inputmode="numeric" value="${esc(l.monto)}"></label></div></div>`; }).join('')
      + `<button type="button" class="ghostlink" id="anMas" style="display:block;margin-top:6px;background:none;border:0;padding:4px 0;color:var(--cu-2);font-weight:600;cursor:pointer">+ Agregar otro producto</button>
      <div class="muted" id="anSum" style="margin-top:4px"></div>`;
    sum();
  }
  function sum() { const e = $('#anSum', ov); if (!e) return; const t = lineas.reduce((a, l) => a + (Number(String(l.monto).replace(/\D/g, '')) || 0), 0), d = keyDoc();
    e.textContent = 'Total a anular: ' + clp(t) + (d && t > d.total ? ' · supera el total del folio' : ''); }
  $('#anC', ov).addEventListener('input', e => { const b = e.target.closest('.adln'); if (!b) return; const l = lineas[Number(b.dataset.i)], k = e.target.dataset.k; if (!k) return;
    l[k] = k === 'monto' ? e.target.value.replace(/\D/g, '') : e.target.value; sum(); });
  $('#anC', ov).addEventListener('change', e => { if (e.target.dataset.k === 'codigo') { const b = e.target.closest('.adln'); lineas[Number(b.dataset.i)].codigo = e.target.value; pintarC(); } });
  $('#anC', ov).onclick = e => { const b = e.target.closest('.adln'); if (e.target.closest('[data-q]') && b) { lineas.splice(Number(b.dataset.i), 1); pintarC(); }
    if (e.target.closest('#anMas')) { lineas.push({ codigo: '', cantidad: '', monto: '' }); pintarC(); } };
  $('#anF', ov).addEventListener('input', info);
  $('#anT', ov).onclick = e => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.t; $$('#anT button', ov).forEach(y => y.classList.toggle('on', y.dataset.t === tipo)); info(); } };
  $('#anM', ov).onclick = e => { const b = e.target.closest('button'); if (b) { modo = b.dataset.m; $$('#anM button', ov).forEach(y => y.classList.toggle('on', y.dataset.m === modo)); pintarC(); } };
  $('#anV', ov).onclick = e => { const b = e.target.closest('button'); if (b) { vuelve = b.dataset.v === '1'; $$('#anV button', ov).forEach(y => y.classList.toggle('on', (y.dataset.v === '1') === vuelve)); } };
  const ESTADO = { PENDIENTE: ['Por aprobar', 'a'], APROBADA: ['Aprobada ✓', 'ok'], RECHAZADA: ['Rechazada', 'bad'] };
  async function lista() {
    let ls = []; try { ls = await api('listarAnulaciones', S.sess.token, S.fecha, vend); } catch (e) {}
    $('#anL', ov).innerHTML = ls.length ? `<div class="muted" style="font-weight:700;margin-bottom:4px">Del día</div>` + ls.map(x => { const [t, c] = x.sinEnviar ? ['Guardado en el teléfono · se envía al volver internet', 'b'] : (ESTADO[x.estado] || [x.estado, '']);
      return `<div class="dfila" style="align-items:center;flex-wrap:wrap" data-id="${esc(x.id)}"><span class="grow"><b>${esc(x.tipo)} ${esc(x.folio)}</b> · ${clp(x.monto)} · ${x.modo === 'COMPLETO' ? 'completo' : 'por partes'}
        ${(x.lineas || []).length ? `<div class="muted">${x.lineas.map(l => esc(l.producto || (prods.find(p => String(p.codigo) === String(l.codigo)) || {}).nombre || l.codigo) + ' ' + nk(l.cantidad)).join(' · ')}</div>` : ''}
        <div class="dvst ${c}">${t}</div>${x.nota ? `<div class="muted">${esc(x.nota)}</div>` : ''}</span>${x.estado === 'PENDIENTE' ? '<button class="btn ghost sm" data-del type="button">Quitar</button>' : ''}</div>`; }).join('') : '';
  }
  $('#anL', ov).onclick = async e => { const b = e.target.closest('[data-del]'); if (!b) return;
    if (!await confirmarHoja('¿Quitar esta solicitud de anulación?', 'Se cancela el aviso a la oficina. Si te equivocas, la oficina lo puede recuperar.', 'Sí, quitar')) return;
    b.disabled = true;
    try { await api('borrarAnulacion', S.sess.token, b.closest('.dfila').dataset.id); cambios = true; olvidarCache(false); await lista(); } finally { b.disabled = false; } };
  $('#anS', ov).onclick = async () => {
    const f = $('#anF', ov).value.trim(), d = keyDoc(); if (!f) return toast('Escribe el N° del folio.', true);
    const motivo = $('#anMo', ov).value; if (!motivo) return toast('Elige el motivo.', true);
    let ls = [], monto = '';
    if (modo === 'COMPLETO') { monto = d ? String(d.total) : ($('#anTot', ov) ? $('#anTot', ov).value.replace(/\D/g, '') : ''); if (!soloDigitos(monto)) return toast('Escribe el monto total del folio.', true); }
    else { for (let i = 0; i < lineas.length; i++) { const l = lineas[i], p = prods.find(x => String(x.codigo) === String(l.codigo));
        if (!p) return toast('Elige el producto ' + (i + 1) + '.', true);
        const c = Number(String(l.cantidad).replace(',', '.')) || 0; if (!(c > 0)) return toast('Falta ' + (p.unidad === 'UN' ? 'las unidades' : 'los kilos') + ' de ' + p.nombre + '.', true);
        if (!soloDigitos(l.monto)) return toast('Falta el monto de ' + p.nombre + '.', true);
        ls.push({ codigo: String(p.codigo), producto: p.nombre, unidad: p.unidad === 'UN' ? 'UN' : 'KG', cantidad: c, monto: soloDigitos(l.monto) }); }
      monto = String(ls.reduce((a, l) => a + l.monto, 0)); if (d && Number(monto) > d.total) return toast('Lo que anulas supera el total del folio (' + clp(d.total) + ').', true); }
    const b = $('#anS', ov); b.disabled = true;
    try {
      const r = await api('solicitarAnulacion', S.sess.token, S.fecha, tipo, f, modo, ls, monto, motivo, $('#anR', ov).value.trim(), vuelve, vend); cambios = true;
      toast(r._pendiente ? 'Guardado en el teléfono. Se envía solo cuando vuelva internet.' : 'Enviado a supervisión para que lo apruebe.');
      $('#anF', ov).value = ''; $('#anR', ov).value = ''; $('#anMo', ov).value = ''; lineas = [{ codigo: '', cantidad: '', monto: '' }]; olvidarCache(false); info(); await lista(); $('#anF', ov).focus();
    } finally { b.disabled = false; }
  };
  $$('#anT button', ov).forEach(y => y.classList.toggle('on', y.dataset.t === tipo)); $$('#anM button', ov).forEach(y => y.classList.toggle('on', y.dataset.m === modo)); $$('#anV button', ov).forEach(y => y.classList.toggle('on', y.dataset.v === '0'));
  info(); lista(); setTimeout(() => $('#anF', ov).focus(), 250);
}

async function vFolios(m) {
  const esV = S.sess.rol === 'VENDEDOR';
  let docs = [], estadoDia = '', q = '';
  const r = await api('misDocumentos', S.sess.token, S.fecha, S.vend);
  docs = r.docs; estadoDia = r.estadoDia;
  render(m, `<h2>${esV ? 'Mis folios' : 'Detallar ventas'}</h2>${esV ? '' : '<p class="lead">' + fechaLarga(S.fecha) + ' · Puedes detallar los folios de cualquier vendedor; quedará registrado que lo hiciste tú.</p>'}
    ${esV ? '' : `<div class="row" style="margin-bottom:6px"><select class="in" style="width:auto" id="fv">${opcVend(S.vend, true, true, true)}</select></div>`}
    <div class="meter" id="meter"><div class="bar"><i></i></div><b></b></div>
    <div id="adl"></div>
    <div id="acc"></div>
    <div class="row filtros"><div class="seg" id="seg"><button data-f="pend">Por detallar</button><button data-f="det">Detallados</button><button data-f="todos">Todos</button></div>
      ${docs.length > 8 || !esV ? `<div class="search grow" style="min-width:180px">${icon('search')}<input class="in" id="q" placeholder="Cliente o folio" type="search"></div>` : ''}</div>
    <div id="fl"></div>
    <div id="anl"></div>`);
  if (!esV) $('#fv').onchange = e => { S.vend = e.target.value; ir('folios'); };
  // Folios adelantados: el vendedor anota folio + monto + forma de pago antes de que llegue Mi DTE; la app cruza sola al importar
  const vAdl = esV ? S.sess.usuario : S.vend;
  async function pintarAdl() {
    if (esV || !vAdl || !document.body.contains(m)) { $('#adl', m).innerHTML = ''; return; }
    let ls = []; try { ls = await api('listarAdelantos', S.sess.token, S.fecha, vAdl); } catch (e) {}
    if (!document.body.contains(m)) return;
    const esp = ls.filter(x => x.estado === 'ESPERANDO').length, rev = ls.filter(x => x.estado === 'REVISAR').length, apl = ls.filter(x => x.estado === 'APLICADO').length;
    $('#adl', m).innerHTML = `<div class="card adl"><span class="ic">${icon('receipt')}</span><div class="grow"><b>Anotar folios por adelantado</b><div class="muted">${esp || rev || apl ? [ls.length + ' anotados', apl ? apl + ' detallados' : '', esp ? esp + ' esperando Mi DTE' : '', rev ? '<span class="bad">' + rev + ' para revisar</span>' : ''].filter(Boolean).join(' · ') : 'Anota el folio, el monto y cómo te pagó; se detalla solo cuando llegue de Mi DTE.'}</div></div>
      ${ls.length ? '<button class="btn ghost sm" id="adlv" type="button">Ver anotados</button>' : ''}<button class="btn ${esp || rev ? 'ghost' : 'cu'} sm" id="adlb" type="button">Anotar folio</button></div>`;
    $('#adlb', m).onclick = () => abrirAdelanto(vAdl, () => { olvidarCache(false); ir('folios', true); });
    const av = $('#adlv', m); if (av) av.onclick = () => abrirAnotados(vAdl, () => { olvidarCache(false); ir('folios', true); });
  }
  pintarAdl();
  async function pintarAnl() {
    if (!vAdl || !document.body.contains(m)) { $('#anl', m).innerHTML = ''; return; }
    let ls = []; try { ls = await api('listarAnulaciones', S.sess.token, S.fecha, vAdl); } catch (e) {}
    if (!document.body.contains(m)) return;
    const pe = ls.filter(x => x.estado === 'PENDIENTE').length, ap = ls.filter(x => x.estado === 'APROBADA').length, re = ls.filter(x => x.estado === 'RECHAZADA').length;
    const partes = [pe ? pe + ' por aprobar' : '', ap ? ap + ' aprobada' + (ap > 1 ? 's' : '') : '', re ? '<span class="bad">' + re + ' rechazada' + (re > 1 ? 's' : '') + '</span>' : ''].filter(Boolean).join(' · ');
    $('#anl', m).innerHTML = `<div class="anlin"><button class="linkbtn" id="anlb" type="button">${pe || ap || re ? 'Anulaciones' : 'Anular un folio'}</button>${partes ? ' <span class="muted">· ' + partes + '</span>' : ''}</div>`;
    $('#anlb', m).onclick = () => abrirAnulacion(vAdl, docs, () => { olvidarCache(false); ir('folios', true); });
  }
  pintarAnl();
  $('#seg').onclick = e => { const b = e.target.closest('button'); if (b) { S.filtro = b.dataset.f; pintar(); } };
  if ($('#q')) $('#q').oninput = e => { q = norm(e.target.value); pintar(); };

  function pintar(recienGuardado) {
    $$('#seg button').forEach(b => b.classList.toggle('on', b.dataset.f === S.filtro));
    const hechos = docs.filter(d => d.estado === 'DETALLADO').length;
    const p = docs.length ? hechos / docs.length : 0;
    progreso(p);
    const mt = $('#meter'); mt.classList.toggle('done', docs.length > 0 && hechos === docs.length);
    const pendientes = docs.length - hechos;
    const sb = f => $('#seg [data-f="' + f + '"]'), nom = { pend: 'Por detallar', det: 'Detallados', todos: 'Todos' }, cn = { pend: pendientes, det: hechos, todos: docs.length };
    ['pend', 'det', 'todos'].forEach(f => { sb(f).innerHTML = nom[f] + (docs.length ? ` <span class="cn">${cn[f]}</span>` : ''); });
    $('#acc').innerHTML = pendientes && estadoDia !== 'CERRADA' ? `<div class="acciones col">
      <button class="btn cu" id="emp">${hechos ? 'Seguir detallando' : 'Empezar a detallar'} <span class="cnt">${pendientes}</span></button>
      ${pendientes > 1 ? (esV || S.vend ? '<button class="btn ghost sm" id="var">Marcar varios</button>'
        : '<button class="btn ghost sm" disabled title="Elige un vendedor arriba">Elige un vendedor para marcar varios</button>') : ''}</div>` : '';
    $('.bar i', mt).style.width = (p * 100) + '%';
    $('b', mt).textContent = docs.length ? `${hechos} de ${docs.length} detallados · ${clp(docs.reduce((a, d) => a + d.total, 0))}` : '';
    const el = $('#fl');
    if (!docs.length) { el.innerHTML = `<div class="empty"><b>Todavía no hay folios</b>Aparecen cuando se sube Mi DTE.</div>`; return; }
    let lista = docs.filter(d => S.filtro === 'todos' || (S.filtro === 'det') === (d.estado === 'DETALLADO'));
    if (q) lista = lista.filter(d => norm(d.cliente).includes(q) || String(d.folio).includes(q));
    lista.sort((a, b) => String(a.folio).localeCompare(String(b.folio), 'es', { numeric: true }));
    if (!lista.length) {
      el.innerHTML = S.filtro === 'pend' && !q ? `<div class="empty alert ok" style="border-style:solid"><b>Todo detallado ✓</b></div>`
        : `<div class="empty">Nada coincide con el filtro.</div>`;
      return;
    }
    el.innerHTML = lista.map(d => `<button class="folio ${d.estado === 'DETALLADO' ? 'd' : ''} ${d.folio_key === recienGuardado ? 'just' : ''}" data-k="${esc(d.folio_key)}">
      <div class="grow"><div class="c">${esc(d.cliente)}</div>
        <div class="muted">${esc(d.tipo.replace(' Electrónica', ''))} ${esc(d.folio)} · ${esc(d.condicion_dte)}${esV ? '' : ' · ' + esc(d.vendedor || 'sin vendedor')}</div>
        <div class="chips">${chipsEstado(d)}</div></div>
      <div class="t">${clp(d.total)}</div></button>`).join('');
    el.onclick = e => { const b = e.target.closest('.folio'); if (!b) return;
      abrirDetalle(docs.find(x => x.folio_key === b.dataset.k), estadoDia, actualizar, recorrido); };
  }
  const actualizar = nuevo => { const i = docs.findIndex(x => x.folio_key === nuevo.folio_key); docs[i] = nuevo; S.tocado = true; pintar(nuevo.folio_key); };
  // recorrido: después de guardar un folio se abre el siguiente pendiente (en orden de folio)
  const ordenados = () => docs.slice().sort((a, b) => String(a.folio).localeCompare(String(b.folio), 'es', { numeric: true }));
  const recorrido = {
    cuantos: () => docs.filter(d => d.estado !== 'DETALLADO').length,
    proximo: key => { const l = ordenados(), i = l.findIndex(d => d.folio_key === key);
      return l.slice(i + 1).concat(l.slice(0, i)).find(d => d.estado !== 'DETALLADO') || null; }
  };
  m.onclick = e => {
    if (e.target.closest('#emp')) { const p = ordenados().find(d => d.estado !== 'DETALLADO'); if (p) abrirDetalle(p, estadoDia, actualizar, recorrido); }
    if (e.target.closest('#var')) marcarVarios(docs, nuevos => {
      const vis = {}; nuevos.forEach(n => vis[n.folio_key] = n);
      docs = docs.map(d => vis[d.folio_key] || d); S.tocado = true; pintar(); });
  };
  pintar();
  if (S.autoempezar) { S.autoempezar = false; const e = $('#emp'); if (e) e.click(); }      // viene del botón de "Hoy"
}
function chipsEstado(d) {
  if (d.esNC) return '<span class="chip ok">Nota de crédito · no se detalla</span>';
  let h = d.estado === 'DETALLADO' ? `<span class="chip ok">Detallado${d.detalladoPor ? ' por ' + esc(d.detalladoPor.split(' ')[0]) : ''}</span>` : '<span class="chip cu">Por detallar</span>';
  h += d.pagos.map(p => `<span class="chip">${FL[p.forma]}${p.banco ? ' ' + esc(p.banco) : ''}</span>`).join('');
  d.descuentos.forEach(x => h += x.nc ? `<span class="chip ok">${d.anulado ? 'Anulado' : 'Nota de crédito'} ${clp(x.monto)}</span>`
    : `<span class="chip ${x.estado === 'APROBADO' ? 'ok' : x.estado === 'RECHAZADO' ? 'bad' : 'warn'}">Desc. ${clp(x.monto)} ${x.estado.toLowerCase()}</span>`);
  (d.anulaciones || []).filter(x => x.estado === 'PENDIENTE').forEach(x => h += `<span class="chip warn">${x.modo === 'COMPLETO' ? 'Anulación' : 'Nota de crédito'} ${clp(x.monto)} por aprobar</span>`);
  return h;
}

function cerrarHoja(ov) { ov.classList.add('closing'); setTimeout(() => ov.remove(), 190); }

function abrirDetalleCompleto(d, estadoDia, alGuardar) {
  const cerrada = estadoDia === 'CERRADA';
  let lineas = d.pagos.length ? d.pagos.map(p => Object.assign({}, p))
    : [{ forma: /cr[ée]dito/i.test(d.condicion_dte) ? 'CREDITO' : 'EFECTIVO', banco: '', monto: d.total }];
  const conBanco = f => f === 'TRANSFERENCIA' || f === 'DEP_EFECTIVO' || f === 'CHEQUE';
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Folio ${esc(d.folio)}"><div class="grip"></div><div class="body">
    <div class="muted">${esc(d.tipo)} ${esc(d.folio)} · Mi DTE: ${esc(d.condicion_dte)}</div>
    <div class="ctit" style="font-weight:700;font-size:18px;line-height:1.25;margin:2px 0 4px">${esc(d.cliente)}</div>${htmlClienteBoleta(d)}${htmlMoverFolio(d)}
    <div class="big">${clp(d.total)}</div>
    ${cerrada ? '<div class="alert">La rendición de este día está cerrada. Solo lectura.</div>' : `<div class="quick" id="qk">
      <button class="btn ghost sm" data-q="EFECTIVO">Todo efectivo</button><button class="btn ghost sm" data-q="TRANSFERENCIA">Todo transferencia</button>
      <button class="btn ghost sm" data-q="CREDITO">Todo a crédito</button><button class="btn ghost sm" data-q="CHEQUE">Todo cheque</button></div>`}
    <label class="f">Cómo se pagó</label><div id="ls"></div>
    ${cerrada ? '' : '<button class="btn ghost sm" id="add">Agregar otra forma de pago</button>'}
    <div id="ncB"></div>
    <div id="sal"></div></div>
    <div class="foot"><button class="btn ghost grow" id="cx">${cerrada ? 'Cerrar' : 'Cancelar'}</button>${cerrada ? '' : '<button class="btn cu grow" id="ok">Guardar</button>'}</div></div>`;
  document.body.appendChild(ov); engancharClienteBoleta(ov, d, cerrada); engancharMoverFolio(ov, d, cerrada);
  const ls = $('#ls', ov);
  const descMonto = () => d.descuentos.filter(x => x.estado === 'APROBADO').reduce((a, x) => a + x.monto, 0);   // rebajas ya aprobadas (notas de crédito por anulación)
  function dibujar() {
    ls.innerHTML = lineas.map((l, i) => `<div class="linea" data-i="${i}">
      <select class="in" data-k="forma" aria-label="Forma de pago" ${cerrada ? 'disabled' : ''}>${S.cat.formas.map(f => `<option value="${f}" ${f === l.forma ? 'selected' : ''}>${FL[f]}</option>`).join('')}</select>
      <select class="in banco" data-k="banco" aria-label="Banco" ${conBanco(l.forma) && l.forma !== 'CHEQUE' && !cerrada ? '' : 'disabled'}><option value="">${l.forma === 'CHEQUE' ? 'Ver abajo' : conBanco(l.forma) ? 'Banco' : '—'}</option>${l.forma === 'CHEQUE' ? '' : S.cat.bancos.map(b => `<option ${b === l.banco ? 'selected' : ''}>${b}</option>`).join('')}</select>
      <input class="in n mto" data-k="monto" inputmode="numeric" aria-label="Monto" value="${l.monto}" ${cerrada ? 'disabled' : ''}>
      <button class="x" data-del="${i}" aria-label="Quitar" ${cerrada || lineas.length < 2 ? 'disabled' : ''}>×</button></div>
      ${l.forma === 'CHEQUE' ? `<div class="lch" data-i="${i}">${camposCheque(l, 'l' + i)}</div>` : ''}`).join('');
    $$('.lch .cheque', ls).forEach(avisoTipoCheque);
    if (cerrada) $$('.lch input, .lch select', ls).forEach(x => x.disabled = true);
    pintarNCd(); saldo();
  }
  let ncDet = (lineas.find(l => l.forma === 'NOTA_CREDITO') || {}).nc || null;      // v400: detalle de la nota de crédito
  function pintarNCd() {
    const nb = $('#ncB', ov), hay = lineas.some(l => l.forma === 'NOTA_CREDITO');
    if (!hay) { if (nb.innerHTML) { const b = $('.ncdet', nb); if (b) { const r = leerNC(b); ncDet = r.nc; } nb.innerHTML = ''; } return; }
    if (!nb.innerHTML) { nb.innerHTML = camposNC(ncDet, 'd'); if (cerrada) $$('input, button', nb).forEach(x => x.disabled = true); }
  }
  function saldo() {
    const dif = d.total - lineas.reduce((a, l) => a + soloDigitos(l.monto), 0) - descMonto();
    $('#sal', ov).innerHTML = `<div class="saldo ${dif === 0 ? 'ok' : 'no'}"><span>${dif === 0 ? 'Cuadra con el documento' : dif > 0 ? 'Falta asignar' : 'Te pasaste por'}</span><span>${clp(Math.abs(dif))}</span></div>${dif > 0 && !cerrada && S.cat.formas.indexOf('NOTA_CREDITO') >= 0 ? '<button class="btn ghost sm" type="button" id="ncq" style="margin-top:6px">Dejar la diferencia como nota de crédito</button>' : ''}`;
    const nq = $('#ncq', ov); if (nq) nq.onclick = () => { lineas.push({ forma: 'NOTA_CREDITO', banco: '', monto: dif }); dibujar(); };
    const ok = $('#ok', ov); if (ok) ok.disabled = dif !== 0;
    return dif;
  }
  ls.oninput = ls.onchange = e => {
    const c = e.target.closest('.lch'); if (c) { Object.assign(lineas[c.dataset.i], leerCheque(c).datos); return; }
    const r = e.target.closest('.linea'); if (!r) return; const l = lineas[r.dataset.i];
    l[e.target.dataset.k] = e.target.value;
    if (e.target.dataset.k === 'forma') { if (!conBanco(l.forma) || l.forma === 'CHEQUE') l.banco = ''; dibujar(); } else saldo(); };
  ls.onclick = e => { const i = e.target.dataset.del; if (i !== undefined) { lineas.splice(i, 1); dibujar(); } };
  const qk = $('#qk', ov); if (qk) qk.onclick = e => { const f = e.target.dataset.q; if (!f) return;
    lineas = [{ forma: f, banco: '', monto: d.total - descMonto() }]; dibujar(); };
  const add = $('#add', ov); if (add) add.onclick = () => { const dif = saldo();
    lineas.push({ forma: 'TRANSFERENCIA', banco: '', monto: dif > 0 ? dif : 0 }); dibujar(); };
  $('#cx', ov).onclick = () => cerrarHoja(ov);
  ov.onclick = e => { if (e.target === ov) cerrarHoja(ov); };
  const esc_ = e => { if (e.key === 'Escape') { cerrarHoja(ov); document.removeEventListener('keydown', esc_); } };
  document.addEventListener('keydown', esc_);
  const ok = $('#ok', ov);
  if (ok) ok.onclick = async () => {
    if (saldo() !== 0) return;
    if (lineas.some(l => (l.forma === 'TRANSFERENCIA' || l.forma === 'DEP_EFECTIVO') && !l.banco)) return toast('Indica a qué banco llegó la transferencia o depósito.', true);
    for (const c of $$('.lch', ls)) { const r = leerCheque(c); if (r.error) return toast(r.error, true); Object.assign(lineas[c.dataset.i], r.datos); }
    if (lineas.some(l => l.forma === 'CREDITO') && esBoletaGen(d)) { if (!(await exigirClienteBoleta(d))) return; }
    let ncx = null; if (lineas.some(l => l.forma === 'NOTA_CREDITO')) { const r = leerNC($('.ncdet', ov)); if (r.error) return toast(r.error, true); ncx = r.nc; }
    ok.disabled = true;
    try {
      const ls = lineas.map(l => Object.assign({ forma: l.forma, banco: l.banco, monto: soloDigitos(l.monto), referencia: l.referencia || '' },
          l.forma === 'CHEQUE' ? { cheque_numero: l.cheque_numero, cheque_fecha: l.cheque_fecha, cheque_titular: l.cheque_titular } : {}, l.forma === 'NOTA_CREDITO' && ncx ? { nc: ncx } : {}));
      const nuevo = await api('guardarDetalle', S.sess.token, S.fecha, d.folio_key, ls, null);
      toast(nuevo._pendiente ? 'Folio ' + d.folio + ' guardado en el teléfono (sin conexión)' : 'Folio ' + d.folio + ' guardado'); cerrarHoja(ov); alGuardar(nuevo._pendiente ? docLocal(d, ls) : nuevo);
    } catch (e) { ok.disabled = false; }
  };
  dibujar();
}

/* ---------- detalle de la nota de crédito (v400): qué producto, cuánto y por qué ---------- */
const HELADOS_NC = [
  'Nombre',
  'COOKIES & CREAM 20 x125g',
  'CHOCOLATE BROWNIE 20 x125g',
  'CHOCOLATE CON ALMENDRAS 20 x125g',
  'MANJAR BROWNIE 20 x130g',
  'YOGURT GRIEGO 20 x125g',
  'FRUTILLA A LA CREMA 20 x110g',
  'CHOCOLATE COOKIES CREAM 20 x125g',
  'FRAMBUESA CON LECHE CONDENSADA 20 x135g',
  'MARACUYA CON LECHE CONDENSADA 20 x135g',
  'PLATANO CON MANJAR 20 x125g',
  'COCO CREMA DE AVELLANAS CACAO 20 x115g',
  'FRAMBUESA 20 x130g',
  'FRUTILLA 20 x135g',
  'MARACUYA 20 x130g',
  'PINA 20 x135g',
  'GALLETA NY Oreo Manjar 140x12g',
  'GALLETA NY Red Velvet 140x12g',
  'GALLETA NY Chocolate Nutella 140x12g',
  'GALLETA NY Pie de limon 140x12g',
  'GALLETA NY Chocolate Mantequilla de Mani Crunchy 140x12g',
  'GALLETA NY Chocolate Almendras Manjar 140x12g',
  'GALLETA NY Frambuesa con Leche Condensada 140x12g',
  'GALLETA NY Cheesecake de maracuya 140x12g',
  'GALLETA NY Coco Nutella 140x12g',
  'GALLETA NY Chocolate Chip 110x12g',
  'GALLETA NY Cumpleanera Chips 110x12g',
  'GALLETA NY Limon Glaseado 110x12g'
];
const MOTIVOS_NC = ['Mal facturado', 'Producto en mal estado', 'Otros'];
function filaNC(it) {
  it = it || {};
  return `<div class="ncfi"><input class="in" data-ncp list="ncpl" placeholder="Producto" value="${esc(it.producto || '')}" autocomplete="off"><input class="in" data-ncc placeholder="Peso o cantidad (ej. 2 kg)" value="${esc(it.cantidad || '')}" autocomplete="off"><button class="x" type="button" data-ncq aria-label="Quitar producto">×</button></div>`;
}
function camposNC(v, id) {
  v = v || {}; const its = v.items && v.items.length ? v.items : [{}];
  const prods = (S.cat.productos || []).filter(p => p.nombre).map(p => p.nombre).concat(HELADOS_NC).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => String(a).localeCompare(String(b), 'es'));
  return `<div class="ncdet" data-ncd="${id || 'nc'}"><div class="ncdt">¿Qué producto lleva la nota de crédito?</div>
    <div class="ncit">${its.map(filaNC).join('')}</div>
    <button class="btn ghost sm" type="button" data-ncadd>+ Otro producto</button>
    <div class="ncdt" style="margin-top:10px">¿Por qué se hizo?</div>
    <div class="ncmo">${MOTIVOS_NC.map(m => `<button type="button" data-ncm="${m}" class="${m === v.motivo ? 'on' : ''}">${m}</button>`).join('')}</div>
    <input class="in" data-ncdd placeholder="Cuéntanos qué pasó" value="${esc(v.detalle || '')}" ${v.motivo === 'Otros' ? '' : 'hidden'} autocomplete="off">
    <datalist id="ncpl">${prods.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>`;
}
/** Lee el detalle de la nota de crédito; devuelve {nc} o {error}. */
function leerNC(box) {
  const items = $$('.ncfi', box).map(f => ({ producto: ($('[data-ncp]', f).value || '').trim(), cantidad: ($('[data-ncc]', f).value || '').trim() })).filter(x => x.producto || x.cantidad);
  const on = $('[data-ncm].on', box), motivo = on ? on.dataset.ncm : '', detalle = ($('[data-ncdd]', box).value || '').trim();
  const error = !items.length ? 'En la nota de crédito, indica de qué producto es.' : items.some(x => !x.producto) ? 'Falta el nombre del producto de la nota de crédito.' : items.some(x => !x.cantidad) ? 'Indica el peso o la cantidad de cada producto de la nota de crédito.'
    : !motivo ? 'Elige por qué se hizo la nota de crédito.' : (motivo === 'Otros' && !detalle) ? 'Cuéntanos por qué se hizo la nota de crédito.' : '';
  return { nc: { items, motivo, detalle }, error };
}
document.addEventListener('click', e => {
  const box = e.target.closest && e.target.closest('.ncdet'); if (!box) return;
  const add = e.target.closest('[data-ncadd]'), q = e.target.closest('[data-ncq]'), m = e.target.closest('[data-ncm]');
  if (add) { $('.ncit', box).insertAdjacentHTML('beforeend', filaNC()); }
  else if (q) { const f = q.closest('.ncfi'); if ($$('.ncfi', box).length > 1) f.remove(); else $$('input', f).forEach(i => i.value = ''); }
  else if (m) { $$('[data-ncm]', box).forEach(b => b.classList.toggle('on', b === m)); const d = $('[data-ncdd]', box); d.hidden = m.dataset.ncm !== 'Otros'; if (!d.hidden) d.focus(); }
});

/* ---------- datos del cheque (se piden en todos lados donde se elige cheque) ---------- */
const NOMBRES_BANCO = { 'BANCO DE CHILE': 'Banco de Chile', BANCOESTADO: 'BancoEstado', SANTANDER: 'Santander', BCI: 'BCI', ITAU: 'Itaú', SCOTIABANK: 'Scotiabank',
  BICE: 'BICE', SECURITY: 'Security', FALABELLA: 'Falabella', RIPLEY: 'Ripley', CONSORCIO: 'Consorcio', INTERNACIONAL: 'Internacional', COOPEUCH: 'Coopeuch', OTRO: 'Otro' };
const nombreBanco = b => NOMBRES_BANCO[b] || b;
function camposCheque(v, id) {
  v = v || {}; id = id || 'ch';
  return `<div class="cheque" data-cheque="${id}">
    <div><label class="f">Banco del cheque</label><select class="in" data-c="banco"><option value="">Elige…</option>${(S.cat.bancosCheque || S.cat.bancos).map(b =>
      `<option value="${esc(b)}" ${b === v.banco ? 'selected' : ''}>${esc(nombreBanco(b))}</option>`).join('')}</select></div>
    <div><label class="f">N° de cheque</label><input class="in n" data-c="cheque_numero" inputmode="numeric" value="${esc(v.cheque_numero || '')}" placeholder="Ej: 4512398"></div>
    <div><label class="f">Fecha del cheque <span class="muted">(desde cuándo se puede cobrar)</span></label><input class="in" type="date" data-c="cheque_fecha" value="${esc(v.cheque_fecha || S.fecha)}"></div>
    <div><label class="f">Titular o RUT <span class="muted">(opcional)</span></label><input class="in" data-c="cheque_titular" value="${esc(v.cheque_titular || '')}"></div>
    <div class="muted chtipo"></div></div>`;
}
/** Lee los datos del cheque de un contenedor; devuelve {datos} o {error}. */
function leerCheque(box) {
  const g = k => ($('[data-c="' + k + '"]', box) || {}).value || '';
  const datos = { banco: g('banco'), cheque_numero: g('cheque_numero').replace(/\D/g, ''), cheque_fecha: g('cheque_fecha'), cheque_titular: g('cheque_titular').trim() };
  const error = !datos.banco ? 'Elige el banco del cheque.' : !datos.cheque_numero ? 'Escribe el número del cheque.' : !datos.cheque_fecha ? 'Indica la fecha del cheque.' : '';
  return { datos, error };
}
/** Muestra "Al día" o "A fecha" bajo el formulario, según la fecha de cobro. */
function avisoTipoCheque(box) {
  const f = ($('[data-c="cheque_fecha"]', box) || {}).value, t = $('.chtipo', box); if (!t) return;
  t.textContent = !f ? '' : f > S.fecha ? 'Cheque a fecha: se puede cobrar desde el ' + f.split('-').reverse().join('-') + '.' : 'Cheque al día: se puede cobrar desde ya.';
}
document.addEventListener('input', e => { const b = e.target.closest && e.target.closest('.cheque'); if (b) avisoTipoCheque(b); });
document.addEventListener('change', e => { const b = e.target.closest && e.target.closest('.cheque'); if (b) avisoTipoCheque(b); });

/* ---------- detalle rápido: un toque por folio ----------
   La mayoría de los folios se pagan de una sola forma. Se toca cómo pagó el cliente (y el banco si fue transferencia)
   y se guarda solo; enseguida se abre el siguiente pendiente. Pagos mixtos, abonos y descuentos van al detalle completo. */
const FORMAS_RAPIDAS = [['EFECTIVO', 'Efectivo', 'cash'], ['TRANSFERENCIA', 'Transferencia', 'bank'], ['CREDITO', 'Crédito', 'receipt'], ['CHEQUE', 'Cheque', 'list']];
const esCreditoDTE = d => /cr[ée]dito/i.test(d.condicion_dte);
function abrirDetalle(d, estadoDia, alGuardar, siguiente, ovPrevio) {
  if (d.esNC) { if (ovPrevio) ovPrevio.remove(); return toast('Las notas de crédito de Mi DTE no se detallan: ya restan de la venta.'); }
  const cerrada = estadoDia === 'CERRADA';
  const descPend = d.descuentos.some(x => x.estado === 'PENDIENTE');
  if (cerrada || descPend || d.pagos.length > 1) { if (ovPrevio) ovPrevio.remove(); return abrirDetalleCompleto(d, estadoDia, alGuardar); }
  const aprob = d.descuentos.filter(x => x.estado === 'APROBADO').reduce((a, x) => a + x.monto, 0);
  const monto = d.total - aprob;
  const actual = d.pagos[0] ? d.pagos[0].forma : '';
  const sugerida = actual || (esCreditoDTE(d) ? 'CREDITO' : '');
  let bancoPref = ''; try { bancoPref = localStorage.getItem('rn_banco_' + S.sess.usuario) || ''; } catch (e) {}
  const ov = ovPrevio || document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet rapido" role="dialog" aria-modal="true" aria-label="Folio ${esc(d.folio)}"><div class="grip"></div><div class="body">
    <div class="muted">${esc(d.tipo.replace(' Electrónica', ''))} ${esc(d.folio)}${esCreditoDTE(d) ? ' · <b style="color:var(--warn)">Mi DTE dice crédito</b>' : ''}</div>
    <div class="ctit" style="font-weight:700;font-size:18px;line-height:1.25;margin:2px 0 2px">${esc(d.cliente)}</div>${htmlClienteBoleta(d)}${htmlMoverFolio(d)}
    <div class="big">${clp(monto)}</div>${aprob ? `<div class="muted">Total ${clp(d.total)} − descuento autorizado ${clp(aprob)}</div>` : ''}
    <div class="pregunta">¿Cómo te pagó?</div>
    <div class="formas" id="fz">${FORMAS_RAPIDAS.map(f => `<button type="button" data-f="${f[0]}" class="${f[0] === sugerida ? 'sug' : ''}">${icon(f[2])}<span>${f[1]}</span>
      ${f[0] === actual ? '<small>Marcado</small>' : f[0] === sugerida ? '<small>Sugerido</small>' : ''}</button>`).join('')}</div>
    <div id="chz" hidden><div class="pregunta">Datos del cheque</div>${camposCheque((d.pagos[0] || {}).forma === 'CHEQUE' ? d.pagos[0] : null, 'q')}
      <button type="button" class="btn cu" id="chOk" style="width:100%;margin-top:10px">Guardar cheque</button></div>
    <div id="bz" hidden><div class="pregunta" id="bzT">¿A qué banco llegó?</div>
      <div class="bancos">${S.cat.bancos.map(b => `<button type="button" data-b="${esc(b)}" class="${b === ((d.pagos[0] || {}).banco || bancoPref) ? 'sug' : ''}">${esc(b)}</button>`).join('')}</div></div>
    <button type="button" class="link" id="mix">Pagó de dos formas, abonó una parte o hubo nota de crédito</button>
    </div><div class="foot"><span class="muted grow" id="qd"></span><button class="btn ghost" id="cx">Cerrar</button></div></div>`;
  if (!ovPrevio) document.body.appendChild(ov); engancharClienteBoleta(ov, d, cerrada); engancharMoverFolio(ov, d, cerrada);
  const quedan = siguiente ? siguiente.cuantos() : 0;
  $('#qd', ov).textContent = quedan ? (quedan === 1 && d.estado !== 'DETALLADO' ? 'Es el último por detallar' : `Quedan ${quedan} por detallar`) : '';
  let forma = null;
  // Sin esperas: el folio se marca al instante y se guarda por detrás (en orden), mientras ya se detalla el siguiente.
  const guardar = (f, banco, cheque) => {
    if (f === 'CREDITO' && esBoletaGen(d)) { exigirClienteBoleta(d).then(ok => { if (ok) guardar0(f, banco, cheque); }); return; }
    guardar0(f, banco, cheque);
  };
  const guardar0 = (f, banco, cheque) => {
    if (banco && f === 'TRANSFERENCIA') try { localStorage.setItem('rn_banco_' + S.sess.usuario, banco); } catch (e) {}
    const lineas = [Object.assign({ forma: f, banco: banco || '', monto, referencia: '' }, cheque || {})];
    alGuardar(Object.assign({}, d, { estado: 'DETALLADO', pagos: lineas, pagado: monto, diferencia: d.total - monto - aprob, detalladoPor: S.sess.rol === 'VENDEDOR' ? '' : S.sess.nombre }));
    encolarGuardado(d, lineas, alGuardar);
    const sig = siguiente && d.estado !== 'DETALLADO' && siguiente.proximo(d.folio_key);   // solo encadena si venía de un pendiente
    if (sig) { toast(`Folio ${d.folio}: ${FL[f].toLowerCase()} ✓`); abrirDetalle(sig, estadoDia, alGuardar, siguiente, ov); }
    else { cerrarHoja(ov); toast(siguiente ? '¡Listo! Todos tus folios están detallados.' : 'Folio ' + d.folio + ' guardado'); }
  };
  $('#fz', ov).onclick = e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    forma = b.dataset.f;
    $$('#fz button', ov).forEach(x => x.classList.toggle('on', x === b));
    $('#bz', ov).hidden = forma !== 'TRANSFERENCIA'; $('#chz', ov).hidden = forma !== 'CHEQUE';
    if (forma === 'TRANSFERENCIA') { $('#bzT', ov).textContent = '¿A qué banco llegó?'; $('#bz', ov).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
    if (forma === 'CHEQUE') { avisoTipoCheque($('#chz .cheque', ov)); $('#chz', ov).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const n = $('#chz [data-c="banco"]', ov); if (n && !n.value) n.focus(); return; }
    guardar(forma);
  };
  $('#chOk', ov).onclick = () => {
    const r = leerCheque($('#chz .cheque', ov)); if (r.error) return toast(r.error, true);
    const { banco, ...resto } = r.datos; guardar('CHEQUE', banco, resto);
  };
  $('.bancos', ov).onclick = e => { const b = e.target.closest('[data-b]'); if (b && forma) guardar(forma, b.dataset.b); };
  $('#mix', ov).onclick = () => { ov.remove(); abrirDetalleCompleto(d, estadoDia, alGuardar); };
  $('#cx', ov).onclick = () => cerrarHoja(ov);
  ov.onclick = e => { if (e.target === ov) cerrarHoja(ov); };
}

/* cola de guardado: uno tras otro, sin bloquear la pantalla. Si uno falla, el folio vuelve a "Por detallar". */
const COLA = [];
let colaCorriendo = false;
function encolarGuardado(d, lineas, alGuardar) {
  COLA.push({ d, lineas, alGuardar, fecha: S.fecha });
  LOCAL.set(kLocal(S.fecha, d.folio_key), lineas);
  procesarCola();
}
let COLA_UNO = false;      // servidor antiguo (sin guardarDetalleVarios): se guarda de a uno, como antes
async function procesarCola() {
  if (colaCorriendo) return;
  colaCorriendo = true;
  while (COLA.length) {
    // v181: todo lo que se juntó mientras se guardaba va en UNA llamada (hasta 50 folios); antes era una llamada por folio, cada una con su espera
    const lote = COLA_UNO ? [COLA[0]] : COLA.slice(0, 50);
    const falla = x => { LOCAL.delete(kLocal(x.fecha, x.d.folio_key)); x.alGuardar(x.d); toast(`No se pudo guardar el folio ${x.d.folio}. Quedó como "Por detallar".`, true); };
    try {
      if (lote.length === 1 && COLA_UNO) await api('guardarDetalle', S.sess.token, lote[0].fecha, lote[0].d.folio_key, lote[0].lineas, null, true);
      else {
        const r = await api('guardarDetalleVarios', S.sess.token, lote.map(x => ({ fecha: x.fecha, folio_key: x.d.folio_key, pagos: x.lineas })));
        lote.forEach((x, i) => { const ri = (r && r.resultados || [])[i]; if (ri && ri.ok === false) falla(x); });
      }
    } catch (e) {
      if (/desconocid/i.test(String(e.message)) && !COLA_UNO) { COLA_UNO = true; continue; }      // servidor antiguo: uno por uno
      if (e.red) { for (const x of lote) { try { await escribir('guardarDetalle', [S.sess.token, x.fecha, x.d.folio_key, x.lineas, null, true]); } catch (e2) { falla(x); } } }       // se cortó internet: cada folio queda en la cola del teléfono
      else lote.forEach(falla);
    }
    COLA.splice(0, lote.length);
  }
  colaCorriendo = false;
}
window.addEventListener('beforeunload', e => { if (COLA.length) { e.preventDefault(); e.returnValue = ''; } });

/** Detallar varios de una vez: se elige la forma de pago de cada folio (con banco si corresponde) y se guarda todo junto. */
function marcarVarios(docs, alGuardar) {
  const pend = docs.filter(d => d.estado !== 'DETALLADO');
  const bloqueado = d => d.descuentos.some(x => x.estado === 'PENDIENTE');
  // opciones: forma|banco
  const OPC = [['EFECTIVO', ''], ['CREDITO', '']].concat(S.cat.bancos.map(b => ['TRANSFERENCIA', b]), [['CHEQUE', '']]);
  const cheques = {};   // datos de cheque por folio
  const etiqueta = (f, b, k) => f === 'TRANSFERENCIA' ? 'Transf. ' + b : f === 'CHEQUE' ? (k && cheques[k] && cheques[k].cheque_numero ? 'Cheque N° ' + cheques[k].cheque_numero : 'Cheque…') : FL[f];
  const color = f => f === 'CREDITO' ? 'warn' : f === 'EFECTIVO' ? 'ok' : 'cu';
  const sugerida = d => esCreditoDTE(d) ? ['CREDITO', ''] : ['EFECTIVO', ''];
  const sel = {}; pend.forEach(d => { if (!bloqueado(d)) sel[d.folio_key] = sugerida(d); });
  let abierto = null;
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Detallar varios folios"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Detallar varios de una vez</div>
    <p class="muted" style="margin:4px 0 10px">Toca la forma de pago de un folio para cambiarla (efectivo, crédito, transferencia o cheque con su banco). Quita el ✓ a los que quieras dejar para después. Al final, guarda todo junto.</p>
    <div class="row" style="margin-bottom:8px;flex-wrap:wrap"><button type="button" class="btn ghost sm" id="tE">Todos en efectivo</button><button type="button" class="btn ghost sm" id="tM">Según Mi DTE</button></div>
    <div id="vl"></div><div class="muted" id="vres" style="margin-top:10px"></div></div>
    <div class="foot"><button class="btn ghost" id="cx">Cancelar</button><button class="btn cu grow" id="ok"></button></div></div>`;
  document.body.appendChild(ov);
  const pintar = () => {
    $('#vl', ov).innerHTML = pend.map(d => { const s = sel[d.folio_key], b = bloqueado(d);
      return `<div class="vrow ${s ? '' : 'off'}" data-k="${esc(d.folio_key)}">
        <button type="button" class="ck" data-ck ${b ? 'disabled' : ''} aria-label="Incluir">${s ? '✓' : ''}</button>
        <div class="grow"><b>${esc(d.cliente)}</b><div class="muted">${esc(d.tipo.replace(' Electrónica', ''))} ${esc(d.folio)} · ${clp(d.total)}${b ? ' · descuento pendiente: detállalo aparte' : ''}</div></div>
        ${s ? `<button type="button" class="chip ${color(s[0])}" data-sw>${esc(etiqueta(s[0], s[1], d.folio_key))} ▾</button>` : ''}</div>
        ${abierto === d.folio_key && s ? `<div class="vopc" data-k="${esc(d.folio_key)}">${OPC.map(o => `<button type="button" data-o="${o[0]}|${esc(o[1])}"
          class="${o[0] === s[0] && (o[1] === s[1] || o[0] === 'CHEQUE') ? 'on' : ''}">${esc(o[0] === 'CHEQUE' ? 'Cheque…' : etiqueta(o[0], o[1]))}</button>`).join('')}</div>` : ''}
        ${s && s[0] === 'CHEQUE' ? `<div class="vch" data-k="${esc(d.folio_key)}">${camposCheque(cheques[d.folio_key], 'v' + d.folio_key)}</div>` : ''}`; }).join('');
    $$('.vch .cheque', ov).forEach(avisoTipoCheque);
    const ks = Object.keys(sel).filter(k => sel[k]);
    const tot = {}; pend.forEach(d => { const s = sel[d.folio_key]; if (s) { const k = s[0] === 'TRANSFERENCIA' ? 'Transferencia' : FL[s[0]]; tot[k] = (tot[k] || 0) + d.total; } });
    $('#vres', ov).textContent = Object.keys(tot).map(k => k + ' ' + clp(tot[k])).join(' · ');
    $('#ok', ov).disabled = !ks.length;
    $('#ok', ov).innerHTML = ks.length ? `Guardar ${ks.length} folio${ks.length > 1 ? 's' : ''}` : 'Elige al menos uno';
  };
  $('#vl', ov).onclick = e => {
    const o = e.target.closest('[data-o]');
    if (o) { const [f, b] = o.dataset.o.split('|'), k = o.closest('.vopc').dataset.k; sel[k] = [f, b]; abierto = null; pintar();
      if (f === 'CHEQUE') { const sb = $('.vch[data-k="' + k + '"] [data-c="banco"]', ov); if (sb) { sb.scrollIntoView({ behavior: 'smooth', block: 'center' }); sb.focus(); } }
      return; }
    const r = e.target.closest('.vrow'); if (!r) return; const k = r.dataset.k, d = pend.find(x => x.folio_key === k);
    if (bloqueado(d)) return;
    if (e.target.closest('[data-sw]')) { abierto = abierto === k ? null : k; return pintar(); }
    sel[k] = sel[k] ? '' : sugerida(d); if (!sel[k] && abierto === k) abierto = null;
    pintar();
  };
  // lo que se escribe en los datos del cheque se guarda al momento (para no perderlo al redibujar)
  $('#vl', ov).addEventListener('input', e => { const c = e.target.closest('.vch'); if (!c) return; cheques[c.dataset.k] = leerCheque(c).datos;
    const chip = $('.vrow[data-k="' + c.dataset.k + '"] [data-sw]', ov); if (chip) chip.textContent = etiqueta('CHEQUE', '', c.dataset.k) + ' ▾'; });
  $('#vl', ov).addEventListener('change', e => { const c = e.target.closest('.vch'); if (c) cheques[c.dataset.k] = leerCheque(c).datos; });
  $('#tE', ov).onclick = () => { Object.keys(sel).forEach(k => { if (sel[k]) sel[k] = ['EFECTIVO', '']; }); abierto = null; pintar(); };
  $('#tM', ov).onclick = () => { pend.forEach(d => { if (sel[d.folio_key]) sel[d.folio_key] = sugerida(d); }); abierto = null; pintar(); };
  $('#cx', ov).onclick = () => cerrarHoja(ov);
  ov.onclick = e => { if (e.target === ov) cerrarHoja(ov); };
  $('#ok', ov).onclick = async () => {
    const ks = Object.keys(sel).filter(k => sel[k]);
    for (const k of ks.filter(k => sel[k][0] === 'CHEQUE')) {
      const r = leerCheque($('.vch[data-k="' + k + '"]', ov));
      if (r.error) { const d = pend.find(x => x.folio_key === k); toast('Folio ' + d.folio + ': ' + r.error.toLowerCase(), true);
        const c = $('.vch[data-k="' + k + '"]', ov); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      cheques[k] = r.datos;
    }
    for (const k of ks.filter(k => sel[k][0] === 'CREDITO')) { const d = pend.find(x => x.folio_key === k); if (d && esBoletaGen(d)) { toast('Folio ' + d.folio + ': boleta a crédito, elige la razón social.'); if (!(await exigirClienteBoleta(d))) return; } }
    const items = ks.map(k => sel[k][0] === 'CHEQUE' ? Object.assign({ folio_key: k, forma: 'CHEQUE' }, cheques[k]) : { folio_key: k, forma: sel[k][0], banco: sel[k][1] });
    try {
      const r = await api('guardarVarios', S.sess.token, S.fecha, items);
      cerrarHoja(ov);
      if (r._pendiente) {
        alGuardar(items.map(it => { const d = pend.find(x => x.folio_key === it.folio_key), aprob = d.descuentos.filter(x => x.estado === 'APROBADO').reduce((a, x) => a + x.monto, 0);
          return docLocal(d, [Object.assign({}, it, { referencia: '', monto: d.total - aprob })]); }));
        toast(`${items.length} folio${items.length === 1 ? '' : 's'} guardado${items.length === 1 ? '' : 's'} en el teléfono (sin conexión)`); return;
      }
      alGuardar(r.docs);
      toast(`${r.guardados} folio${r.guardados === 1 ? '' : 's'} guardado${r.guardados === 1 ? '' : 's'}${r.saltados ? ` · ${r.saltados} se saltaron` : ''}`);
    } catch (e) {}
  };
  pintar();
}

/* ============ DEVOLUCIONES (mermas y reprocesos) ============ */
const MOTIVOS_DEV = ['Producto vencido', 'Mal estado / en mal olor', 'Empaque dañado', 'Error de pedido', 'Reclamo de calidad', 'Otro'];
/* ===== INVENTARIO DE HELADOS (v215): entradas, salidas y conteo a mano, sin relación con el DTE ===== */
const HEL_TIPOS = { INGRESO: ['Entró mercadería', 'N° de factura recibida', 'Cuántas cajas llegaron de cada producto.'], SALIDA: ['Salió mercadería', 'Guía, factura o a quién se vendió', 'Cuántas cajas salieron de cada producto. No se conecta con el DTE.'], AJUSTE: ['Conteo físico', 'Nota (opcional)', 'Escribe lo que contaste de cada producto; lo que dejes vacío no se toca. La diferencia se ajusta sola.'] };
async function vHelados(m) {
  const r = await api('getHelados', S.sess.token), puede = S.sess.rol !== 'GERENCIA';
  const cats = Array.from(new Set(r.productos.map(p => p.categoria))); if (!S.helCat || (S.helCat !== 'TODAS' && cats.indexOf(S.helCat) < 0)) S.helCat = 'TODAS';
  const sinTilde = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const val = {};                                   // lo escrito por producto: {e: entra, s: sale, c: conteo}; se conserva al filtrar
  const num = v => v === undefined || v === '' ? null : Number(String(v).replace(/\D/g, ''));
  const quedara = p => { const x = val[p.codigo] || {}, e = (num(x.e) || 0) + (num(x.f) || 0), s = num(x.s) || 0, c = num(x.c); return c !== null ? c : p.stock + e - s; };
  const nIn = (k, p) => `<input class="in n" data-k="${k}" data-c="${esc(p.codigo)}" inputmode="numeric" enterkeyhint="next" autocomplete="off" placeholder="" value="${esc((val[p.codigo] || {})[k] || '')}">`;
  const tabla = () => { const q = sinTilde($('#helQ', m) ? $('#helQ', m).value : '');
    const xs = r.productos.filter(p => (S.helCat === 'TODAS' || p.categoria === S.helCat) && (!q || sinTilde(p.nombre + ' ' + p.codigo).includes(q)));
    $('#helT', m).innerHTML = xs.length ? `<table class="t"><thead><tr><th>Producto</th><th class="m">Hay</th>${puede ? '<th class="m">Entra</th><th class="m">Entrada de fábrica</th><th class="m">Sale</th><th class="m">Conteo físico</th><th class="m">Quedará</th>' : ''}</tr></thead><tbody>${xs.map(p => `<tr data-r="${esc(p.codigo)}"><td data-col="Producto">${esc(p.nombre)}<div class="muted">${esc(p.categoria)}</div></td><td class="m" data-col="Hay"><b>${p.stock}</b></td>${puede ? `<td class="m" data-col="Entra">${nIn('e', p)}</td><td class="m" data-col="Entrada de fábrica">${nIn('f', p)}</td><td class="m" data-col="Sale">${nIn('s', p)}</td><td class="m" data-col="Conteo físico">${nIn('c', p)}</td><td class="m" data-col="Quedará"><b data-q>${quedara(p)}</b></td>` : ''}</tr>`).join('')}</tbody></table>` : '<div class="empty">No hay productos con ese filtro.</div>'; };
  render(m, `<h2>Inventario helados</h2>
    <div class="kpis"><div class="cash"><span>Cajas en stock</span><b>${r.stock}</b></div></div>
    ${puede ? `<p class="muted" style="margin:8px 0">Escribe lo que entra, lo que sale o lo que contaste de cada producto y toca Guardar. Los helados no se conectan con el DTE.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px"><div class="grow"><label class="f" for="hlD">N° de factura o guía <span class="muted">(opcional)</span></label><input class="in" id="hlD" autocomplete="off"></div><div><label class="f" for="hlF">Día</label><input class="in" id="hlF" type="date" max="${hoyCL()}" value="${hoyCL()}"></div></div>` : ''}
    <div class="row" style="gap:8px;margin:12px 0;flex-wrap:wrap"><div class="seg" id="helC">${['TODAS'].concat(cats).map(c => `<button type="button" data-c="${esc(c)}" class="${S.helCat === c ? 'on' : ''}">${c === 'TODAS' ? 'Todas' : esc(c)}</button>`).join('')}</div>
      <input class="in grow" id="helQ" placeholder="Buscar producto…" autocomplete="off" style="min-width:150px"></div>
    <div id="helT" class="invl"></div>
    ${puede ? '<div class="sticky-foot"><div class="card"><div><div class="muted" id="helCam">Sin cambios</div></div><button class="btn cu" id="helOk" type="button">Guardar</button></div></div>' : ''}
    <h3 style="margin-top:18px">Movimientos anotados</h3>
    ${r.movimientos.length ? r.movimientos.map(x => `<div class="cfac"><div class="ccr"><span class="grow"><b>${esc(HEL_TIPOS[x.tipo][0])}</b> <span class="muted">· ${fcorta(x.fecha)}${x.documento ? ' · ' + esc(x.documento) : ''}</span>
      <div class="muted">${x.items.map(i => esc(i.nombre) + ' <b>' + (x.tipo === 'AJUSTE' && i.cantidad > 0 ? '+' : '') + i.cantidad + '</b>').join(' · ')}</div><div class="muted">${esc(x.por)}${x.obs ? ' · ' + esc(x.obs) : ''}</div></span>
      ${puede ? `<button class="x" type="button" data-l="${esc(x.lote)}" aria-label="Borrar">×</button>` : ''}</div></div>`).join('') : '<div class="empty">Todavía no hay movimientos anotados.</div>'}`);
  tabla();
  const cuenta = () => { const n = Object.keys(val).filter(k => ['e', 'f', 's', 'c'].some(j => num(val[k][j]) !== null)).length; const el = $('#helCam', m); if (el) el.textContent = n ? n + ' producto(s) con cambios' : 'Sin cambios'; };
  $('#helQ', m).oninput = tabla;
  $('#helC', m).onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; S.helCat = b.dataset.c; $$('#helC button', m).forEach(x => x.classList.toggle('on', x === b)); tabla(); };
  const T = $('#helT', m);
  T.oninput = e => { const i = e.target.closest('input[data-k]'); if (!i) return; const c = i.dataset.c; (val[c] = val[c] || {})[i.dataset.k] = i.value;
    const p = r.productos.find(y => y.codigo === c), q = i.closest('tr').querySelector('[data-q]'); if (q) q.textContent = quedara(p); cuenta(); };
  T.onkeydown = e => { if (e.key !== 'Enter' || !e.target.matches('input[data-k]')) return; e.preventDefault(); const xs = $$('input[data-k]', T), i = xs.indexOf(e.target); if (xs[i + 1]) xs[i + 1].focus(); };
  const ok = $('#helOk', m);
  if (ok) ok.onclick = async () => {
    const ing = [], fab = [], sal = [], aju = [];
    for (const p of r.productos) { const x = val[p.codigo] || {}, e = num(x.e) || 0, f = num(x.f) || 0, s = num(x.s) || 0, c = num(x.c), base = p.stock + e + f - s;
      if (base < 0) return toast(p.nombre + ': no puede salir más de lo que hay (' + (p.stock + e + f) + ').');
      if (e) ing.push({ codigo: p.codigo, cantidad: e }); if (f) fab.push({ codigo: p.codigo, cantidad: f }); if (s) sal.push({ codigo: p.codigo, cantidad: s }); if (c !== null && c !== base) aju.push({ codigo: p.codigo, cantidad: c - base }); }
    if (!ing.length && !fab.length && !sal.length && !aju.length) return toast('No hay nada que guardar.');
    const doc = ($('#hlD', m).value || '').trim() || 'Sin documento', fecha = $('#hlF', m).value, fin = botonOcupado(ok, 'Guardando…');
    try {
      if (ing.length) await api('guardarHelados', S.sess.token, { tipo: 'INGRESO', fecha, documento: doc, obs: '', items: ing });
      if (fab.length) await api('guardarHelados', S.sess.token, { tipo: 'INGRESO', fecha, documento: 'Entrada de fábrica', obs: '', items: fab });
      if (sal.length) await api('guardarHelados', S.sess.token, { tipo: 'SALIDA', fecha, documento: doc, obs: '', items: sal });
      if (aju.length) await api('guardarHelados', S.sess.token, { tipo: 'AJUSTE', fecha, documento: '', obs: ($('#hlD', m).value || '').trim(), items: aju });
      toast('Guardado'); ir('helados', true);
    } catch (e) { fin(); toast(e.message || 'No se pudo guardar'); }
  };
  $$('[data-l]', m).forEach(b => b.onclick = async () => { if (!confirm('¿Borrar este movimiento? El stock vuelve a como estaba antes.')) return; await api('borrarHelados', S.sess.token, b.dataset.l); toast('Movimiento borrado'); ir('helados', true); });
}
async function vDevoluciones(m) {
  const rows = await api('listarDevoluciones', S.sess.token, S.fecha);
  const cats = {}; S.cat.productos.forEach(p => (cats[p.categoria || 'REVISAR'] = cats[p.categoria || 'REVISAR'] || []).push(p));
  const opcProd = Object.keys(cats).map(c => `<optgroup label="${esc(CATS[c] || c)}">${cats[c].map(p => `<option value="${esc(p.codigo)}" data-u="${esc(p.unidad)}">${esc(p.nombre)}</option>`).join('')}</optgroup>`).join('');
  let tipo = 'MERMA';
  render(m, `<h2>Devoluciones</h2><p class="lead">Producto que vuelve y no se puede vender. <b>Merma</b>: se descarta. <b>Reproceso</b>: vuelve a producción. El bodeguero las anota al recibir el retorno (botón en cada producto) y se descuentan de la rendición del vendedor ese día; el vendedor indica el cliente. El N° de la nota de crédito y el monto los puede completar la encargada después; la foto es opcional.</p>
    <div class="card" id="dvf">
      <div class="seg" id="dvt" style="width:100%;display:grid;grid-template-columns:1fr 1fr"><button type="button" data-t="MERMA" class="on">Merma</button><button type="button" data-t="REPROCESO">Reproceso</button></div>
      <div class="grid g3" style="margin-top:12px">
        <div><label class="f" for="dv_p">Producto</label><select class="in" id="dv_p"><option value="">Elige un producto…</option>${opcProd}</select></div>
        <div><label class="f" for="dv_c">Cantidad <span class="muted" id="dv_u"></span></label><input class="in n" id="dv_c" inputmode="decimal" placeholder="0"></div>
        <div><label class="f" for="dv_oc">N° nota de crédito <span class="muted">(opcional, lo agrega la encargada)</span></label><input class="in" id="dv_oc" inputmode="numeric" autocomplete="off"></div>
        <div><label class="f" for="dv_mt">Monto a descontar <span class="muted">(vacío = cantidad × precio de Mi DTE)</span></label><input class="in n" id="dv_mt" inputmode="numeric" placeholder="$0"></div>
        <div><label class="f" for="dv_o">Viene de</label><select class="in" id="dv_o"><option value="">Cliente / otro</option>${opcVend('')}</select></div>
        <div><label class="f" for="dv_cl">Cliente (si corresponde)</label><input class="in" id="dv_cl" autocomplete="off"></div>
        <div><label class="f" for="dv_m">Motivo</label><select class="in" id="dv_m">${MOTIVOS_DEV.map(x => `<option>${x}</option>`).join('')}</select></div>
        <div><label class="f" for="dv_ob">Observación</label><input class="in" id="dv_ob" autocomplete="off"></div>
        ${campoArchivos('dvf_a').replace('Foto o archivo de respaldo', 'Foto de la nota de crédito (opcional)')}
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn cu" id="dv_ad">Registrar devolución</button></div></div>
    <div id="dvl" style="margin-top:16px"></div>`);
  enlazarCampoArchivos('dvf_a');
  const sel = $('#dv_p'); sel.onchange = () => { const o = sel.selectedOptions[0]; $('#dv_u').textContent = o && o.dataset.u ? '(' + (o.dataset.u === 'UN' ? 'unidades' : 'kilos') + ')' : ''; };
  $('#dvt').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tipo = b.dataset.t; $$('#dvt button').forEach(x => x.classList.toggle('on', x === b)); };
  const fmt = (n, u) => u === 'UN' ? String(Math.round(n * 100) / 100).replace('.', ',') + ' un' : kg(n) + ' kg';
  function lista(rs) {
    const res = t => { const xs = rs.filter(r => r.tipo === t), k = xs.filter(r => r.unidad !== 'UN').reduce((a, r) => a + r.cantidad, 0), u = xs.filter(r => r.unidad === 'UN').reduce((a, r) => a + r.cantidad, 0);
      return `<div><span>${t === 'MERMA' ? 'Mermas' : 'Reprocesos'}</span><b>${xs.length}</b><small>${[k ? kg(k) + ' kg' : '', u ? u + ' un' : '', xs.length ? clp(xs.reduce((a, r) => a + r.monto, 0)) : ''].filter(Boolean).join(' · ') || '—'}</small></div>`; };
    $('#dvl').innerHTML = rs.length ? `<div class="dvres">${res('MERMA')}${res('REPROCESO')}</div>` + rs.map(r => `<div class="dev">
        <div class="row"><span class="grow"><span class="chip ${r.tipo === 'MERMA' ? 'bad' : 'warn'}">${r.tipo === 'MERMA' ? 'Merma' : 'Reproceso'}</span> <b>${esc(r.producto)}</b></span><b>${fmt(r.cantidad, r.unidad)}</b></div>
        <div class="muted">${r.nota_credito === 'EN FOLIO' ? '<span style="color:#1a7a3c"><b>Ya descontada en la nota de crédito del folio</b> (no resta otra vez)</span>' : r.nota_credito ? 'NC N° <b>' + esc(r.nota_credito) + '</b>' : '<span style="color:#9a5b00">NC por hacer</span>'} · <b>${clp(r.monto)}</b>${r.motivo ? ' · ' + esc(r.motivo) : ''}${r.origen ? ' · viene de ' + esc((S.cat.vendedores.find(v => v.usuario === r.origen) || {}).nombre || r.origen) : ''}${r.cliente ? ' · ' + esc(r.cliente) : ''}${r.obs ? ' · ' + esc(r.obs) : ''}</div>
        <div class="row" style="margin-top:6px">${chipsAdj(r.adjuntos, 'DEVOLUCIONES', r.id, true)}<span class="grow"></span>
          ${['RENDICION', 'SUPERVISOR', 'ADMIN'].includes(S.sess.rol) ? `<button class="btn ghost sm" data-ef="${esc(r.id)}" data-v="${r.nota_credito === 'EN FOLIO' ? 0 : 1}" type="button">${r.nota_credito === 'EN FOLIO' ? 'Volver a descontar' : 'Ya está en la NC del folio'}</button>` : ''}
          <button class="x" style="min-height:34px;width:34px" data-id="${esc(r.id)}" aria-label="Borrar">×</button></div></div>`).join('')
      : '<div class="empty">Sin devoluciones este día.</div>';
  }
  lista(rows);
  const recargar = async () => { const args = [S.sess.token, S.fecha]; lista(copia(await pedir('listarDevoluciones', args, claveApi('listarDevoluciones', args)))); };   // siempre lo último del servidor
  activarAdjuntarDespues($('#dvl'), recargar);
  $('#dvl').addEventListener('click', async e => { const ef = e.target.closest('[data-ef]');
    if (ef) { ef.disabled = true; try { await api('completarDevolucion', S.sess.token, ef.dataset.ef, { enFolio: ef.dataset.v === '1' }); toast(ef.dataset.v === '1' ? 'Listo: esta devolución ya no se descuenta otra vez.' : 'Listo: vuelve a descontarse.'); olvidarCache(false); await recargar(); } catch (x) { toast(x.message || 'No se pudo', true); ef.disabled = false; } return; }
    const id = e.target.dataset && e.target.dataset.id; if (!id || !confirm('¿Borrar esta devolución?')) return;
    await api('borrarDevolucion', S.sess.token, id); await recargar(); });
  $('#dv_ad').onclick = async () => {
    const o = { tipo, codigo: sel.value, cantidad: String(dec($('#dv_c').value)), nota_credito: $('#dv_oc').value.trim(), monto: String(soloDigitos($('#dv_mt').value)), origen: $('#dv_o').value, cliente: $('#dv_cl').value.trim(), motivo: $('#dv_m').value, obs: $('#dv_ob').value.trim() };
    if (!o.codigo) return toast('Elige el producto.', true);
    if (!(dec(o.cantidad) > 0)) return toast('Ingresa la cantidad.', true);
    const b = $('#dv_ad'); b.disabled = true;
    try {
      const nuevo = await api('guardarDevolucion', S.sess.token, S.fecha, o); toast(nuevo._pendiente ? 'Devolución guardada en el teléfono (sin conexión)' : 'Devolución registrada');
      const fs = [...$('#dvf_a').files];
      if (fs.length && nuevo._pendiente) toast('Sin conexión: la foto no se puede subir ahora. Cuando se envíe la devolución, usa "Adjuntar".', true);
      else if (fs.length) { try { await subirArchivos('DEVOLUCIONES', nuevo.id, fs); } catch (e) { toast('Quedó registrada, pero la foto no subió. Usa "Adjuntar" en la devolución.', true); } }
      ['#dv_c', '#dv_oc', '#dv_mt', '#dv_cl', '#dv_ob'].forEach(x => $(x).value = ''); sel.value = ''; sel.onchange(); $('#dvf_a').value = ''; $('#dvf_a').onchange();
      await recargar();
    } finally { libre(); }
  };
}

/* ============ DESPACHO Y RETORNO ============ */
const pluralDia = d => /s$/.test(d) ? d : d + 's';   // lunes, martes… no cambian; sábado → sábados
async function vDespacho(m) {
  if (!S.vend) S.vend = (S.cat.vendedores.find(v => v.usuario !== 'HELADOS') || {}).usuario;
  const r = await api('getDespacho', S.sess.token, S.fecha, S.vend);
  const reg = {}; r.filas.forEach(f => reg[f.codigo] = f);
  const val = x => x === '' || x == null ? '' : x;
  // Además de los vendedores: venta en bodega, consumo y cada distribuidor (salida/retorno propios; el inventario los lleva a su columna)
  const dists = S.cat.distribuidores || ['PATRICIO', 'CESAR', 'JUAN CARLOS', 'AMIR', 'OSCAR', 'CHILOE'];
  const cap = t => t.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
  const extras = [];
  if (!S.cat.vendedores.some(v => v.usuario === 'SALA')) extras.push({ usuario: 'SALA', nombre: 'Venta en bodega', pseudo: 'sala' });
  extras.push({ usuario: 'CONSUMO', nombre: 'Consumo', pseudo: 'consumo' });
  const dv = dists.map(d => ({ usuario: 'DIST:' + d, nombre: 'Distribuidor ' + cap(d), pseudo: 'dist', corto: cap(d) }));
  const vends = S.cat.vendedores.filter(v => v.usuario !== 'HELADOS').concat(extras, dv), esDist = u => String(u).indexOf('DIST:') === 0;
  const idx = vends.findIndex(v => v.usuario === S.vend), sig = vends[idx + 1];
  const nomDe = u => ((vends.find(v => v.usuario === u) || {}).nombre) || u;
  const pseudo = (vends[idx] || {}).pseudo;
  const NOTA = { sala: 'Lo que se vende en la bodega (sin boleta de vendedor). Sale del inventario como consumo externo.', consumo: 'Lo que se consume en la fábrica o la bodega. Sale del inventario como consumo.',
    dist: 'Lo que retira este distribuidor (sale con boleta genérica). Si algo vuelve, anótalo como retorno.' };
  const card = v => `<button type="button" class="dvc ${v.usuario === S.vend ? 'on' : ''}" data-u="${esc(v.usuario)}"><b>${esc(v.nombre)}</b><span class="dvst" data-st="${esc(v.usuario)}"></span></button>`;
  if (!S.dmod) S.dmod = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'America/Santiago' }).format(new Date())) < 13 ? 'salida' : 'retorno';
  const cats = {}, gcats = {}, plan = S.cat.productos.some(p => p.grupo);   // v169: con `grupo` el servidor ya los manda en el orden de las planillas de papel; se agrupa en esos 3 bloques
  S.cat.productos.forEach(p => (cats[p.categoria || 'REVISAR'] = cats[p.categoria || 'REVISAR'] || []).push(p));
  S.cat.productos.forEach(p => (gcats[plan ? (p.grupo || 'Otros') : (p.categoria || 'REVISAR')] = gcats[plan ? (p.grupo || 'Otros') : (p.categoria || 'REVISAR')] || []).push(p));
  const orden = Object.keys(cats).sort((a, b) => (Object.keys(CATS).indexOf(a) + 99) % 99 - (Object.keys(CATS).indexOf(b) + 99) % 99);   // chips de categoría (filtro)
  const ordenG = plan ? Object.keys(gcats) : orden;
  // v164/v165: productos con pack o caja: dos campos lado a lado, como los kilos y unidades de los terminados. Uno es el que se guarda (`salida`/`retorno`) y el otro se calcula (`salidaX`/`retornoX`).
  //   PACK_ANOTA / PACK_VENTA: se guarda en UNIDADES y el otro campo muestra los packs. CAJA: se guarda en CAJAS y el otro campo muestra las unidades.
  const conPk = p => p.unidad === 'UN' && p.pack > 0 && (p.modo === 'PACK_ANOTA' || p.modo === 'PACK_VENTA' || p.modo === 'CAJA');
  const palabra = p => p.modo === 'CAJA' ? 'cajas' : 'un';
  const nin = (k, p, v) => { const w = k.replace('Un', '').replace('X', ''), un = k !== w;
    return `<div class="nin" data-w="${w}"><input class="in n" data-k="${k}" inputmode="decimal" enterkeyhint="next" aria-label="${w === 'salida' ? 'Salida' : 'Retorno'}${/X$/.test(k) ? (p.modo === 'CAJA' ? ' en unidades' : ' en packs') : un ? ' en unidades' : p.unidad === 'UN' ? ' en ' + palabra(p) : ' en kilos'} ${esc(p.nombre)}" placeholder="0" value="${val(v)}"></div>`; };
  const deriv = (p, v) => v === '' || v == null ? '' : Math.round((p.modo === 'CAJA' ? Number(v) * p.pack : Number(v) / p.pack) * 100) / 100;
  const notaUn = p => conPk(p) ? `<small class="pkn">${p.modo === 'CAJA' ? 'caja' : 'pack'} de ${p.pack} un</small>` : '';
  // Productos que se pesan (kilos) pero el inventario cuenta por unidad: además de los kilos se anotan las unidades
  const conUn = p => p.unidad !== 'UN' && p.inv === 'UN';
  render(m, `<h2>Despacho y retorno</h2><p class="lead">${fechaLarga(S.fecha)}</p>
    <div class="dvs" id="dvs">${vends.filter(v => v.pseudo !== 'dist').map(card).join('')}<button type="button" class="dvc ${esDist(S.vend) ? 'on' : ''}" data-u="${esc(esDist(S.vend) ? S.vend : 'DIST:' + dists[0])}" data-grp="1"><b>Distribuidores</b><span class="dvst"></span></button></div>
    ${esDist(S.vend) ? `<div class="dvs dsub" id="dsub">${dv.map(v => `<button type="button" class="dvc ${v.usuario === S.vend ? 'on' : ''}" data-u="${esc(v.usuario)}"><b>${esc(v.corto)}</b><span class="dvst" data-st="${esc(v.usuario)}"></span></button>`).join('')}</div>` : ''}
    <div class="seg dseg" id="seg" role="tablist"><button type="button" data-m="salida"><b>Salida</b></button><button type="button" data-m="retorno"><b>Retorno</b></button></div>
    <p class="dvh" id="dvh"></p>${pseudo ? `<p class="muted dvn">${esc(NOTA[pseudo])}</p>` : ''}
    <div id="dvg"></div>
    ${(pseudo && pseudo !== 'dist') || r.retornoBloqueado ? '' : `<div class="dxw" id="dxw"><button type="button" class="btn ghost sm" id="dxb">+ Salida adicional (retiro de fábrica)</button><div id="dxl" class="dxl" hidden></div></div>`}
    <div id="sgc"></div>
    <div id="vac" class="vac" hidden></div>
    <div id="bdev" class="bdev" hidden></div>
    <div class="dtool" id="dtool"><input class="in" id="dq" type="search" placeholder="Buscar producto (ej. longaniza, queso)…" autocomplete="off" value="${esc(S.dq || '')}">
      <div class="dchips" id="dchips"><button type="button" data-c="">Todos</button>${orden.map(c => `<button type="button" data-c="${esc(c)}">${esc(CATS[c] || c)}</button>`).join('')}</div></div>
    <div class="dth" id="dth"><span>Producto</span><span id="rfh"></span><span>Kilos</span><span>Unidades</span><span></span></div>
    <div id="dt" class="dt dm-${S.dmod} todos">${ordenG.map(c => gcats[c].map((p, i) => { const f = reg[p.codigo] || {};
      return `${i === 0 ? `<div class="catl">${plan ? esc(c) : (CATS[c] || esc(c))}</div>` : ''}<div class="pr oc" data-c="${esc(p.codigo)}" data-u="${esc(p.unidad)}" data-cat="${esc(p.categoria || 'REVISAR')}" data-obs="${esc(f.obs || '')}" data-pk="${conPk(p) ? p.pack : ''}" data-cj="${p.modo === 'CAJA' ? 1 : ''}" data-w="${palabra(p)}">
        <div class="pn">${esc(p.nombre)}${notaUn(p)}${pseudo || r.retornoBloqueado ? '' : `<span class="dvq" data-dq="${esc(p.codigo)}"></span>`}</div><div class="rf"></div>
        <div class="cl kgc" data-col="${conPk(p) ? (p.modo === 'CAJA' ? 'Cajas' : 'Packs') : 'Kilos'}">${conPk(p) ? (p.modo === 'CAJA' ? nin('salida', p, f.salida) + nin('retorno', p, f.retorno) : nin('salidaX', p, deriv(p, f.salida)) + nin('retornoX', p, deriv(p, f.retorno))) : p.unidad === 'UN' ? '<span class="na">—</span>' : nin('salida', p, f.salida) + nin('retorno', p, f.retorno)}</div>
        <div class="cl unc" data-col="Unidades">${conPk(p) ? (p.modo === 'CAJA' ? nin('salidaX', p, deriv(p, f.salida)) + nin('retornoX', p, deriv(p, f.retorno)) : nin('salida', p, f.salida) + nin('retorno', p, f.retorno)) : p.unidad === 'UN' ? nin('salida', p, f.salida) + nin('retorno', p, f.retorno) : conUn(p) ? nin('salidaUn', p, f.salidaUn) + nin('retornoUn', p, f.retornoUn) : '<span class="na">—</span>'}</div>
        <div class="dvx">${(pseudo && pseudo !== 'dist') || r.retornoBloqueado ? '' : `<button type="button" class="dvb" data-dc="${esc(p.codigo)}" data-tip="Devolución / merma" aria-label="Devolución o merma">${icon('box')}</button>`}</div>
        <div class="st"></div></div>`; }).join('')).join('')}</div>
    <button type="button" class="btn ghost sm" id="mas" hidden></button>
    <div class="sticky-foot"><div class="card dvf"><div class="dvfi"><div class="muted" id="fl"></div><b id="tv"></b></div>
      <div class="dvfb"><button class="btn cu" id="sv" type="button">Guardar</button></div></div></div>`);
  const filas = $$('.pr', m), dt = $('#dt', m);
  const inp = (el, k) => $('[data-k=' + k + ']', el), S0 = el => inp(el, 'salida').value, R0 = el => inp(el, 'retorno').value;
  const estado = (nS, nR) => !nS ? ['Sin salida', 'x'] : !nR ? ['Salida lista', 'a'] : nR < nS ? [`Retorno ${nR} de ${nS}`, 'b'] : ['Completo ✓', 'ok'];
  const guiaTiene = el => r.guias.some(g => g.lineas[el.dataset.c] !== undefined);
  let sucio = false;
  // v258: supermercados: se anota la salida, pero el retorno no se pide; solo si hace falta con «Registrar un retorno»
  const esSup = u => /^(SUPERMERCADOS|DISTRIBUIDOR)$/.test(String(u)) || String(u).indexOf('DIST:') === 0;     // v260: distribuidores también sin retorno por defecto
  S.retSup = S.retSup || {};
  if (esSup(S.vend) && filas.some(el => R0(el) !== '' || (inp(el, 'retornoUn') || {}).value)) S.retSup[S.fecha + '|' + S.vend] = true;
  const sinRet = () => esSup(S.vend) && !S.retSup[S.fecha + '|' + S.vend];

  function pintarVend(u, nS, nR) { const e = $('[data-st="' + u + '"]', m); if (!e) return; const [t, c] = esSup(u) && !nR ? (nS ? ['Salida lista', 'a'] : ['Sin salida', 'x']) : estado(nS, nR); e.textContent = t; e.className = 'dvst ' + c; }
  function aplicarVis() {
    const modo = S.dmod; let vis = 0;
    const q = norm(S.dq || ''), cat = S.dcat || '', filtrando = !!(q || cat);
    $$('#dchips button', m).forEach(b => b.classList.toggle('on', b.dataset.c === cat));
    filas.forEach(el => {
      const s = S0(el), rt = R0(el), tieneS = s !== '' && dec(s) > 0;
      const rel = r.retornoBloqueado && modo === 'retorno' ? false : modo === 'salida' ? (s !== '' || rt !== '' || el.dataset.sg !== undefined || guiaTiene(el)) : (tieneS || rt !== '');
      const coincide = (!q || norm($('.pn', el).textContent).indexOf(q) >= 0) && (!cat || el.dataset.cat === cat);
      el.classList.toggle('fx', !coincide);                          // v156: el buscador y las categorías esconden el resto
      el.classList.toggle('oc', filtrando ? false : !rel); if (rel && coincide) vis++;
    });
    $$('.catl', dt).forEach(l => { let n = l.nextElementSibling, hay = false; while (n && !n.classList.contains('catl')) { if (!n.classList.contains('fx')) hay = true; n = n.nextElementSibling; } l.classList.toggle('fx', !hay); });
    const ocultos = filas.length - vis, mas = $('#mas', m), todos = dt.classList.contains('todos');
    mas.hidden = filtrando || (!ocultos && !todos); mas.textContent = todos ? 'Mostrar solo los productos del día' : `Agregar otro producto (${ocultos} más)`;
    const bloq = modo === 'retorno' && !!r.retornoBloqueado, sig = new Date(S.fecha + 'T12:00:00'); sig.setDate(sig.getDate() + 1);
    const vacio = modo === 'retorno' && !filas.some(el => { const s = S0(el); return s !== '' && dec(s) > 0; });
    const vac = $('#vac', m); vac.hidden = !(vacio || bloq) || (todos && !bloq);
    if (bloq) { mas.hidden = true; vac.hidden = false; vac.innerHTML = `<b>El retorno de ${esc(nomDe(S.vend))} se anota el ${sig.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}.</b><p>Este vendedor rinde con el día siguiente: hoy solo se anota la salida.</p><button type="button" class="btn cu sm" id="airs">Ir a la salida</button>`; } else
    vac.innerHTML = vacio ? `<b>${esc(nomDe(S.vend))} todavía no tiene salida anotada.</b><p>Para registrar un retorno primero hay que anotar lo que se llevó.</p><button type="button" class="btn cu sm" id="airs">Anotar la salida</button>` : '';
    const ai = $('#airs', m); if (ai) ai.onclick = () => poner('salida');
    if (modo === 'retorno' && sinRet() && !bloq) {
      mas.hidden = true; vac.hidden = false;
      vac.innerHTML = `<b>${esc(nomDe(S.vend))}: el retorno no se anota.</b><p>${esDist(S.vend) ? 'Los distribuidores no tienen retorno; solo devoluciones o mermas. Para anotar una, abre la lista.' : 'Solo si algo volvió a la bodega, regístralo aquí.'}</p><button type="button" class="btn cu sm" id="regret">${esDist(S.vend) ? 'Registrar una devolución' : 'Registrar un retorno'}</button>`;
      $('#regret', m).onclick = () => { S.retSup[S.fecha + '|' + S.vend] = true; aplicarVis(); };
    }
    const oculta = modo === 'retorno' && sinRet();
    dt.hidden = oculta; $('#dtool', m).hidden = oculta; $('#dth', m).hidden = oculta; $('.sticky-foot', m).hidden = oculta;
  }
  function poner(modo) {
    S.dmod = modo; dt.className = 'dt dm-' + modo + (dt.classList.contains('todos') ? ' todos' : '');
    { const bd = $('#bdev', m); if (bd) bd.hidden = !(modo === 'retorno' && (!pseudo || pseudo === 'dist') && !r.retornoBloqueado && !!S.vend); }
    $$('#seg button', m).forEach(b => b.classList.toggle('on', b.dataset.m === modo));
    $('#dvh', m).innerHTML = modo === 'salida' ? `Anota cuánto se lleva <b>${esc(nomDe(S.vend))}</b> hoy. Escribe el número y presiona Enter para pasar al siguiente.` : `Anota lo que <b>${esc(nomDe(S.vend))}</b> devuelve al volver. La columna "Salió" muestra lo que se llevó.`
      + ((r.vuelven || []).length && modo === 'retorno' ? `<br><span class="okt">Folios anulados con producto devuelto: ${r.vuelven.map(x => esc(x.producto) + ' ' + nk(x.cantidad) + (x.unidad === 'UN' ? ' un' : ' kg')).join(' · ')}. Inclúyelos en el retorno si ya llegaron.</span>` : '');
    $('#sgc', m).hidden = modo !== 'salida'; $('#dvg', m).hidden = modo !== 'salida';
    $('#rfh', m).textContent = modo === 'salida' ? 'Sugerido' : 'Salió';
    aplicarVis(); calc();
  }
  function calc() {
    let sal = 0, ret = 0, nS = 0, nR = 0, nSv = 0; 
    filas.forEach(el => {
      const c = el.dataset.c, s = S0(el), rt = R0(el), st = $('.st', el), esKg = el.dataset.u !== 'UN';
      const fac = r.facturado[c] || 0, vend = dec(s) - dec(rt); let h = '', rf = '';
      // v479: si la salida es menor que las salidas adicionales anotadas, algo la pisó: se avisa
      { const ex = (el.dataset.obs || '').split(' | ').reduce((n, sg) => { const x = /^EXTRA \d{2}:\d{2} (.+)$/.exec(sg); if (!x) return n; const mk = /\+([\d.,]+)\s*kg/i.exec(x[1]); return n + (mk ? (parseFloat(mk[1].replace(',', '.')) || 0) : 0); }, 0);
        if (S.dmod === 'salida' && esKg && ex > 0 && dec(s) + 0.001 < ex) h += `<span class="bad">La salida (${kg(dec(s))} kg) es menor que las salidas adicionales (${kg(ex)} kg). Revisa el total.</span>`; }
      if (S.dmod === 'retorno') {
        const su = inp(el, 'salidaUn'), ru = inp(el, 'retornoUn');
        if (s !== '') rf = `<b>${esKg ? kg(dec(s)) + ' kg' : dec(s) + ' ' + (el.dataset.w || 'un')}${su && su.value !== '' ? ' · ' + dec(su.value) + ' un' : ''}</b>`;
        else if (su && su.value !== '') rf = `<b>${dec(su.value)} un</b>`;
        if (su && ru && ru.value !== '' && dec(ru.value) > dec(su.value)) h += `<span class="bad">Las unidades que vuelven son más de las que salieron</span>`;
        if (rt !== '' && dec(rt) > dec(s)) h += `<span class="bad">Es más de lo que salió</span>`;
        else if (r.hayDetalle && s !== '' && rt !== '') {
          const dif = Math.round((vend - fac) * 10) / 10;
          if (Math.abs(dif) > 0.2) h += `<span class="${dif > 0 ? 'warn' : 'bad'}">Vendido ${kg(vend)} · facturado ${kg(fac)} · diferencia <b>${dif > 0 ? '+' : ''}${kg(dif)}</b></span>`;
        }
      } else if (el.dataset.sg !== undefined) {
        rf = `<span class="sug"><b>${esc(el.dataset.sgt)}</b></span>`;
      }
      st.innerHTML = h; $('.rf', el).innerHTML = rf;
      const hecho = (S.dmod === 'salida' ? s : rt) !== ''; el.classList.toggle('ok', hecho);
      if (s !== '' && dec(s) > 0) nS++; if (rt !== '' && s !== '' && dec(s) > 0) nR++; if (hecho) nSv++;
      if (esKg) { sal += dec(s); ret += dec(rt); }
    });
    pintarVend(S.vend, nS, nR);
    $('#fl', m).textContent = S.dmod === 'salida' ? `${nS} productos con salida` : nS ? `Retorno anotado en ${nR} de ${nS} productos` : 'Sin salida anotada';
    $('#tv', m).textContent = S.dmod === 'salida' ? kg(sal) + ' kg saldrán' : nR ? kg(sal - ret) + ' kg vendidos' : '';
  }
  // eventos
  const cambiar = e => { const b = e.target.closest('.dvc'); if (!b || b.dataset.u === S.vend) return;
    if (sucio && !confirm('Hay cambios sin guardar. Si cambias de vendedor se pierden. ¿Cambiar igual?')) return;
    S.vend = b.dataset.u; ir('despacho'); };
  $('#dvs', m).onclick = cambiar; if ($('#dsub', m)) $('#dsub', m).onclick = cambiar;
  $('#seg', m).onclick = e => { const b = e.target.closest('button'); if (b) poner(b.dataset.m); };
  dt.oninput = e => { const t = e.target, k = t && t.dataset && t.dataset.k, el = t && t.closest && t.closest('.pr');
    if (k && el && el.dataset.pk) { const pk = Number(el.dataset.pk), cj = !!el.dataset.cj, w = k.replace('X', ''), esX = /X$/.test(k), o = inp(el, esX ? w : w + 'X');
      if (o) { const x = dec(t.value); const mult = esX ? (cj ? 1 / pk : pk) : (cj ? pk : 1 / pk);   // X es el campo calculado; al escribir en él se actualiza el que se guarda y viceversa
        o.value = t.value === '' ? '' : String(Math.round(x * mult * 100) / 100); } }
    sucio = true; calc(); };
  dt.onclick = e => { const b = e.target.closest('.mn,.pl'); if (!b) return;
    const el = b.closest('.pr'), i = $('input', b.parentNode), paso = el.dataset.u === 'UN' || /Un$/.test(i.dataset.k) ? 1 : 0.5;
    const v = Math.max(0, Math.round((dec(i.value) + (b.classList.contains('pl') ? paso : -paso)) * 1000) / 1000);
    i.value = v === 0 && i.value === '' ? '' : String(v); sucio = true; calc(); };
  dt.addEventListener('focusin', e => { if (e.target.matches('input')) setTimeout(() => e.target.select && e.target.select(), 0); });
  dt.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('input')) return; e.preventDefault();
    const ins = $$('.pr:not(.fx) .nin[data-w=' + S.dmod + '] input', dt).filter(x => x.offsetParent && !/X$/.test(x.dataset.k)), i = ins.indexOf(e.target); if (ins[i + 1]) ins[i + 1].focus(); else e.target.blur(); });
  $('#mas', m).onclick = () => { dt.classList.toggle('todos'); aplicarVis(); };
  $('#dq', m).oninput = e => { S.dq = e.target.value; aplicarVis(); };
  $('#dchips', m).onclick = e => { const b = e.target.closest('button'); if (!b) return; S.dcat = b.dataset.c; aplicarVis(); };
  // carga sugerida y guías (solo en Salida)
  // (v158) la salida se anota a mano: ya no hay botón «Cargar salida desde la guía»
  if (S.vend && !pseudo) api('getSugerido', S.sess.token, S.fecha, S.vend).then(sg => {
    if (!document.body.contains(m) || $('#sgc', m) === null) return;
    const nom = nomDe(S.vend);
    if (sg.sinHistoria) return;
    filas.forEach(el => { const it = sg.items[el.dataset.c]; if (!it) return;
      el.dataset.sgt = it.kgUn ? `${it.un} un (≈ ${kg(it.kg)} kg)` : it.un ? `${it.un} ${el.dataset.pk ? 'packs' : el.dataset.w === 'cajas' ? 'cajas' : 'un'}` : `${kg(it.kg)} kg`;
      el.dataset.sg = it.un && !it.kgUn ? it.un : it.kg; });
    aplicarVis(); calc();
  }).catch(() => {});
  // estado de cada vendedor (una sola llamada para todos)
  (async () => {
    try {
      await pedirLote(vends.map(v => ['getDespacho', [S.sess.token, S.fecha, v.usuario]]));
      for (const v of vends) { if (v.usuario === S.vend || (v.pseudo === 'dist' && !esDist(S.vend))) continue;
        const d = await api('getDespacho', S.sess.token, S.fecha, v.usuario); if (!document.body.contains(m)) return;
        const fl = d.filas.filter(f => f.salida !== '' && dec(f.salida) > 0); pintarVend(v.usuario, fl.length, fl.filter(f => f.retorno !== '').length); }
    } catch (e) {}
  })();
  // v163: salida adicional — el vendedor va a la fábrica durante el día y avisan por WhatsApp. Se SUMA a su salida y queda anotada con la hora en `obs` («EXTRA hh:mm +N kg · +N un»)
  const segsDe = el => (el.dataset.obs || '').split(' | ').filter(Boolean);
  const valsDe = (el, t) => { const esUN = el.dataset.u === 'UN'; let k = 0, u = 0;
    String(t).split(' · ').forEach(q => { const mm = /^\+([\d.,]+)\s*(.*)$/.exec(q.trim()); if (!mm) return; const v = parseFloat(mm[1].replace(',', '.')) || 0;
      if (esUN || !/^kg$/i.test(mm[2].trim())) u += v; else k += v; });
    return { k, u }; };
  const textoExtra = (el, k, u) => { const esUN = el.dataset.u === 'UN', ps = [];
    if (esUN) { if (u > 0) ps.push('+' + u + ' ' + (el.dataset.w || 'un')); }
    else { if (k > 0) ps.push('+' + k + ' kg'); if (inp(el, 'salidaUn') && u > 0) ps.push('+' + u + ' un'); }
    return ps.join(' · '); };
  const moverSalida = (el, dk, du) => { const esUN = el.dataset.u === 'UN';
    const sum = (i, v) => { if (!i || !v) return; i.value = String(Math.max(0, Math.round(((parseFloat(String(i.value).replace(',', '.')) || 0) + v) * 1000) / 1000)); };
    if (esUN) sum(inp(el, 'salida'), du); else { sum(inp(el, 'salida'), dk); sum(inp(el, 'salidaUn'), du); }
    const cn = inp(el, 'salida'), dx = inp(el, 'salidaX'); if (cn && dx && el.dataset.pk) { const pk = Number(el.dataset.pk), x = dec(cn.value); dx.value = String(Math.round(x * (el.dataset.cj ? pk : 1 / pk) * 100) / 100); } };
  const pintarExtras = () => {
    const box = $('#dxl', m); if (!box) return;
    const L = [];
    filas.forEach(el => { const nom = ((S.cat.productos.find(p => String(p.codigo) === el.dataset.c)) || {}).nombre || el.dataset.c;
      segsDe(el).forEach((sg, i) => { const x = /^EXTRA (\d{2}:\d{2}) (.+)$/.exec(sg); if (x) L.push({ h: x[1], t: x[2].trim(), n: nom, c: el.dataset.c, i }); }); });
    L.sort((a, b) => a.h < b.h ? -1 : 1);
    box.hidden = !L.length;
    box.innerHTML = L.length ? `<b>Salidas adicionales de hoy</b>` + L.map(x => `<div class="dxi"><span class="muted">${esc(x.h)}</span> <span class="grow">${esc(x.n)}</span> <b>${esc(x.t)}</b> <button type="button" class="cedb" data-xc="${esc(x.c)}" data-xi="${x.i}">Editar</button></div>`).join('') : '';
  };
  pintarExtras();
  { const b = $('#dxb', m); if (b) b.onclick = () => abrirSalidaExtra(nomDe(S.vend), filas, conUn, async (el, kgv, unv, hora) => {
      const sumar = (i, v) => { if (!i || !(v > 0)) return; i.value = String(Math.round(((parseFloat(String(i.value).replace(',', '.')) || 0) + v) * 1000) / 1000); };
      const esUN = el.dataset.u === 'UN', partes = [];
      if (esUN) { sumar(inp(el, 'salida'), unv); if (unv > 0) partes.push('+' + unv + ' ' + (el.dataset.w || 'un')); }
      else { sumar(inp(el, 'salida'), kgv); if (kgv > 0) partes.push('+' + kgv + ' kg'); const iu = inp(el, 'salidaUn'); if (iu && unv > 0) { sumar(iu, unv); partes.push('+' + unv + ' un'); } }
      el.dataset.obs = (el.dataset.obs ? el.dataset.obs + ' | ' : '') + 'EXTRA ' + hora + ' ' + partes.join(' · ');
      { const cn = inp(el, 'salida'), dx = inp(el, 'salidaX'); if (cn && dx && el.dataset.pk) { const pk = Number(el.dataset.pk), x = dec(cn.value); dx.value = String(Math.round(x * (el.dataset.cj ? pk : 1 / pk) * 100) / 100); } }
      sucio = true; calc(); pintarExtras();
      await guardar(false);
    }); }
  const aUn = (el, x) => String(x).replace(',', '.');
  const guardar = async sigue => {
    if (r.cerrada) { toast('La rendición de este día está cerrada.'); return; }
    // v201: en Retorno, un producto con salida y retorno vacío = volvió 0 (el bodeguero no anota los ceros)
    const ceroRet = S.dmod === 'retorno' && !r.retornoBloqueado && !esSup(S.vend);
    const datos = filas.map(el => { const su = inp(el, 'salidaUn'), ru = inp(el, 'retornoUn'), o = { codigo: el.dataset.c, salida: aUn(el, S0(el)), retorno: aUn(el, R0(el)), obs: el.dataset.obs || '' };
      if (su) { o.salidaUn = su.value.replace(',', '.'); o.retornoUn = ru.value.replace(',', '.'); }
      if (ceroRet) {
        const conSal = (o.salida !== '' && dec(o.salida) > 0) || (o.salidaUn !== undefined && o.salidaUn !== '' && dec(o.salidaUn) > 0);
        if (conSal) { if (o.retorno === '') o.retorno = '0'; if (o.salidaUn !== undefined && o.salidaUn !== '' && o.retornoUn === '') o.retornoUn = '0'; }
      }
      return o; });
    if (ceroRet) datos.forEach((o, i) => { const el = filas[i]; if (R0(el) === '' && o.retorno === '0') { const ri = inp(el, 'retorno'); if (ri) ri.value = '0'; } });
    if (ceroRet) calc();
    await api('saveDespacho', S.sess.token, S.fecha, S.vend, datos); sucio = false;
    toast('Despacho de ' + nomDe(S.vend) + ' guardado');
  };
  { const box = $('#dxl', m); if (box) box.onclick = e => { const b = e.target.closest('[data-xc]'); if (!b) return;
      const el = filas.find(x => x.dataset.c === b.dataset.xc), i = Number(b.dataset.xi); if (!el) return;
      const sg = segsDe(el)[i], mm = sg && /^EXTRA (\d{2}:\d{2}) (.+)$/.exec(sg); if (!mm) return;
      const prod = S.cat.productos.find(p => String(p.codigo) === el.dataset.c) || {}, ant = valsDe(el, mm[2]), esUN = el.dataset.u === 'UN', tieneUn = esUN || !!inp(el, 'salidaUn');
      abrirEditarExtra(prod.nombre || el.dataset.c, { k: ant.k, u: ant.u, h: mm[1], esUN, tieneUn, rotU: prod.modo === 'CAJA' ? 'Cajas' : 'Unidades' }, async nuevo => {
        const ss = segsDe(el), k = nuevo ? nuevo.k : 0, u = nuevo ? nuevo.u : 0;
        moverSalida(el, k - ant.k, u - ant.u);
        const t = nuevo ? textoExtra(el, k, u) : '';
        if (nuevo && t) ss[i] = 'EXTRA ' + nuevo.h + ' ' + t; else ss.splice(i, 1);
        el.dataset.obs = ss.join(' | ');
        sucio = true; calc(); pintarExtras();
        await guardar(false);
      }); }; }
  $('#sv', m).onclick = () => guardar(false);
  dt.addEventListener('click', e => { const bd = e.target.closest('.dvb'); if (!bd) return;
    const prod = S.cat.productos.find(x => String(x.codigo) === bd.dataset.dc); if (!prod) return;
    abrirDevolucionBodega(prod, S.vend, nomDe(S.vend), () => { if (S.devRefrescar) S.devRefrescar(); }); });
  poner(S.dmod);
  if (r.cerrada) {   // v409: rendición cerrada = Despacho y retorno solo lectura (el servidor también lo rechaza)
    $('#dvh', m).insertAdjacentHTML('beforebegin', '<div class="alert">La rendición de este día está cerrada. Despacho y retorno quedan solo para ver; para cambiarlos hay que reabrir la rendición.</div>');
    $$('input', dt).forEach(x => x.disabled = true);
    $$('.dvb, #dxb, #dxl button, #sv, #airs, #regret', m).forEach(x => { x.disabled = true; x.hidden = true; });
    $('#dvh', m).hidden = true;
  }
  if (S.vend && (!pseudo || pseudo === 'dist') && !r.retornoBloqueado && !r.cerrada) bloqueDev(m, S.vend, nomDe(S.vend));
}

/** Mermas y devoluciones que trajo el vendedor (v139): lista junto al retorno. Se registran con el botón «Devolución / merma» de cada producto. */
async function bloqueDev(m, vend, nombre) {
  const box = $('#bdev', m); if (!box) return;
  const fmt = (n, u) => u === 'UN' ? String(Math.round(n * 100) / 100).replace('.', ',') + ' un' : kg(n) + ' kg';
  box.innerHTML = `<div class="bdh"><b>Mermas y devoluciones de ${esc(nombre)}</b><span class="chip" id="bdn">0</span><span class="grow"></span><span class="muted" id="bdt"></span></div><div id="bdl"></div>`;
  function lista(rs) {
    rs = rs.filter(x => x.origen === vend);
    $('#bdn', box).textContent = rs.length; $('#bdn', box).className = 'chip' + (rs.length ? ' warn' : '');
    $('#bdt', box).textContent = rs.length ? 'Se descuenta de su rendición: ' + clp(rs.reduce((a, x) => a + (Number(x.monto) || 0), 0)) : '';
    $('#bdl', box).innerHTML = rs.length ? rs.map(x => `<div class="dev"><div class="row"><span class="grow"><span class="chip ${x.tipo === 'MERMA' ? 'bad' : 'warn'}">${x.tipo === 'MERMA' ? 'Merma' : 'Reproceso'}</span> <b>${esc(x.producto)}</b></span><b>${fmt(x.cantidad, x.unidad)}</b></div>
        <div class="muted">${clp(x.monto)}${x.motivo ? ' · ' + esc(x.motivo) : ''}${x.obs ? ' · ' + esc(x.obs) : ''} · ${x.cliente ? 'cliente: <b>' + esc(x.cliente) + '</b>' : '<span class="okt" style="color:#9a5b00">el vendedor aún no indica el cliente</span>'}</div>
        <div class="row" style="margin-top:6px"><span class="grow"></span><button class="x" style="min-height:34px;width:34px" data-id="${esc(x.id)}" aria-label="Borrar">×</button></div></div>`).join('')
      : `<div class="muted" style="padding:6px 0">${esc(nombre)} no ha traído mermas ni devoluciones hoy.</div>`;
    // marca en cada producto lo que ya se registró
    $$('[data-dq]', m).forEach(e => { const xs = rs.filter(x => String(x.codigo) === String(e.dataset.dq));
      e.textContent = xs.length ? '· ' + xs.map(x => `${fmt(x.cantidad, x.unidad)} ${x.tipo === 'MERMA' ? 'merma' : 'reproceso'}`).join(' · ') : ''; });
  }
  const recargar = async () => { const args = [S.sess.token, S.fecha]; lista(copia(await pedir('listarDevoluciones', args, claveApi('listarDevoluciones', args)))); };
  S.devRefrescar = recargar;
  try { lista(await api('listarDevoluciones', S.sess.token, S.fecha)); } catch (e) { $('#bdl', box).innerHTML = '<div class="muted">No se pudieron cargar las devoluciones.</div>'; }
  $('#bdl', box).addEventListener('click', async e => { const id = e.target.dataset && e.target.dataset.id; if (!id || !confirm('¿Borrar esta devolución?')) return;
    await api('borrarDevolucion', S.sess.token, id); await recargar(); });
}

/** Ventana del bodeguero para registrar una merma o un reproceso de un producto que trajo el vendedor. Solo cantidad y tipo; el valor lo calcula el servidor. */
/** Edita o quita una salida adicional ya anotada. alGuardar(nuevo|null): null = quitar. */
function abrirEditarExtra(nombre, v, alGuardar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  const num = x => String(x || '').replace('.', ',');
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Editar salida adicional"><div class="grip"></div><div class="body">
    <div class="muted">Salida adicional</div><div style="font-weight:700;font-size:19px;margin:2px 0 8px">${esc(nombre)}</div>
    <div class="row" style="gap:10px">${v.esUN ? '' : `<div class="grow"><label class="f" for="exK">Kilos</label><input class="in n" id="exK" inputmode="decimal" autocomplete="off" value="${esc(num(v.k))}" placeholder="0"></div>`}
    ${v.tieneUn ? `<div class="grow"><label class="f" for="exU">${esc(v.rotU)}</label><input class="in n" id="exU" inputmode="decimal" autocomplete="off" value="${esc(num(v.u))}" placeholder="0"></div>` : ''}
    <div><label class="f" for="exH">Hora</label><input class="in" id="exH" type="time" value="${esc(v.h)}"></div></div>
    <p class="muted" style="margin:10px 0 0">El cambio se suma o resta a la salida de hoy y se guarda al tiro.</p>
    <div class="row" style="margin-top:12px;gap:8px"><button class="btn ghost" id="exX" type="button">Cancelar</button><button class="btn ghost" id="exQ" type="button" style="color:#b3261e">Quitar</button><span class="grow"></span><button class="btn cu" id="exOk" type="button">Guardar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#exX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const n = id => { const e = $('#' + id, ov); return e ? (parseFloat(String(e.value).replace(',', '.')) || 0) : 0; };
  const hacer = async nuevo => { const b1 = $('#exOk', ov), b2 = $('#exQ', ov); b1.disabled = b2.disabled = true;
    try { await alGuardar(nuevo); toast(nuevo ? 'Salida adicional corregida' : 'Salida adicional quitada'); cerrar(); }
    catch (e) { toast(e.message || 'No se pudo guardar', true); b1.disabled = b2.disabled = false; } };
  $('#exOk', ov).onclick = () => { const k = n('exK'), u = n('exU'); if (!(k > 0) && !(u > 0)) return toast('Anota la cantidad, o toca Quitar.', true); hacer({ k, u, h: $('#exH', ov).value || v.h }); };
  $('#exQ', ov).onclick = async () => { if (await confirmarHoja('¿Quitar esta salida adicional?', 'Se resta de la salida de hoy.', 'Sí, quitar')) hacer(null); };
}
/** Hoja para anotar una salida adicional del vendedor (retiro en fábrica durante el día). Llama alAgregar(fila, kilos, unidades, 'hh:mm'). */
function abrirSalidaExtra(nombre, filas, conUn, alAgregar) {
  const hh = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' }).format(new Date());
  const prods = S.cat.productos.filter(p => filas.some(el => el.dataset.c === String(p.codigo)));
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Salida adicional"><div class="grip"></div><div class="body">
    <div class="muted">Retiro en fábrica de</div><div style="font-weight:700;font-size:19px;margin:2px 0 8px">${esc(nombre)}</div>
    <input class="in" id="sxQ" type="search" placeholder="Buscar producto…" autocomplete="off">
    <div id="sxL" class="sxl"></div>
    <div id="sxF" hidden>
      <div style="font-weight:700;margin:10px 0 4px" id="sxN"></div>
      <div class="row" style="gap:10px"><div class="grow" id="sxKw"><label class="f" for="sxK">Kilos</label><input class="in n" id="sxK" inputmode="decimal" autocomplete="off" placeholder="0"></div>
      <div class="grow" id="sxUw"><label class="f" for="sxU" id="sxUl">Unidades</label><input class="in n" id="sxU" inputmode="decimal" autocomplete="off" placeholder="0"></div>
      <div><label class="f" for="sxH">Hora</label><input class="in" id="sxH" type="time" value="${hh}"></div></div>
    </div>
    <p class="muted" style="margin:10px 0 0">Se suma a la salida de hoy y se guarda al tiro.</p>
    <div class="row" style="margin-top:12px;gap:8px"><button class="btn ghost" id="sxX" type="button">Cerrar</button><span class="grow"></span><button class="btn cu" id="sxOk" type="button" disabled>Agregar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#sxX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  let sel = null;
  const sinT = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const lista = () => { const q = sinT($('#sxQ', ov).value);
    const ps = prods.filter(p => !q || sinT(p.nombre).includes(q)).slice(0, 40);
    $('#sxL', ov).innerHTML = ps.map(p => `<button type="button" class="sxi ${sel && sel.codigo === p.codigo ? 'on' : ''}" data-c="${esc(p.codigo)}">${esc(p.nombre)}</button>`).join('') || '<div class="muted">Sin resultados</div>'; };
  lista(); $('#sxQ', ov).oninput = lista;
  $('#sxL', ov).onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; sel = prods.find(p => String(p.codigo) === b.dataset.c);
    const esUN = sel.unidad === 'UN', tieneUn = esUN || conUn(sel);
    $('#sxF', ov).hidden = false; $('#sxN', ov).textContent = sel.nombre; $('#sxUl', ov).textContent = sel.modo === 'CAJA' ? 'Cajas' : 'Unidades'; $('#sxKw', ov).hidden = esUN; $('#sxUw', ov).hidden = !tieneUn;
    $('#sxOk', ov).disabled = false; lista(); setTimeout(() => (esUN ? $('#sxU', ov) : $('#sxK', ov)).focus(), 30); };
  $('#sxOk', ov).onclick = async () => {
    if (!sel) return;
    const n = id => parseFloat(String($('#' + id, ov).value).replace(',', '.')) || 0, k = n('sxK'), u = n('sxU');
    if (!(k > 0) && !(u > 0)) return toast('Anota la cantidad que se llevó.', true);
    const el = filas.find(x => x.dataset.c === String(sel.codigo)); if (!el) return;
    const b = $('#sxOk', ov); b.disabled = true;
    try { await alAgregar(el, k, u, $('#sxH', ov).value || hh); toast('Salida adicional agregada: ' + sel.nombre);
      sel = null; $('#sxF', ov).hidden = true; $('#sxK', ov).value = ''; $('#sxU', ov).value = ''; $('#sxQ', ov).value = ''; lista(); $('#sxQ', ov).focus(); }
    catch (e) { toast(e.message || 'No se pudo guardar', true); b.disabled = false; }
  };
}
function abrirDevolucionBodega(prod, vend, nombre, alGuardar) {
  let tipo = '';
  const esUn = prod.unidad === 'UN';
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Devolución o merma"><div class="grip"></div><div class="body">
    <div class="muted">Trajo ${esc(nombre)}</div>
    <div style="font-weight:700;font-size:19px;line-height:1.25;margin:2px 0 10px">${esc(prod.nombre)}</div>
    <div class="muted" style="font-weight:700;margin-bottom:6px">¿Qué es?</div>
    <div class="seg" id="dgT" style="width:100%;display:grid;grid-template-columns:1fr 1fr"><button type="button" data-t="MERMA">Merma<small style="display:block;font-weight:400">se descarta</small></button><button type="button" data-t="REPROCESO">Reproceso<small style="display:block;font-weight:400">vuelve a producción</small></button></div>
    <label class="f" for="dgC" style="margin-top:12px">Cantidad <span class="muted">(${esUn ? 'unidades' : 'kilos'})</span></label>
    <input class="in n" id="dgC" inputmode="decimal" autocomplete="off" placeholder="0">
    <label class="f" for="dgM" style="margin-top:10px">Motivo <span class="muted">(opcional)</span></label>
    <select class="in" id="dgM"><option value="">—</option>${MOTIVOS_DEV.map(x => `<option>${x}</option>`).join('')}</select>
    
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="dgX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="dgOk" type="button">Registrar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov);
  $('#dgX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  $('#dgT', ov).onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tipo = b.dataset.t; $$('#dgT button', ov).forEach(x => x.classList.toggle('on', x === b)); };
  setTimeout(() => $('#dgC', ov).focus(), 60);
  $('#dgOk', ov).onclick = async () => {
    const cant = parseFloat(String($('#dgC', ov).value).replace(',', '.')) || 0;
    if (!tipo) return toast('Elige si es merma o reproceso.', true);
    if (!(cant > 0)) return toast('Ingresa la cantidad.', true);
    const b = $('#dgOk', ov); b.disabled = true;
    try {
      const nuevo = await api('guardarDevolucion', S.sess.token, S.fecha, { tipo, codigo: prod.codigo, cantidad: String(cant), origen: vend, motivo: $('#dgM', ov).value });
      toast(nuevo._pendiente ? 'Guardada en el teléfono (sin conexión)' : (tipo === 'MERMA' ? 'Merma' : 'Reproceso') + ' registrado a nombre de ' + nombre);
      cerrar(); if (alGuardar) alGuardar();
    } catch (e) { b.disabled = false; throw e; }
  };
}

/** El vendedor ve sus devoluciones del día (las que anotó el bodeguero) e indica de qué cliente es cada una. */
function abrirDevolucionesVendedor(alCerrar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Devoluciones de hoy"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Devoluciones de ${S.fecha === hoyCL() ? 'hoy' : 'este día'}</div>
    <p class="muted" style="margin:2px 0 10px">Indica de qué cliente es cada una para corregir su factura o boleta.</p><div id="dvvl"></div>
    <div class="row" style="margin-top:12px"><span class="grow"></span><button class="btn ghost" id="dvvX" type="button">Cerrar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => { cerrarHoja(ov); if (alCerrar) alCerrar(); };
  $('#dvvX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const fmt = (n, u) => u === 'UN' ? String(Math.round(n * 100) / 100).replace('.', ',') + ' un' : kg(n) + ' kg';
  let clientes = null, rs = [];
  const pintar = () => {
    $('#dvvl', ov).innerHTML = rs.length ? rs.map(x => `<div class="dev" data-id="${esc(x.id)}"><div class="row"><span class="grow"><span class="chip ${x.tipo === 'MERMA' ? 'bad' : 'warn'}">${x.tipo === 'MERMA' ? 'Merma' : 'Reproceso'}</span> <b>${esc(x.producto)}</b></span><b>${fmt(x.cantidad, x.unidad)}</b></div>
      <div class="muted">${x.cliente ? 'Cliente: <b>' + esc(x.cliente) + '</b>' : 'Falta indicar el cliente'}</div>
      <div class="row" style="margin-top:6px"><span class="grow"></span><button class="btn ${x.cliente ? 'ghost' : 'cu'} sm" data-el="${esc(x.id)}" type="button">${x.cliente ? 'Cambiar cliente' : 'Elegir cliente'}</button></div></div>`).join('')
      : '<div class="empty">No hay devoluciones este día.</div>';
  };
  const elegir = id => {
    $('#dvvl', ov).innerHTML = `<div class="muted" style="margin-bottom:6px">Escribe el nombre o el RUT del cliente</div><input class="in" id="dvq" autocomplete="off" placeholder="Buscar cliente…"><div id="dvr" style="margin-top:8px"></div>
      <div class="row" style="margin-top:8px"><button class="btn ghost sm" id="dvback" type="button">‹ Volver</button></div>`;
    const q = $('#dvq', ov), res = $('#dvr', ov);
    const buscar = () => { const t = normBus(q.value); let xs = clientes || [];
      if (t) xs = xs.filter(c => normBus(c.nombre).includes(t) || normBus(c.rut).includes(t)); xs = xs.slice(0, 30);
      res.innerHTML = xs.map((c, i) => `<button type="button" class="cli" data-i="${i}" style="width:100%;text-align:left"><b>${esc(c.nombre)}</b>${c.rut ? `<small>${esc(c.rut)}</small>` : ''}</button>`).join('')
        + (q.value.trim() ? `<button type="button" class="cli" data-libre="1" style="width:100%;text-align:left"><b>Usar «${esc(q.value.trim().toUpperCase())}»</b><small>cliente que no está en la lista</small></button>` : '')
        || '<div class="muted">Escribe para buscar.</div>';
      res._xs = xs; };
    q.oninput = buscar; buscar(); q.focus();
    $('#dvback', ov).onclick = pintar;
    res.onclick = async e => { const b = e.target.closest('.cli'); if (!b) return;
      const c = b.dataset.libre ? { nombre: q.value.trim().toUpperCase(), rut: '' } : res._xs[Number(b.dataset.i)];
      if (String(id).indexOf('pend_') === 0) { toast('Esta devolución aún no se envía al servidor. Espera a tener internet y vuelve a abrir.'); return; }
      b.disabled = true;
      try { await api('asignarDevolucionCliente', S.sess.token, id, c.nombre, c.rut); const x = rs.find(z => z.id === id); if (x) { x.cliente = c.nombre; x.rut = c.rut; } toast('Cliente indicado'); olvidarCache(false); purgarListas(); pintar(); }
      catch (err) { b.disabled = false; cargar(); throw err; } };
  };
  $('#dvvl', ov).onclick = async e => { const b = e.target.closest('[data-el]'); if (!b) return;
    if (!clientes) { try { clientes = (await api('listarClientes', S.sess.token) || []).slice(); } catch (err) { clientes = []; } }
    elegir(b.dataset.el); };
  const cargar = async () => { try { const args = [S.sess.token, S.fecha]; rs = copia(await pedir('listarDevoluciones', args, claveApi('listarDevoluciones', args))); pintar(); } catch (e) { $('#dvvl', ov).innerHTML = '<div class="empty">No se pudieron cargar.</div>'; } };   // siempre lo último del servidor
  cargar();
}

/* ============ INVENTARIO DE BODEGA ============ */
const LEE_INV = () => S.sess.rol === 'GERENCIA' || S.sess.rol === 'STOCK';
async function vInventario(m) {
  let inv = await api('getInventario', S.sess.token, S.fecha);
  if (inv.nominaPendiente && S.sess.rol !== 'GERENCIA' && S.sess.rol !== 'STOCK') {      // v149: la primera vez deja los productos como la nómina del bodeguero
    try { await api('aplicarNominaInventario', S.sess.token); olvidarCache(true); inv = await api('getInventario', S.sess.token, S.fecha); } catch (e) { /* si falla, se sigue con lo que hay */ }
  }
  S.secInv = S.secInv || 'TODOS';            // v154: por defecto se ven todos los productos juntos
  if (!S.invM) S.invM = S.sess.rol === 'BODEGA' ? 'contar' : 'ver';       // el bodeguero abre en "Contar y anotar"; los demás, en "Ver stock"
  const sum = o => Object.keys(o || {}).reduce((a, k) => a + (Number(o[k]) || 0), 0);
  // estado editable por producto
  const est = {};
  inv.filas.forEach(f => {
    const desp = {}; Object.keys(f.otras).forEach(k => { const d = (f.otras[k] || 0) - ((f.otrasManual || {})[k] || 0); if (Math.abs(d) > 1e-9) desp[k] = d; });
    est[f.codigo] = { f, ingreso: f.ingreso || '', ingreso2: f.ingreso2 || '', cuad: f.cuad || '', otras: Object.assign({}, f.otrasManual || {}), desp, conteo: f.conteo === null ? '' : f.conteo,
      inicial: f.inicial, inicialEditable: !f.conHistoria || f.inicialManual, cambio: false };
  });
  const calc = e => {
    const f = e.f, ini = e.inicialEditable ? dec(e.inicial) : f.inicial;
    const t = ini - sum(f.salVend) - sum(e.desp) - sum(e.otras) + dec(e.ingreso) + dec(e.ingreso2) + dec(e.cuad) + sum(f.retVend);
    const ret = sum(f.retVend), ent = dec(e.ingreso) + dec(e.ingreso2), tc = t - ret - ent;      // v436/v441: el conteo se hace antes de los retornos y de las entradas de fábrica; se suman encima
    const final = e.conteo === '' ? t : dec(e.conteo) + ret + ent;
    return { t, tc, final, ajuste: e.conteo === '' ? 0 : dec(e.conteo) - tc };
  };
  const nombreSec = id => (inv.secciones.find(x => x.id === id) || {}).nombre || id;
  const fqU = f => v => f.unidad !== 'UN' ? (f.seccion === 'CAMARA' ? (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 }) : kg(v)) : (f.modo === 'PACK_ANOTA' || f.modo === 'PACK_VENTA') && f.pack ? `${nk(v)} <small class="pkq">(${nk(Math.round(v / f.pack * 100) / 100)} packs)</small>` : nk(v);
  render(m, `<div class="row"><div class="grow"><h2>Inventario de bodega</h2><p class="lead" style="margin:0">${fechaLarga(S.fecha)}</p></div>
      ${LEE_INV() ? '' : '<button class="btn ghost sm" id="edp">Cambiar categoría</button>'}${['ADMIN', 'RENDICION', 'SUPERVISOR'].includes(S.sess.rol) ? '<button class="btn ghost sm" id="apl">Actualizar productos</button>' : ''}${S.sess.rol === 'STOCK' ? '' : '<button class="btn ghost sm" id="plan">Descargar Excel</button>'}${['ADMIN', 'RENDICION', 'SUPERVISOR'].includes(S.sess.rol) ? '<button class="btn ghost sm" id="csi">Cargar saldo inicial</button>' : ''}</div>
    <p class="muted" id="invh"></p>
    <div class="invtop"><div class="seg secs" id="sec"><button data-s="TODOS">Todos</button>${inv.secciones.map(x => `<button data-s="${x.id}">${x.nombre}</button>`).join('')}</div>
      <div class="seg" id="invm"><button type="button" data-m="ver">Ver stock</button><button type="button" data-m="contar">Contar y anotar</button></div></div>
    <div class="invbar"><input class="in grow" id="invq" type="search" placeholder="Buscar producto…" value="${esc(S.invQ || '')}" autocomplete="off">
      <div class="seg" id="invf"><button type="button" data-f="todos">Todos</button><button type="button" data-f="mov">Con movimiento</button><button type="button" data-f="dif">Con diferencia</button></div></div>
    <div id="alertInv"></div><div id="lista" class="invl"></div>
    <div id="lnkInv"></div>
    <div class="sticky-foot" id="invfoot"><div class="card"><div><div class="muted" id="cambios">Sin cambios</div></div><button class="btn cu" id="gi">Guardar</button></div></div>`);
  const lista = $('#lista');
  function pintar() {
    $$('#sec button').forEach(b => b.classList.toggle('on', b.dataset.s === S.secInv));
    let cam = false;                                   // se fija por sección al dibujar (en «Todos» hay varias)
    const q = (S.invQ || '').trim().toLowerCase(), mov = S.invF === 'mov', dife = S.invF === 'dif', contar = S.invM === 'contar';
    $$('#invf button').forEach(x => x.classList.toggle('on', x.dataset.f === (mov ? 'mov' : dife ? 'dif' : 'todos')));
    $$('#invm button').forEach(x => x.classList.toggle('on', x.dataset.m === S.invM));
    $('#invfoot').hidden = !contar;
    $('#invh').textContent = contar ? 'Lo de los vendedores llega solo desde Despacho. Aquí anota lo que entra de fábrica, lo que sale a otros lados y lo que cuentas.' : 'Cuánto había al empezar el día, qué se movió y cuánto queda de cada producto.';
    if (LEE_INV()) { $('#invm').hidden = true; S.invM = 'ver'; }
    if (S.sess.rol === 'STOCK') { $('#invf').hidden = true; S.invF = 'todos'; }
    const conMov = f => { const e = est[f.codigo]; return e.cambio || sum(f.salVend) + sum(f.retVend) + sum(e.desp) + sum(e.otras) > 0 || dec(e.ingreso) > 0 || dec(e.ingreso2) > 0 || dec(e.cuad) !== 0 || e.conteo !== ''; };
    const conDif = f => { const c = calc(est[f.codigo]); return (est[f.codigo].conteo !== '' && Math.abs(c.ajuste) > 0.001) || c.final < -0.001; };
    const todos = S.secInv === 'TODOS';
    const filtrar = sec => inv.filas.filter(f => f.seccion === sec && (!q || String(f.nombre).toLowerCase().indexOf(q) >= 0) && (!mov || conMov(f)) && (!dife || conDif(f)));
    const negativos = inv.filas.filter(f => calc(est[f.codigo]).final < -0.001);
    $('#alertInv').innerHTML = negativos.length && S.sess.rol !== 'STOCK' ? `<div class="alert"><b>${negativos.length} producto(s) con stock negativo:</b> ${negativos.slice(0, 6).map(f => esc(f.nombre)).join(', ')}${negativos.length > 6 ? '…' : ''}. Revisa ingresos o registra un conteo.</div>` : '';
    const difH = (e, c, fq) => e.conteo === '' ? '' : Math.abs(c.ajuste) < 0.001 ? '<span class="chip okc">calza</span>' : c.ajuste < 0 ? `<span class="chip difc">faltan ${fq(-c.ajuste)}</span>` : `<span class="chip difc">sobran ${fq(c.ajuste)}</span>`;
    const inpt = (k, ph, v, pk, pv) => `<input class="in n" data-k="${k}"${pk ? ` data-pk="${pk}"` : ''} inputmode="decimal" enterkeyhint="next" placeholder="${ph}" value="${pk && v !== '' && v != null ? Math.round(dec(v) / pk * 1000) / 1000 : v}">${pv ? `<small class="pkq pkv" data-pv="${pv}">${v !== '' && v != null && dec(v) ? '= ' + Math.round(dec(v) / pv * 100) / 100 + ' pack' : ''}</small>` : ''}`;   // v164: en packs se ve el número de packs; el estado sigue en unidades
    const fila = f => {
      const e = est[f.codigo], c = calc(e), un = f.unidad === 'UN', u = !un ? 'kg' : f.modo === 'CAJA' ? 'cajas' : f.modo === 'PACK_ANOTA' ? `un · se anota en packs de ${f.pack}` : 'un', fq = fqU(f), pk = f.modo === 'PACK_ANOTA' ? f.pack : 0, pv = f.modo === 'PACK_VENTA' ? f.pack : 0, ip = (k, ph, v) => inpt(k, ph, v, pk, pv);
      const nom = `<td class="nm" data-col="Producto">${esc(f.nombre)} <span class="lab">${u}</span></td>`;
      const sal = sum(f.salVend), ret = sum(f.retVend), otr = sum(e.desp) + sum(e.otras);
      const nOtras = Object.keys(e.otras).filter(k => e.otras[k]).length;
      if (!contar) {
        const est2 = c.final < -0.001 ? '<span class="chip difc">negativo</span>' : e.conteo !== '' && Math.abs(c.ajuste) > 0.001 ? `<span class="chip difc">conteo ${c.ajuste > 0 ? '+' : '−'}${fq(Math.abs(c.ajuste))}</span>` : '';
        return `<tr data-c="${esc(f.codigo)}" class="${c.final < -0.001 ? 'neg' : ''}">${nom}<td data-col="Empezó">${fq(e.inicialEditable ? dec(e.inicial) : f.inicial)}</td><td data-col="Entró">${dec(e.ingreso) + dec(e.ingreso2) ? fq(dec(e.ingreso) + dec(e.ingreso2)) : '—'}</td><td data-col="Cuadratura">${dec(e.cuad) ? (dec(e.cuad) > 0 ? '+' : '−') + fq(Math.abs(dec(e.cuad))) : '—'}</td>
          <td data-col="${cam ? 'Salió' : 'Salió (vendedores)'}">${cam ? fq(otr) : sal ? fq(sal) : '—'}</td>${cam ? '' : `<td data-col="Volvió">${ret ? fq(ret) : '—'}</td><td data-col="Otras salidas">${otr ? fq(otr) : '—'}</td>`}
          <td class="q" data-col="Quedan">${fq(c.final)}</td><td data-col="Estado">${est2}</td></tr>`;
      }
      const det = cam ? '' : [sal ? `salió ${fq(sal)}` : '', ret ? `volvió ${fq(ret)}` : '', sum(e.desp) ? `supermercado y otros ${fq(sum(e.desp))}` : ''].filter(Boolean).join(' · ');
      return `<tr data-c="${esc(f.codigo)}" class="${e.cambio ? 'mod' : ''}">${nom.replace('</td>', det ? `<small>${det}</small></td>` : '</td>')}
        <td data-col="Empezó">${e.inicialEditable ? ip('inicial', '0', e.inicial) : fq(f.inicial)}</td><td class="q dh" data-col="Debería haber">${fq(c.tc)}</td>
        <td data-col="${cam ? 'Entra producto' : 'Entra de fábrica'}">${ip('ingreso', '0', e.ingreso)}</td>
        <td data-col="Entrada de fábrica">${ip('ingreso2', '0', e.ingreso2)}</td>
        ${cam ? '' : `<td data-col="Laminados">${ip('o:LAMINADO', '0', e.otras.LAMINADO || '')}</td><td data-col="Reproceso">${ip('o:REPROCESO', '0', e.otras.REPROCESO || '')}</td>`}
        ${cam ? `<td data-col="Sale a fábrica">${ip('o:FABRICA', '0', e.otras.FABRICA || '')}</td><td data-col="Sale a vendedores">${ip('o:VENDEDORES', '0', e.otras.VENDEDORES || '')}</td>` : ''}
        <td data-col="Cuadratura de stock"><input class="in n" data-k="cuad" inputmode="text" autocomplete="off" placeholder="± 0" value="${e.cuad}"></td>
        <td data-col="Conteo físico">${ip('conteo', '—', e.conteo)}</td><td class="df" data-col="Diferencia">${difH(e, c, fq)}</td>
        ${cam ? '' : `<td class="lk" data-col=""><button type="button" class="ghostlink" data-otras="1">${nOtras ? `Otras salidas ${fq(sum(e.otras))} ›` : 'Otras salidas ›'}</button></td>`}</tr>`;
    };
    const cabF = () => contar
      ? `<tr><th>Producto</th><th>Empezó</th><th>Debería haber</th><th>${cam ? 'Entra producto' : 'Entra de fábrica'}</th><th>Entrada de fábrica</th>${cam ? '' : '<th>Laminados</th><th>Reproceso</th>'}${cam ? '<th>Sale a fábrica</th><th>Sale a vendedores</th>' : ''}<th>Cuadratura de stock</th><th>Conteo físico</th><th>Diferencia</th>${cam ? '' : '<th></th>'}</tr>`
      : `<tr><th>Producto</th><th>Empezó</th><th>Entró</th><th>Cuadratura</th><th>Salió${cam ? '' : ' (vendedores)'}</th>${cam ? '' : '<th>Volvió</th><th>Otras salidas</th>'}<th>Quedan</th><th>Estado</th></tr>`;
    const tabla = sec => { cam = sec === 'CAMARA'; const fs = filtrar(sec); return fs.length ? `<div class="invt"><table>${cabF()}${fs.map(fila).join('')}</table></div>` : ''; };
    const secs = todos ? inv.secciones.map(x => x.id) : [S.secInv];
    const html = secs.map(sec => { const h = tabla(sec); if (!h) return ''; return (todos ? `<h3 class="invsec">${esc(nombreSec(sec))} <span class="muted">· ${filtrar(sec).length} productos</span></h3>` : '') + h; }).join('');
    lista.innerHTML = html || '<div class="empty">No hay productos con ese filtro.</div>';
    const n = Object.values(est).filter(e => e.cambio).length;
    $('#cambios').textContent = n ? n + ' producto(s) con cambios sin guardar' : 'Sin cambios';
  }
  lista.oninput = e => {
    const box = e.target.closest('tr[data-c]'); const k = e.target.dataset.k; if (!box || !k) return;
    const st = est[box.dataset.c], f = st.f, fq = fqU(f);
    const pk = Number(e.target.dataset.pk) || 0, vv = pk && e.target.value !== '' ? String(Math.round(dec(e.target.value) * pk * 1000) / 1000) : e.target.value;
    const pq = e.target.nextElementSibling; if (pq && pq.dataset && pq.dataset.pv) pq.textContent = e.target.value !== '' && dec(e.target.value) ? '= ' + Math.round(dec(e.target.value) / Number(pq.dataset.pv) * 100) / 100 + ' pack' : '';
    if (k.startsWith('o:')) st.otras[k.slice(2)] = vv; else st[k] = vv;
    st.cambio = true; box.classList.add('mod');
    const c = calc(st), dh = $('.dh', box), df = $('.df', box);
    if (dh) { dh.innerHTML = fq(c.tc); dh.classList.toggle('neg', c.final < -0.001); }
    if (df) df.innerHTML = st.conteo === '' ? '' : Math.abs(c.ajuste) < 0.001 ? '<span class="chip okc">calza</span>' : `<span class="chip difc">${c.ajuste < 0 ? 'faltan ' + fq(-c.ajuste) : 'sobran ' + fq(c.ajuste)}</span>`;
    const n = Object.values(est).filter(x => x.cambio).length;
    $('#cambios').textContent = n + ' producto(s) con cambios sin guardar';
  };
  lista.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('input[data-k]')) return; e.preventDefault();
    const ins = $$('input[data-k]', lista), i = ins.indexOf(e.target); if (ins[i + 1]) ins[i + 1].focus(); else e.target.blur(); });
  lista.addEventListener('focusin', e => { if (e.target.matches('input[data-k]')) setTimeout(() => e.target.select && e.target.select(), 0); });
  lista.onclick = e => { const b = e.target.closest('[data-otras]'); if (!b) return; abrirOtras(est[b.closest('tr[data-c]').dataset.c]); };
  function abrirOtras(st) {
    const delaSec = inv.destinosSec && inv.destinosSec[st.f.seccion];
    const lista2 = (delaSec ? delaSec.concat(['SUPERMERCADO']) : inv.destinos).filter(d => d !== 'SUPERMERCADO' || !st.desp.SUPERMERCADO);
    const dist = delaSec ? [] : (inv.distribuidores || []);
    const extras = Object.keys(st.otras).filter(k => lista2.indexOf(k) < 0 && dist.indexOf(k) < 0);
    const campo = d => `<label class="f" style="margin:0">${esc(d === 'SUPERMERCADO' ? 'Supermercado' : d.charAt(0) + d.slice(1).toLowerCase())}
        <input class="in n" data-d="${esc(d)}" inputmode="decimal" value="${st.otras[d] || ''}"></label>`;
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body">
      <div class="muted">Otras salidas</div><div style="font-weight:700;font-size:18px">${esc(st.f.nombre)}</div>
      ${Object.keys(st.desp).length ? `<p class="muted">Desde Despacho: ${Object.keys(st.desp).map(k => esc(k) + ' ' + kg(st.desp[k])).join(', ')}</p>` : ''}
      ${dist.length ? `<div class="muted" style="margin-top:12px;font-weight:700">Distribuidores</div>
      <div class="grid g2" style="margin-top:6px">${dist.map(campo).join('')}</div>` : ''}
      <div class="muted" style="margin-top:14px;font-weight:700">${dist.length ? 'Otros destinos' : 'Salidas de esta sección'}</div>
      <div class="grid g2" style="margin-top:6px" id="ods">${lista2.concat(extras).map(campo).join('')}</div>
      <div class="row" style="margin-top:12px"><input class="in grow" id="odN" placeholder="Otro destino o distribuidor nuevo"><input class="in n" id="odQ" style="width:110px" inputmode="decimal" placeholder="Cantidad"></div>
      </div><div class="foot"><button class="btn ghost grow" id="odX">Cancelar</button><button class="btn cu grow" id="odOk">Listo</button></div></div>`;
    document.body.appendChild(ov);
    $('#odX', ov).onclick = () => cerrarHoja(ov); ov.onclick = e => { if (e.target === ov) cerrarHoja(ov); };
    $('#odOk', ov).onclick = () => {
      const o = {}; $$('[data-d]', ov).forEach(i => { if (i.value !== '' && dec(i.value)) o[i.dataset.d] = i.value; });
      const n = $('#odN', ov).value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), q = $('#odQ', ov).value;
      if (n && q) o[n] = String(dec(q) + dec(o[n] || 0));
      st.otras = o; st.cambio = true; cerrarHoja(ov); pintar();
    };
  }
  $('#invq').oninput = e => { S.invQ = e.target.value; pintar(); };
  $('#invf').onclick = e => { const b = e.target.closest('button'); if (b) { S.invF = b.dataset.f; pintar(); } };
  $('#invm').onclick = e => { const b = e.target.closest('button'); if (b) { S.invM = b.dataset.m; pintar(); } };
  $('#sec').onclick = e => { const b = e.target.closest('button'); if (b) { S.secInv = b.dataset.s; pintar(); } };
  $('#gi').onclick = async () => {
    const cambiados = Object.values(est).filter(e => e.cambio);
    if (!cambiados.length) return toast('No hay cambios que guardar.');
    const b = $('#gi'); b.disabled = true;
    try {
      const nuevo = await api('guardarInventario', S.sess.token, S.fecha, cambiados.map(e => {
        const o = {}; Object.keys(e.otras).forEach(k => { if (e.otras[k] !== '' && dec(e.otras[k])) o[k] = dec(e.otras[k]); });
        const r = { codigo: e.f.codigo, ingreso: e.ingreso === '' ? '' : dec(e.ingreso), ingreso2: e.ingreso2 === '' ? '' : dec(e.ingreso2), cuad: e.cuad === '' ? '' : dec(e.cuad), otras: o, conteo: e.conteo === '' ? '' : dec(e.conteo) };
        if (e.inicialEditable && String(e.inicial) !== String(e.f.inicial)) r.inicial = dec(e.inicial);
        return r; }));
      toast('Inventario guardado');
      inv.filas = nuevo.filas; nuevo.filas.forEach(f => { est[f.codigo].f = f; est[f.codigo].cambio = false; });
      pintar();
    } finally { b.disabled = false; }
  };
  if ($('#csi')) $('#csi').onclick = () => cargarSaldoInicialUI(() => ir('inventario', true));
  if ($('#plan')) $('#plan').onclick = async () => {     // v369: planilla del día armada en la app, sin Google Sheets
    const b = $('#plan'); b.disabled = true;
    try {
      await cargarXLSX(); const wb = XLSX.utils.book_new();
      inv.secciones.forEach(sec => {
        const fs = inv.filas.filter(f => f.seccion === sec.id); if (!fs.length) return;
        const cols = (inv.destinosSec && inv.destinosSec[sec.id]) || inv.destinos || [];
        const rows = fs.map(f => { const e = est[f.codigo], c = calc(e);
          return [f.nombre_vis || f.nombre, e.inicialEditable ? dec(e.inicial) : f.inicial, sum(f.salVend), ...cols.map(k => (dec(e.otras[k]) || 0) + (e.desp[k] || 0)), dec(e.ingreso) + dec(e.ingreso2), dec(e.cuad), sum(f.retVend), Math.round(c.t * 1000) / 1000, e.conteo === '' ? '' : dec(e.conteo), Math.round(c.final * 1000) / 1000]; });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['PRODUCTO', 'INICIAL', 'SALE A VENDEDORES', ...cols, 'ENTRA', 'CUADRATURA', 'RETORNOS', 'DEBERÍA HABER', 'CONTEO', 'FINAL']].concat(rows)), String(sec.nombre).slice(0, 31).replace(/[\\\/?*\[\]:]/g, ' '));
      });
      XLSX.writeFile(wb, 'Inventario ' + S.fecha + '.xlsx'); toast('Excel descargado');
    } catch (e) { toast(e.message || 'No se pudo armar el Excel.', true); } finally { b.disabled = false; }
  };
  const edp = $('#edp'); if (edp) edp.onclick = () => abrirEditorPlanilla(() => ir('inventario', true));
  if ($('#apl')) $('#apl').onclick = () => actualizarProductosUI(() => ir('inventario', true));
  pintar();
}

/* ============ SALDOS DE CLIENTES ============ */
/** Clientes de la lista de créditos que todavía no tienen RUT: se escribe el RUT y queda vinculado (con el nombre del DTE si ya existe). */
function abrirSinRut(lista) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet ancha" role="dialog" aria-modal="true" aria-label="Completar RUT"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Clientes sin RUT</div>
    <p class="muted" style="margin:4px 0 10px">Escribe el RUT de cada uno. Desde ahí todo se une por RUT y el nombre que vale es el del DTE (si el RUT aún no aparece en el DTE, se usa este nombre hasta que llegue). Si importas más Ventas Diarias, "Buscar RUT otra vez" los completa solo.</p>
    <div id="sr"></div></div><div class="foot"><button class="btn ghost" id="srx">Cerrar</button><span class="grow"></span><button class="btn ghost" id="srb">Buscar RUT otra vez</button></div></div>`;
  document.body.appendChild(ov);
  const pintar = xs => { $('#sr', ov).innerHTML = xs.length ? xs.map((c, i) => `<div class="dfila" style="align-items:center;flex-wrap:wrap" data-a="${esc(c.alias)}" data-n="${esc(c.cliente)}">
      <span class="grow"><b>${esc(c.cliente)}</b><div class="muted">${c.docs} documento${c.docs > 1 ? 's' : ''} · ${clp(c.monto)}</div></span>
      <input class="in" style="width:150px;min-height:40px" placeholder="12.345.678-9" data-rut><button class="btn cu sm" data-v>Vincular</button></div>`).join('') : '<div class="alert ok">Todos tienen RUT.</div>'; };
  pintar(lista);
  $('#srx', ov).onclick = () => cerrarHoja(ov);
  $('#srb', ov).onclick = async () => { const r = await api('reintentarRut', S.sess.token); toast(r.resueltos ? r.resueltos + ' completados' : 'No se encontró ninguno nuevo'); lista = r.sinRutClientes; pintar(lista); };
  $('#sr', ov).onclick = async e => { const b = e.target.closest('[data-v]'); if (!b) return; const fila = b.closest('.dfila'), rut = $('[data-rut]', fila).value.trim();
    if (rut.replace(/[^0-9kK]/g, '').length < 8) return toast('Escribe el RUT completo.', true);
    b.disabled = true; try { await api('vincularRut', S.sess.token, fila.dataset.a, rut, fila.dataset.n); lista = lista.filter(x => x.alias !== fila.dataset.a); pintar(lista); toast('Vinculado'); } finally { b.disabled = false; } };
}

/** Política de crédito de la empresa. Los montos son NETOS (sin IVA). */
const POLITICA = [{ dias: 7, desde: 15000, hasta: 60000 }, { dias: 14, desde: 60001, hasta: 120000 }, { dias: 21, desde: 120001, hasta: 300000 }, { dias: 28, desde: 300001, hasta: Infinity }];
const netoDe = total => Math.round(Number(total || 0) / 1.19);
const plazoPolitica = neto => (POLITICA.find(t => neto >= t.desde && neto <= t.hasta) || {}).dias || 0;
function tarjetaPolitica() {
  return `<div class="card pol"><b>Política de crédito</b><span class="muted"> · montos netos (sin IVA)</span>
    <div class="pol-g">${POLITICA.map(t => `<div class="pol-t"><span class="pol-d">${t.dias}<small>días</small></span><span class="pol-m">${t.hasta === Infinity ? 'Más de ' + clp(t.desde - 1) : clp(t.desde) + ' a ' + clp(t.hasta)}</span></div>`).join('')}</div></div>`;
}

/* ============ USUARIOS (solo administración) ============ */
async function vUsuarios(m) {
  const us = await api('listarUsuariosAdmin', S.sess.token);
  render(m, `<h2>Usuarios</h2><p class="lead" style="margin:0 0 12px">Cada persona entra con su RUT o correo. Al crear o restablecer se da una clave temporal.</p>
    <div class="row" style="margin-bottom:10px"><button class="btn cu sm" id="un">+ Nuevo usuario</button></div>
    <div id="ul">${us.map(u => `<div class="cfac"><div class="row" style="gap:10px"><span class="grow"><b>${esc(u.nombre)}</b> <span class="chip">${ROL[u.rol] || u.rol}</span>
        ${u.activo ? '' : '<span class="chip bad">Desactivado</span>'}${u.bloqueado ? '<span class="chip bad">Bloqueado</span>' : ''}${u.rindeAntes ? '<span class="chip">Rinde con el día anterior: ' + esc(u.rindeAntes) + '</span>' : ''}${!u.tieneClave ? '<span class="chip warn">Sin clave</span>' : u.debeCambiar ? '<span class="chip warn">Clave temporal pendiente</span>' : ''}
        <div class="muted">${esc([u.rut, u.correo].filter(Boolean).join(' · ') || 'Sin RUT ni correo: no puede ingresar')} · código ${esc(u.usuario)}${u.terminales ? ' · terminales ' + esc(u.terminales) : ''}</div></span>
        <button class="btn ghost sm" data-e="${esc(u.usuario)}">Editar</button><button class="btn ghost sm" data-r="${esc(u.usuario)}">Restablecer clave</button></div></div>`).join('')}</div>`);
  const mostrarClave = (nombre, temporal) => {
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body"><div style="font-weight:700;font-size:19px">Clave temporal de ${esc(nombre)}</div>
      <div style="font-size:38px;font-weight:700;letter-spacing:6px;text-align:center;margin:18px 0;color:var(--cu)">${esc(temporal)}</div>
      <p class="muted">Entrégala en privado. Al ingresar por primera vez, ${esc(nombre.split(' ')[0])} creará su propia clave. Esta no se vuelve a mostrar: si se pierde, restablece la clave de nuevo.</p></div><div class="foot"><span class="grow"></span><button class="btn cu" id="okc">Listo</button></div></div>`;
    document.body.appendChild(ov); $('#okc', ov).onclick = () => { cerrarHoja(ov); ir('usuarios'); };
  };
  const editar = u => {
    const ov = document.createElement('div'); ov.className = 'ov'; const nuevo = !u; u = u || { nombre: '', rol: 'VENDEDOR', rut: '', correo: '', terminales: '', activo: true, usuario: '' };
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body"><div style="font-weight:700;font-size:19px">${nuevo ? 'Nuevo usuario' : 'Editar a ' + esc(u.nombre)}</div>
      <label class="f" for="u1">Nombre</label><input class="in" id="u1" value="${esc(u.nombre)}" autocomplete="off">
      <label class="f" for="u2" style="margin-top:10px">Rol</label><select class="in" id="u2">${['VENDEDOR', 'REEMPLAZO', 'BODEGA', 'RENDICION', 'SUPERVISOR', 'GERENCIA', 'STOCK', 'ADMIN'].map(r => `<option value="${r}" ${u.rol === r ? 'selected' : ''}>${ROL[r] || r}</option>`).join('')}</select>
      <label class="f" for="u3" style="margin-top:10px">RUT</label><input class="in" id="u3" value="${esc(u.rut)}" placeholder="12.345.678-5" autocomplete="off">
      <label class="f" for="u4" style="margin-top:10px">Correo (opcional)</label><input class="in" id="u4" value="${esc(u.correo)}" autocapitalize="none" autocomplete="off">
      <div id="u5w"><label class="f" for="u5" style="margin-top:10px">Terminales de Mi DTE (separados por coma)</label><input class="in" id="u5" value="${esc(u.terminales)}" autocomplete="off">
      <div id="u7w" style="margin-top:12px"><div class="f">Rinde con el día anterior</div>
        <div class="muted" style="margin:2px 0 6px">Marca los días en que su rendición incluye también lo del día anterior (folios, cobranza, gastos, salida y retorno). Ej.: si carga el jueves y rinde el viernes, marca Vie. Ese día anterior no aparece suelto.</div>
        <div class="row" style="gap:6px;flex-wrap:wrap" id="u7">${[['LU','Lun'],['MA','Mar'],['MI','Mié'],['JU','Jue'],['VI','Vie'],['SA','Sáb'],['DO','Dom']].map(([k, n]) => `<label class="chip" style="cursor:pointer"><input type="checkbox" value="${k}" ${String(u.rindeAntes || '').split(',').indexOf(k) >= 0 ? 'checked' : ''}> ${n}</label>`).join('')}</div></div>
      <label class="muted" style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" id="u6" ${u.activo ? 'checked' : ''}> Activo (si lo desactivas, no puede ingresar)</label></div>
      <div class="foot"><button class="btn ghost" id="ux">Cancelar</button><span class="grow"></span><button class="btn cu" id="ug">Guardar</button></div></div>`;
    document.body.appendChild(ov);
    const rolCh = () => { $('#u5w', ov).hidden = $('#u7w', ov).hidden = $('#u2', ov).value !== 'VENDEDOR'; }; $('#u2', ov).onchange = rolCh; rolCh();
    $('#ux', ov).onclick = () => cerrarHoja(ov);
    $('#ug', ov).onclick = async () => {
      const o = { usuario: u.usuario, nombre: $('#u1', ov).value.trim(), rol: $('#u2', ov).value, rut: $('#u3', ov).value.trim(), correo: $('#u4', ov).value.trim(), terminales: $('#u5', ov).value.trim(), activo: $('#u6', ov).checked, rindeAntes: [...ov.querySelectorAll('#u7 input:checked')].map(x => x.value).join(',') };
      if (!o.nombre) return toast('Escribe el nombre.', true);
      if (!o.rut && !o.correo) return toast('Indica el RUT o el correo.', true);
      const r = await api('guardarUsuario', S.sess.token, o); cerrarHoja(ov);
      olvidarCache(true);
      if (r.temporal) mostrarClave(o.nombre, r.temporal); else { toast('Guardado'); ir('usuarios'); }
    };
    $('#u1', ov).focus();
  };
  $('#un').onclick = () => editar(null);
  $('#ul').onclick = async e => {
    const be = e.target.closest('[data-e]'), br = e.target.closest('[data-r]');
    if (be) editar(us.find(x => x.usuario === be.dataset.e));
    if (br) { const u = us.find(x => x.usuario === br.dataset.r); if (!confirm('¿Restablecer la clave de ' + u.nombre + '? Se cerrarán sus sesiones abiertas.')) return;
      const r = await api('restablecerClave', S.sess.token, u.usuario); olvidarCache(true); mostrarClave(u.nombre, r.temporal); }
  };
}

/* ============ CHEQUES EN CARTERA ============ */
async function vCheques(m) {
  const r = await api('listarCheques', S.sess.token);
  const hoy = r.hoy, en7 = (() => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() + 7); return d.toLocaleDateString('en-CA'); })();
  const todos = r.cheques, cartera = todos.filter(c => c.estado === 'CARTERA');
  const suma = xs => xs.reduce((a, c) => a + c.monto, 0);
  const listos = cartera.filter(c => !c.aFecha), aFecha = cartera.filter(c => c.aFecha), semana = aFecha.filter(c => c.fechaCheque <= en7);
  const FIL = { listos: ['Para cobrar hoy', c => c.estado === 'CARTERA' && !c.aFecha], fecha: ['A fecha', c => c.estado === 'CARTERA' && c.aFecha], todos: ['Toda la cartera', c => c.estado === 'CARTERA'],
    cobrados: ['Cobrados', c => c.estado === 'COBRADO'], protes: ['Protestados', c => c.estado === 'PROTESTADO'] };
  let fil = 'listos', q = '';
  render(m, `<div class="row" style="margin-bottom:6px"><h2 style="margin:0" class="grow">Cheques</h2><button class="btn ghost" id="chdia" type="button">Descargar cheques por día</button>${['RENDICION', 'SUPERVISOR', 'ADMIN'].includes(S.sess.rol) ? '<button class="btn ghost" id="chcar" type="button">Cargar planilla de cheques</button>' : ''}</div><p class="lead" style="margin:0 0 12px">Márcalos cuando los cobres.</p>
    <div class="kpis"><div><span>En cartera</span><b>${clp(suma(cartera))}</b><small>${cartera.length} cheque${cartera.length === 1 ? '' : 's'}</small></div>
      <div><span>Se pueden cobrar hoy</span><b>${clp(suma(listos))}</b><small>${listos.length} al día</small></div>
      <div><span>A fecha (próximos 7 días)</span><b>${clp(suma(semana))}</b><small>${semana.length} cheque${semana.length === 1 ? '' : 's'}</small></div></div>
    <div class="row" style="margin:14px 0 8px;flex-wrap:wrap"><div class="seg" id="chf" style="flex-wrap:wrap">${Object.keys(FIL).map(k => `<button type="button" data-f="${k}" class="${k === fil ? 'on' : ''}">${FIL[k][0]} <small>${todos.filter(FIL[k][1]).length}</small></button>`).join('')}</div>
      <input class="in grow" id="chq" placeholder="Buscar cliente, RUT o N° de cheque" style="min-width:200px"></div>
    <div id="chl"></div>
    <div class="sticky-foot" id="chb" hidden><div class="card"><div><div class="muted"><span id="chn">0</span> seleccionados</div><b id="cht" style="font-size:20px"></b></div>
      <div class="row" style="gap:8px"><label class="muted" id="chfw" style="display:flex;gap:6px;align-items:center">Cobrado el <input type="date" class="in" id="chd" value="${hoy}" style="width:auto"></label>
      <button class="btn ghost" id="chp">Protestado</button><button class="btn cu" id="chc">Marcar cobrado</button><button class="btn ghost" id="chv" hidden>Devolver a cartera</button></div></div></div>`);
  const sel = new Set();
  const norm = t => normBus(t || '');
  const lista = () => {
    const xs = todos.filter(FIL[fil][1]).filter(c => !q || [c.cliente, c.rut, c.numero, c.documento].some(t => norm(t).indexOf(norm(q)) >= 0));
    $('#chl').innerHTML = xs.length ? xs.map(c => { const dias = c.fechaCheque ? Math.round((new Date(c.fechaCheque + 'T12:00:00') - new Date(hoy + 'T12:00:00')) / 864e5) : null;
      return `<label class="cfac" style="display:block"><div class="row" style="gap:10px"><input type="checkbox" data-k="${esc(c.clave)}" ${sel.has(c.clave) ? 'checked' : ''}>
        <span class="grow"><b>${esc(c.cliente || 'Sin nombre')}</b> <span class="muted">${esc(c.rut)}</span>
          <div class="muted">${esc(c.documento)} · ${esc(c.origen)}${c.vendedor ? ' · ' + esc(c.vendedor) : ''}</div>
          <div>${c.numero ? `<span class="chip">N° ${esc(c.numero)}</span> ` : ''}${c.banco ? `<span class="chip">${esc(c.banco)}</span> ` : ''}${c.estado === 'COBRADO' ? `<span class="chip ok">Cobrado ${fcorta(c.fechaEstado)}</span>` : c.estado === 'PROTESTADO' ? `<span class="chip bad">Protestado</span>`
            : c.fechaCheque ? (c.aFecha ? `<span class="chip warn">A fecha: ${fcorta(c.fechaCheque)}${dias != null ? ' (en ' + dias + ' d)' : ''}</span>` : `<span class="chip ok">Al día · ${fcorta(c.fechaCheque)}</span>`) : '<span class="chip">Sin fecha de cheque</span>'}
            ${c.recibido ? `<span class="muted"> · recibido ${fcorta(c.recibido)}</span>` : ''}</div></span>
        <b>${clp(c.monto)}</b></div></label>`; }).join('') : '<div class="empty">Nada en esta lista.</div>';
    barra();
  };
  const barra = () => { const xs = todos.filter(c => sel.has(c.clave)); $('#chb').hidden = !xs.length; $('#chn').textContent = xs.length; $('#cht').textContent = clp(suma(xs));
    const cartera_ = fil === 'listos' || fil === 'fecha' || fil === 'todos'; $('#chc').hidden = !cartera_; $('#chp').hidden = !cartera_; $('#chfw').hidden = !cartera_; $('#chv').hidden = cartera_; };
  if ($('#chcar')) $('#chcar').onclick = () => cargarChequesUI(() => ir('cheques', true));
  $('#chdia').onclick = () => hojaForm('Cheques recibidos por día', 'Baja un Excel con los cheques recibidos entre estas dos fechas, día por día, con el total de cada día.',
    [{ id: 'd', label: 'Desde', tipo: 'fecha', valor: hoy.slice(0, 8) + '01' }, { id: 'h', label: 'Hasta', tipo: 'fecha', valor: hoy }],
    'Descargar Excel', async v => {
      try {
        if (!v.d || !v.h || v.d > v.h) throw new Error('Elige un período válido (desde no puede ser después de hasta).');
        const x = await api('listarCheques', S.sess.token, v.d, v.h);
        const xs = (x.cheques || []).filter(c => c.recibido && String(c.recibido).slice(0, 10) >= v.d && String(c.recibido).slice(0, 10) <= v.h);
        if (!xs.length) throw new Error('No hay cheques recibidos entre esas fechas.');
        await cargarXLSX(); descargarChequesPorDia(xs, v.d, v.h); toast('Excel descargado');
      } catch (e) { toast(e.message || 'No se pudo armar el Excel.', true); throw e; }
    });
  $('#chf').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; fil = b.dataset.f; sel.clear(); $$('#chf button').forEach(x => x.classList.toggle('on', x === b)); lista(); };
  $('#chq').oninput = e => { q = e.target.value; lista(); };
  $('#chl').onchange = e => { const k = e.target.dataset.k; if (k === undefined) return; e.target.checked ? sel.add(k) : sel.delete(k); barra(); };
  const marcar = async (estado, msg) => {
    const xs = [...sel]; if (!xs.length) return;
    if (estado === 'PROTESTADO' && !confirm('¿Marcar ' + xs.length + ' cheque(s) como protestado(s)?')) return;
    const bs = ['#chc', '#chp', '#chv'].map(x => $(x)); bs.forEach(b => b.disabled = true);
    try { await api('marcarCheque', S.sess.token, xs, estado, $('#chd').value || hoy, '');
      toast(msg); const ka = [S.sess.token]; await pedir('listarCheques', ka, claveApi('listarCheques', ka)); ir('cheques'); } finally { bs.forEach(b => b.disabled = false); }
  };
  $('#chc').onclick = () => marcar('COBRADO', 'Cheques marcados como cobrados');
  $('#chp').onclick = () => marcar('PROTESTADO', 'Marcados como protestados');
  $('#chv').onclick = () => marcar('CARTERA', 'Devueltos a la cartera');
  lista();
}

/** v379: detalle de cheques RECIBIDOS por día (hoja POR DÍA con subtotal de cada día y hoja RESUMEN). Se arma en el navegador. */
function descargarChequesPorDia(xs, desde, hasta) {
  const serial = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000) : ''; };
  const dd = iso => { const [a, m, d] = String(iso).slice(0, 10).split('-'); return d + '-' + m + '-' + a; };
  const dias = {}; xs.forEach(c => { const k = String(c.recibido).slice(0, 10); (dias[k] = dias[k] || []).push(c); });
  const orden = Object.keys(dias).sort();
  const head = ['Fecha recibido', 'Cliente', 'RUT', 'Documento', 'Origen', 'Vendedor', 'N° cheque', 'Banco', 'Fecha del cheque', 'Tipo', 'Estado', 'Monto'];
  const ws = {}, put = (c, f, v) => { ws[String.fromCharCode(65 + c) + f] = v; };
  const T = (v, st) => ({ t: 's', v: v == null ? '' : String(v) });
  head.forEach((h, i) => put(i, 1, T(h)));
  let f = 2; const subt = [], res = [];
  orden.forEach(k => {
    const cs = dias[k].slice().sort((a, b) => String(a.cliente).localeCompare(String(b.cliente), 'es')), ini = f;
    cs.forEach(c => {
      const aF = c.fechaCheque && c.fechaCheque > k;                        // a fecha = se puede cobrar después del día en que se recibió
      put(0, f, { t: 'n', v: serial(k), z: 'dd-mm-yyyy' }); put(1, f, T(c.cliente || 'Sin nombre')); put(2, f, T(c.rut)); put(3, f, T(c.documento)); put(4, f, T(c.origen)); put(5, f, T(c.vendedor));
      put(6, f, T(c.numero)); put(7, f, T(c.banco)); put(8, f, c.fechaCheque ? { t: 'n', v: serial(c.fechaCheque), z: 'dd-mm-yyyy' } : T(''));
      put(9, f, T(c.fechaCheque ? (aF ? 'A fecha' : 'Al día') : '')); put(10, f, T(c.estado === 'COBRADO' ? 'Cobrado' : c.estado === 'PROTESTADO' ? 'Protestado' : 'En cartera'));
      put(11, f, { t: 'n', v: c.monto, z: '#,##0' }); f++; });
    const tot = cs.reduce((t, c) => t + c.monto, 0);
    put(0, f, T('TOTAL ' + dd(k) + ' · ' + cs.length + ' cheque' + (cs.length === 1 ? '' : 's'))); put(11, f, { t: 'n', f: 'SUM(L' + ini + ':L' + (f - 1) + ')', v: tot, z: '#,##0' });
    subt.push(f); res.push([k, cs.length, tot, cs.filter(c => !(c.fechaCheque && c.fechaCheque > k)).reduce((t, c) => t + c.monto, 0), cs.filter(c => c.fechaCheque && c.fechaCheque > k).reduce((t, c) => t + c.monto, 0)]);
    f += 2; });
  const totalG = res.reduce((t, r) => t + r[2], 0);
  put(0, f, T('TOTAL DEL PERÍODO · ' + xs.length + ' cheque' + (xs.length === 1 ? '' : 's'))); put(11, f, { t: 'n', f: subt.map(r => 'L' + r).join('+'), v: totalG, z: '#,##0' });
  ws['!ref'] = 'A1:L' + f; ws['!cols'] = [14, 34, 13, 22, 16, 16, 12, 14, 15, 9, 11, 13].map(w => ({ wch: w })); ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'POR DIA');
  const rs = {}, rp = (c, r, v) => { rs[String.fromCharCode(65 + c) + r] = v; };
  ['Día', 'Cheques', 'Total', 'Al día', 'A fecha'].forEach((h, i) => rp(i, 1, T(h)));
  res.forEach((r, i) => { const n = i + 2; rp(0, n, { t: 'n', v: serial(r[0]), z: 'dd-mm-yyyy' }); rp(1, n, { t: 'n', v: r[1] }); [2, 3, 4].forEach(j => rp(j, n, { t: 'n', v: r[j], z: '#,##0' })); });
  const u = res.length + 1, t = u + 1; rp(0, t, T('TOTAL')); rp(1, t, { t: 'n', f: 'SUM(B2:B' + u + ')', v: xs.length });
  [[2, 2], [3, 3], [4, 4]].forEach(([c, j]) => rp(c, t, { t: 'n', f: 'SUM(' + String.fromCharCode(65 + c) + '2:' + String.fromCharCode(65 + c) + u + ')', v: res.reduce((a, r) => a + r[j], 0), z: '#,##0' }));
  rs['!ref'] = 'A1:E' + t; rs['!cols'] = [14, 10, 14, 14, 14].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, rs, 'RESUMEN');
  XLSX.writeFile(wb, 'Cheques recibidos ' + desde + ' a ' + hasta + '.xlsx');
}

/** v376: planilla de créditos como la de control, con TODOS los créditos (clientes, supermercados y distribuidores).
    Cada abono va en sus propias columnas (monto y fecha) y el saldo pendiente se calcula con fórmula: si se anota otro abono a mano, el saldo se actualiza. */
function descargarPlanillaCreditos(r) {
  const grupos = [['Cliente', r.clientes || []], ['Supermercado', r.supermercados || []], ['Distribuidor', r.distribuidores || []]];
  const serial = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000) : ''; };
  const filas = [];
  grupos.forEach(([canal, cs]) => cs.forEach(c => (c.facturas || []).forEach(f => filas.push({ canal, c, f }))));
  filas.forEach(x => { x.f = Object.assign({}, x.f, { pagos: (x.f.pagos || []).slice().sort((p, q) => String(p.fecha || '').localeCompare(String(q.fecha || ''))) }); }); // abonos de más antiguo a más nuevo
  filas.sort((x, y) => String(x.c.cliente).localeCompare(String(y.c.cliente), 'es') || String(x.f.fecha).localeCompare(String(y.f.fecha)));
  const nAb = Math.max(1, ...filas.map(x => (x.f.pagos || []).length));
  const col = n => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const head = ['Documento', 'Cliente', 'RUT', 'Condicion', 'Folio', 'Fecha', 'Monto'];
  for (let i = 1; i <= nAb; i++) head.push('Abono ' + i, 'Fecha abono ' + i, 'Forma abono ' + i);
  const iTot = head.length, iSal = iTot + 1;
  head.push('Total abonado', 'SALDO PENDIENTE', 'TIPO DE DEUDA', '¿PAGÓ?', 'Vendedor', 'Tipo de cliente', 'Días', 'Metodo');
  const ws = {}, n = filas.length, ult = n + 1;
  const poner = (c, f, v) => { ws[col(c) + f] = v; };
  head.forEach((h, i) => poner(i, 1, { t: 's', v: h }));
  const sumAb = f => { const xs = []; for (let i = 0; i < nAb; i++) xs.push(col(7 + i * 3) + f); return xs.join('+'); };
  filas.forEach(({ canal, c, f }, k) => {
    const fi = k + 2, pagos = f.pagos || [], monto = Math.round(f.credito || 0);
    poner(0, fi, { t: 's', v: f.tipo || 'Factura Electrónica' }); poner(1, fi, { t: 's', v: c.cliente || '' }); poner(2, fi, { t: 's', v: c.rut || '' });
    poner(3, fi, c.condicion ? { t: 'n', v: c.condicion } : { t: 's', v: '' }); poner(4, fi, { t: 's', v: String(f.folio || '') });
    const sf = serial(f.fecha); poner(5, fi, sf === '' ? { t: 's', v: '' } : { t: 'n', v: sf, z: 'dd-mm-yyyy' }); poner(6, fi, { t: 'n', v: monto, z: '#,##0' });
    for (let i = 0; i < nAb; i++) { const p = pagos[i], c0 = 7 + i * 3;
      poner(c0, fi, p ? { t: 'n', v: Math.round(p.monto), z: '#,##0' } : { t: 's', v: '' });
      const sp = p ? serial(p.fecha) : ''; poner(c0 + 1, fi, sp === '' ? { t: 's', v: '' } : { t: 'n', v: sp, z: 'dd-mm-yyyy' });
      poner(c0 + 2, fi, { t: 's', v: p ? (FL[p.forma] || p.forma || '') : '' }); }
    const abon = pagos.reduce((t, p) => t + Math.round(p.monto), 0), saldo = monto - abon;
    poner(iTot, fi, { t: 'n', f: sumAb(fi), v: abon, z: '#,##0' });
    poner(iSal, fi, { t: 'n', f: col(6) + fi + '-' + col(iTot) + fi, v: saldo, z: '#,##0' });
    const pago = saldo <= 0 ? 'SI' : f.cheque ? 'CHEQUE' : abon > 0 ? 'PARCIAL' : 'NO';
    poner(iSal + 1, fi, { t: 's', f: 'IF(' + col(iSal) + fi + '<=0,"Pagada",' + (f.cheque ? '"CHEQUE"' : '"CRÉDITO"') + ')', v: saldo <= 0 ? 'Pagada' : f.cheque ? 'CHEQUE' : 'CRÉDITO' });
    poner(iSal + 2, fi, { t: 's', f: f.cheque ? 'IF(' + col(iSal) + fi + '<=0,"SI","CHEQUE")' : 'IF(' + col(iSal) + fi + '<=0,"SI",IF(' + col(iTot) + fi + '>0,"PARCIAL","NO"))', v: pago });
    poner(iSal + 3, fi, { t: 's', v: f.vendedorNombre || f.vendedor || '' }); poner(iSal + 4, fi, { t: 's', v: canal });
    poner(iSal + 5, fi, { t: 'n', v: saldo > 0 ? (f.dias || 0) : 0 }); poner(iSal + 6, fi, { t: 's', v: f.cheque ? 'Cheque en cartera' : '' });
  });
  const ft = ult + 1, cols = [6]; for (let i = 0; i < nAb; i++) cols.push(7 + i * 3); cols.push(iTot, iSal);
  poner(0, ft, { t: 's', v: 'TOTAL' });
  cols.forEach(c => poner(c, ft, { t: 'n', f: n ? 'SUM(' + col(c) + '2:' + col(c) + ult + ')' : '0', v: filas.reduce((t, x, k) => {
    const pg = x.f.pagos || [], ab = pg.reduce((u, p) => u + Math.round(p.monto), 0), mo = Math.round(x.f.credito || 0);
    return t + (c === 6 ? mo : c === iTot ? ab : c === iSal ? mo - ab : (c - 7) % 3 === 0 && pg[(c - 7) / 3] ? Math.round(pg[(c - 7) / 3].monto) : 0); }, 0), z: '#,##0' }));
  const sCh = filas.reduce((t, x) => { const mo = Math.round(x.f.credito || 0), ab = (x.f.pagos || []).reduce((u, p) => u + Math.round(p.monto), 0); return t + (x.f.cheque && mo - ab > 0 ? mo - ab : 0); }, 0);
  const sTot = filas.reduce((t, x) => t + Math.max(0, Math.round(x.f.credito || 0) - (x.f.pagos || []).reduce((u, p) => u + Math.round(p.monto), 0)), 0);
  const rT = col(iSal + 1), rS = col(iSal);
  poner(0, ft + 1, { t: 's', v: 'DE ESO: EN CRÉDITO' }); poner(iSal, ft + 1, { t: 'n', f: 'SUMIF(' + rT + '2:' + rT + ult + ',"CRÉDITO",' + rS + '2:' + rS + ult + ')', v: sTot - sCh, z: '#,##0' });
  poner(0, ft + 2, { t: 's', v: 'DE ESO: EN CHEQUES' }); poner(iSal, ft + 2, { t: 'n', f: 'SUMIF(' + rT + '2:' + rT + ult + ',"CHEQUE",' + rS + '2:' + rS + ult + ')', v: sCh, z: '#,##0' });
  ws['!ref'] = 'A1:' + col(head.length - 1) + (ft + 2); ws['!autofilter'] = { ref: 'A1:' + col(head.length - 1) + ult };
  ws['!cols'] = head.map((h, i) => ({ wch: i === 1 ? 38 : i === 0 ? 18 : i === 2 ? 13 : i === 6 || i === iTot || i === iSal ? 14 : i === iSal + 1 ? 15 : /Forma/.test(h) ? 13 : /Fecha|Abono/.test(h) ? 12 : i === head.length - 1 ? 18 : 12 }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'CREDITOS');
  // abonos que no calzaron con ninguna factura (ya descontados del total del cliente)
  const sin = []; grupos.forEach(([canal, cs]) => cs.forEach(c => (c.abonos || []).forEach(a => sin.push([c.cliente, c.rut || '', canal, a.folio || '', a.fecha, Math.round(a.monto), FL[a.forma] || a.forma || '']))));
  if (sin.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Cliente', 'RUT', 'Tipo de cliente', 'Folio indicado', 'Fecha', 'Monto', 'Forma']].concat(sin)), 'ABONOS SIN FACTURA');
  XLSX.writeFile(wb, 'Planilla de creditos ' + hoyCL() + '.xlsx');
}

async function vSaldos(m) {
  const r = await api('getSaldosClientes', S.sess.token);
  const fc = iso => { const [a, mm, d] = String(iso).split('-'); return d + '-' + mm + '-' + a.slice(2); };
  const edad = d => d > 60 ? 'bad' : d > 30 ? 'warn' : 'ok';
  const vista = S.salSup === true ? 's' : (S.salSup === 'd' ? 'd' : 'c'), sup = vista !== 'c';     // v260: Clientes / Supermercados / Distribuidores
  const base = vista === 's' ? (r.supermercados || []) : vista === 'd' ? (r.distribuidores || []) : r.clientes, totalMostrado = vista === 's' ? (r.totalSuper || 0) : vista === 'd' ? (r.totalDist || 0) : r.total;
  const vends = [...new Set(base.flatMap(c => c.vendedores))].sort();
  const conDeuda = base.filter(c => c.deuda > 0);
  render(m, `<h2>Política de créditos</h2>
    <div class="row" style="margin:0 0 12px;flex-wrap:wrap"><button class="btn ${vista === 'c' ? 'cu' : 'ghost'} sm" data-st="0">Clientes · ${clp(r.total)}</button><button class="btn ${vista === 's' ? 'cu' : 'ghost'} sm" data-st="1">Supermercados · ${clp(r.totalSuper || 0)}</button><button class="btn ${vista === 'd' ? 'cu' : 'ghost'} sm" data-st="d">Distribuidores · ${clp(r.totalDist || 0)}</button></div>
    
    <div class="row" style="margin-bottom:10px;flex-wrap:wrap"><button class="btn cu sm" id="pl">Descargar Excel</button><button class="btn ghost sm" id="pc">Planilla de créditos (con abonos)</button>
      ${r.sinRut ? `<button class="btn ghost sm" id="sr">${r.sinRut} cliente${r.sinRut > 1 ? 's' : ''} sin RUT: completar</button>` : ''}<span class="grow"></span><span class="muted" id="plr"></span></div>
    ${tarjetaPolitica()}
    <div class="kpis"><div><span>Total adeudado</span><b>${clp(totalMostrado)}</b></div>
      <div><span>Clientes con deuda</span><b>${conDeuda.length}</b></div>
      <div><span>Con facturas de más de 30 días</span><b>${conDeuda.filter(c => c.diasMax > 30).length}</b></div></div>
    <div class="row" style="margin:14px 0 10px;flex-wrap:wrap">
      <input class="in grow" id="bq" placeholder="Buscar cliente o RUT" style="min-width:200px">
      <select class="in" id="bv" style="width:auto"><option value="">Todos los vendedores</option>${vends.map(v => `<option>${esc(v)}</option>`).join('')}</select>
      <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="bp"> Ver también los al día</label></div>
    <div id="sl"></div>
    <p class="muted" style="margin-top:14px">Todo pago en Cobranza lleva el folio de la factura que paga: se descuenta de esa factura.</p>`);
  const abiertos = {};
  m.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { S.salSup = b.dataset.st === '1' ? true : b.dataset.st === 'd' ? 'd' : false; ir('saldos', true); });
  $('#pl').onclick = async () => {     // v369: el Excel se arma en la app (ya no hay planilla en Google Sheets)
    const b = $('#pl'); b.disabled = true;
    try {
      await cargarXLSX(); const lista = base.filter(c => c.deuda > 0).sort((x, y) => y.deuda - x.deuda);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Cliente', 'RUT', 'Vendedor', 'Plazo (días)', 'Facturas pendientes', 'Días del más antiguo', 'Último pago', 'Deuda']]
        .concat(lista.map(c => [c.cliente, c.rut || '', (c.vendedores || []).join(', '), c.condicion || '', c.pendientes, c.diasMax, c.ultimoPago || '', c.deuda]))
        .concat([['TOTAL', '', '', '', '', '', '', lista.reduce((t, c) => t + c.deuda, 0)]])), 'POR CLIENTE');
      const det = []; lista.forEach(c => (c.facturas || []).filter(f => f.saldo > 0).forEach(f => det.push([c.cliente, c.rut || '', f.vendedor || '', f.tipo || '', f.folio, f.fecha, f.dias, f.total, f.pagado, f.saldo, f.cheque ? 'CHEQUE' : ''])));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Cliente', 'RUT', 'Vendedor', 'Documento', 'Folio', 'Fecha', 'Días', 'Total', 'Pagado', 'Saldo', 'Obs.']].concat(det)), 'DETALLE');
      XLSX.writeFile(wb, 'Por cobrar ' + (vista === 's' ? 'supermercados ' : vista === 'd' ? 'distribuidores ' : '') + hoyCL() + '.xlsx'); toast('Excel descargado');
    } catch (e) { toast(e.message || 'No se pudo armar el Excel.', true); } finally { b.disabled = false; } };
  $('#pc').onclick = async () => {     // v376: planilla de créditos completa, con abonos y saldo en columnas
    const b = $('#pc'); b.disabled = true;
    try { await cargarXLSX(); descargarPlanillaCreditos(r); toast('Planilla descargada'); }
    catch (e) { toast(e.message || 'No se pudo armar la planilla.', true); } finally { b.disabled = false; } };
  if ($('#sr')) $('#sr').onclick = async () => { const x = await api('reintentarRut', S.sess.token); abrirSinRut(x.sinRutClientes); };
  const pintar = () => {
    const q = normTxt($('#bq').value), v = $('#bv').value, todos = $('#bp').checked;
    const lista = base.filter(c => (todos || c.deuda > 0) && (!v || c.vendedores.indexOf(v) >= 0) &&
      (!q || normTxt(c.cliente).indexOf(q) >= 0 || String(c.rut).replace(/\W/g, '').indexOf(q.replace(/\W/g, '')) >= 0));
    $('#sl').innerHTML = lista.length ? lista.map(c => `<div class="card sc" data-k="${esc(c.clave)}" style="margin-bottom:8px;cursor:pointer">
      <div class="row"><div class="grow"><b>${esc(c.cliente)}</b><div class="muted">${esc(c.rut || 'Sin RUT')}${c.condicion ? ' · ' + c.condicion + ' días' : ''} · ${esc(c.vendedores.join(', '))}</div></div>
        <div style="text-align:right"><b style="font-size:20px">${clp(c.deuda)}</b><div>${c.pendientes
          ? `<span class="chip ${edad(c.diasMax)}">${c.pendientes} pendiente${c.pendientes > 1 ? 's' : ''} · ${c.diasMax} días</span>` : '<span class="chip ok">Al día</span>'}</div></div></div>
      ${abiertos[c.clave] ? `<div style="margin-top:10px;border-top:1px solid var(--line-2);padding-top:8px">
        ${c.facturas.map(f => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line-2)">
          <div class="grow">${esc(f.tipo)} N° ${esc(f.folio)} ${f.cheque ? '<span class="chip warn">Cheque en cartera</span>' : ''}<span class="muted">· ${fc(f.fecha)} · ${esc(f.vendedorNombre)}</span>
            ${f.pagos.length ? `<div class="muted">Pagado: ${f.pagos.map(p => fc(p.fecha) + ' ' + clp(p.monto) + ' ' + esc(String(p.forma || '').toLowerCase())).join(' · ')}</div>` : ''}</div>
          <div style="text-align:right">${f.saldo > 0 ? `<b>${clp(f.saldo)}</b><div><span class="chip ${edad(f.dias)}">${f.dias} días</span></div>` : '<span class="chip ok">Pagada</span>'}
            <div class="muted">de ${clp(f.credito)}</div></div></div>`).join('')}
        ${c.abonos.length ? `<div class="alert" style="margin-top:8px">Abonos sin factura asociada: ${c.abonos.map(a => fc(a.fecha) + ' ' + clp(a.monto)).join(', ')}. Ya están descontados del total.</div>` : ''}
        ${c.ultimoPago ? `<div class="muted" style="margin-top:6px">Último pago: ${fc(c.ultimoPago)}</div>` : ''}</div>` : ''}
    </div>`).join('') : `<div class="empty">${base.length ? 'Ningún cliente coincide con el filtro.' : 'Todavía no hay facturas a crédito. Aparecerán cuando se marque CREDITO al detallar un folio.'}</div>`;
  };
  $('#bq').oninput = pintar; $('#bv').onchange = pintar; $('#bp').onchange = pintar;
  $('#sl').onclick = e => { const c = e.target.closest('.sc'); if (!c) return; abiertos[c.dataset.k] = !abiertos[c.dataset.k]; pintar(); };
  pintar();
}

/* ============ DETALLE E INSPECCIÓN POR VENDEDOR ============ */
const textoPago = p => p.forma === 'TRANSFERENCIA' || p.forma === 'DEP_EFECTIVO' ? 'Transf. ' + p.banco
  : p.forma === 'CHEQUE' ? 'Cheque' + (p.numero ? ' N° ' + p.numero : '') + (p.banco ? ' ' + (typeof nombreBanco === 'function' ? nombreBanco(p.banco) : p.banco) : '')
  : FL[p.forma] || p.forma;

/** Al tocar un vendedor en la Rendición: todo lo que detalló, ordenado como lo revisa la encargada. */
const fechaCortaTxt = f => { const d = new Date(f + 'T12:00:00'); return ['dom','lun','mar','mié','jue','vie','sáb'][d.getDay()] + ' ' + f.split('-').reverse().slice(0, 2).join('-'); };
async function abrirVendedor(usuario) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet ancha" role="dialog" aria-modal="true" aria-label="Detalle del vendedor"><div class="grip"></div>
    <div class="body">${skeleton(3)}</div><div class="foot"><button class="btn ghost" id="cx">Cerrar</button></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov);
  $('#cx', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  let r;
  try { r = await api('getInspeccion', S.sess.token, S.fecha, usuario); } catch (e) { return cerrar(); }
  const v = r.vendedores[0];
  if (!v) { $('.body', ov).innerHTML = '<div class="empty">Sin movimientos este día.</div>'; return; }
  const t = v.totales, pend = v.folios.filter(f => f.estado !== 'DETALLADO');
  let filtro = pend.length ? 'pend' : 'todos';
  const ab = new Set(pend.length ? ['folios'] : []);   // secciones abiertas (parten cerradas, salvo Folios si hay pendientes)
  const plg = (k, titulo, resumen, inner) => `<details class="dsec dpl" data-k="${k}"${ab.has(k) ? ' open' : ''}><summary class="dtit"><b>${titulo}</b><span>${resumen}</span></summary>${inner}</details>`;
  const sec = (titulo, n, total, filas) => n ? plg(titulo, titulo, n + ' · ' + clp(total), filas) : '';
  const conRut = x => esc(x.cliente) + (x.rut ? `<span class="rutl">RUT ${esc(x.rut)}</span>` : '');
  const fila = (a, b, monto) => `<div class="dfila"><span class="grow">${a}</span><span class="muted">${b || ''}</span><b>${clp(monto)}</b></div>`;
  const trTot = Object.keys(v.transf).reduce((a, k) => a + v.transf[k].reduce((s, x) => s + x.monto, 0), 0);
  const difEf = t.efContado === null || t.efContado === undefined ? null : t.efContado - t.entregar;
  const debe = t.debeEntregar !== undefined ? t.debeEntregar : t.entregar, porRep = t.porReponer || 0;
  const cuentaCorta = 'Ventas ' + clp(t.efVentas) + ' + cobranza ' + clp(t.efCob) + (t.devoluciones ? ' − devoluciones ' + clp(t.devoluciones) : '') + (t.depositos ? ' − depositado ' + clp(t.depositos) : '');
  // v434: en «Sin clasificar» la encargada pasa cada folio a Venta en bodega (un toque) o a otro vendedor / Helados
  const puedeMover = v.vendedor === 'SIN_CLASIFICAR' && ['RENDICION', 'SUPERVISOR', 'ADMIN'].includes(S.sess.rol);
  const movSC = f => {
    if (!puedeMover) return '';
    const otros = S.cat.vendedores.filter(x => !/^(SUPERMERCADOS?|DISTRIBUIDOR|CONSUMO|SALA)$/i.test(x.usuario) && String(x.usuario).indexOf('DIST:') !== 0)
      .concat(S.cat.heladosOn ? [{ usuario: 'HELADOS', nombre: 'Helados' }] : []);
    return `<div class="row movsc"><button type="button" class="btn ghost" data-sala="${esc(f.folio_key)}">Pasar a venta en bodega</button>
      <select class="in" data-otro="${esc(f.folio_key)}" aria-label="Pasar a otro destino"><option value="">Otro destino…</option>${otros.map(x => `<option value="${esc(x.usuario)}">${esc(x.nombre)}</option>`).join('')}</select></div>`;
  };
  const mover = async (k, destino, el) => {
    el.disabled = true;
    try {
      const r = await api('asignarFolioDestino', S.sess.token, k, destino);
      toast('Folio pasado a ' + (r.nombre || 'venta en bodega'));
      olvidarCache(false); purgarListas(); cerrar(); abrirVendedor(usuario);
      if (S.tab === 'resumen') ir('resumen', true);
    } catch (x) { toast(x.message || 'No se pudo cambiar', true); el.disabled = false; if (el.tagName === 'SELECT') el.value = ''; }
  };
  const pintar = () => {
    const esCred = f => f.estado === 'DETALLADO' && (f.pagos || []).some(p => p.forma === 'CREDITO');
    const credN = v.folios.filter(esCred), credTot = credN.reduce((a, f) => a + (f.pagos || []).filter(p => p.forma === 'CREDITO').reduce((x, p) => x + p.monto, 0), 0);
    const folios = v.folios.filter(f => filtro === 'todos' || (filtro === 'cred' ? esCred(f) : filtro === 'pend' ? f.estado !== 'DETALLADO' : f.estado === 'DETALLADO'))
      .sort((a, b) => (a.estado === 'DETALLADO') - (b.estado === 'DETALLADO') || String(a.folio).localeCompare(String(b.folio), 'es', { numeric: true }));
    $('.body', ov).innerHTML = `
      <div class="row" style="align-items:flex-start"><div class="grow"><div class="muted">${fechaLarga(r.fecha)}${v.terminal ? ' · ' + esc(v.terminal) : ''}</div>
        <div style="font-weight:700;font-size:21px">${esc(v.nombre)}</div></div>
        ${pend.length ? `<span class="chip cu">${pend.length} por detallar</span>` : '<span class="chip ok">Todo detallado</span>'}</div>
      <div class="dtop">
        <div class="dbox"><span>Debe entregar</span><b>${clp(debe)}</b>
          <small>${cuentaCorta}</small>${t.gastos ? `<small>Gastos del día ${clp(t.gastos)} (cubiertos con la plata de la ruta) → entrega en mano ${clp(t.entregar)}${porRep ? ' · <b>Falta reponer gastos ' + clp(porRep) + '</b> (Caja chica)' : ' · repuestos desde caja chica'}</small>` : ''}</div>
        <div class="dres">
          ${fila('Venta' + (t.nc ? ' neta' : '') + ' (' + v.documentos + ' docs)', '', t.venta)}${fila('Crédito', '', t.creditoTotal || 0)}
          ${trTot ? fila('Transferencias', '', trTot) : ''}${t.cheques - t.chequesVenta > 0 ? fila('Cheques de cobranza', '', t.cheques - t.chequesVenta) : ''}
          ${t.efContado === null || t.efContado === undefined ? '' : fila('Efectivo contado', difEf === 0 ? 'cuadra' : difEf < 0 ? 'FALTA ' + clp(-difEf) : 'SOBRA ' + clp(difEf), t.efContado)}</div></div>
      ${(() => {   // v396: cuadro de cuadratura, facturado según Mi DTE contra valorizado según mercadería
        const k = v.kilos || {}, hayMerc = k.valorizada !== undefined && (k.salida > 0 || k.valorizada !== 0);
        const dd = (v.descuentoDTE && v.descuentoDTE.total) || 0, dif = t.ventaDocs + dd - (k.valorizada || 0), ok = Math.abs(dif) <= 1000;
        const nota = [v.sinRetorno ? 'Falta registrar el retorno de ' + v.sinRetorno + ' producto(s): la diferencia es provisoria.' : '',
          k.sinPrecio && k.sinPrecio.length ? 'Sin precio de Mi DTE ese día (no se valorizan): ' + k.sinPrecio.map(esc).join(', ') + '.' : ''].filter(Boolean).join(' ');
        return `<div class="dsec dcuad"><div class="dtit"><b>Cuadratura de la venta</b>${hayMerc ? `<span class="chip ${ok ? 'ok' : 'cu'}">${ok ? 'Cuadra' : 'Revisar'}</span>` : ''}</div>
          ${hayMerc ? fila('Venta facturada según Mi DTE', v.documentos + ' documentos', t.ventaDocs) + fila('Venta valorizada según mercadería', '(salida − retorno) al precio de Mi DTE', k.valorizada)
            + (dd ? fila('+ Descuentos hechos en Mi DTE', v.descuentoDTE.lista.length + (v.descuentoDTE.lista.length === 1 ? ' folio' : ' folios') + ' (detalle abajo)', dd) : '')
            + fila('Diferencia', ok ? 'cuadra' : dif > 0 ? 'se facturó más que lo que salió' : 'salió más de lo que se facturó', dif) : '<div class="muted" style="padding:4px 0">Sin salida anotada en Despacho: no hay mercadería para comparar.</div>'}
          ${nota ? `<p class="muted" style="margin:6px 0">${nota}</p>` : ''}
          <div class="dsep"></div>
          ${fila('Venta facturada', '', t.ventaDocs)}${fila('− Notas de crédito', t.nc ? '' : 'no hay', t.nc || 0)}${t.devoluciones ? fila('− Devoluciones', 'merma / reproceso', t.devoluciones) : ''}${fila('= Venta neta', '', t.venta)}</div>`; })()}
      ${v.descuentoDTE && v.descuentoDTE.lista.length ? plg('dscto', 'Descuentos hechos en Mi DTE', v.descuentoDTE.lista.length + (v.descuentoDTE.lista.length === 1 ? ' folio' : ' folios') + ' · −' + clp(v.descuentoDTE.total),
        v.descuentoDTE.lista.map(x => `<div class="dsec"><div class="dtit"><b>${esc(x.cliente)}</b><span class="muted"> · ${esc(String(x.tipo || '').replace(' Electrónica', ''))} ${esc(x.folio)}</span></div>
          ${x.productos.map(p => fila(esc(p.producto), p.cantidad + ' × ' + clp(p.precio) + ' = ' + clp(p.valor) + (p.descuento ? ' · −' + clp(p.descuento) + ' → ' + clp(p.final) : ''), p.descuento ? -p.descuento : 0)).join('')}
          ${fila('Descuento del folio', clp(x.lineas) + ' → ' + clp(x.total), -x.descuento)}
          ${x.exacto ? '' : '<p class="muted" style="margin:4px 0">Mi DTE solo informa el total del documento: el descuento por producto se reparte en proporción a su valor.</p>'}</div>`).join('')) : ''}
      ${v.porDia && v.porDia.length ? plg('dia', 'Por día', 'se rinde ' + fechaCortaTxt(r.fecha), `
        ${v.porDia.map(x => fila(fechaCortaTxt(x.fecha) + ' · ' + x.documentos + ' docs', 'efectivo ' + clp(x.efVentas + x.efCob) + (x.credito ? ' · crédito ' + clp(x.credito) : ''), x.venta)).join('')}
        ${fila('Total (los días juntos)', '', v.porDia.reduce((a, x) => a + x.venta, 0))}`) : ''}
      ${(() => { const trV = Object.keys(v.transf).reduce((a, b) => a + v.transf[b].filter(x => x.tipo === 'Venta').reduce((c, x) => c + x.monto, 0), 0),
          ef0 = t.contado + (t.devoluciones || 0) - trV, dV = t.efVentas - ef0, cont = t.efContado, dif = cont === null || cont === undefined ? null : cont - t.entregar;
        return plg('cuenta', 'Cuenta del efectivo', difEf === null ? 'sin contar' : difEf === 0 ? 'cuadra' : difEf < 0 ? 'falta ' + clp(-difEf) : 'sobra ' + clp(difEf), `
          ${fila('Venta contado', 'venta − crédito − cheques − descuentos', t.contado)}${fila('− Transferencias de ventas', '', trV)}
          ${fila('= Efectivo de ventas', dV ? 'ojo: lo anotado es ' + clp(t.efVentas) + ' (diferencia ' + clp(Math.abs(dV)) + ')' : 'calza con lo anotado', ef0)}
          ${fila('+ Cobranza en efectivo', '', t.efCob)}${t.devoluciones ? fila('− Devoluciones', 'merma / reproceso', t.devoluciones) : ''}${t.depositos ? fila('− Depositado', '', t.depositos) : ''}
          ${fila('= Debe entregar', '', debe)}${t.gastos ? fila('− Gastos del día', 'los cubrió con la plata de la ruta', t.gastos) + fila('= Entrega en mano', porRep ? 'falta reponer gastos ' + clp(porRep) : 'gastos repuestos', t.entregar) : ''}
          ${dif === null ? '<div class="muted" style="padding:6px 0">Todavía no se cuenta el efectivo (pestaña Efectivo).</div>'
            : fila('Efectivo contado', dif === 0 ? 'cuadra' : dif < 0 ? 'FALTA ' + clp(-dif) : 'SOBRA ' + clp(dif), cont)}`); })()}
      ${plg('folios', 'Folios', v.detallados + ' de ' + v.documentos + ' detallados', `
        <div class="seg" id="dfl" style="margin:2px 0 8px">${[['pend', 'Por detallar (' + pend.length + ')'], ['det', 'Detallados'], ['cred', 'Crédito (' + credN.length + ')'], ['todos', 'Todos']].map(x =>
          `<button type="button" data-f="${x[0]}" class="${filtro === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div>
        ${filtro === 'cred' ? `<div class="muted" style="margin:0 0 8px"><b>${credN.length}</b> folio${credN.length === 1 ? '' : 's'} a crédito · ${clp(credTot)}</div>` : ''}
        ${folios.length ? folios.map(f => `<div class="dfolio ${f.estado === 'DETALLADO' ? '' : 'pend'}">
          <div class="row"><span class="grow"><b>${esc(f.cliente)}</b> <span class="muted">${esc(f.tipo)} ${esc(f.folio)}</span>${f.rut ? `<span class="rutl">RUT ${esc(f.rut)}</span>` : ''}</span><b>${clp(f.total)}</b></div>
          <div class="muted">${f.estado === 'DETALLADO' ? f.pagos.map(p => esc(textoPago(p)) + (f.pagos.length > 1 ? ' ' + clp(p.monto) : '')).join(' + ')
            + (f.descAprob ? ' · descuento ' + clp(f.descAprob) : '') + (f.detalladoPor ? ' · por ' + esc(f.detalladoPor.split(' ')[0]) : '')
            : f.descPend ? 'Descuento esperando autorización' : 'Por detallar'}</div>${movSC(f)}</div>`).join('') : '<div class="muted" style="padding:6px 0">No hay folios en este filtro.</div>'}`)}
      ${v.kilos && v.kilos.detalle.length && v.vendedor !== 'HELADOS' ? plg('kilos', 'Diferencia de kilos', (v.kilos.diferencia > 0 ? '+' : '') + kg(v.kilos.diferencia) + ' kg · ' + (v.kilos.diferenciaPesos > 0 ? 'faltante ' : 'sobrante ') + clp(Math.abs(v.kilos.diferenciaPesos)), `
        ${v.sinRetorno ? `<p class="muted" style="margin:6px 0">Falta registrar el retorno de ${v.sinRetorno} producto(s): la diferencia es provisoria.</p>` : ''}
        ${v.kilos.detalle.map(d => fila(esc(d.producto), `sale ${kg(d.salida)} − vuelve ${kg(d.retorno)} − factura ${kg(d.facturado)} = ${d.diferencia > 0 ? '+' : ''}${kg(d.diferencia)} kg × ${clp(d.precio)}`, d.monto)).join('')}`) : ''}
      ${Object.keys(v.transf).map(b => sec('Transferencias ' + b, v.transf[b].length, v.transf[b].reduce((a, x) => a + x.monto, 0),
        v.transf[b].map(x => fila(conRut(x), esc(x.origen), x.monto)).join(''))).join('')}
      ${sec('Cheques', v.cheques.length, t.cheques, v.cheques.map(x => fila(conRut(x), esc([x.numero ? 'N° ' + x.numero : '', nombreBanco(x.banco), x.momento +
        (x.fechaCheque ? ' ' + x.fechaCheque.split('-').reverse().join('-') : '')].filter(Boolean).join(' · ')), x.monto)).join(''))}
      ${sec('Cobranza', v.cobranza.length, v.cobranza.reduce((a, x) => a + x.monto, 0), v.cobranza.map(x => fila(conRut(x),
        esc((x.folio ? 'Folio ' + x.folio + ' · ' : '') + textoPago(x)), x.monto)).join(''))}
      ${sec('Gastos', v.gastos.length, t.gastos, v.gastos.map(x => fila(esc(x.concepto), esc(x.respaldo ? 'Boleta ' + x.respaldo : ''), x.monto)).join(''))}
      ${sec('Depósitos de efectivo', v.depositos.length, t.depositos, v.depositos.map(x => fila(esc(x.banco), esc(x.referencia ? 'Op. ' + x.referencia : ''), x.monto)).join(''))}`;
    $$('details[data-k]', ov).forEach(d => d.addEventListener('toggle', () => { d.open ? ab.add(d.dataset.k) : ab.delete(d.dataset.k); }));
    $$('[data-sala]', ov).forEach(b => b.onclick = () => mover(b.dataset.sala, 'SALA', b));
    $$('[data-otro]', ov).forEach(x => x.onchange = () => { if (x.value) mover(x.dataset.otro, x.value, x); });
    $('#dfl', ov) && ($('#dfl', ov).onclick = e => { const b = e.target.closest('[data-f]'); if (b) { filtro = b.dataset.f; pintar(); } });
  };
  pintar();
  $('.foot', ov).innerHTML = `${pend.length ? '<button class="btn ghost" id="dDet">Detallar pendientes</button>' : ''}<span class="grow"></span>
    <button class="btn ghost" id="cx">Cerrar</button>${S.sess.rol === 'GERENCIA' ? '' : '<button class="btn ghost" id="dXls">Descargar Excel</button>'}<button class="btn cu" id="dImp">Imprimir inspección</button>`;
  $('#cx', ov).onclick = cerrar;
  $('#dImp', ov).onclick = () => imprimirInspeccion(usuario);
  // v383: Excel (borrador) con solo la hoja de este vendedor, con lo que lleva hasta ahora
  if ($('#dXls', ov)) $('#dXls', ov).onclick = async e => {
    const fin = botonOcupado(e.currentTarget, 'Armando…');
    try { const r = await api('vistaPreviaVendedor', S.sess.token, S.fecha, usuario); if (r && r.url) window.open(r.url, '_blank'); else toast('No se pudo armar el Excel.', true); }
    catch (x) { toast(x.message || 'No se pudo armar el Excel.', true); }
    fin();
  };
  if ($('#dDet', ov)) $('#dDet', ov).onclick = () => { ov.remove(); S.vend = usuario; S.filtro = 'pend'; ir('folios'); };
}

/** Hoja de inspección para imprimir (o guardar como PDF): una por vendedor, con RESUMEN y DETALLE y un cuadrado para marcar en cada línea.
 *  El Total rendición (resumen, por forma de pago) y el Total detalle (por origen) dan siempre la misma cifra. */
async function imprimirInspeccion(usuario) {
  let r; try { r = await api('getInspeccion', S.sess.token, S.fecha, usuario); } catch (e) { return; }
  if (!r.vendedores.length) return toast('No hay vendedores con movimientos este día.', true);
  const fc = r.fecha.split('-').reverse().join('-');
  const sum = xs => xs.reduce((a, x) => a + x.monto, 0);
  const mm = n => (n < 0 ? '−' : '') + clp(Math.abs(n));
  const CK = '<td class="ck"><i></i></td>', SINCK = '<td class="ck"></td>';
  const fechaCorta = f => f ? f.split('-').reverse().join('-') : '';
  const tipoTd = x => x.tipo === 'COBRANZA' ? '<td class="tp"><b>COBRANZA</b></td>' : '<td class="tp g">Venta</td>';
  const refOrigen = o => String(o).replace(/^Cobranza folio /, 'Folio ');
  // fila de suma (resumen y líneas sueltas del detalle)
  const suma = (lab, nota, monto, check, cls) => `<tr class="${cls || ''}"><td>${lab}</td><td class="g nt">${nota || ''}</td><td class="m">${mm(monto)}</td>${check ? CK : SINCK}</tr>`;
  const bloque = (titulo, total, nota, filas, pie, cols, largo) => `<div class="blk${largo ? ' lg' : ''}"><div class="ibt"><span><b>${titulo}</b>${nota ? ' <small>' + nota + '</small>' : ''}</span><b class="m">${clp(total)}</b></div>
    <table class="d"><colgroup>${cols}</colgroup>${filas}</table>${pie || ''}</div>`;
  // anchos de columna (la primera, el cliente, ocupa lo que sobra)
  const COLS_TR = '<col><col style="width:3.1cm"><col style="width:2.9cm"><col style="width:2.6cm"><col style="width:2.5cm"><col style="width:15pt">';
  const COLS_CH = '<col><col style="width:3.1cm"><col style="width:2.6cm"><col style="width:2.5cm"><col style="width:15pt">';
  const COLS_CB = '<col><col style="width:3.1cm"><col style="width:2.5cm"><col style="width:3.9cm"><col style="width:2.5cm"><col style="width:15pt">';
  const COLS_VT = '<col><col style="width:3.1cm"><col style="width:3cm"><col style="width:2.5cm"><col style="width:15pt">';
  const COLS_DP = '<col><col style="width:5.4cm"><col style="width:2.6cm"><col style="width:15pt">';
  const COLS_GA = '<col><col style="width:2.6cm"><col style="width:15pt">';

  const html = r.vendedores.map(v => {
    const t = v.totales;
    const bancos = Object.keys(v.transf).filter(b => v.transf[b].length);
    const tb = {}; bancos.forEach(b => tb[b] = sum(v.transf[b]));
    const transfTot = sum(bancos.map(b => ({ monto: tb[b] })));
    const dev = t.devoluciones || 0, efTotal = t.efVentas + t.efCob, gas = t.gastos || 0, rep = t.reposicion || 0, aEntregar = efTotal - dev - gas - t.depositos;
    const chCob = t.cheques - t.chequesVenta;                       // cheques recibidos por cobranza (no son venta del día)
    const subtotal = aEntregar + rep + t.depositos + transfTot + chCob, total = subtotal + t.creditoTotal;
    const cobEf = t.efCob, cobCh = sum(v.cobranza.filter(x => x.forma === 'CHEQUE'));
    const cobTr = sum(v.cobranza.filter(x => x.forma === 'TRANSFERENCIA' || x.forma === 'DEP_EFECTIVO'));

    // v343: hoja simple — resumen corto y, abajo, los movimientos del día (ventas, transferencias por banco, cheques, cobranza, gastos)
    const resumen = [
      suma('Efectivo', `ventas ${clp(t.efVentas)} + cobranza ${clp(t.efCob)}`, efTotal, false),
      dev ? suma('(−) Devoluciones', 'merma / reproceso', -dev, false) : '',
      gas ? suma('(−) Gastos', `${v.gastos.length} gasto${v.gastos.length === 1 ? '' : 's'} · cubiertos con la plata de la ruta`, -gas, false) : '',
      t.depositos ? suma('(−) Depositado', 'ya está en el banco', -t.depositos, false) : '',
      suma('Entrega en mano', '', aEntregar, true, 'sub'),
      rep ? suma('(+) Repuesto desde caja chica', 'gastos de este día', rep, true) : '',
      t.depositos ? suma('Depósitos de efectivo', 'en el banco', t.depositos, true) : '',
      ...bancos.map(b => suma('Transferencias ' + b, '', tb[b], true)),
      chCob ? suma('Cheques de cobranza', '', chCob, true) : '',
      suma('Crédito', t.chequesVenta ? `incluye cheques de ventas ${clp(t.chequesVenta)}` : '', t.creditoTotal, true),
      suma('Total rendición', '', total, false, 'tot')].join('');

    const transfHtml = bancos.map(b => {
      const xs = v.transf[b].slice().sort((p, q) => (p.tipo === 'COBRANZA') - (q.tipo === 'COBRANZA'));
      return xs.length ? bloque('Transferencias ' + b, tb[b], `${xs.length} transferencia${xs.length === 1 ? '' : 's'}`, xs.map(x => `<tr><td>${esc(x.cliente)}</td><td class="g">${esc(x.rut)}</td><td class="g">${esc(refOrigen(x.origen))}</td>${tipoTd(x)}<td class="m">${clp(x.monto)}</td>${CK}</tr>`).join(''), '', COLS_TR) : '';
    }).join('');
    const chequesHtml = v.cheques.length ? bloque('Cheques recibidos', t.cheques, `${v.cheques.length} cheque${v.cheques.length === 1 ? '' : 's'} · los de ventas cuentan como crédito hasta cobrarse`, v.cheques.slice().sort((p, q) => (p.tipo === 'COBRANZA') - (q.tipo === 'COBRANZA')).map(x =>
      `<tr><td>${esc(x.cliente)}<small>${esc([refOrigen(x.origen), x.numero ? 'N° ' + x.numero : '', nombreBanco(x.banco), x.fechaCheque ? fechaCorta(x.fechaCheque) + ' (' + String(x.momento || '').toLowerCase() + ')' : ''].filter(Boolean).join(' · '))}</small></td><td class="g">${esc(x.rut)}</td>${tipoTd(x)}<td class="m">${clp(x.monto)}</td>${CK}</tr>`).join(''), '', COLS_CH) : '';
    const cobHtml = v.cobranza.length ? bloque('Cobranza', sum(v.cobranza), `${v.cobranza.length} pago${v.cobranza.length === 1 ? '' : 's'} de clientes`, v.cobranza.map(x =>
      `<tr><td>${esc(x.cliente)}</td><td class="g">${esc(x.rut)}</td><td class="g">${x.folio ? 'Folio ' + esc(x.folio) : ''}</td><td class="fp ${x.forma === 'EFECTIVO' ? '' : 'g'}">${x.forma === 'EFECTIVO' ? '<b>Efectivo</b>' : esc(textoPago(x))}</td><td class="m">${clp(x.monto)}</td>${CK}</tr>`).join(''),
      `<div class="pie"><b>en efectivo ${clp(cobEf)}</b> · en transferencia ${clp(cobTr)} · en cheque ${clp(cobCh)} · solo el efectivo entra a «Entrega en mano»</div>`, COLS_CB) : '';
    const depHtml = v.depositos.length ? bloque('Depósitos de efectivo', t.depositos, 'ya están dentro del efectivo', v.depositos.map(x =>
      `<tr><td>${esc(x.banco)}</td><td class="g">${x.referencia ? 'Op. ' + esc(x.referencia) : ''}</td><td class="m">${clp(x.monto)}</td>${CK}</tr>`).join(''), '', COLS_DP) : '';
    const devHtml = (v.devoluciones || []).length ? bloque('Devoluciones (merma / reproceso)', dev, 'se descuentan del efectivo', v.devoluciones.map(x =>
      `<tr><td>${esc(x.producto)}<small>${esc((x.tipo === 'MERMA' ? 'Merma' : 'Reproceso') + ' · ' + x.cantidad + (x.unidad === 'UN' ? ' un' : ' kg'))}</small></td><td class="g">${esc(x.cliente || 'sin cliente')}${x.enFolio ? '<small>ya está en la NC del folio</small>' : ''}</td><td class="m">${x.enFolio ? '—' : clp(x.monto)}</td>${CK}</tr>`).join(''), '', COLS_DP) : '';
    // ventas del día: todos los folios, en orden de número, con su forma de pago
    const formaTxt = f => {
      const ps = f.pagos || [];
      if (!ps.length) return '<span class="g">Sin detallar</span>';
      return ps.map(p => (p.forma === 'EFECTIVO' ? '<b>Efectivo</b>' : p.forma === 'NOTA_CREDITO' ? 'Nota de crédito' : p.forma === 'CREDITO' ? 'Crédito' : p.forma === 'CHEQUE' ? 'Cheque' : esc(textoPago(p)).replace(/^Cheque.*/, 'Cheque')) + (ps.length > 1 ? ' ' + clp(p.monto) : '')).join(' + ');
    };
    const porForma = {}, nomForma = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', DEP_EFECTIVO: 'Transferencia', CHEQUE: 'Cheque', CREDITO: 'Crédito', NOTA_CREDITO: 'Notas de crédito' };
    v.folios.forEach(f => (f.pagos || []).forEach(p => { const k = nomForma[p.forma] || p.forma; porForma[k] = (porForma[k] || 0) + p.monto; }));
    const foliosOrd = v.folios.slice().sort((p, q) => String(p.folio).localeCompare(String(q.folio), undefined, { numeric: true }));
    const COLS_FV = '<col style="width:3.1cm"><col><col style="width:3cm"><col style="width:3.5cm"><col style="width:2.3cm"><col style="width:15pt">';
    const ventasHtml = v.folios.length ? bloque('Ventas del día', t.ventaDocs != null ? t.ventaDocs : sum(v.folios.map(f => ({ monto: f.total }))), `${v.folios.length} documento${v.folios.length === 1 ? '' : 's'}`,
      foliosOrd.map(f => `<tr><td class="g">${esc(f.tipo)} ${esc(f.folio)}</td><td>${esc(f.cliente)}</td><td class="g">${esc(f.rut)}</td><td class="fp">${formaTxt(f)}</td><td class="m">${clp(f.total)}</td>${CK}</tr>`).join(''),
      `<div class="pie">${Object.keys(porForma).map(k => `${k} <b>${clp(porForma[k])}</b>`).join(' · ')}</div>`, COLS_FV, true) : '';
    const gastosHtml = v.gastos.length ? bloque('Gastos', gas, `${v.gastos.length} gasto${v.gastos.length === 1 ? '' : 's'}`, v.gastos.map(x =>
      `<tr><td>${esc(x.concepto)}${x.nota ? `<small>${esc(x.nota)}</small>` : ''}</td><td class="m">${clp(x.monto)}</td>${CK}</tr>`).join(''),
      gas > rep ? `<div class="pie">Falta reponer <b>${clp(gas - rep)}</b> · lo repone la caja chica${rep ? ' (repuesto ' + clp(rep) + ')' : ''}</div>` : '', COLS_GA) : '';

    return `<section class="ins">
      <div class="hd"><div><b class="n">${esc(v.nombre)}</b><small>Inspección de rendición · Cecinas Naranjo</small></div>
        <div class="r"><b>${fc}</b><small>${v.terminal ? 'Terminal ' + esc(v.terminal) : ''}</small></div></div>
      ${v.porDia && v.porDia.length ? `<table class="s sp">${v.porDia.map(x => suma(fechaCortaTxt(x.fecha), x.documentos + ' docs · efectivo ' + clp(x.efVentas + x.efCob), x.venta, false)).join('')}${suma('Total de los días', 'se rinde junto', v.porDia.reduce((a, x) => a + x.venta, 0), false, 'tot')}</table>` : ''}
      <h3>RESUMEN</h3><table class="s">${resumen}</table>
      ${ventasHtml}${transfHtml}${chequesHtml}${cobHtml}${devHtml}${depHtml}${gastosHtml}
      <div class="firmas2"><div>Firma vendedor</div><div>Firma encargada</div></div>
      <div class="ft">${esc(v.nombre)} · ${fc} · generado ${esc(r.generado)}</div></section>`;
  }).join('');
  let box = $('#imprimir');
  if (!box) { box = document.createElement('div'); box.id = 'imprimir'; document.body.appendChild(box); }
  box.innerHTML = html;
  const titulo = document.title;
  document.title = 'Inspección ' + (usuario ? r.vendedores[0].nombre : 'vendedores') + ' ' + fc;
  setTimeout(() => { window.print(); setTimeout(() => { document.title = titulo; }, 500); }, 60);
}

/* ============ DEUDORES POR VENDEDOR (v312) ============ */
/** Arma {vendedor → clientes[]} con prioridad: primero lo vencido (más días de atraso), luego lo más antiguo y de más monto. */
function armarDeudores(pc) {
  const plazoPol = neto => neto > 300000 ? 28 : neto > 120000 ? 21 : neto > 60000 ? 14 : 7;
  const vs = {};
  (pc.clientes || []).filter(c => !c.supermercado && !c.distribuidor).forEach(c => c.facturas.forEach(f => {
    const v = f.vendedor || 'Sin vendedor', plazo = Number(c.condicion) > 0 ? Number(c.condicion) : plazoPol((f.total || f.saldo) / 1.19), atraso = (Number(f.dias) || 0) - plazo;
    const o = (vs[v] = vs[v] || {})[c.clave] = (vs[v] || {})[c.clave] || { cliente: c.cliente, rut: c.rut, deuda: 0, vencido: 0, atrasoMax: -999, diasMax: 0, facturas: [] };
    o.deuda += f.saldo; if (atraso > 0) o.vencido += f.saldo; o.atrasoMax = Math.max(o.atrasoMax, atraso); o.diasMax = Math.max(o.diasMax, Number(f.dias) || 0);
    o.facturas.push({ tipo: f.tipo, folio: f.folio, fecha: f.fecha, dias: Number(f.dias) || 0, saldo: f.saldo, atraso, cheque: f.cheque });
  }));
  return Object.keys(vs).sort().map(v => {
    const cl = Object.keys(vs[v]).map(k => vs[v][k]).sort((a, b) => (b.vencido > 0) - (a.vencido > 0) || b.atrasoMax - a.atrasoMax || b.deuda - a.deuda);
    cl.forEach(c => c.facturas.sort((a, b) => b.dias - a.dias));
    return { vendedor: v, clientes: cl, deuda: cl.reduce((a, c) => a + c.deuda, 0), vencido: cl.reduce((a, c) => a + c.vencido, 0) };
  });
}
/* v347: Historial de créditos (oficina): todas las facturas a crédito con sus pagos y la comparación con la planilla de control */
/** v458: detalle de la cobranza de un día en Excel (lo que se ve en pantalla, con filtro de vendedor/búsqueda). */
function descargarCobranzaDia(rows, fecha) {
  const nmv = u => ((S.cat.vendedores || []).find(x => x.usuario === u) || {}).nombre || u;
  const xs = rows.slice().sort((a, b) => String(nmv(a.vendedor)).localeCompare(String(nmv(b.vendedor)), 'es') || String(a.cliente).localeCompare(String(b.cliente), 'es'));
  const cab = ['Fecha', 'Vendedor', 'Cliente', 'RUT', 'Folio que paga', 'Monto', 'Forma de pago', 'Banco', 'N° cheque', 'Fecha del cheque', 'Titular cheque', 'Registró', 'Se rinde el'];
  const filas = xs.map(r => [fecha, nmv(r.vendedor), r.cliente, r.rut || '', r.folio, Math.round(r.monto), FL[r.forma] || r.forma, r.banco || '', r.cheque_numero || '', r.cheque_fecha || '', r.cheque_titular || '', r.por || '', r.rinde || '']);
  const wb = XLSX.utils.book_new(), n = filas.length;
  const ws = XLSX.utils.aoa_to_sheet([cab].concat(filas, [['', '', '', 'TOTAL', '', { t: 'n', f: n ? `SUM(F2:F${n + 1})` : '0', v: xs.reduce((a, r) => a + Math.round(r.monto), 0) }]]));
  ws['!cols'] = [12, 22, 38, 13, 12, 12, 14, 12, 12, 14, 22, 20, 12].map(w => ({ wch: w })); ws['!autofilter'] = { ref: 'A1:M' + (n + 1) };
  XLSX.utils.book_append_sheet(wb, ws, 'COBRANZA');
  const por = {}, pv = {};
  xs.forEach(r => { const f = (FL[r.forma] || r.forma) + (r.banco ? ' ' + r.banco : ''); por[f] = por[f] || { n: 0, m: 0 }; por[f].n++; por[f].m += Math.round(r.monto);
    const v = nmv(r.vendedor); pv[v] = pv[v] || { n: 0, m: 0 }; pv[v].n++; pv[v].m += Math.round(r.monto); });
  const tot = xs.reduce((a, r) => a + Math.round(r.monto), 0);
  const res = [['POR FORMA DE PAGO', 'Pagos', 'Monto']].concat(Object.keys(por).map(k => [k, por[k].n, por[k].m]), [['TOTAL', n, tot], [], ['POR VENDEDOR', 'Pagos', 'Monto']], Object.keys(pv).map(k => [k, pv[k].n, pv[k].m]), [['TOTAL', n, tot]]);
  const w2 = XLSX.utils.aoa_to_sheet(res); w2['!cols'] = [{ wch: 28 }, { wch: 8 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, w2, 'RESUMEN');
  XLSX.writeFile(wb, 'Cobranza ' + fecha + '.xlsx');
}

async function vHistCred(m) {
  const r = await api('historialCreditos', S.sess.token);
  const H = S.hc = S.hc || { est: '', cmp: '', vend: '', canal: '', tipo: '', q: '', lim: 150, desde: '', hasta: '', dias: '' };
  const F = r.filas.map(f => Object.assign({}, f, {
    ant: (f.pagos || []).some(p => p.anterior), est: f.soloPlanilla ? 'pagada' : f.saldo <= 0 ? 'pagada' : f.pagado > 0 ? 'parcial' : 'pendiente',
    esp: String(f.estadoPlanilla) === 'PAGADO' ? 0 : f.montoPlanilla,
    cmp: !f.enPlanilla ? 'solo' : (f.saldo === (String(f.estadoPlanilla) === 'PAGADO' ? 0 : f.montoPlanilla) ? 'calza' : 'dif') }));
  const vends = [...new Set(F.map(f => f.vendedor).filter(Boolean))].sort();
  const nom = f => (String(f.tipo || '').replace(' Electrónica', '') + ' ' + f.folio).trim();
  const verHoja = html => { const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body">${html}<div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn ghost" type="button" id="hvX">Cerrar</button></div></div></div>`;
    document.body.appendChild(ov); const cerrar = () => cerrarHoja(ov); $('#hvX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); }; };
  const ESTL = { pagada: 'Pagada', parcial: 'Con abono', pendiente: 'Pendiente' };
  render(m, `<h2>Historial de créditos</h2>
    <div class="kpis" id="hck"></div>
    <div class="card" style="margin:12px 0"><b>Comparación con la planilla de control</b>
      <div class="muted" id="hcp" style="margin-top:4px"></div></div>
    <details class="mas"><summary>Cómo van por mes de emisión</summary><div class="tw" id="hcm" style="margin-top:8px"></div></details>
    <div class="row" style="margin:14px 0 8px;flex-wrap:wrap;gap:8px">
      <input class="in grow" id="hq" placeholder="Buscar cliente, RUT o folio" style="min-width:200px" value="${esc(H.q)}">
      <select class="in" id="he" style="width:auto"><option value="">Todos los estados</option><option value="pendiente">Pendientes</option><option value="parcial">Con abono</option><option value="pagada">Pagadas</option><option value="ant">Con pago anterior a la factura</option></select>
      <select class="in" id="hm" style="width:auto"><option value="">Todo vs planilla</option><option value="calza">Calzan con la planilla</option><option value="dif">Distintos de la planilla</option><option value="solo">No están en la planilla</option></select>
      <select class="in" id="hv" style="width:auto"><option value="">Todos los vendedores</option>${vends.map(v => `<option>${esc(v)}</option>`).join('')}</select>
      <select class="in" id="ht" style="width:auto"><option value="">Crédito y cheques</option><option value="cred">Solo crédito (sin cheques)</option><option value="chq">Solo cheques</option></select>
      <select class="in" id="hc" style="width:auto"><option value="">Clientes, super y distrib.</option><option value="C">Solo clientes</option><option value="S">Solo supermercados</option><option value="D">Solo distribuidores</option></select>
      <button class="btn ghost sm" id="hd">Descargar CSV</button><button class="btn cu sm" id="hx">Descargar Excel</button></div>
    <div class="row" style="margin:0 0 8px;flex-wrap:wrap;gap:8px;align-items:center"><span class="muted">Emitidas entre</span>
      <input class="in" type="date" id="hdd" style="width:auto" value="${esc(H.desde)}"><span class="muted">y</span><input class="in" type="date" id="hdh" style="width:auto" value="${esc(H.hasta)}">
      <select class="in" id="hdi" style="width:auto"><option value="">Cualquier antigüedad</option><option value="8">Con saldo hace más de 7 días</option><option value="15">Con saldo hace más de 14 días</option><option value="31">Con saldo hace más de 30 días</option><option value="61">Con saldo hace más de 60 días</option></select>
      <button class="btn ghost sm" id="hlp" type="button">Limpiar filtros</button></div>
    <div class="muted" id="hn" style="margin-bottom:6px"></div>
    <div class="tw" id="hl"></div>`);
  $('#hdi').value = H.dias; $('#he').value = H.est; $('#hm').value = H.cmp; $('#hv').value = H.vend; $('#hc').value = H.canal; $('#ht').value = H.tipo;
  const suma = (xs, k) => xs.reduce((a, x) => a + x[k], 0);
  const filtrar = () => { const q = normTxt(H.q), qd = H.q.replace(/\W/g, '').toLowerCase();
    return F.filter(f => (!H.est || (H.est === 'ant' ? f.ant : f.est === H.est)) && (!H.cmp || f.cmp === H.cmp) && (!H.vend || f.vendedor === H.vend) && (!H.canal || f.canal === H.canal) && (!H.tipo || (H.tipo === 'chq') === !!f.cheque) && (!H.desde || String(f.fecha) >= H.desde) && (!H.hasta || String(f.fecha) <= H.hasta) && (!H.dias || (f.saldo > 0 && f.dias >= +H.dias)) &&
      (!q || normTxt(f.cliente).indexOf(q) >= 0 || (qd && (String(f.rut).replace(/\W/g, '').toLowerCase().indexOf(qd) >= 0 || String(f.folio).indexOf(qd) >= 0)))); };
  const resumen = () => {
    const xs = filtrar();
    $('#hck').innerHTML = `<div><span>Emitido a crédito</span><b>${clp(suma(xs, 'credito'))}</b></div><div><span>Ya cobrado</span><b>${clp(suma(xs, 'pagado'))}</b></div><div><span>Por cobrar</span><b>${clp(suma(xs, 'saldo'))}</b></div>${H.tipo ? '' : `<div><span>De eso: crédito</span><b>${clp(suma(xs.filter(f => !f.cheque), 'saldo'))}</b></div><div><span>De eso: en cheques</span><b>${clp(suma(xs.filter(f => f.cheque), 'saldo'))}</b></div>`}<div><span>% cobrado</span><b>${suma(xs, 'credito') ? Math.round(100 * suma(xs, 'pagado') / suma(xs, 'credito')) : 0}%</b></div>`;
    const pl = r.planilla, dif = pl.monto - pl.saldoApp, nCalza = F.filter(f => f.cmp === 'calza').length, nDif = F.filter(f => f.cmp === 'dif').length, nSolo = F.filter(f => f.cmp === 'solo').length;
    $('#hcp').innerHTML = pl.documentos ? `Planilla${r.cargado ? ' (última carga ' + esc(String(r.cargado).slice(0, 10)) + ')' : ''}: <b>${pl.documentos}</b> documentos abiertos por <b>${clp(pl.monto)}</b>. La app hoy dice que de eso se debe <b>${clp(pl.saldoApp)}</b>${dif ? ` (<b>${clp(dif)}</b> ya cobrados en la app desde la carga)` : ''}.<br>
      <span class="chip ok">${nCalza} calzan</span> <span class="chip ${nDif ? 'warn' : 'ok'}">${nDif} distintos</span> <span class="chip cu">${nSolo} solo en la app</span>${r.abonos ? ` <span class="chip warn">Abonos sin factura: ${clp(r.abonos)}</span>` : ''}` : 'No hay una planilla de créditos cargada (Importar Mi DTE → Control de crédito).';
    const mes = {}; F.forEach(f => { const k = String(f.fecha).slice(0, 7), o = mes[k] = mes[k] || { n: 0, c: 0, p: 0, s: 0 }; o.n++; o.c += f.credito; o.p += f.pagado; o.s += f.saldo; });
    $('#hcm').innerHTML = `<table><thead><tr><th>Mes</th><th class="r">Docs</th><th class="r">Emitido</th><th class="r">Cobrado</th><th class="r">Por cobrar</th><th class="r">% cobrado</th></tr></thead><tbody>${Object.keys(mes).sort().reverse().map(k => { const o = mes[k]; return `<tr><td>${k.split('-').reverse().join('-')}</td><td class="r">${o.n}</td><td class="r">${clp(o.c)}</td><td class="r">${clp(o.p)}</td><td class="r">${clp(o.s)}</td><td class="r">${o.c ? Math.round(100 * o.p / o.c) : 0}%</td></tr>`; }).join('')}</tbody></table>`;
    const orden = xs.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(a.cliente).localeCompare(String(b.cliente)));
    $('#hn').textContent = xs.length + ' documento' + (xs.length === 1 ? '' : 's') + (orden.length > H.lim ? ' · mostrando ' + H.lim : '');
    const cmpTxt = f => f.cmp === 'solo' ? '<span class="chip cu">Solo en la app</span>' : f.cmp === 'calza' ? '<span class="chip ok">Calza</span>' : `<span class="chip warn">Planilla ${clp(f.esp)} · app ${clp(f.saldo)}</span>`;
    $('#hl').innerHTML = orden.length ? `<table><thead><tr><th>Fecha</th><th>Cliente</th><th>Documento</th><th>Vendedor</th><th class="r">Crédito</th><th class="r">Cobrado</th><th class="r">Por cobrar</th><th>Estado</th><th>Planilla</th></tr></thead><tbody>${orden.slice(0, H.lim).map((f, i) => `<tr data-i="${i}" style="cursor:pointer">
      <td>${fcorta(f.fecha)}</td><td>${esc(f.cliente)}<div class="muted">${esc(f.rut || 'sin RUT')}</div></td><td>${esc(nom(f))} ${f.cheque ? '<span class="chip warn">Cheque</span>' : ''}</td><td>${esc(f.vendedor)}</td>
      <td class="r">${clp(f.credito)}</td><td class="r">${clp(f.pagado)}</td><td class="r"><b>${clp(f.saldo)}</b></td>
      <td><span class="chip ${f.est === 'pagada' ? 'ok' : f.est === 'parcial' ? 'warn' : f.dias > 30 ? 'bad' : 'cu'}">${ESTL[f.est]}</span>${f.est !== 'pagada' ? `<div class="muted">${f.dias} días</div>` : ''}${f.ant ? '<div><span class="chip warn">Pago anterior a la factura</span></div>' : ''}</td><td>${cmpTxt(f)}</td></tr>`).join('')}</tbody></table>
      ${orden.length > H.lim ? '<div style="text-align:center;margin:10px"><button class="btn ghost sm" id="hmas">Ver más</button></div>' : ''}` : '<div class="empty">No hay documentos con ese filtro.</div>';
    if ($('#hmas')) $('#hmas').onclick = () => { H.lim += 150; resumen(); };
    $$('#hl tbody tr').forEach(tr => tr.onclick = () => { const f = orden[+tr.dataset.i];
      const pg = f.pagos.length ? f.pagos.map(p => `<tr><td>${fcorta(p.fecha)}</td><td>${esc(String(p.forma).replace('_', ' ').toLowerCase())}${p.anterior ? ' <span class="chip warn">antes de la factura</span>' : ''}</td><td class="r">${clp(p.monto)}</td></tr>`).join('') : '<tr><td colspan="3" class="muted">Sin pagos registrados en la app.</td></tr>';
      verHoja(`<h3>${esc(f.cliente)}</h3><div class="muted">${esc(nom(f))} · ${fcorta(f.fecha)} · ${esc(f.vendedor)}${f.origen === 'CARGA' ? ' · viene de la planilla' : ''}</div>
        <div class="kpis" style="margin:10px 0"><div><span>Crédito</span><b>${clp(f.credito)}</b></div><div><span>Cobrado</span><b>${clp(f.pagado)}</b></div><div><span>Por cobrar</span><b>${clp(f.saldo)}</b></div></div>
        <table><thead><tr><th>Fecha</th><th>Forma</th><th class="r">Monto</th></tr></thead><tbody>${pg}</tbody></table>
        <p class="muted" style="margin-top:10px">${f.cmp === 'solo' ? 'No aparece en la planilla de control.' : 'Planilla: ' + (f.esp ? 'abierta por ' + clp(f.esp) : 'marcada como pagada') + (f.estadoPlanilla ? ' (' + esc(f.estadoPlanilla) + ')' : '')}${f.obs ? ' · ' + esc(f.obs) : ''}</p>`); });
  };
  let tq; $('#hq').oninput = () => { clearTimeout(tq); tq = setTimeout(() => { H.q = $('#hq').value; H.lim = 150; resumen(); }, 200); };
  [['#he', 'est'], ['#ht', 'tipo'], ['#hm', 'cmp'], ['#hv', 'vend'], ['#hc', 'canal'], ['#hdd', 'desde'], ['#hdh', 'hasta'], ['#hdi', 'dias']].forEach(([id, k]) => $(id).onchange = () => { H[k] = $(id).value; H.lim = 150; resumen(); });
  $('#hlp').onclick = () => { S.hc = null; ir('histcred', true); };
  $('#hx').onclick = async () => { try { await cargarXLSX(); descargarHistCred(filtrar(), r.hoy); toast('Excel descargado'); } catch (e) { errorApi(e); } };
  $('#hd').onclick = () => {
    const c = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"', xs = filtrar().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(a.cliente).localeCompare(String(b.cliente)));
    const filas = [['Fecha', 'Cliente', 'RUT', 'Documento', 'Vendedor', 'Crédito', 'Cobrado', 'Por cobrar', 'Estado', 'Tipo de deuda', 'En planilla', 'Monto planilla abierto', 'Comparación']].concat(xs.map(f =>
      [f.fecha, f.cliente, f.rut, nom(f), f.vendedor, f.credito, f.pagado, f.saldo, ESTL[f.est], f.cheque ? 'Cheque' : 'Crédito', f.enPlanilla ? 'Sí' : 'No', f.esp, { calza: 'Calza', dif: 'Distinto', solo: 'Solo en la app' }[f.cmp]]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + filas.map(l => l.map(c).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'Historial de créditos ' + r.hoy + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  resumen();
}

/** v458: Excel del historial de créditos con lo filtrado: una fila por documento, abonos en columnas y resumen por cliente. */
function descargarHistCred(xs, hoy) {
  const ESTX = { pagada: 'Pagada', parcial: 'Con abono', pendiente: 'Pendiente' };
  xs = xs.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(a.cliente).localeCompare(String(b.cliente), 'es') || String(a.folio).localeCompare(String(b.folio), 'es', { numeric: true }));
  const nab = Math.max(1, ...xs.map(f => (f.pagos || []).length)), n = xs.length;
  const cab = ['Fecha', 'Cliente', 'RUT', 'Documento', 'Folio', 'Vendedor', 'Crédito', 'Cobrado', 'Por cobrar', 'Estado', 'Días', 'Tipo de deuda']
    .concat(Array.from({ length: nab }, (_, i) => ['Abono ' + (i + 1) + ' fecha', 'Abono ' + (i + 1) + ' forma', 'Abono ' + (i + 1) + ' monto']).flat());
  const filas = xs.map(f => [f.fecha, f.cliente, f.rut || '', String(f.tipo || '').replace(' Electrónica', ''), f.folio, f.vendedor, Math.round(f.credito), Math.round(f.pagado), Math.round(f.saldo), ESTX[f.est], f.saldo > 0 ? f.dias : '', f.cheque ? 'Cheque' : 'Crédito']
    .concat(Array.from({ length: nab }, (_, i) => { const p = (f.pagos || [])[i]; return p ? [p.fecha, String(p.forma).replace('_', ' ').toLowerCase(), Math.round(p.monto)] : ['', '', '']; }).flat()));
  const wb = XLSX.utils.book_new(), sm = c => ({ t: 'n', f: n ? `SUM(${c}2:${c}${n + 1})` : '0' });
  const ws = XLSX.utils.aoa_to_sheet([cab].concat(filas, [['', '', '', '', '', 'TOTAL', sm('G'), sm('H'), sm('I')]]));
  ws['!cols'] = cab.map((h, i) => ({ wch: i === 1 ? 38 : i === 2 ? 13 : 12 })); ws['!autofilter'] = { ref: 'A1:' + XLSX.utils.encode_col(cab.length - 1) + (n + 1) };
  XLSX.utils.book_append_sheet(wb, ws, 'DOCUMENTOS');
  const pc = {}; xs.forEach(f => { const k = f.cliente + '|' + (f.rut || ''), o = pc[k] = pc[k] || { c: f.cliente, r: f.rut || '', v: f.vendedor, n: 0, cr: 0, pa: 0, sa: 0, ch: 0 }; if (f.cheque) o.ch += f.saldo; o.n++; o.cr += f.credito; o.pa += f.pagado; o.sa += f.saldo; });
  const cl = Object.values(pc).sort((a, b) => b.sa - a.sa), m2 = cl.length;
  const w2 = XLSX.utils.aoa_to_sheet([['Cliente', 'RUT', 'Vendedor', 'Documentos', 'Crédito', 'Cobrado', 'Por cobrar', 'De eso en cheques', 'De eso en crédito']].concat(cl.map((o, i) => [o.c, o.r, o.v, o.n, Math.round(o.cr), Math.round(o.pa), Math.round(o.sa), Math.round(o.ch), { t: 'n', f: 'G' + (i + 2) + '-H' + (i + 2) }]),
    [['TOTAL', '', '', ...['D', 'E', 'F', 'G', 'H', 'I'].map(c => ({ t: 'n', f: m2 ? `SUM(${c}2:${c}${m2 + 1})` : '0' }))]]));
  w2['!cols'] = [{ wch: 38 }, { wch: 13 }, { wch: 20 }, { wch: 11 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 15 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(wb, w2, 'POR CLIENTE');
  XLSX.writeFile(wb, 'Historial de creditos ' + hoy + '.xlsx');
}

async function vDeudores(m) {
  const pc = await api('porCobrar', S.sess.token), vend = S.sess.rol === 'VENDEDOR';
  const gr = armarDeudores(pc), sel = S.deuV && gr.some(g => g.vendedor === S.deuV) ? S.deuV : '';
  const ver = gr.filter(g => !sel || g.vendedor === sel);
  const tot = ver.reduce((a, g) => a + g.deuda, 0), venc = ver.reduce((a, g) => a + g.vencido, 0), ncl = ver.reduce((a, g) => a + g.clientes.length, 0);
  const chip = c => c.vencido > 0 ? `<span class="chip bad">Vencido ${clp(c.vencido)}</span>` : c.atrasoMax >= -3 ? '<span class="chip warn">Vence pronto</span>' : '<span class="chip ok">Al día</span>';
  render(m, `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><h2 class="grow" style="margin:0">${vend ? 'Quién me debe' : 'Deudores por vendedor'}</h2>
      ${vend ? '<button class="btn ghost sm" id="dvx" type="button">‹ Volver</button>' : ''}
      <button class="btn cu sm" id="dpr" type="button">Imprimir listado</button></div>
    ${!vend && gr.length > 1 ? `<select class="in" id="dvs" style="margin-top:10px"><option value="">Todos los vendedores</option>${gr.map(g => `<option ${g.vendedor === sel ? 'selected' : ''}>${esc(g.vendedor)}</option>`).join('')}</select>` : ''}
    <div class="kpis" style="margin-top:10px"><div><span>Deben</span><b>${clp(tot)}</b><small>${ncl} cliente${ncl === 1 ? '' : 's'}</small></div><div><span>Vencido</span><b>${clp(venc)}</b><small>${venc ? 'cobrar primero' : 'nada vencido'}</small></div></div>
    <p class="muted" style="margin:8px 2px">Ordenados por prioridad: primero los que ya pasaron su plazo.</p>
    ${ver.length ? ver.map(g => `<section style="margin-top:16px"><div class="row" style="gap:10px;border-bottom:2px solid var(--ink,#2A1F1A);padding-bottom:4px"><h3 class="grow" style="margin:0">${esc(g.vendedor)}</h3><b>${clp(g.deuda)}</b></div>
      ${g.clientes.map((c, i) => `<details class="cfac" style="display:block;margin-top:8px"><summary class="row" style="gap:10px;cursor:pointer"><span class="grow"><b>${i + 1}. ${esc(c.cliente)}</b><div class="muted">${c.facturas.length} factura${c.facturas.length === 1 ? '' : 's'} · la más antigua hace ${c.diasMax} días</div></span>${chip(c)}<b>${clp(c.deuda)}</b></summary>
        <div class="tw" style="margin-top:8px"><table><thead><tr><th>Documento</th><th>Fecha</th><th>Días</th><th class="r">Saldo</th></tr></thead><tbody>${c.facturas.map(f => `<tr><td>${esc(String(f.tipo || '').replace(' Electrónica', ''))} ${esc(f.folio)}${f.cheque ? ' · cheque' : ''}</td><td>${fcorta(f.fecha)}</td><td><span class="chip ${f.atraso > 0 ? 'bad' : 'ok'}">${f.dias}</span></td><td class="r">${clp(f.saldo)}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}</section>`).join('')
      : '<div class="card" style="margin-top:14px"><div class="muted">No hay deudas registradas.</div></div>'}`);
  const x = $('#dvx', m); if (x) x.onclick = () => ir('hoy');
  const s = $('#dvs', m); if (s) s.onchange = () => { S.deuV = s.value; ir('deudores', true); };
  $('#dpr', m).onclick = () => imprimirDeudores(ver);
}
/** Listado impreso: una hoja por vendedor, cada cliente en su bloque con sus facturas y una casilla para marcar. */
function imprimirDeudores(grupos) {
  const hoy = hoyCL(), fc = fcorta(hoy);
  const html = grupos.map(g => `<section class="ins"><div class="hd"><div><span class="n">Deudores · ${esc(g.vendedor)}</span><small>${g.clientes.length} cliente${g.clientes.length === 1 ? '' : 's'} · ordenados por prioridad (lo vencido primero)</small></div>
    <div class="r"><b>${clp(g.deuda)}</b><small>Vencido ${clp(g.vencido)} · al ${fc}</small></div></div>
    ${g.clientes.map((c, i) => `<div class="blk"><table class="s"><tr class="sub"><td>${i + 1}. ${esc(c.cliente)}${c.rut ? ` <small style="white-space:nowrap">${esc(c.rut)}</small>` : ''}</td><td class="m">${clp(c.deuda)}</td></tr></table>
      <table class="d">${c.facturas.map(f => `<tr><td>${esc(String(f.tipo || '').replace(' Electrónica', ''))} ${esc(f.folio)}${f.cheque ? ' (cheque)' : ''}</td><td class="g">${fcorta(f.fecha)}</td><td class="g">${f.dias} días${f.atraso > 0 ? ' · VENCIDA' : ''}</td><td class="m">${clp(f.saldo)}</td><td class="ck"><i></i></td></tr>`).join('')}</table></div>`).join('')}
    <div class="ft">${esc(g.vendedor)} · listado al ${fc}</div></section>`).join('');
  let box = $('#imprimir'); if (!box) { box = document.createElement('div'); box.id = 'imprimir'; document.body.appendChild(box); }
  box.innerHTML = html;
  const titulo = document.title; document.title = 'Deudores ' + fc;
  setTimeout(() => { window.print(); setTimeout(() => { document.title = titulo; }, 500); }, 60);
}

/* ============ IMPORTAR MI DTE ============ */
/** El lector de Excel se baja solo cuando se necesita (pesa ~900 KB). */
let _xlsx = null;
function cargarXLSX(silencioso) {
  if (window.XLSX) return Promise.resolve();
  if (_xlsx) return _xlsx;
  _xlsx = new Promise((res, rej) => {
    const fin = silencioso ? () => {} : trabajando('xlsx'), sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    sc.onload = () => { fin(); res(); };
    sc.onerror = () => { fin(); _xlsx = null; sc.remove(); rej(new Error('No se pudo cargar el lector de Excel. Revisa tu internet e intenta de nuevo.')); };
    document.head.appendChild(sc);
  });
  return _xlsx;
}
const isoFecha = v => { const t = String(v == null ? '' : v).trim(); let m = t.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : (t.match(/^\d{4}-\d{2}-\d{2}/) || [t])[0]; };
/** Parte las filas en tandas para que cada llamada al servidor sea corta. `clave` mantiene juntas las filas de un mismo documento. */
function tandas(filas, max, clave) {
  const out = []; let cur = [], ult = null;
  filas.forEach(f => { const k = clave ? clave(f) : null;
    if (cur.length >= max && (!clave || k !== ult)) { out.push(cur); cur = []; }
    cur.push(f); ult = k; });
  if (cur.length) out.push(cur);
  return out;
}

const serialAFecha = v => { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); };
const CANON = { 'rut': 'RUT', 'datos rut': 'RUT', 'documento': 'Documento', 'folio': 'Folio', 'fecha': 'Fecha', 'condicion': 'Condicion',
  'nombre cliente': 'Nombre Cliente', 'emitido en': 'Emitido en', 'codigo': 'Codigo', 'descripcion': 'Descripcion', 'cantidad': 'Cantidad',
  'precio': 'Precio', 'nombre': 'Nombre', 'razon social': 'Razon social', 'pago': 'Pago', 'equipo': 'Equipo', 'neto': 'NETO', 'productos': 'PRODUCTOS' };

/** Planilla "Control de crédito": se quedan solo los documentos que siguen abiertos (¿Pagó? distinto de SI). */
function leerCreditos(rows, hi, head) {
  const ix = f => head.findIndex(h => f.test(h));
  const c = { tipo: ix(/^documento$/), cliente: ix(/^cliente$/), cond: ix(/^condicion/), folio: ix(/^folio$/), fecha: ix(/^fecha$/), monto: ix(/^monto$/),
    recep: ix(/^recepcion/), pago: ix(/^¿?pag[oó]\??$/), vend: ix(/^vendedor$/), metodo: ix(/^metodo/) };
  const fecha = v => typeof v === 'number' ? serialAFecha(v) : (m => m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : String(v || ''))(String(v || '').match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/));
  const out = [];
  rows.slice(hi + 1).forEach(r => {
    const pago = String(r[c.pago] || '').trim().toUpperCase(), monto = Number(r[c.monto]);
    if (pago === 'SI' || !r[c.cliente] || !(monto > 0)) return;
    const recep = r[c.recep], esPrestamo = typeof recep === 'string' && /prestamo/i.test(recep);
    out.push({ tipo: String(r[c.tipo] || '').trim() || 'Factura Electrónica', cliente: String(r[c.cliente]).replace(/\s+/g, ' ').trim(), condicion: Number(r[c.cond]) || '',
      folio: String(r[c.folio] || '').trim(), fecha: fecha(r[c.fecha]), monto: Math.round(monto), estado: /cheque/i.test(pago) ? 'CHEQUE' : 'CREDITO',
      vendedor: String(r[c.vend] || '').trim(), recepcion: typeof recep === 'number' ? serialAFecha(recep) : '', metodo: String(r[c.metodo] || '').slice(0, 60),
      obs: [esPrestamo ? 'PRÉSTAMO' : '', pago === 'PENDIENTE' ? 'PENDIENTE' : ''].filter(Boolean).join(' · ') });
  });
  return out;
}

/** «Registro de créditos» (REGISTRO CREDITOS 2026): una fila por factura del año, con saldo, abonos, cheques y estado de pago.
 *  Se mandan las que siguen por cobrar (con su saldo), las que son cheque en cartera y, aparte, las ya pagadas o fuera de cobro
 *  (así el servidor cierra las que antes estaban abiertas). Las pagadas que la app no conocía no se agregan. */
function leerRegistroCreditos(rows, hi, head) {
  const ix = f => head.findIndex(h => f.test(h));
  const c = { vend: ix(/^vendedor$/), cliente: ix(/^cliente$/), tipo: ix(/^documento$/), folio: ix(/^folio$/), fecha: ix(/^fecha factura$/), saldo: ix(/^saldo a credito$/), monto: ix(/^monto factura$/),
    cond: ix(/^condicion/), pago: ix(/^¿?pag[oó]\??$/), metodo: ix(/^metodo de pago$/), estado: ix(/^pagada \/ no pagada$/), nch: ix(/^n.? ?cheque$/), banco: ix(/^banco$/),
    recep: ix(/^fecha recepcion cheque$/), cobro: ix(/^fecha cobro cheque$/), cobrado: ix(/^¿?cheque cobrado\??$/), origen: ix(/^origen$/) };
  const fecha = v => typeof v === 'number' ? serialAFecha(v) : (m => m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : (String(v || '').match(/^\d{4}-\d{2}-\d{2}/) || [''])[0])(String(v || '').match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/));
  const txt = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim(), up = v => txt(v).toUpperCase();
  const abiertas = [], cerradas = [], r = { aparte: 0, cheques: 0, pagadas: 0, abiertas: 0, monto: 0 };
  let al = ''; for (const f of rows.slice(0, hi)) for (const v of f) if (typeof v === 'number' && v > 40000 && v < 60000) al = al || serialAFecha(v);
  rows.slice(hi + 1).forEach(f => {
    const cliente = txt(f[c.cliente]); if (!cliente) return;
    const pago = up(f[c.pago]), est = up(f[c.estado]), cobrado = up(f[c.cobrado]), folio = txt(f[c.folio]);
    const base = { tipo: txt(f[c.tipo]) || 'Factura Electrónica', cliente, folio, fecha: fecha(f[c.fecha]), vendedor: txt(f[c.vend]), condicion: Number(f[c.cond]) || '' };
    if (!folio) return;                                   // sin folio no se puede enlazar
    if (est === 'INCOBRABLE' || est === 'PROTESTADO' || cobrado === 'PROTESTADO') {
      cerradas.push({ ...base, monto: 0, estado: 'APARTE', obs: est === 'INCOBRABLE' ? 'INCOBRABLE' : 'CHEQUE PROTESTADO' }); r.aparte++; return; }
    if (pago === 'SI' || est === 'PAGADA') { cerradas.push({ ...base, monto: 0, estado: 'PAGADO' }); r.pagadas++; return; }
    const saldo = Math.round(Number(f[c.saldo]) || 0); if (!(saldo > 0)) return;
    const esCheque = pago === 'CHEQUE', ac = /acuerdo|ac\. de pago/i.test(txt(f[c.metodo]));
    const o = { ...base, monto: saldo, estado: esCheque ? 'CHEQUE' : 'CREDITO', metodo: txt(f[c.metodo]).slice(0, 60),
      obs: [pago === 'PENDIENTE' ? 'PENDIENTE' : '', ac ? 'ACUERDO DE PAGO' : '', up(f[c.origen]) === 'KREEMS' ? 'KREEMS' : ''].filter(Boolean).join(' · ') };
    if (esCheque) { o.chequeNumero = txt(f[c.nch]); o.chequeBanco = txt(f[c.banco]); o.chequeFecha = fecha(f[c.cobro]); o.recepcion = fecha(f[c.recep]); r.cheques++; }
    abiertas.push(o); r.abiertas++; r.monto += saldo;
  });
  return { filas: abiertas.concat(cerradas), registro: true, base: al, resumen: r };
}

/** Busca en todas las hojas del Excel la tabla con encabezado "Folio" y reconoce si es Ventas Diarias o Informe de ventas. */
/* ===== ORDENAR LOS INFORMES DE MI DTE (lo que antes se hacía a mano) ===== */
const sinTilde = t => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
// Mi DTE entrega las ventas del mostrador con el nombre del computador de oficina. Se separan según el cliente.
const EQUIPO_OFICINA = /^(DESKTOP|LAPTOP|PC-|OFICINA)/;
// Lista de clientes entregada por la empresa (RUT sin dígito → [tipo, nombre]). S = supermercado, D = distribuidor, B = venta en bodega.
// Los clientes de ruta (cada uno con su vendedor) no se listan: salen con el terminal del vendedor.
const CLIENTES_TIPO = {6467072:['B',"JAIME ULISES PARADA CANCINO"],8571343:['B',"LUIS ANDRES SAEZ THIELEMANN"],10240346:['B',"JUAN GATICA VEGA"],10594880:['D',"JUAN CARLOS SILVA AYALA"],10967967:['D',"CESAR RICARDO CAMPOS MORA"],11603891:['B',"RODRIGO ROLANDO FIGUEROA MANRIQUEZ"],12990206:['B',"MIGUEL FERNANDEZ SAEZ"],14076345:['B',"SIMON ZAPATA SANHUEZA"],14219974:['B',"JOEL LEIVA VARAS"],14299882:['B',"MANUEL ALBERTO CAMPOMANES GUTIERREZ"],15651662:['D',"OSCAR ELADIO LAGOS LAGOS"],16389061:['B',"ELICEO ANDRES RIOS BRIONES"],16707893:['B',"MARIA TERESA TRONCOSO RIVERA"],18727612:['B',"LEONARDO ANDRES SAN MARTIN PEREZ"],19198892:['B',"JAVIER ROBLES CANARIO"],19923028:['B',"CARLA LEIVA"],20645043:['B',"ADRIELA ESCARLETH CARDENAS RODRIGUEZ"],20872678:['B',"SAMUEL BENJAMIN RUBILAR MUNOZ"],20947573:['B',"RODOLFO ISLA"],21143098:['B',"SERGIO CERNA ARANCIBIA"],21255436:['B',"CARLOS GONZALES ISLA"],27004862:['B',"YORMAN RAFAEL MORENO DIAZ"],27038200:['B',"JUAN MEJIA"],27531771:['B',"BRIAN JOSE DIAZ FLORES"],76062357:['S',"DISTRIBUIDORA Y MAYORISTA CRISTIAN MORENO SPA"],76128330:['S',"COMERCIAL SUPERUNICO STA BARBARA LTDA"],76278969:['S',"COMERCIAL SUPERUNICO LAJA LTDA"],76279855:['S',"COMERCIAL SUPERUNICO ANGOL LTDA"],76965456:['D',"SOCIEDAD CECINAS PICHIHUILLINCO LIMITADA"],77180289:['S',"DISTRIBUIDORA Y SUPERMERCADOS SUPEROFERTA SPA"],77228386:['D',"COMERCIALIZADORA PATRICIO MONTES INOSTROZA E.I.R.L"],77349320:['S',"COMERCIAL AMAR HERMANOS Y COMPANIA LTDA"],77759355:['B',"SCHNEEBERGER EVENTOS Y PRODUCCIONES SPA"],77822839:['B',"INVERSIONES Y COMERCIALIZADORA LUCAR SPA"],78006381:['S',"OPERADORA DE COMERCIO"],78007363:['D',"ANBA SPA"],78390639:['D',"COMERCIALIZADORA AAMF SUR SPA"],81096600:['S',"KUNCAR Y CIA LTDA."]};
const CLIENTES_POR_NOMBRE = Object.fromEntries(Object.values(CLIENTES_TIPO).map(([t, n]) => [n, t]));
const rutCuerpo = r => { const x = String(r == null ? '' : r).toUpperCase().replace(/[^0-9K-]/g, ''); if (!x) return ''; return (x.includes('-') ? x.split('-')[0] : x.slice(0, -1)).replace(/\D/g, '').replace(/^0+/, ''); };
const GRUPOS_CLI = { S: { equipo: 'SUPERMERCADO', grupo: 'SUPERMERCADO' }, D: { equipo: 'BODEGA', grupo: 'DISTRIBUIDORA' }, B: { equipo: 'BODEGA', grupo: 'BODEGA' } };
/** Devuelve null si el documento sale con su propio equipo. equipo = lo que se importa; grupo = como lo rotula la planilla de Ventas Diarias.
    Primero se busca al cliente en la lista (por RUT o por nombre exacto); si no está, se usan las reglas por nombre de antes. */
function clasificarVenta(tipo, cliente, equipo, rut) {
  const eq = String(equipo || '').trim().toUpperCase(), t = String(tipo || '');
  if (eq === 'DISTRIBUIDORA') return { equipo: 'BODEGA', grupo: 'DISTRIBUIDORA' };    // archivo ya ordenado a mano
  if (!EQUIPO_OFICINA.test(eq) || /gu[ií]a|nota de cr/i.test(t)) return null;
  const n = sinTilde(cliente), k = rutCuerpo(rut), enLista = (CLIENTES_TIPO[k] && CLIENTES_TIPO[k][0]) || CLIENTES_POR_NOMBRE[n];
  if (enLista) return GRUPOS_CLI[enLista];
  return { equipo: 'BODEGA', grupo: 'BODEGA' };      // v192: lo que no está en la lista de clientes es venta en bodega
}
const CAT_ALIAS = { PROPIOS: 'PROPIOS', CARNICOS: 'CARNICOS', CONGELADOS: 'CONGELADO', CONGELADO: 'CONGELADO', LACTEOS: 'LACTEO', LACTEO: 'LACTEO' };
function categoriaProducto(codigo, desc) {
  const cod = String(codigo == null ? '' : codigo).trim(), n = sinTilde(desc), lista = (S.cat && (S.cat.todosProductos || S.cat.productos)) || [];
  const p = lista.find(x => String(x.codigo) === cod && cod.charAt(0) !== '?') || lista.find(x => sinTilde(x.nombre) === n);
  const c = p && CAT_ALIAS[sinTilde(p.categoria)]; if (c) return c;
  if (/^(MV|PC|SC)\d/i.test(cod) || /M\. VERDE|EMP |PAPAS PRE|SOPAIPILLA|PASTA CHOCLO/.test(n)) return 'CONGELADO';
  if (/^H\d/i.test(cod) || /^Q\. |MANTEQUILLA|YOGUR|LECHE|CREMA/.test(n)) return 'LACTEO';
  if (/TRUTRO|CHULETA|CARNE|COSTILLAR|POLLO|CERDO BBQ/.test(n)) return 'CARNICOS';
  return 'OTROS';
}
/** Ordena en el lugar los informes leídos: reclasifica equipos y completa TOTAL, NETO y PRODUCTOS. Idempotente: un archivo ya ordenado queda igual. */
function ordenarInformes(leidos) {
  for (const l of leidos) {
    if (l.error || (l.tipo !== 'dte' && l.tipo !== 'detalle')) continue;
    const dte = l.tipo === 'dte', campo = dte ? 'Emitido en' : 'Equipo', vistos = new Set();
    l.orden = { SUPERMERCADO: 0, DISTRIBUIDORA: 0, BODEGA: 0, supuestos: 0, completadas: 0 };
    for (const f of l.filas) {
      const tipo = dte ? f.Documento : f.Nombre, cli = dte ? f['Nombre Cliente'] : f['Razon social'];
      const c = clasificarVenta(tipo, cli, f[campo], dte ? f.RUT : '');
      if (c) {
        f._equipoOrig = f[campo]; f[campo] = c.equipo; f._grupo = c.grupo;
        const k = tipo + '|' + f.Folio;
        if (!vistos.has(k)) { vistos.add(k); l.orden[c.grupo]++; if (c.supuesto) l.orden.supuestos++; }
      }
      if (!dte) {
        const vacio = v => v === '' || v == null, num = v => Number(String(v).replace(',', '.')) || 0;
        let hecho = false;
        if (vacio(f.TOTAL)) { f.TOTAL = Math.round(num(f.Cantidad) * num(f.Precio) * 100) / 100; hecho = true; }
        if (vacio(f.NETO)) { f.NETO = Math.round(num(f.TOTAL) / 1.19 * 100) / 100; hecho = true; }
        if (vacio(f.PRODUCTOS)) { f.PRODUCTOS = /gu[ií]a|nota de cr/i.test(f.Nombre) ? 'GUIA' : categoriaProducto(f.Codigo, f.Descripcion); hecho = true; }
        if (hecho) l.orden.completadas++;
      }
    }
  }
}
const f2 = n => ('0' + n).slice(-2);
/** Nombre con que se guardan hoy en el Drive: Ventas Diarias con día y mes sin ceros; Informe de ventas con ceros. */
function nombreInforme(tipo, iso) { const [a, m, d] = iso.split('-'); return tipo === 'dte' ? `Ventas Diarias ${+d}-${+m}-${a}.xlsx` : `Informe de ventas ${d}-${m}-${a}.xlsx`; }
/** Un archivo ordenado por cada fecha que traiga el informe. Devuelve [{nombre, tipo, iso, libro}] */
function libroOrdenado(l) {
  const porFecha = {}; l.filas.forEach(f => { (porFecha[isoFecha(f.Fecha)] = porFecha[isoFecha(f.Fecha)] || []).push(f); });
  // Un día que solo trae notas de crédito movidas no genera archivo: reemplazaría el informe completo de ese día en el Drive.
  const solo = f => f._ncMovida || f._aHoy;
  return Object.keys(porFecha).sort().filter(iso => !porFecha[iso].every(solo)).map(iso => {
    const filas = porFecha[iso], wb = XLSX.utils.book_new();
    if (l.tipo === 'dte') {
      const ws = XLSX.utils.aoa_to_sheet([['RUT', 'Documento', 'Folio', 'Fecha', 'Total', 'Condicion', 'Nombre Cliente', 'Caja', 'Emitido en']]
        .concat(filas.map(f => [f.RUT, f.Documento, f.Folio, f.Fecha, f.Total, f.Condicion, f['Nombre Cliente'], f.caja === undefined ? 0 : f.caja, f._grupo || f['Emitido en']])));
      ws['!cols'] = [10, 26, 8, 12, 11, 10, 46, 6, 18].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, 'Datos');
    } else {
      const guia = f => /gu[ií]a|nota de cr/i.test(f.Nombre), res = {};
      filas.filter(f => !guia(f)).forEach(f => { const r = res[f.Descripcion] = res[f.Descripcion] || [0, 0]; r[0] += Number(f.Cantidad) || 0; r[1] += Number(f.NETO) || 0; });
      const nombres = Object.keys(res).sort(), tk = nombres.reduce((a, k) => a + res[k][0], 0), tn = nombres.reduce((a, k) => a + res[k][1], 0);
      const h1 = XLSX.utils.aoa_to_sheet([['Nombre', '(Varios elementos)'], ['Equipo', '(Todas)'], ['PRODUCTOS', '(Todas)'], [], ['Etiquetas de fila', 'Suma de Cantidad', 'Suma de NETO']]
        .concat(nombres.map(k => [k, Math.round(res[k][0] * 1000) / 1000, Math.round(res[k][1] * 100) / 100]), [['Total general', Math.round(tk * 1000) / 1000, Math.round(tn * 100) / 100]]));
      h1['!cols'] = [{ wch: 42 }, { wch: 18 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, h1, 'Hoja1');
      const rows = filas.map(f => [f.Codigo, f.Descripcion, f.Cantidad, f.Precio, f.Nombre, f.Folio, f['Razon social'], f.Pago, f.Equipo, f._fo !== undefined ? f._fo : f.Fecha, f.TOTAL, f.NETO, f.PRODUCTOS]);
      const ws = XLSX.utils.aoa_to_sheet([['Codigo', 'Descripcion', 'Cantidad', 'Precio', 'Nombre', 'Folio', 'Razon social', 'Pago', 'Equipo', 'Fecha', 'TOTAL', 'NETO', 'PRODUCTOS']].concat(rows));
      rows.forEach((r, i) => {
        const n = i + 2;
        ws['K' + n] = { t: 'n', v: Number(r[10]) || 0, f: `C${n}*D${n}` };
        ws['L' + n] = { t: 'n', v: Number(r[11]) || 0, f: `K${n}/1.19` };
        if (typeof r[9] === 'number') ws['J' + n].z = 'dd-mm-yyyy hh:mm:ss';
      });
      ws['!cols'] = [8, 40, 10, 9, 26, 8, 44, 10, 16, 20, 11, 11, 12].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, 'Informe');
    }
    return { nombre: nombreInforme(l.tipo, iso), tipo: l.tipo, iso, libro: wb };
  });
}
/* ===== FIN ORDENAR ===== */

/** Encabezado sin tildes, símbolos ni espacios dobles; acepta variantes habituales ("N° Folio", "Tipo documento", "Monto total"…). */
function encabezado(h) {
  let t = norm(h).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(n|nro|num|numero)? ?folio( documento)?$/.test(t)) return 'folio';
  if (/^(tipo (de )?(documento|doc)|tipo|nombre documento)$/.test(t) && t !== 'tipo') return 'documento';
  if (/^(monto )?total( documento| venta)?$/.test(t) && t !== 'total') return 'total';
  if (/^(descripcion|detalle|producto|nombre producto)( producto)?$/.test(t)) return 'descripcion';
  if (/^cant(idad)?$/.test(t)) return 'cantidad';
  return t;
}
function leerLibro(buf) {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  const vistos = [];
  for (const nombre of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: '' });
    const hi = rows.findIndex(r => r.some(c => encabezado(c) === 'folio'));
    if (hi < 0) { const r0 = rows.find(r => r.some(c => String(c).trim() !== '')); if (r0) vistos.push(nombre + ': ' + r0.map(c => String(c).trim()).filter(Boolean).slice(0, 8).join(' | ')); continue; }
    const head = rows[hi].map(h => norm(h));
    if (head.includes('cliente') && head.includes('monto factura') && head.includes('saldo a credito'))
    { // v433: el mismo archivo trae la hoja CHEQUES (cartera y protestados): se carga junto con los créditos
      const ch = []; let hay = false;
      wb.SheetNames.forEach(n => { if (n === nombre || hay) return; const f = leerChequesPlanilla(wb.Sheets[n]); if (f.length) { hay = true; ch.push(...f); } });
      return { tipo: 'creditos', ...leerRegistroCreditos(rows, hi, head), cheques: ch, chequesHoja: hay }; }
    if (head.includes('cliente') && head.includes('monto') && head.some(h => /^¿?pag[oó]\??$/.test(h)))
      return { tipo: 'creditos', filas: leerCreditos(rows, hi, head) };
    const h2 = rows[hi].map(h => encabezado(h));
    // Formato nuevo de Mi DTE para Ventas Diarias: "Tributario" = Documento, "Nombre" = Nombre Cliente, "Pago" = Condicion, RUT y Digito separados.
    if (h2.includes('tributario') && !h2.includes('documento') && !h2.includes('descripcion'))
      h2.forEach((h, j) => { if (h === 'tributario') h2[j] = 'documento'; else if (h === 'nombre') h2[j] = 'nombre cliente'; else if (h === 'pago') h2[j] = 'condicion'; });
    const tipo = h2.includes('descripcion') && h2.includes('cantidad') ? 'detalle' : h2.includes('documento') && h2.includes('total') ? 'dte' : null;
    if (!tipo) { vistos.push(nombre + ': ' + rows[hi].map(c => String(c).trim()).filter(Boolean).slice(0, 10).join(' | ')); continue; }
    const keys = h2.map(h => h === 'total' ? (tipo === 'dte' ? 'Total' : 'TOTAL') : CANON[h] || h);
    const filas = rows.slice(hi + 1).map(r => { const o = {}; keys.forEach((k, j) => { let v = r[j]; if (k === 'Fecha' && typeof v === 'number') { o._fo = v; v = serialAFecha(v); } o[k] = v; }); if (o.digito !== undefined && o.RUT !== '' && o.RUT != null) o.RUT = String(o.RUT) + '-' + o.digito; delete o.digito; return o; })
      .filter(o => o.Folio !== '' && (tipo === 'dte' ? o.Documento : o.Descripcion));
    return { tipo, filas };
  }
  throw new Error('No reconozco este archivo. Debe ser "Ventas Diarias" (con Folio, Documento y Total) o "Informe de ventas" (con Folio, Descripcion y Cantidad) de Mi DTE.' + (vistos.length ? ' Encabezados que encontré → ' + vistos.join(' ; ') : ' No encontré una columna "Folio".'));
}

async function vImportar(m) {
  cargarXLSX().catch(() => {});                 // se empieza a descargar mientras la encargada elige los archivos
  render(m, `<h2>Importar desde Mi DTE</h2>
    <p class="lead">Sube <b>Ventas Diarias</b> e <b>Informe de ventas</b> del mismo día.</p>
    <details class="mas" style="margin:-6px 0 12px"><summary>Más información</summary><ul class="info">
      <li>Los dos informes son obligatorios y deben ser de las mismas fechas.</li>
      <li>Puedes subirlos varias veces en el día: solo se agregan los folios nuevos, lo ya importado o detallado no se toca.</li>
      <li>La planilla <b>Control de crédito</b> también se sube aquí. Conviene importar antes las Ventas Diarias de esas fechas: de ahí salen los RUT.</li></ul></details>
    <label class="drop" id="drop"><input type="file" id="fi" accept=".xlsx,.xls,.csv" multiple class="sr">
      <b>Elegir archivos de Excel</b><span class="muted">o arrástralos aquí</span></label>
    <div id="pv" class="stack" style="margin-top:14px"></div>
    <details class="mas" style="margin-top:18px"><summary>Terminales de Mi DTE (solo si cambia un equipo)</summary>
    <p class="muted" style="margin:8px 0">Cada equipo de Mi DTE se asocia a un vendedor para que sus folios le lleguen a él. Normalmente no hay que tocarlo. Si un vendedor salió con el equipo de otro solo por un día, usa «Solo el …»: cambia ese día y no afecta a los demás.</p>
    <div id="term">${skeleton(2)}</div></details>`);
  const drop = $('#drop');
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => procesar([...e.dataTransfer.files]));
  $('#fi').onchange = e => { const a = [...e.target.files]; e.target.value = ''; procesar(a); };
  S.diasTerm = [];
  cargarTerminales();

  /** Mi DTE entrega dos informes que van juntos: sin los dos no se importa (los kilos y las ventas deben cruzarse). */
  function requisitos(leidos) {
    const ok = leidos.filter(l => !l.error), dte = ok.filter(l => l.tipo === 'dte'), det = ok.filter(l => l.tipo === 'detalle');
    if (!dte.length && !det.length) return '';
    if (!dte.length) return 'Falta el informe <b>Ventas Diarias</b> (los folios y sus totales).';
    if (!det.length) return 'Falta el <b>Informe de ventas</b> (los kilos por producto).';
    // v162: las notas de crédito se emiten otro día (p. ej. el informe del 11 trae NC del 12): no cuentan para comparar las fechas
    const esNC = (l, x) => /nota de cr/i.test(l.tipo === 'dte' ? x.Documento : x.Nombre);
    const f = ls => [...new Set(ls.flatMap(l => l.filas.filter(x => !esNC(l, x)).map(x => isoFecha(x.Fecha))))].sort();
    const a = f(dte), b = f(det);
    if (a.join() !== b.join()) return `Los dos informes deben ser de las mismas fechas. Ventas Diarias trae ${a.map(fcorta).join(', ')} y el Informe de ventas trae ${b.map(fcorta).join(', ')}.`;
    return '';
  }
  const avisoRequisitos = leidos => { const r = requisitos(leidos); return r ? `<div class="alert" style="margin-top:12px"><b>No se puede importar todavía.</b> ${r} Con «Agregar informe» sube el que falta: lo que ya subiste se queda aquí.</div>` : ''; };

  const pausa = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));       // deja pintar el aviso antes de un trabajo pesado
  const leidos = [];          // todo lo subido en esta importación: se puede ir agregando de a un archivo (por ejemplo, si no están en la misma carpeta)
  S.impPendiente = false;
  async function procesar(files) {
    if (!files.length) return;
    $('#pv').innerHTML = `<div class="card impl"><span class="spin"></span><div class="grow"><b>Leyendo ${files.length > 1 ? files.length + ' archivos' : 'el archivo'}…</b>
      <div class="muted" id="leyn">Preparando el lector de Excel</div></div></div>`;
    try { await cargarXLSX(); } catch (e) { $('#pv').innerHTML = `<div class="alert">${esc(e.message)}</div>`; if (leidos.length) pintarTodo(); return; }
    const nuevos = [];
    for (const [k, f] of files.entries()) {
      $('#leyn').textContent = `${f.name} (${k + 1} de ${files.length})`; await pausa();
      try { nuevos.push(Object.assign({ nombre: f.name }, leerLibro(await f.arrayBuffer()))); }
      catch (e) { nuevos.push({ nombre: f.name, error: e.message }); }
    }
    try { ordenarInformes(nuevos); } catch (e) { console.error(e); }        // solo los nuevos: los que ya estaban conservan su orden y sus cambios (notas de crédito)
    nuevos.forEach(n => { const i = leidos.findIndex(l => l.nombre === n.nombre); if (i >= 0) leidos.splice(i, 1); });      // el mismo archivo subido otra vez lo reemplaza
    leidos.push(...nuevos);
    leidos.sort((a, b) => (a.tipo === 'dte' ? 0 : 1) - (b.tipo === 'dte' ? 0 : 1)); // primero los folios
    pintarTodo();
  }
  // Vendedores que emiten sus folios el día antes de la ruta (José, Javier): sus documentos de días anteriores al último del archivo pasan al día siguiente.
  const antes = {};                                   // usuario → true/false (la encargada puede apagarlo)
  const sumaDia = (iso, n) => { const [a, m, d] = iso.split('-'); return new Date(Date.UTC(+a, m - 1, +d + n)).toISOString().slice(0, 10); };
  const vendDeTerminal = () => { const mp = {}; (S.cat.vendedores || []).forEach(v => String(v.terminales || '').split(',').map(x => x.trim().toUpperCase()).filter(String).forEach(t => mp[t] = v)); return mp; };
  function aplicarAntes() {
    return { resumen: {}, max: '' };      // v71: ya no se cambia la fecha de los folios al importar (se quitó "emite el día antes")
    const mp = vendDeTerminal(), docs = leidos.filter(l => !l.error && (l.tipo === 'dte' || l.tipo === 'detalle'));
    const todas = docs.flatMap(l => l.filas.map(f => (f._fOrig = f._fOrig || (f._ncMovida ? isoFecha(f.Fecha) : isoFecha(f.Fecha)))));
    const max = todas.sort().slice(-1)[0] || '', resumen = {};
    for (const l of docs) {
      const campo = l.tipo === 'dte' ? 'Emitido en' : 'Equipo';
      for (const f of l.filas) {
        if (f._ncMovida || /nota de cr/i.test(l.tipo === 'dte' ? f.Documento : f.Nombre)) continue;
        const v = mp[String(f._equipoOrig || f[campo] || '').trim().toUpperCase()];
        const mover = !!(v && v.emiteAntes && antes[v.usuario] !== false && f._fOrig < max && f._fOrig);
        const nuevo = mover ? sumaDia(f._fOrig, 1) : f._fOrig;
        if (v && v.emiteAntes && l.tipo === 'dte') { const r = resumen[v.usuario] = resumen[v.usuario] || { nombre: v.nombre, n: 0, tot: 0 }; r.tot++; if (f._fOrig < max) r.n++; }
        if (isoFecha(f.Fecha) === nuevo) continue;
        const [a, m, d] = nuevo.split('-');
        if (l.tipo === 'dte') { f.Fecha = d + '-' + m + '-' + a; delete f._fo; }
        else { const ant = typeof f._fo === 'number' ? f._fo % 1 : 0; f.Fecha = nuevo; if (typeof f._fo === 'number') f._fo = Math.floor(Date.UTC(+a, m - 1, +d) / 864e5 + 25569) + ant; }
      }
    }
    return { resumen, max };
  }
  function tarjetaAntes(r) {
    const k = Object.keys(r.resumen); if (!k.length) return '';
    return `<div class="card ordc"><b>Folios emitidos el día antes</b>
      <p class="muted" style="margin:4px 0 8px">Estos vendedores facturan el día anterior a su ruta. Sus folios de días anteriores al ${esc(fcorta(r.max))} pasan al día siguiente para que salgan en su ruta.</p>
      <ul class="ordl">${k.map(u => { const x = r.resumen[u], on = antes[u] !== false;
        return `<li><span class="grow"><b>${esc(x.nombre)}</b> · ${x.n} de ${x.tot} folios ${on ? 'pasan' : 'pasarían'} al día siguiente</span>
          <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-antes="${esc(u)}" ${on ? 'checked' : ''}> Pasar al día siguiente</label></li>`; }).join('')}</ul></div>`;
  }
  function pintarTodo() {
    const infoAntes = aplicarAntes();
    const pintar = () => {
    /** Las notas de crédito suelen emitirse otro día; la encargada les pone la fecha de la factura que corrigen para que queden en ese día. */
    const ncs = () => {
      const r = (leidos.find(l => !l.error && l.tipo === 'dte') || { filas: [] }).filas.filter(f => /nota de cr/i.test(f.Documento)), vistos = new Set(r.map(f => String(f.Folio)));
      // v162: NC que solo vienen en el Informe de ventas (p. ej. emitidas el 12 y no están en Ventas Diarias del 11)
      for (const l of leidos) { if (l.error || l.tipo !== 'detalle') continue;
        const m = new Map();
        for (const x of l.filas) { if (!/nota de cr/i.test(x.Nombre) || vistos.has(String(x.Folio))) continue;
          const o = m.get(String(x.Folio)) || { Folio: x.Folio, 'Nombre Cliente': x['Razon social'], Total: 0, Fecha: x.Fecha }; o.Total += Number(x.TOTAL) || (Number(x.Cantidad) * Number(x.Precio)) || 0; m.set(String(x.Folio), o); }
        for (const o of m.values()) { r.push(o); vistos.add(String(o.Folio)); } }
      return r; };
    // v162: una NC con fecha posterior a los días del informe pasa sola al último día (como hace la encargada); se puede cambiar abajo
    const autoNC = () => {
      const dias = new Set(); let max = '';
      for (const l of leidos) { if (l.error || (l.tipo !== 'dte' && l.tipo !== 'detalle')) continue;
        for (const x of l.filas) { if (/nota de cr/i.test(l.tipo === 'dte' ? x.Documento : x.Nombre)) continue; const d = isoFecha(x.Fecha); if (d) { dias.add(d); if (d > max) max = d; } } }
      if (!max) return;
      for (const l of leidos) { if (l.error || (l.tipo !== 'dte' && l.tipo !== 'detalle')) continue;
        for (const x of l.filas) { if (!/nota de cr/i.test(l.tipo === 'dte' ? x.Documento : x.Nombre) || x._ncMovida) continue;
          const d = isoFecha(x.Fecha); if (d && !dias.has(d) && d > max) moverNC(x.Folio, max); } }
    };
    const tarjetaNC = () => { const n = ncs(); if (!n.length) return '';
      return `<div class="card ordc"><b>Notas de crédito (${n.length})</b>
        <p class="muted" style="margin:4px 0 8px">Si una nota corrige una factura de otro día, pon la fecha de esa factura: la nota queda en ese día, con su detalle.</p>
        <ul class="ordl">${n.map(f => `<li><span class="grow">NC ${esc(f.Folio)} · ${esc(f['Nombre Cliente'])} · <b>${clp(f.Total)}</b></span>
          <input type="date" class="in" style="min-height:36px;width:auto" data-nc="${esc(f.Folio)}" value="${isoFecha(f.Fecha)}" aria-label="Fecha de la factura que corrige la NC ${esc(f.Folio)}"></li>`).join('')}</ul></div>`; };
    const moverNC = (folio, iso) => {
      const [a, m, d] = iso.split('-');
      for (const l of leidos) { if (l.error) continue;
        for (const f of l.filas) {
          if (String(f.Folio) !== String(folio) || !/nota de cr/i.test(l.tipo === 'dte' ? f.Documento : f.Nombre)) continue;
          if (isoFecha(f.Fecha) !== iso) f._ncMovida = true;
          if (l.tipo === 'dte') { f.Fecha = d + '-' + m + '-' + a; delete f._fo; }
          else { const ant = typeof f._fo === 'number' ? f._fo % 1 : 0; f.Fecha = iso; if (typeof f._fo === 'number') f._fo = Math.floor(Date.UTC(+a, m - 1, +d) / 864e5 + 25569) + ant; }
        } }
    };
    // v414: pasar un folio (factura/boleta) a otro día, p. ej. una factura de hoy que Mi DTE emitió con fecha de ayer
    const esNCoGuia = (l, f) => /nota de cr|gu[ií]a/i.test(l.tipo === 'dte' ? f.Documento : f.Nombre);
    const tipoDoc = (l, f) => /boleta/i.test(l.tipo === 'dte' ? f.Documento : f.Nombre) ? 'B' : 'F';
    const ponerFecha = (l, f, iso) => { const [a, m, d] = iso.split('-');
      if (l.tipo === 'dte') { f.Fecha = d + '-' + m + '-' + a; delete f._fo; }
      else { const ant = typeof f._fo === 'number' ? f._fo % 1 : 0; f.Fecha = iso; if (typeof f._fo === 'number') f._fo = Math.floor(Date.UTC(+a, m - 1, +d) / 864e5 + 25569) + ant; } };
    const moverFolio = (folio, tipo, iso) => {
      for (const l of leidos) { if (l.error || (l.tipo !== 'dte' && l.tipo !== 'detalle')) continue;
        for (const f of l.filas) {
          if (String(f.Folio) !== String(folio) || esNCoGuia(l, f) || tipoDoc(l, f) !== tipo) continue;
          if (!f._fPrev) f._fPrev = isoFecha(f.Fecha);
          const dest = iso || f._fPrev, orig = f._fPrev;
          if (dest === orig) { delete f._aHoy; delete f._fPrev; } else f._aHoy = true;
          ponerFecha(l, f, dest);
        } }
    };
    const tarjetaPasar = () => {
      const dte = leidos.filter(l => !l.error && l.tipo === 'dte'); if (!dte.length) return '';
      // v437: el destino es el día más reciente de los informes subidos (si traen 2 o más días); con un solo día sigue siendo hoy
      const fechasIn = [...new Set(dte.flatMap(l => l.filas.filter(f => !esNCoGuia(l, f)).map(f => isoFecha(f.Fecha))).filter(Boolean))].sort();
      const hoy = (/^\d{4}-\d{2}-\d{2}$/.test(S.pasarD || '') && S.pasarD <= hoyCL()) ? S.pasarD : (fechasIn.length > 1 ? fechasIn[fechasIn.length - 1] : hoyCL());
      const q = String(S.pasarQ || '').trim().toLowerCase(), nombreDoc = f => /boleta/i.test(f.Documento) ? 'Boleta' : 'Factura';
      const docs = dte.flatMap(l => l.filas.filter(f => !esNCoGuia(l, f)).map(f => ({ f, tipo: tipoDoc(l, f) })));
      const movidos = docs.filter(x => x.f._aHoy);
      const hallados = q ? docs.filter(x => !x.f._aHoy && isoFecha(x.f.Fecha) !== hoy && (String(x.f.Folio).includes(q) || String(x.f['Nombre Cliente'] || '').toLowerCase().includes(q))).slice(0, 6) : [];
      const fila = (x, mov) => `<li><span class="grow">${nombreDoc(x.f)} ${esc(x.f.Folio)} · ${esc(x.f['Nombre Cliente'])} · <b>${clp(x.f.Total)}</b> <span class="muted">· ${esc(fcorta(mov ? x.f._fPrev : isoFecha(x.f.Fecha)))}</span></span>
          <button class="btn ${mov ? 'ghost' : 'cu'} sm" data-pf="${esc(x.f.Folio)}" data-pt="${x.tipo}" data-pm="${mov ? 1 : 0}" data-pd="${hoy}">${mov ? 'Dejar su fecha' : 'Cambiar a ' + esc(fcorta(hoy))}</button></li>`;
      return `<div class="card ordc"><b>Cambiar la fecha de un folio</b>
        <p class="muted" style="margin:4px 0 8px">Si un folio salió con fecha de otro día, elige la fecha que debe tener, búscalo aquí y cámbiala.</p>
        <label class="muted" for="pasard" style="display:block;margin-bottom:4px">¿Qué fecha debe tener?</label><input class="in" type="date" id="pasard" value="${hoy}" max="${hoyCL()}" style="margin-bottom:8px">
        <input class="in" id="pasarq" placeholder="N° de folio o cliente" value="${esc(S.pasarQ || '')}" autocomplete="off">
        ${movidos.length ? `<div class="muted" style="margin:10px 0 4px">Cambiarán de fecha (${movidos.length})</div><ul class="ordl">${movidos.map(x => fila(x, true)).join('')}</ul>` : ''}
        ${q ? (hallados.length ? `<ul class="ordl" style="margin-top:8px">${hallados.map(x => fila(x, false)).join('')}</ul>` : '<p class="muted" style="margin:8px 0 0">No hay folios de otros días con eso.</p>') : ''}</div>`;
    };
    autoNC();
    const resumenOrden = () => {
      const d = leidos.find(l => l.orden && l.tipo === 'dte'), k = leidos.find(l => l.orden && l.tipo === 'detalle'), o = d && d.orden, tot = o ? o.SUPERMERCADO + o.DISTRIBUIDORA + o.BODEGA : 0;
      const calc = k ? k.orden.completadas : 0;
      if (!tot && !calc) return '';
      return `<div class="card ordc"><b>Orden automático</b><ul class="ordl">` +
        (tot ? `<li><span>Ventas de oficina separadas por cliente: <b>${o.SUPERMERCADO}</b> a Supermercado, <b>${o.DISTRIBUIDORA}</b> a Distribuidores, <b>${o.BODEGA}</b> a Bodega.</span></li>` : '') +
        (calc ? `<li><span>Agregué <b>TOTAL</b>, <b>NETO</b> y <b>PRODUCTOS</b> en ${calc} líneas del informe de kilos.</span></li>` : '') +
        (o && o.supuestos ? `<li class="warn"><span>${o.supuestos} boleta${o.supuestos > 1 ? 's' : ''} de oficina sin nombre de cliente: la${o.supuestos > 1 ? 's' : ''} dejé como distribuidor.</li>` : '') +
        `</ul><p class="muted" style="margin:0">Al importar, se arman los Excel ordenados para descargar.</p></div>`;
    };
    $('#pv').innerHTML = leidos.map((l, i) => {
      if (l.error) return `<div class="card fcard"><b>${esc(l.nombre)}</b><div class="alert" style="margin-bottom:0">${esc(l.error)}</div></div>`;
      if (l.tipo === 'creditos' && l.registro) { const r = l.resumen;
        return `<div class="card fcard"><div class="row"><div class="grow"><b>Registro de créditos</b><div class="muted">${esc(l.nombre)}${l.base ? ' · al ' + esc(fechaLarga(l.base)) : ''} · actualiza lo que sigue por cobrar y cierra lo ya pagado</div></div>
          <span class="chip warn">${r.abiertas - r.cheques} por cobrar</span><span class="chip cu">${r.cheques} en cheque</span><span class="chip">${clp(r.monto)}</span></div>
          <div class="muted" style="margin-top:6px">${r.pagadas.toLocaleString('es-CL')} facturas pagadas (cierran las que estén abiertas)${r.aparte ? ` · ${r.aparte} incobrables o cheques protestados quedan aparte` : ''}</div>
          ${l.chequesHoja ? `<div class="muted" style="margin-top:4px">Hoja CHEQUES: <b>${l.cheques.filter(x => x.estado !== 'PROTESTADO').length}</b> cheques en cartera${l.cheques.some(x => x.estado === 'PROTESTADO') ? ` y ${l.cheques.filter(x => x.estado === 'PROTESTADO').length} protestados` : ''} (${clp(l.cheques.reduce((a, x) => a + x.monto, 0))}) · se cargan junto con los créditos</div>` : ''}<div id="res${i}"></div></div>`; }
      if (l.tipo === 'creditos') { const ch = l.filas.filter(x => x.estado === 'CHEQUE'), tot = l.filas.reduce((a, x) => a + x.monto, 0);
        return `<div class="card fcard"><div class="row"><div class="grow"><b>Control de crédito</b><div class="muted">${esc(l.nombre)} · solo los documentos que siguen abiertos</div></div>
          <span class="chip warn">${l.filas.length - ch.length} por cobrar</span><span class="chip cu">${ch.length} en cheque</span><span class="chip">${clp(tot)}</span></div><div id="res${i}"></div></div>`; }
      const esG = x => /gu[ií]a/i.test(l.tipo === 'dte' ? x.Documento : x.Nombre);
      const g = l.filas.filter(esG).length, v = l.filas.length - g;
      const fechas = [...new Set(l.filas.map(x => String(x.Fecha)))].join(', ');
      return `<div class="card fcard"><div class="row"><div class="grow"><b>${l.tipo === 'dte' ? 'Ventas Diarias' : 'Informe de ventas (kilos)'}</b>
        <div class="muted">${esc(l.nombre)} · ${esc(fechas)}</div></div>
        <span class="chip">${l.tipo === 'dte' ? v + ' documentos' : v + ' líneas de producto'}</span>${g ? `<span class="chip">${g} ${l.tipo === 'dte' ? 'guías (se omiten)' : 'líneas de guía'}</span>` : ''}</div>
        <div id="res${i}"></div></div>`;
    }).join('') + resumenOrden() + tarjetaNC() + tarjetaPasar() + tarjetaAntes(infoAntes) + avisoRequisitos(leidos) +
      (leidos.length ? `<label class="btn ghost block" id="agr" style="cursor:pointer;text-align:center"><input type="file" id="fi2" accept=".xlsx,.xls,.csv" multiple class="sr">+ Agregar informe</label>` : '') +
      (leidos.some(l => !l.error) && !requisitos(leidos) ? '<button class="btn cu block" id="imp">Importar</button>' : '');
    $$('[data-antes]').forEach(c => c.onchange = () => { antes[c.dataset.antes] = c.checked; pintarTodo(); });
    S.impPendiente = leidos.length > 0;
    { const f2 = $('#fi2'); if (f2) f2.onchange = e => { const a = [...e.target.files]; e.target.value = ''; procesar(a); }; }
    { const pd = $('#pasard'); if (pd) pd.onchange = () => { if (pd.value) { S.pasarD = pd.value; pintar(); } }; }
    { const pq = $('#pasarq');
      if (pq) { pq.oninput = () => { S.pasarQ = pq.value; const pos = pq.selectionStart; pintar(); const n = $('#pasarq'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } }; }
      $$('[data-pf]').forEach(bt => bt.onclick = () => { moverFolio(bt.dataset.pf, bt.dataset.pt, bt.dataset.pm === '1' ? null : bt.dataset.pd); if (bt.dataset.pm !== '1') S.pasarQ = ''; pintar(); }); }
    $$('[data-nc]').forEach(inp => inp.onchange = () => { if (!inp.value) return; moverNC(inp.dataset.nc, inp.value); pintar(); });
    const b = $('#imp'); if (!b) return;
    const lotesDe = l => l.tipo === 'creditos' ? (l.registro ? tandas(l.filas, 1500) : [l.filas]) : l.tipo === 'dte' ? tandas(l.filas, 1200) : tandas(l.filas, 2000, x => String(x.Nombre) + '|' + String(x.Folio));
    b.onclick = async () => {
      b.hidden = true; const sinT = new Set(); let fechas = []; const ag = $('#agr'); if (ag) ag.remove();
      const resumen = [], errores = [];
      // panel de avance: se ve qué archivo se está guardando y cuánto falta
      const NOM = { dte: 'Ventas Diarias', detalle: 'Informe de ventas (kilos)', creditos: 'Control de crédito' };
      const nomL = l => l.registro ? 'Registro de créditos' : NOM[l.tipo];
      const items = leidos.map((l, i) => [l, i]).filter(([l]) => !l.error);
      let T = 0, D = 0; items.forEach(([l]) => T += lotesDe(l).length + (l.registro && l.chequesHoja ? 1 : 0));
      const pp = document.createElement('div'); pp.className = 'card impp run';
      pp.innerHTML = `<div class="row"><span class="spin" id="impsp"></span><b class="grow" id="impt">Guardando en la base de datos…</b><span class="muted" id="impn">0%</span></div>
        <div class="pbar"><i id="impb"></i></div>
        <ul class="imps">${items.map(([l, i]) => `<li data-i="${i}" class="wait"><span class="pt"></span><span class="grow">${nomL(l)} <span class="muted">· ${l.filas.length} ${l.tipo === 'dte' ? 'documentos' : l.tipo === 'detalle' ? 'líneas' : 'créditos'}</span></span><small>En espera</small></li>`).join('')}</ul>
        <p class="muted" style="margin:10px 0 0">No cierres ni cambies de pantalla hasta que termine.</p>`;
      b.parentNode.insertBefore(pp, b);
      const barra = (extra) => { const p = Math.round(D / T * 100); $('#impn', pp).textContent = p + '%'; $('#impb', pp).style.width = Math.max(extra ? 7 : 0, Math.min(100, (D + (extra || 0)) / T * 100)) + '%'; };
      const paso = (i, est, txt) => { const li = $('[data-i="' + i + '"]', pp); li.className = est; $('small', li).textContent = txt; };
      barra(0.35);
      for (const [i, l] of leidos.entries()) {
        if (l.error) continue;
        paso(i, 'run', 'Guardando…'); barra(0.35);
        try {
          if (l.tipo === 'creditos') {
            let r;
            if (l.registro) {
              const lt = lotesDe(l); r = { nuevos: 0, actualizados: 0, saltados: 0, duplicados: 0, cerrados: 0, reabiertos: 0, aparte: 0, sinCambios: 0, conRut: 0, sinRut: 0, sinRutClientes: [] };
              for (const [k, lote] of lt.entries()) {
                if (lt.length > 1) paso(i, 'run', `Parte ${k + 1} de ${lt.length}`);
                const x = await api('cargarCreditos', S.sess.token, lote, { registro: true, base: l.base || '' }); D++; barra(0);
                ['nuevos', 'actualizados', 'saltados', 'duplicados', 'cerrados', 'reabiertos', 'aparte', 'sinCambios'].forEach(c => r[c] += x[c] || 0);
                r.conRut = x.conRut; r.sinRut = x.sinRut; r.sinRutClientes = x.sinRutClientes;
              }
              let chTxt = '';
              if (l.chequesHoja) {
                paso(i, 'run', 'Cheques…');
                try { const c = await api('cargarChequesCartera', S.sess.token, l.cheques, true, { completa: true }); D++; barra(0);
                  chTxt = `<br>Cheques: <b>${c.nuevos}</b> nuevos en cartera${c.yaEstaban ? ` · ${c.yaEstaban} ya estaban` : ''}${c.cobrados ? ` · ${c.cobrados} dados por cobrados` : ''}${c.protestados ? ` · ${c.protestados} protestados` : ''}.`; }
                catch (e) { D++; chTxt = `<br><b>Los cheques no se pudieron cargar:</b> ${esc(e.message)}`; errores.push('Cheques (' + l.nombre + '): ' + e.message); }
              }
              $('#res' + i).innerHTML = `<div class="alert ok" style="margin-bottom:0">Créditos nuevos: <b>${r.nuevos}</b> · actualizados: <b>${r.actualizados}</b>${r.reabiertos ? ` (${r.reabiertos} se reabrieron)` : ''} · cerrados por pago: <b>${r.cerrados}</b>${r.aparte ? ` · pasaron a aparte: ${r.aparte}` : ''}${r.sinCambios ? ` · sin cambios: ${r.sinCambios}` : ''}.
                <b>${r.conRut}</b> ya tienen RUT${r.sinRut ? `, <b>${r.sinRut}</b> no` : ''}.${chTxt}</div>${r.sinRut ? `<button class="btn ghost sm" style="margin-top:8px" data-sinrut>Completar RUT de ${r.sinRutClientes.length} cliente${r.sinRutClientes.length > 1 ? 's' : ''}</button>` : ''}`;
            } else {
            r = await api('cargarCreditos', S.sess.token, l.filas);
            $('#res' + i).innerHTML = `<div class="alert ok" style="margin-bottom:0">Cargados <b>${r.nuevos}</b> documentos nuevos${r.actualizados ? ` y actualizados ${r.actualizados}` : ''}${r.saltados || r.duplicados ? ` (${[r.saltados ? r.saltados + ' sin folio o monto' : '', r.duplicados ? r.duplicados + ' repetidos en el archivo' : ''].filter(Boolean).join(', ')}: omitidos)` : ''}.
              <b>${r.conRut}</b> ya tienen RUT${r.sinRut ? `, <b>${r.sinRut}</b> no` : ''}.</div>${r.sinRut ? `<button class="btn ghost sm" style="margin-top:8px" data-sinrut>Completar RUT de ${r.sinRutClientes.length} cliente${r.sinRutClientes.length > 1 ? 's' : ''}</button>` : ''}`;
            }
            const bb = $('[data-sinrut]', $('#res' + i)); if (bb) bb.onclick = () => abrirSinRut(r.sinRutClientes);
            paso(i, 'ok', 'Listo');
            continue;
          }
          const lotes = lotesDe(l);
          const r = { adApl: 0, adRev: 0, corregidos: 0, corregidas: 0, importados: 0, repetidos: 0, sinVendedor: 0, guias: 0, lineas: 0, omitidas: 0, terminalesSinAsignar: [], fechas: [], productosNuevos: [], porVendedor: {} };
          for (const [k, lote] of lotes.entries()) {
            if (lotes.length > 1) paso(i, 'run', `Parte ${k + 1} de ${lotes.length}`);
            barra(0.35);
            const x = await api(l.tipo === 'dte' ? 'importarDTE' : 'importarDetalle', S.sess.token, lote);
            D++; barra(0);
            ['importados', 'repetidos', 'sinVendedor', 'guias', 'lineas', 'omitidas', 'corregidos', 'corregidas'].forEach(c => r[c] += x[c] || 0);
            r.terminalesSinAsignar = r.terminalesSinAsignar.concat(x.terminalesSinAsignar || []); r.fechas = r.fechas.concat(x.fechas || []);
            r.productosNuevos = r.productosNuevos.concat(x.productosNuevos || []);
            if (x.adelantos) { r.adApl += x.adelantos.aplicados || 0; r.adRev += x.adelantos.revisar || 0; }
            Object.keys(x.porVendedor || {}).forEach(v => r.porVendedor[v] = (r.porVendedor[v] || 0) + x.porVendedor[v]);
          }
          (r.terminalesSinAsignar || []).forEach(t => sinT.add(t)); fechas = fechas.concat(r.fechas);
          const nomV = u => ((S.cat.vendedores || []).find(v => v.usuario === u) || {}).nombre || u || 'Sin vendedor';
          const porV = Object.keys(r.porVendedor).map(u => nomV(u).split(' ')[0] + ' ' + r.porVendedor[u]).join(', ');
          $('#res' + i).innerHTML = `<div class="alert ok" style="margin-bottom:0">` + (l.tipo === 'dte'
            ? `Documentos nuevos: <b>${r.importados}</b>${porV ? ' (' + esc(porV) + ')' : ''}. ${r.repetidos ? r.repetidos + ' ya estaban: no se tocaron, ni lo que ya detallaron los vendedores. ' : ''}${r.sinVendedor ? `<b>${r.sinVendedor}</b> sin vendedor.` : ''}`
            : `Líneas nuevas: <b>${r.lineas}</b> de venta y ${r.guias} de guías. ${r.omitidas ? r.omitidas + ' líneas de documentos que ya estaban se dejaron como estaban. ' : ''}` +
              (r.productosNuevos.length ? `<br>Productos nuevos agregados como inactivos (revísalos en la hoja PRODUCTOS): ${esc(r.productosNuevos.join(', '))}.` : '')) + '</div>';
          paso(i, 'ok', 'Listo');
          resumen.push(l.tipo === 'dte' ? { t: 'dte', n: r.importados, rep: r.repetidos, cor: r.corregidos, ad: r.adApl, adr: r.adRev } : { t: 'det', n: r.lineas, rep: r.omitidas, cor: r.corregidas });
        } catch (e) { $('#res' + i).innerHTML = `<div class="alert" style="margin-bottom:0">${esc(e.message)}</div>`; paso(i, 'err', 'Con error'); errores.push(nomL(l) + ' (' + l.nombre + '): ' + e.message); }
      }
      b.remove(); S.impPendiente = false;
      olvidarCache(true); api('catalogo', S.sess.token).then(c => S.cat = c).catch(() => {});
      guardarOrdenados(leidos, pp);
      D = T; barra(0); pp.classList.remove('run'); pp.classList.add('fin'); $('#impsp', pp).outerHTML = '<span class="okdot">✓</span>';
      { const conErr = !!pp.querySelector('li.err');
        $('#impt', pp).textContent = conErr ? 'Terminó con errores' : 'Importación terminada';
        pp.insertAdjacentHTML('beforeend', conErr
          ? '<div class="implisto mal"><b>Terminó, pero hubo errores.</b> Revisa el detalle de abajo antes de seguir.</div>'
          : '');
        toast(conErr ? 'La importación terminó con errores' : 'Importación lista. Ya puedes seguir trabajando.', conErr); }
      const f = [...new Set(fechas)];
      if (resumen.length) { const d = resumen.filter(x => x.t === 'dte'), k = resumen.filter(x => x.t === 'det'), sum = (a, c) => a.reduce((z, x) => z + x[c], 0);
        const nuevo = sum(d, 'n') + sum(k, 'n'), rep = sum(d, 'rep'), cor = sum(d, 'cor');
        const ad = sum(d, 'ad'), adr = sum(d, 'adr');
        const caja = document.createElement('div');
        caja.className = 'alert ' + (errores.length ? '' : 'ok'); caja.style.marginTop = '12px';
        caja.innerHTML = errores.length
          ? `<b>La importación no terminó bien.</b> ${esc(errores.join(' · '))}<br>Lo que sí se guardó queda; puedes volver a subir los archivos y solo se agrega lo que falta.`
          : nuevo || cor ? `<b>Listo.</b> ${sum(d, 'n')} documentos nuevos · ${sum(k, 'n')} líneas de kilos${cor ? ` · ${cor} cambiaron de día` : ''}`
          : `<b>No había nada nuevo.</b> Todo ya estaba cargado.`;
        if (!errores.length && (ad || adr)) caja.innerHTML += `<br>${ad ? `${ad} folio${ad > 1 ? 's' : ''} detallado${ad > 1 ? 's' : ''} con lo anotado por vendedores` : ''}${ad && adr ? ' · ' : ''}${adr ? `${adr} sin calzar (el vendedor ve el motivo en Anotar folio)` : ''}`;
        pp.insertAdjacentElement('afterend', caja); }
      if (f.length === 1 && f[0] !== S.fecha) { S.fecha = f[0]; pintarDia(); toast('Mostrando el ' + fechaLarga(S.fecha)); }
      if (sinT.size) toast('Hay terminales sin vendedor: ' + [...sinT].join(', ') + '. Asígnalos abajo.', true);
      cargarTerminales([...sinT], f.slice().sort());
    };
    };
    pintar();
  }
  /** Genera los Excel ordenados y los sube al Drive; si no se puede, quedan para descargar. */
  async function guardarOrdenados(leidos, pp) {
    const box = document.createElement('details'); box.className = 'mas'; pp.insertAdjacentElement('afterend', box);
    let libros = [];
    try { await cargarXLSX(); leidos.filter(l => !l.error && (l.tipo === 'dte' || l.tipo === 'detalle')).forEach(l => libros = libros.concat(libroOrdenado(l))); }
    catch (e) { box.innerHTML = `<div class="alert" style="margin:0">No pude armar los archivos ordenados: ${esc(e.message)}</div>`; return; }
    if (!libros.length) { box.remove(); return; }
    libros.forEach(x => x.b64 = XLSX.write(x.libro, { bookType: 'xlsx', type: 'base64' }));
    const bajar = x => { const bin = atob(x.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = x.nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
    const pinta = () => { box.innerHTML = `<summary>Excel ordenados (${libros.length}) · para descargar</summary><ul class="ordl">${libros.map((x, i) => `<li><span class="grow">${esc(x.nombre)}</span>
      
      <button class="btn ghost sm" data-b="${i}">Descargar</button></li>${x.error ? `<li class="warn">${esc(x.error)}</li>` : ''}`).join('')}</ul>
      ${libros.some(x => x.error) ? '<button class="btn sm" id="reint">Reintentar guardado en Drive</button>' : ''}`;
      $$('[data-b]', box).forEach(bt => bt.onclick = () => bajar(libros[bt.dataset.b]));
      };
    pinta();
  }
  // días que se muestran en la tabla de terminales (S.diasTerm): los recién importados, o el día elegido
  async function cargarTerminales(resaltar = [], dias) {
    if (dias && dias.length) S.diasTerm = dias;
    const ds = (S.diasTerm && S.diasTerm.length ? S.diasTerm : [S.fecha]).slice().sort();
    const t = await api('listarTerminales', S.sess.token, ds);
    const internos = /^(OFICINA|DESKTOP|LAPTOP|PC-)/i;
    $('#term').innerHTML = `<div class="tw"><table><thead><tr><th>Terminal</th>${ds.map(d => `<th class="r">Docs ${fcorta(d)}</th>`).join('')}<th>Vendedor de siempre</th>${ds.map(d => `<th>Solo el ${fcorta(d)}</th>`).join('')}</tr></thead><tbody>${t.map(x => `
      <tr><td><b>${esc(x.terminal)}</b> ${resaltar.includes(x.terminal) || (!x.vendedor && x.documentos) ? '<span class="chip bad">sin asignar</span>' : ''}
        ${internos.test(x.terminal) && !x.vendedor ? '<span class="chip">uso interno</span>' : ''}</td>${ds.map(d => `<td class="r">${(x.porFecha || {})[d] || 0}</td>`).join('')}
      <td><select class="in" style="min-height:38px" data-t="${esc(x.terminal)}"><option value="">— Ninguno —</option>${opcVend(x.vendedor)}</select></td>
      ${ds.map(d => `<td><select class="in" style="min-height:38px" data-td="${esc(x.terminal)}" data-f="${d}"><option value="">— el de siempre —</option>${opcVend((x.soloDia || {})[d] || '', false, true)}</select></td>`).join('')}</tr>`).join('')}
      </tbody></table></div>`;
    $$('#term select[data-td]').forEach(s => s.onchange = async () => {
      try {
        const r = await api('asignarTerminalDia', S.sess.token, s.dataset.td, s.dataset.f, s.value);
        olvidarCache(false);
        toast(`${s.dataset.td} el ${fcorta(s.dataset.f)} → ${s.value || 'el de siempre'}${r.documentosReasignados ? ` · ${r.documentosReasignados} documentos pasados` : ''}`);
      } catch (e) { toast(e.message || 'No se pudo cambiar'); }
      cargarTerminales();
    });
    $$('#term select[data-t]').forEach(s => s.onchange = async () => {
      const r = await api('asignarTerminal', S.sess.token, s.dataset.t, s.value);
      S.cat = await api('catalogo', S.sess.token);
      toast(`${s.dataset.t} → ${s.value || 'ninguno'}${r.documentosReasignados ? ` · ${r.documentosReasignados} documentos reasignados` : ''}`);
      cargarTerminales();
    });
  }
}

/* ============ EFECTIVO DEL DÍA: conteo de billetes y monto a depositar ============ */
const BILLETES = [20000, 10000, 5000, 2000, 1000], MONEDAS = [500, 100, 50, 10];
async function vEfectivo(m) {
  const r = await api('getConteoEfectivo', S.sess.token, S.fecha), cerrada = r.estado === 'CERRADA';
  if (!r.vendedores.length) return render(m, `<h2>Efectivo del día</h2><div class="empty"><b>Sin movimientos este día</b>Parte importando los informes de Mi DTE.</div>`);
  const n = el => soloDigitos(el.value);
  render(m, `<h2>Efectivo del día</h2><p class="lead">Cuenta billetes y monedas de cada vendedor.</p>
    <div id="efpend" class="efpend" hidden></div>
    ${r.vendedores.map((v, i) => `<div class="card efv" data-u="${esc(v.usuario)}" data-esp="${v.esperado}" data-ap="${v.aparte ? 1 : ''}" style="margin-bottom:10px">
      <button type="button" class="efh" aria-expanded="false"><span class="grow"><b>${esc(v.nombre)}${v.aparte ? ' <span class="chip">Depósito aparte</span>' : ''}</b><small>Debe entregar ${clp(v.esperado)}</small></span><span data-hdf></span><i class="dcar" aria-hidden="true"></i></button>
      <div class="efb" hidden>
      <div class="bill">${BILLETES.map(b => `<label><span>${clp(b)}</span><input class="in n" inputmode="numeric" data-b="${b}" value="${v['b' + b] ? v['b' + b] * b : ''}" ${cerrada ? 'disabled' : ''} aria-label="Total en billetes de ${clp(b)} de ${esc(v.nombre)}" placeholder="0"><em class="sub" data-sb="${b}"></em></label>`).join('')}</div>
      <div class="bill mons">${MONEDAS.map(b => `<label><span>Monedas de ${clp(b)}</span><input class="in n" inputmode="numeric" data-m="${b}" value="${v['m' + b] ? v['m' + b] * b : ''}" ${cerrada ? 'disabled' : ''} aria-label="Total en monedas de ${clp(b)} de ${esc(v.nombre)}" placeholder="0"><em class="sub" data-sm="${b}"></em></label>`).join('')}
        ${v.monedasOtras ? `<label><span>Monedas (conteo anterior)</span><b class="sub2" data-mo="${v.monedasOtras}">${clp(v.monedasOtras)}</b></label>` : ''}</div>
      <div class="row efr"><span class="muted">Billetes <b data-bt></b> · contado <b data-ct></b></span><span class="grow"></span><span data-df></span></div>
      </div></div>`).join('')}
    <div class="card" id="efs" style="border:1.5px solid var(--ink);padding:10px 14px">
      <dl class="efd"><dt>Debían entregar (sin Helados)</dt><dd id="s_esp"></dd>
        <dt>Billetes contados</dt><dd id="s_bil"></dd>
        <dt class="efdb">Cuántos de cada billete</dt><dd class="efdb" id="s_bd"></dd>
        <dt>Monedas (al pozo de monedas)</dt><dd id="s_mon"></dd>
        <dt>Diferencia</dt><dd id="s_dif"></dd>
        <dt>Gastos del día (los repone la caja chica)</dt><dd id="s_gas"></dd>
        <dt class="efdb" id="s_rmt">Monedas con que se repusieron los gastos</dt><dd class="efdb" id="s_rm"></dd>
        <dt><b>Efectivo a depositar</b></dt><dd id="s_dep"></dd></dl>
      <small class="muted" id="s_ccn"></small>
      <dl class="efd" id="s_hel" hidden style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--line,#ccc)"><dt><b>Helados (se deposita aparte)</b></dt><dd></dd>
        <dt>Billetes contados</dt><dd id="h_bil"></dd><dt>Gastos de Helados</dt><dd id="h_gas"></dd>
        <dt>Monedas (al pozo)</dt><dd id="h_mon"></dd><dt>Efectivo de Helados</dt><dd id="h_tot"></dd><dt id="h_dpt">Ya depositado (depósitos registrados)</dt><dd id="h_dpd"></dd><dt><b id="h_lbl">Efectivo a depositar de Helados</b></dt><dd id="h_dep"></dd></dl>
      ${cerrada ? '<p class="muted">El día está cerrado: para cambiar el conteo hay que reabrirlo desde Rendición.</p>' : '<div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn cu" id="efg">Guardar conteo</button></div>'}</div>`);
  const filas = $$('.efv', m);
  function calc() {
    let esp = 0, bil = 0, mon = 0, hb = 0, hm = 0; const por = {}; BILLETES.forEach(b => por[b] = 0);
    filas.forEach(f => {
      let b = 0; $$('[data-b]', f).forEach(i => { const t = n(i), d = Number(i.dataset.b); b += t; if (!f.dataset.ap) por[d] += t; $('[data-sb="' + d + '"]', f).innerHTML = t % d ? '<span style="color:var(--bad,#b3261e)">Debe ser múltiplo de ' + clp(d) + '</span>' : ''; });
      let mo = Number(($('[data-mo]', f) || {dataset: {}}).dataset.mo || 0); $$('[data-m]', f).forEach(i => { const t = n(i), d = Number(i.dataset.m); mo += t; $('[data-sm="' + d + '"]', f).innerHTML = t % d ? '<span style="color:var(--bad,#b3261e)">Debe ser múltiplo de ' + clp(d) + '</span>' : ''; });
      const e = Number(f.dataset.esp), dif = b + mo - e;
      $('[data-bt]', f).textContent = clp(b); $('[data-ct]', f).textContent = clp(b + mo);
      $('[data-hdf]', f).innerHTML = b + mo === 0 ? '<span class="chip">Por contar</span>' : dif === 0 ? '<span class="chip ok">Cuadra</span>' : `<span class="chip ${dif < 0 ? 'bad' : 'warn'}">${dif < 0 ? 'Falta ' : 'Sobra '}${clp(Math.abs(dif))}</span>`;
      $('[data-df]', f).innerHTML = b + mo === 0 ? '' : dif === 0 ? '<span class="chip ok">Cuadra</span>' : `<span class="chip ${dif < 0 ? 'bad' : 'warn'}">${dif < 0 ? 'Falta ' : 'Sobra '}${clp(Math.abs(dif))}</span>`;
      f.classList.toggle('cont', b + mo > 0); f.classList.toggle('por', b + mo === 0 && e > 0);
      if (f.dataset.ap) { hb += b; hm += mo; } else { esp += e; bil += b; mon += mo; }
    });
    const cc = r.cajaChica || 0, dif = bil + mon - esp;
    $('#s_bd').innerHTML = BILLETES.map(d => { const q = por[d] / d; return q ? `<span class="efbl">${Math.round(q)} × ${clp(d)}</span>` : ''; }).join('') || '—';
    $('#s_esp').textContent = clp(esp); $('#s_bil').textContent = clp(bil); $('#s_mon').textContent = clp(mon);
    $('#s_ccn').textContent = cc ? 'Ya se descontó ' + clp(cc) + ' de caja chica (se saca desde Caja → Caja chica).' : '';
    const faltan = filas.filter(f => !f.classList.contains('cont'));
    const pb = $('#efpend');
    if (pb) { pb.hidden = !faltan.length; pb.innerHTML = faltan.length ? '<b>Falta contar el efectivo de ' + faltan.length + ' ' + (faltan.length === 1 ? 'vendedor' : 'vendedores') + ':</b> ' + faltan.map(f => `<button type="button" class="ghostlink" data-ir="${esc(f.dataset.u)}">${esc($('b', f).textContent)}</button>`).join(' · ') : ''; }
    $('#s_dif').innerHTML = bil + mon === 0 ? '—' : dif === 0 ? '<span class="chip ok">Cuadra</span>' : `<span class="chip ${dif < 0 ? 'bad' : 'warn'}">${dif < 0 ? 'Faltan ' : 'Sobran '}${clp(Math.abs(dif))}</span>`;
    $('#s_gas').textContent = clp(r.gastos || 0);
    const rm = r.reposMonedas || 0; $('#s_rm').textContent = rm ? '− ' + clp(rm) : ''; $('#s_rmt').style.display = $('#s_rm').style.display = rm ? '' : 'none';
    $('#s_dep').textContent = clp(bil + (r.gastos || 0) - cc - rm);
    const hh = $('#s_hel'), hay = filas.some(f => f.dataset.ap); hh.hidden = !hay;
    if (hay) { $('#h_bil').textContent = clp(hb); $('#h_gas').textContent = clp(r.gastosHelados || 0); $('#h_mon').textContent = clp(hm); const ht = hb + (r.gastosHelados || 0), hd = r.depositosHelados || 0, falta = ht - hd;
      $('#h_tot').textContent = clp(ht); $('#h_dpd').textContent = hd ? '− ' + clp(hd) : ''; $('#h_dpt').style.display = $('#h_dpd').style.display = hd ? '' : 'none';
      $('#h_lbl').textContent = hd ? (falta > 0 ? 'Falta depositar de Helados' : falta < 0 ? 'Depositado de más' : 'Helados: todo depositado ✓') : 'Efectivo a depositar de Helados';
      $('#h_dep').textContent = hd && falta === 0 ? '$0' : clp(Math.abs(falta)); }
    return { esp, bil, mon, cc };
  }
  m.oninput = e => { if (e.target.matches('input')) { S.tocado = true; calc(); } };
  // de a uno: al abrir un vendedor se cierra el que estaba abierto
  const abrirEf = f => {
    filas.forEach(x => { const on = x === f; $('.efb', x).hidden = !on; $('.efh', x).setAttribute('aria-expanded', String(on)); x.classList.toggle('abierto', on); });
    if (f) { f.scrollIntoView({ block: 'nearest' }); const i = $('[data-b]', f); if (i && !cerrada && !i.value) setTimeout(() => i.focus({ preventScroll: true }), 50); }
  };
  m.addEventListener('click', e => {
    const ir0 = e.target.closest('[data-ir]'); if (ir0) { const f = filas.find(x => x.dataset.u === ir0.dataset.ir); if (f) abrirEf(f); return; }
    const h = e.target.closest('.efh'); if (h) { const f = h.closest('.efv'); abrirEf(f.classList.contains('abierto') ? null : f); }
  });
  calc();
  if ($('#efg')) $('#efg').onclick = async () => {
    const mal = $$('[data-b],[data-m]', m).find(i => n(i) % Number(i.dataset.b || i.dataset.m));
    if (mal) { toast('Revisa los montos: cada uno debe ser múltiplo de su billete o moneda'); mal.focus(); return; }
    const b = $('#efg'); b.disabled = true;
    const datos = { cajaChica: r.cajaChicaConteo || 0, obs: r.obs || '', filas: filas.map(f => { const o = { vendedor: f.dataset.u, monedasOtras: Number(($('[data-mo]', f) || {dataset: {}}).dataset.mo || 0) }; $$('[data-b]', f).forEach(i => o['b' + i.dataset.b] = n(i) / Number(i.dataset.b)); $$('[data-m]', f).forEach(i => o['m' + i.dataset.m] = n(i) / Number(i.dataset.m)); return o; }) };
    try { await api('guardarConteoEfectivo', S.sess.token, S.fecha, datos); toast('Conteo guardado'); S.tocado = false; } finally { b.disabled = false; }
  };
}

/* ============ RENDICIÓN ============ */
async function vResumen(m) {
  const r = await api('getResumen', S.sess.token, S.fecha);
  const t = r.totales, cerrada = r.estado === 'CERRADA';
  // pasos del día: qué está listo y qué falta, en orden
  const docs = r.porVendedor.reduce((a, v) => a + v.documentos, 0), pend = r.porVendedor.reduce((a, v) => a + v.pendientes, 0);
  const pasos = [
    ['Importar ventas', docs ? docs + ' documentos' : 'Sube los Excel de Mi DTE', docs > 0, 'importar'],
    ['Vendedores detallan', docs ? (pend ? `Faltan ${pend} de ${docs}` : 'Todos listos') : 'Después de importar', docs > 0 && !pend, 'folios'],
    ['Revisar avisos', !docs ? '—' : r.alertas.length ? r.alertas.length + ' por revisar' : 'Sin avisos', docs > 0 && !r.alertas.length, 'avisos'],
    ['Cerrar el día', cerrada ? 'Archivo generado' : 'Genera el archivo', cerrada, 'cerrar']];
  const actual = pasos.findIndex(p => !p[2]);
  render(m, `<div class="row"><div class="grow"><h2>Rendición</h2><p class="lead" style="margin:0">${fechaLarga(S.fecha)}</p></div>
      <span class="chip ${cerrada ? 'ok' : 'cu'}">${cerrada ? 'Cerrada' : 'Abierta'}</span></div>
    <div id="lnk"></div><div id="mdia"></div>
    <div class="kpis" style="margin-top:14px"><div><span>Venta neta</span><b>${clp(t.venta)}</b>${t.nc ? `<small>${clp(t.venta + t.nc)} − ${clp(t.nc)} en notas de crédito</small>` : ''}</div><div><span>Venta contado</span><b>${clp(t.contado)}</b></div><div><span>Crédito total</span><b>${clp(t.credito)}</b><small>${clp(t.creditoVenta)} a crédito · ${clp(t.creditoCheque)} en cheques</small></div>
      <div><span>Cobranza</span><b>${clp(t.cobranza)}</b></div><div><span>Gastos</span><b>${clp(t.gastos)}</b></div>
      <div class="cash"><span>Efectivo a recibir</span><b>${clp(t.efectivo)}</b></div></div>
    <div id="avc"></div>
    ${r.porVendedor.length ? '' : '<h3>Por categoría</h3>'}
    ${r.porVendedor.length ? `<div class="row" style="margin:18px 0 8px"><h3 class="grow" style="margin:0">Por categoría</h3>
      <button type="button" class="btn ghost sm" id="impTodos">Imprimir inspección de todos</button></div>
    ${GRUPOS_RES.map(([tit, test, cl]) => { const L = r.porVendedor.filter(test); if (!L.length) return ''; const pend = L.reduce((s, v) => s + (v.pendientes || 0), 0), nDoc = L.reduce((s, v) => s + (v.documentos || 0), 0);
      return `<section class="gsec ${cl}"><header class="gh"><div class="grow"><h4>${tit}</h4><small>${L.length} ${L.length === 1 ? 'rendición' : 'rendiciones'}${!nDoc ? ' · sin folios' : pend ? ' · ' + pend + ' folios por detallar' : ' · todo detallado'}</small></div><div class="gsum"><span>Venta del grupo</span><b>${clp(L.reduce((s, v) => s + (v.venta || 0), 0))}</b></div></header><div class="vcards">${L.map(v => cardRes(v, r)).join('')}</div></section>`; }).join('')}` : '<div class="empty"><b>Sin movimientos este día</b>Parte importando los informes de Mi DTE.</div>'}
    ${r.sinAsignar.length ? `<h3>Documentos sin vendedor</h3><div class="tw"><table><thead><tr><th>Documento</th><th>Cliente</th><th>Terminal</th><th class="r">Total</th><th>Asignar a</th></tr></thead><tbody>
      ${r.sinAsignar.map(d => `<tr><td>${esc(d.tipo.replace(' Electrónica', ''))} ${esc(d.folio)}</td><td>${esc(d.cliente)}</td><td>${esc(d.terminal)}</td><td class="r">${clp(d.total)}</td>
        <td><select class="in" style="min-height:38px" data-fk="${esc(d.folio_key)}"><option value="">Elegir…</option>${opcVend('', false, false, true)}</select></td></tr>`).join('')}</tbody></table></div>
      ` : ''}
    <h3>Otros movimientos</h3><div class="kpis"><div><span>Proveedores</span><b>${clp(t.proveedores)}</b></div><div><span>Consumo (venta en bodega)</span><b>${clp(t.consumo)}</b></div></div>
    ${r.alertas.length ? `<details class="alert avz" id="avisos"><summary><b>Antes de cerrar</b><span class="muted">${r.alertas.length} ${r.alertas.length === 1 ? 'aviso' : 'avisos'}</span></summary><ul>${r.alertas.map(a => `<li>${esc(a)}</li>`).join('')}</ul></details>`
      : r.porVendedor.length ? '<div class="alert ok">Todo cuadra. Puedes cerrar la rendición.</div>' : ''}
    <div class="row" style="margin-top:18px;justify-content:flex-end">
      ${cerrada ? (['ADMIN', 'SUPERVISOR', 'RENDICION'].includes(S.sess.rol) ? '<button class="btn ghost" id="re">Reabrir rendición</button>' : '')
        : '<button class="btn cu" id="cl">Cerrar y generar archivo de rendición</button>'}</div>
    `);
  // v181: «Documentos sin vendedor» cuyo terminal ya tiene dueño (p. ej. se editó a mano en la planilla): se asignan solos y se recarga
  if (r.sinAsignar.length && !S.reasig) { S.reasig = true; api('reasignarSinVendedor', S.sess.token).then(x => { if (x && x.asignados) { olvidarCache(false); toast('Se asignaron ' + x.asignados + ' documentos a su vendedor'); ir('resumen', true); } }).catch(() => {}).finally(() => setTimeout(() => { S.reasig = false; }, 60000)); }
  // v455: «Este día se rinde el mismo día» (quien rinde con el día anterior, p. ej. si un jueves no sale a ruta)
  api('getMismoDia', S.sess.token, S.fecha).then(md => {
    const box = $('#mdia', m); if (!box || !document.body.contains(m) || !md.hay) return;
    const puede = ['ADMIN', 'SUPERVISOR', 'RENDICION'].includes(S.sess.rol), quienes = md.vendedores.join(' y ');
    box.innerHTML = md.activo
      ? `<div class="alert mdi"><b>Este día se rinde el mismo día.</b> ${esc(quienes)} rinden hoy con lo de hoy${md.porFeriado ? ' (mañana es feriado)' : ''}.${puede && !md.porFeriado && !md.cerrada ? ' <button type="button" class="btn ghost sm" id="mdq">Volver a lo normal</button>' : ''}</div>`
      : '';   // v457: sin la línea «¿hoy se rinde el mismo día?» (pedido del dueño)
    const marcar = async act => {
      if (!await confirmarHoja(act ? 'Rendir este día el mismo día' : 'Volver a lo normal', act ? `${quienes} rinden ${fechaLarga(S.fecha)} con lo de ese día, y el día siguiente no lo trae.` : `${quienes} vuelven a rendir con el día anterior.`, act ? 'Sí, marcar' : 'Sí, volver')) return;
      try { await api('marcarMismoDia', S.sess.token, S.fecha, act); olvidarCache(false); toast(act ? 'Listo: este día se rinde el mismo día' : 'Vuelve a lo normal'); ir('resumen', true); } catch (e) { errorApi(e); }
    };
    const a = $('#mdp', box), b = $('#mdq', box); if (a) a.onclick = () => marcar(true); if (b) b.onclick = () => marcar(false);
  }).catch(() => {});
  // Avance de vendedores (v78): detallado, adelantos y última vez que el servidor recibió algo de cada uno
  api('getAvance', S.sess.token, S.fecha).then(av => {
    const box = $('#avc', m); if (!box || !document.body.contains(m) || !av.vendedores.length) return;
    const ahora = Date.parse(new Date().toLocaleString('sv-SE', { timeZone: 'America/Santiago' }).replace(' ', 'T')), esHoy = S.fecha === hoyCL();
    const cuando = u => { if (!u || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(u))) return ['Sin actividad', 'mut']; const min = Math.round((ahora - Date.parse(u.replace(' ', 'T'))) / 60000), hh = u.slice(11, 16);
      return [(esHoy ? (min < 2 ? 'hace un momento' : min < 60 ? 'hace ' + min + ' min' : 'hace ' + Math.floor(min / 60) + ' h') + ' · ' : '') + hh, esHoy && min > 120 ? 'warn' : 'ok']; };
    const act = av.vendedores.filter(v => v.ultima).length, abierto = (() => { try { return localStorage.getItem('rn_avc') === '1'; } catch (e) { return false; } })();
    box.innerHTML = `<details class="avd" ${abierto ? 'open' : ''}><summary><b>Avance de vendedores</b><span class="muted">${act} de ${av.vendedores.length} con actividad hoy</span></summary>
      
      <div class="avs">${av.vendedores.map(v => { const a = v.adelantos, ad = a.esperando + a.aplicado + a.revisar, [t, c] = cuando(v.ultima), p = v.documentos ? Math.round(v.detallados / v.documentos * 100) : 0;
        return `<div class="av" data-av="${esc(v.usuario)}" role="button" tabindex="0"><div class="row"><b class="grow">${esc(v.nombre)}${v.reemplazo ? ` <span class="chip" title="Hoy lo reemplazó">Reemplazo: ${esc(v.reemplazo)}</span>` : ''}</b><span class="chip ${c === 'warn' ? 'warn' : c === 'ok' ? 'ok' : ''}" title="Última vez que el servidor recibió algo de este vendedor">${esc(t)}</span></div>
          <div class="meter" style="margin:8px 0 4px"><div class="bar"><i style="width:${p}%"></i></div><b>${v.documentos ? v.detallados + ' de ' + v.documentos : 'Sin folios'}</b></div>
          <div class="muted">${ad ? `Adelantos: ${[a.esperando ? a.esperando + ' esperando Mi DTE' : '', a.aplicado ? a.aplicado + ' aplicados' : '', a.revisar ? a.revisar + ' por revisar' : ''].filter(Boolean).join(' · ')}` : 'Sin folios adelantados'}${v.cobranza || v.gastos || v.depositos ? ` · ${[v.cobranza ? v.cobranza + ' cobranza' : '', v.gastos ? v.gastos + ' gastos' : '', v.depositos ? v.depositos + ' depósito' + (v.depositos > 1 ? 's' : '') : ''].filter(Boolean).join(', ')}` : ''}</div></div>`; }).join('')}</div></details>`;
    $$('[data-av]', box).forEach(c => { const ver = () => abrirAnotados(c.dataset.av, () => { olvidarCache(false); ir('resumen', true); }); c.onclick = ver; c.onkeydown = e => { if (e.key === 'Enter') ver(); }; });
    $('.avd', box).ontoggle = e => { try { localStorage.setItem('rn_avc', e.target.open ? '1' : '0'); } catch (x) {} };
  }).catch(() => {});
  $$('[data-detallar]', m).forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); S.vend = b.dataset.detallar; S.filtro = 'pend'; ir('folios'); });
  $$('[data-ver]', m).forEach(c => {
    c.onclick = e => { if (e.target.closest('.rsal2')) return; abrirVendedor(c.dataset.ver); };
    c.onkeydown = e => { if (e.target.closest('.rsal2')) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirVendedor(c.dataset.ver); } };
  });
  if ($('#impTodos')) $('#impTodos').onclick = () => imprimirInspeccion('');
  $$('[data-paso]', m).forEach(b => b.onclick = () => {
    const p = b.dataset.paso;
    if (p === 'importar' || p === 'folios') return ir(p);
    const el = p === 'avisos' ? $('#avisos') : ($('#cl') || $('#lnk'));
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  });
  const enlace = (url, txt, quieto) => { $('#lnk').innerHTML = `<div class="alert ok fcard" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <span class="grow">${txt}</span><a class="btn cu" href="${esc(url)}" target="_blank" rel="noopener">${txt.indexOf('borrador') >= 0 ? 'Ver borrador' : 'Abrir archivo'}</a></div>`;
    if (!quieto) $('#lnk').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  // v180: si la planilla del día ya existe, botón para abrirla sin regenerar
  api('archivoRendicion', S.sess.token, S.fecha).then(a => { if (a && a.url && a.cerrada && document.body.contains(m) && !$('#lnk a', m))
    enlace(a.url, 'La rendición de este día ya está cerrada.', true); }).catch(() => {});
  const pv = $('#pv'); if (pv) pv.onclick = async () => {
    pv.disabled = true;
    try { const r2 = await api('vistaPreviaRendicion', S.sess.token, S.fecha);
      enlace(r2.url, r2.cerrada ? 'Este día está cerrado: este es el archivo definitivo.' : 'Borrador actualizado con lo último. Es siempre el mismo archivo: toca «Actualizar borrador» cuando quieras verlo al día y, al cerrar el día, queda como el definitivo.'); }
    finally { pv.disabled = false; } };
  $$('select[data-fk]', m).forEach(s => s.onchange = async () => { if (!s.value) return;
    await api('asignarVendedor', S.sess.token, s.dataset.fk, s.value); toast('Asignado'); ir('resumen'); });
  const re = $('#re'); if (re) re.onclick = async () => { if (!confirm('¿Reabrir la rendición de este día?')) return; await api('reabrirRendicion', S.sess.token, S.fecha); ir('resumen'); };
  const cl = $('#cl'); if (cl) cl.onclick = async () => {
    cl.disabled = true;
    try {
      let res = await api('cerrarRendicion', S.sess.token, S.fecha, false);
      if (!res.ok) {
        if (!confirm('Hay pendientes:\n\n• ' + res.alertas.join('\n• ') + '\n\n¿Cerrar de todas formas?')) { cl.disabled = false; return; }
        res = await api('cerrarRendicion', S.sess.token, S.fecha, true);
      }
      toast('Rendición cerrada'); await vResumen(m); $('#lnk') && (() => { $('#lnk').innerHTML = `<div class="alert ok fcard" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <span class="grow">Rendición cerrada y guardada en Resumen Rendición.</span><a class="btn cu sm" href="${esc(res.url)}" target="_blank" rel="noopener">Abrir archivo</a></div>`; })();
    } catch (e) { cl.disabled = false; }
  };
}

/* ============ DEPÓSITOS DE EFECTIVO ============ */
/** La lista de efectivo por depositar tiene que salir de lo último guardado: se espera a que terminen los guardados pendientes
    (detalle de folios en cola o sin conexión) y se pide de nuevo al servidor, sin usar la copia guardada en el teléfono. */
async function frescoDep(esV) {
  if (COLA.length || (EN_LINEA && pendActivos().length)) toast('Guardando tus folios antes de mostrar los depósitos…');
  for (let i = 0; i < 40 && (COLA.length || (EN_LINEA && pendActivos().length)); i++) { if (EN_LINEA && !colaCorriendo && !COLA.length) sincronizar(); await new Promise(r => setTimeout(r, 400)); }
  if (EN_LINEA) CACHE.delete(claveApi('efectivoParaDepositar', [S.sess.token, S.fecha, esV ? '' : S.vend]));
  return api('efectivoParaDepositar', S.sess.token, S.fecha, esV ? '' : S.vend);
}
async function vDepositos(m) {
  const esV = S.sess.rol === 'VENDEDOR';
  if (!esV && !S.vend) S.vend = S.cat.vendedores[0] && S.cat.vendedores[0].usuario;
  const r = await frescoDep(esV);
  const cerrada = r.estadoDia === 'CERRADA';
  const soloVer = false;      // v386: se revirtió v285: la oficina vuelve a registrar y borrar depósitos
  // El depósito no se asocia a folios: se compara en plata. Efectivo del día (ventas + cobranza) contra lo depositado.
  const q = r.resumen || (() => { const ev = r.folios.reduce((t, x) => t + x.efectivo, 0), ec = r.cobranzas.reduce((t, x) => t + x.efectivo, 0), dp = r.depositos.reduce((t, x) => t + x.monto, 0);
    return { efectivoVentas: ev, efectivoCobranza: ec, gastos: 0, disponible: ev + ec, depositado: dp, saldo: ev + ec - dp }; })();
  const sinMov = !q.efectivoVentas && !q.efectivoCobranza && !q.depositado && !r.depositos.length;
  render(m, `<h2>Depósito</h2>
    ${esV ? '' : `<div class="row" style="margin-bottom:12px"><select class="in" style="width:auto" id="dv">${opcVend(S.vend, false, true, true)}</select></div>`}
    ${esV ? '<p class="muted" style="margin:-4px 2px 10px">Solo si depositaste efectivo antes de rendir. Si no, no necesitas hacer nada aquí.</p>' : ''}
    <div class="card dsaldo ${esV || q.saldo <= 0 ? 'dsok' : ''}"><small>${esV ? 'Depositado ' + (S.fecha === hoyCL() ? 'hoy' : 'este día') : q.saldo < 0 ? 'Depositaron de más' : q.saldo === 0 && q.depositado ? 'Todo depositado' : 'Sin depositar'}</small><b>${clp(esV ? q.depositado : Math.abs(q.saldo))}</b>
      <div class="dl2"><span>Efectivo del día ${clp(q.disponible)}</span>${esV ? '' : `<span>Depositado ${clp(q.depositado)}</span>`}</div></div>
    ${soloVer ? '' : cerrada ? '<div class="alert">La rendición de este día está cerrada. Solo lectura.</div>' : `<div class="card">
      <label class="f">¿En qué banco?</label>
      <div class="b3" id="dbs">${S.cat.bancos.map(b => `<button type="button" data-b="${esc(b)}">${esc(b)}</button>`).join('')}</div><input type="hidden" id="db" value="">
      <label class="f" for="dm">Monto depositado</label><input class="in n gmon" id="dm" inputmode="numeric" value="${!esV && q.saldo > 0 ? q.saldo : ''}" placeholder="$ 0">
      <label class="f" for="dr" style="margin-top:6px">N° de operación <span class="muted">(opcional)</span></label><input class="in" id="dr" inputmode="numeric" placeholder="Ej. 48213390">
      <div id="dsal"></div>
      <button class="btn cu block" id="dg" style="margin-top:8px">Registrar depósito</button></div>`}
    <details class="mas" style="margin:0 0 12px"><summary>Cómo se calcula</summary><ul class="info">
      <li>Efectivo de las ventas: <b>${clp(q.efectivoVentas)}</b></li><li>Efectivo de cobranza: <b>${clp(q.efectivoCobranza)}</b></li>
      <li>Ya depositado: <b>− ${clp(q.depositado)}</b></li></ul></details>
    <div class="csec">Depositado ${S.fecha === hoyCL() ? 'hoy' : 'este día'}</div>
    ${r.depositos.length ? r.depositos.map(d => `<div class="card" style="margin-bottom:8px"><div class="row">
      <div class="grow"><b>${esc(d.banco)}</b> ${d.referencia ? '· N° ' + esc(d.referencia) : ''}${d.por ? `<div class="muted">Registró ${esc(d.por)}</div>` : ''}
        ${d.folios.length || d.cobranzas.length ? `<div class="muted">Registrado con ${d.folios.length + d.cobranzas.length} folio(s) asociados</div>` : ''}
        <div style="margin-top:6px">${chipsAdj(d.adjuntos, 'DEPOSITOS', d.id, !cerrada || !esV)}</div></div>
      <div class="big" style="font-size:22px">${clp(d.monto)}</div>${cerrada || soloVer ? '' : `<button class="x" style="width:42px" data-del="${d.id}" aria-label="Borrar depósito">×</button>`}</div></div>`).join('')
    : `<div class="empty">${sinMov ? 'Hoy no hay efectivo ni depósitos.' : 'Sin depósitos este día.'}</div>`}`);
  if (!esV) $('#dv').onchange = e => { S.vend = e.target.value; ir('depositos'); };
  m.onclick = async e => { const id = e.target.dataset.del; if (!id || !confirm('¿Borrar este depósito?')) return;
    await api('borrarDeposito', S.sess.token, id); toast('Depósito borrado'); ir('depositos'); };
  activarAdjuntarDespues(m, () => ir('depositos'));
  if (cerrada || soloVer) return;
  const dm = $('#dm');
  $('#dbs').onclick = e => { const b = e.target.closest('[data-b]'); if (!b) return; $('#db').value = b.dataset.b; $$('#dbs button').forEach(x => x.classList.toggle('on', x === b)); };
  const aviso = () => {
    const mon = soloDigitos(dm.value), resta = q.saldo - mon;
    $('#dsal').innerHTML = mon && !esV ? `<div class="saldo ${resta >= 0 ? 'ok' : 'no'}"><span>Después de este depósito</span><span>${resta > 0 ? 'Faltarían ' + clp(resta) : resta < 0 ? 'Más que el efectivo: ' + clp(-resta) : 'Queda todo depositado'}</span></div>` : '';
  };
  dm.oninput = aviso; aviso();
  $('#dg').onclick = async () => {
    const mon = soloDigitos(dm.value);
    if (!$('#db').value) return toast('Elige el banco del depósito.', true);
    if (!mon) return toast('Escribe el monto depositado.', true);
    const b = $('#dg'); b.disabled = true;
    try {
      if (COLA.length || pendActivos().length) { toast('Aún se están guardando folios. Espera unos segundos y vuelve a intentar.', true); return; }
      let saldo = q.saldo;
      if (EN_LINEA) {      // última revisión: si el efectivo cambió desde que se abrió la pantalla, no se guarda a ciegas
        const f = await frescoDep(esV), q2 = f.resumen || q;
        if (q2.disponible !== q.disponible) { toast('El efectivo del día cambió (se detallaron más pagos). Revisa el monto antes de depositar.', true); ir('depositos'); return; }
        saldo = q2.saldo;
      }
      if (!esV && mon > saldo && !confirm(`Vas a registrar ${clp(mon)} y solo quedan ${clp(Math.max(saldo, 0))} por depositar. ¿Registrar igual?`)) return;
      const nuevo = await api('guardarDeposito', S.sess.token, S.fecha, { vendedor: esV ? '' : S.vend, banco: $('#db').value, monto: mon, referencia: $('#dr').value, folios: [], cobranzas: [] });
      const resta = saldo - mon;
      toast((nuevo._pendiente ? 'Depósito guardado en el teléfono (sin conexión)' : 'Depósito registrado') + (esV ? '' : resta > 0 ? `. Faltan ${clp(resta)} por depositar` : resta < 0 ? `. Depositaste ${clp(-resta)} más que el efectivo` : '. Queda todo depositado'));
      ir('depositos');
    } finally { b.disabled = false; }
  };
}

/* ============ HISTORIAL ============ */
async function vHistorial(m) {
  const h = await api('historial', S.sess.token);
  render(m, `<h2>Rendiciones cerradas</h2>` + (h.length ? `<div class="tw"><table><thead><tr><th>Fecha</th><th>Estado</th><th>Cerrada por</th><th>Archivo</th></tr></thead><tbody>
    ${h.map(x => `<tr><td>${esc(x.fecha.split('-').reverse().join('-'))}</td><td>${esc(x.estado)}</td><td>${esc(x.cerrado_por)}</td><td>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">Abrir</a>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty"><b>Todavía no hay cierres</b>Cuando cierres una rendición, aparecerá aquí.</div>'));
}

/* ============ INFORMES (v242): reportes que la app arma sola ============ */
/* ============ REPORTE DE VENTA mensual (v370): se arma en la app, sin Google Sheets ============ */
const REP_BLOQUES = [   // [clave, título, fila de los días de la semana, líneas, formato]
  ['venta', 'Venta Valorizada ( todos los productos)', 1, 7, 'm'], ['ventaAnt', 'Venta Valorizada mes pasado ', 13, 7, 'm'],
  ['kilos', 'Venta en kilos', 26, 7, 'k'], ['kilosAnt', 'Venta en kilos mes pasado ', 39, 7, 'k'],
  ['retorno', 'Retorno kilos', 52, 5, 'k'], ['retornoPct', 'Retorno % solo cecinas', 63, 5, 'p'],
  ['credito', 'CRÉDITO (neto)', 74, 7, 'm'], ['cobranza', 'RECAUDACION / COBRANZA', 88, 7, 'm'],
  ['folF', 'Folios Facturas', 101, 7, 'n'], ['folB', 'Folios Boletas', 114, 7, 'n'],
  ['propios', 'PROPIOS', 126, 7, 'm'], ['terceros', 'TERCEROS ', 138, 7, 'm'],
  ['rutF', 'Rut  Facturas', 153, 7, 'n'], ['rutB', 'Rut Boletas', 166, 7, 'n']];
const REP_SEM = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
const REP_FM = { m: '$ #,##0;-$ #,##0;"-"', k: '#,##0.00;-#,##0.00;"-"', n: '#,##0;-#,##0;"-"', p: '0.0%;-0.0%;"-"' };
function repColL(n) { let t = ''; while (n > 0) { const r = (n - 1) % 26; t = String.fromCharCode(65 + r) + t; n = Math.floor((n - 1) / 26); } return t; }
function repDias(mes, por) {      // lunes a viernes, y sábado/domingo solo si hubo venta
  const [a, m] = mes.split('-').map(Number), ult = new Date(a, m, 0).getDate(), out = [];
  for (let d = 1; d <= ult; d++) { const iso = mes + '-' + String(d).padStart(2, '0'), w = new Date(a, m - 1, d).getDay(); if ((w >= 1 && w <= 5) || (por[iso] && por[iso].venta.some(x => x))) out.push(iso); }
  return out;
}
/** Arma el libro del reporte a partir de `reporteVenta`. Los totales llevan fórmula y valor ya calculado. */
function libroReporte(r) {
  const L = r.lineas, D = r.actual, P = r.anterior, dias = repDias(r.mes, D.por), diasAnt = repDias(r.ant, P.por);
  const ncol = Math.max(dias.length, diasAnt.length, 21), COL_AD = Math.max(30, 4 + ncol + 1), COL_AF = COL_AD + 2, filas = 177, cols = COL_AF;
  const g = Array.from({ length: filas }, () => Array(cols).fill(null)), fmt = [];
  const fechaD = iso => { const [y, m, d] = iso.split('-').map(Number); return { t: 'n', v: Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5), z: 'dd/mm/yy' }; };
  const dow = iso => new Date(iso + 'T12:00:00').getDay();
  const val = {};       // valor de cada bloque: val[clave][línea][día]
  REP_BLOQUES.forEach(([k, titulo, fw, nl, f]) => {
    const esAnt = k === 'ventaAnt' || k === 'kilosAnt', lista = esAnt ? diasAnt : dias, datos = esAnt ? P : D, base = k === 'ventaAnt' ? 'venta' : k === 'kilosAnt' ? 'kilos' : k;
    const f1 = fw + 3, ftot = f1 + nl; g[fw + 1][2] = titulo;
    lista.forEach((iso, j) => { g[fw - 1][3 + j] = REP_SEM[dow(iso)]; g[fw][3 + j] = fechaD(iso); g[fw + 1][3 + j] = j + 1; });
    val[k] = [];
    for (let i = 0; i < nl; i++) {
      const fila = f1 + i - 1; g[fila][1] = (L[i] || ['', ''])[0]; g[fila][2] = (L[i] || ['', ''])[1]; val[k][i] = [];
      lista.forEach((iso, j) => {
        let v = 0;
        if (k === 'terceros') v = ((val.venta[i] || [])[j] || 0) - ((val.propios[i] || [])[j] || 0);
        else if (k !== 'retornoPct') { const x = datos.por[iso]; v = x && x[base] ? (x[base][i] || 0) : 0; }
        val[k][i][j] = v;
        g[fila][3 + j] = k === 'terceros' ? { t: 'n', v, f: repColL(4 + j) + (4 + i) + '-' + repColL(4 + j) + (129 + i) } : (k === 'retornoPct' ? null : v);
      });
      const ncv = k === 'venta' ? D.nc.venta[i] : (k === 'kilos' || k === 'propios') ? D.nc[k][i] : null, suma = val[k][i].reduce((t, x) => t + x, 0);
      if (k !== 'retornoPct') g[fila][COL_AD - 1] = { t: 'n', v: suma - (k === 'kilos' || k === 'propios' ? (ncv || 0) : 0), f: 'SUM(D' + (f1 + i) + ':' + repColL(COL_AD - 1) + (f1 + i) + ')' + (k === 'kilos' || k === 'propios' ? '-' + repColL(COL_AF) + (f1 + i) : '') };
      if (ncv !== null) g[fila][COL_AF - 1] = Math.round(ncv * 100) / 100;
    }
    if (k !== 'retornoPct') {
      for (let j = 0; j < ncol; j++) { const c = repColL(4 + j); g[ftot - 1][3 + j] = { t: 'n', v: val[k].reduce((t, l) => t + (l[j] || 0), 0), f: 'SUM(' + c + f1 + ':' + c + (f1 + nl - 1) + ')' }; }
      g[ftot - 1][COL_AD - 1] = { t: 'n', v: val[k].reduce((t, l, i) => t + (g[f1 + i - 1][COL_AD - 1] || { v: 0 }).v, 0), f: 'SUM(' + repColL(COL_AD) + f1 + ':' + repColL(COL_AD) + (f1 + nl - 1) + ')' };
    }
    g[fw + 1][COL_AD - 1] = 'Acumulado';
    if (k === 'venta' || k === 'kilos' || k === 'propios') g[fw + 1][COL_AF - 1] = 'NOTA DE CREDITO';
    fmt.push([f1 - 1, ftot, f]);
  });
  g[0][0] = 'Generado por la app el ' + hoyCL() + '.';
  const ws = XLSX.utils.aoa_to_sheet(g, { cellDates: false });
  fmt.forEach(([a, b, f]) => { for (let R = a; R <= b; R++) for (let C = 3; C < cols; C++) { const c = ws[XLSX.utils.encode_cell({ r: R, c: C })]; if (c && c.t === 'n' && !c.z) c.z = REP_FM[f]; } });
  ws['!cols'] = [{ wch: 2 }, { wch: 4 }, { wch: 26 }].concat(Array(cols - 3).fill({ wch: 13 }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'BASE DE INGRESO VENDEDORES');
  // kilos por producto y día (BASE ACUMULADO POR KILOS)
  const prod = {}; dias.forEach((iso, j) => { const x = D.por[iso]; if (x) Object.keys(x.prod).forEach(p => { (prod[p] = prod[p] || {})[j] = x.prod[p]; }); });
  const nombres = Object.keys(prod).sort(), cab = ['PRODUCTO'].concat(dias.map(iso => iso.slice(8) + '-' + iso.slice(5, 7)), ['TOTAL']);
  const filasK = nombres.map(p => [p].concat(dias.map((_, j) => Math.round((prod[p][j] || 0) * 100) / 100), [Math.round(Object.values(prod[p]).reduce((t, x) => t + x, 0) * 100) / 100]));
  const wk = XLSX.utils.aoa_to_sheet([cab].concat(filasK)); wk['!cols'] = [{ wch: 38 }].concat(Array(dias.length + 1).fill({ wch: 10 }));
  XLSX.utils.book_append_sheet(wb, wk, 'KILOS POR PRODUCTO');
  return wb;
}
/** v476: borrados recientes (adelantos, cobranza, gastos, depósitos…) que se pueden recuperar. */
async function papeleraCard(box) {
  box.innerHTML = '<b style="font-size:17px">BORRADOS RECIENTES</b><p class="muted" style="margin:4px 0 10px">Lo que alguien quitó por error se puede recuperar (últimos 30 días).</p><div id="papL" class="muted">Cargando…</div>';
  const L = $('#papL', box);
  async function cargar() {
    let ls = []; try { ls = await api('listarBorrados', S.sess.token, 30); } catch (e) { L.textContent = e.message || 'No se pudo cargar.'; return; }
    L.className = '';
    L.innerHTML = ls.length ? ls.map(x => `<div class="dfila" style="align-items:center;flex-wrap:wrap" data-k="${esc(x.clave)}"><span class="grow"><b>${esc(x.tipo)}</b> · ${esc(x.detalle)}${x.vendedor ? ' · ' + esc(x.vendedor) : ''}
      <div class="muted" style="font-size:13px">${x.fecha ? 'del ' + esc(fcorta(x.fecha)) + ' · ' : ''}lo quitó ${esc(x.quien)} el ${esc(fcorta(String(x.cuando).slice(0, 10)))} ${esc(String(x.cuando).slice(11, 16))}</div></span><button class="btn ghost sm" data-rec type="button">Recuperar</button></div>`).join('') : '<div class="muted">No hay nada borrado en los últimos 30 días.</div>';
  }
  L.onclick = async e => {
    const b = e.target.closest('[data-rec]'); if (!b) return; const f = b.closest('.dfila');
    if (!await confirmarHoja('¿Recuperar este registro?', f.querySelector('.grow').innerHTML, 'Sí, recuperar')) return;
    b.disabled = true;
    try { const r = await api('recuperarBorrado', S.sess.token, f.dataset.k); olvidarCache(false); toast('Recuperado: ' + r.tipo.toLowerCase()); await cargar(); }
    catch (x) { toast(x.message || 'No se pudo recuperar', true); b.disabled = false; }
  };
  cargar();
}
/* v485: buscador global de facturas, boletas y notas de crédito */
const FORMA_TXT = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', DEP_EFECTIVO: 'Depósito de efectivo', CHEQUE: 'Cheque', CREDITO: 'Crédito', NOTA_CREDITO: 'Nota de crédito' };
async function vBuscar(m) {
  render(m, `<h2>Buscar folio</h2>
    <div class="row" style="gap:8px;margin:6px 0 4px"><input class="in grow" id="bfq" placeholder="Folio, cliente, RUT o monto" autocomplete="off" value="${esc(S.bfq || '')}"><button class="btn cu" id="bfb" type="button">Buscar</button></div>
    <div class="muted" style="margin-bottom:12px">Ejemplos: 41556 · Dulce Aroma · 76.765.865 · 337162</div>
    <div id="bfr"></div>`);
  const dmy = f => String(f || '').split('-').reverse().join('-');
  const fila = d => {
    const nom = (String(d.tipo || '').replace(' Electrónica', '') + ' ' + d.folio).trim();
    const clase = d.clase === 'VENTA' ? '<span class="chip ok">Es venta</span>' : d.clase === 'NC' ? '<span class="chip warn">Nota de crédito · resta de la venta</span>' : '<span class="chip">Guía de despacho · no es venta</span>';
    const est = d.clase !== 'VENTA' ? '' : d.estado === 'DETALLADO' ? '<span class="chip ok">Detallado</span>' : '<span class="chip cu">Por detallar</span>';
    const cr = d.credito;
    const deuda = !cr ? '' : cr.saldo <= 0 ? '<span class="chip ok">Crédito pagado</span>' : cr.pagado > 0 ? `<span class="chip warn">Con abono · debe ${clp(cr.saldo)}</span>` : `<span class="chip warn">A crédito · debe ${clp(cr.saldo)}</span>`;
    const lineas = [];
    lineas.push(`<div><b>Rinde:</b> ${esc(d.rinde)} · ${esc(d.canal)}${d.vendedor && d.vendedor !== d.rinde ? ' <span class="muted">(emitida desde el terminal de ' + esc(d.vendedor) + ')</span>' : ''}</div>`);
    if (d.clase === 'VENTA') {
      if (d.pagos.length) lineas.push(`<div><b>Cómo pagó:</b> ${d.pagos.map(p => `${esc(FORMA_TXT[p.forma] || p.forma)}${p.banco ? ' ' + esc(p.banco) : ''}${p.cheque ? ' N° ' + esc(p.cheque) : ''} <b>${clp(p.monto)}</b>`).join(' · ')}<br><span class="muted">Detalló ${esc(d.pagos[0].por || '')}${d.pagos[0].cuando ? ' · ' + esc(String(d.pagos[0].cuando).slice(0, 16)) : ''}</span></div>`);
      else lineas.push(`<div><b>Cómo pagó:</b> <span class="muted">aún sin detallar${d.condicionDte ? ' · Mi DTE dice ' + esc(d.condicionDte) : ''}</span></div>`);
      const nc = d.pagos.filter(p => p.forma === 'NOTA_CREDITO' && p.nota);
      nc.forEach(p => lineas.push(`<div class="muted">Nota de crédito: ${esc(p.nota)}</div>`));
    }
    if (cr) lineas.push(`<div><b>Crédito:</b> ${clp(cr.monto)} · abonado ${clp(cr.pagado)} · <b>saldo ${clp(cr.saldo)}</b>${cr.cheque ? ' · en cheque' : ''}${cr.dias != null && cr.saldo > 0 ? ' · ' + cr.dias + ' días' : ''} <span class="muted">(${esc(cr.tipoCliente)})</span></div>`);
    if (d.abonos.length) lineas.push(`<div><b>Abonos / cobranza (${d.abonos.length}):</b>${d.abonos.map(a => `<div class="muted" style="margin-left:10px">${esc(dmy(a.fecha))} · <b>${clp(a.monto)}</b> · ${esc(FORMA_TXT[a.forma] || a.forma)}${a.banco ? ' ' + esc(a.banco) : ''}${a.cheque ? ' N° ' + esc(a.cheque) : ''} · ${esc(a.vendedor || '')}${a.por && a.por !== a.vendedor ? ' (registró ' + esc(a.por) + ')' : ''}</div>`).join('')}</div>`);
    else if (d.clase === 'VENTA') lineas.push('<div><b>Abonos:</b> <span class="muted">ninguno</span></div>');
    if (d.planilla) lineas.push(`<div><b>Planilla de créditos:</b> ${esc(d.planilla.estado)} · ${clp(d.planilla.monto)}${d.planilla.obs ? ' · ' + esc(d.planilla.obs) : ''}</div>`);
    d.adelantos.forEach(a => lineas.push(`<div><b>Folio anotado por el vendedor:</b> ${esc(a.vendedor)} el ${esc(dmy(a.fecha))} · ${clp(a.monto)} · ${esc(a.estado)}${a.nota ? ' <span class="muted">' + esc(a.nota) + '</span>' : ''}</div>`));
    d.anulaciones.forEach(a => lineas.push(`<div><b>Anulación ${esc(a.estado.toLowerCase())}:</b> ${esc(a.modo)} · ${clp(a.monto)}${a.motivo ? ' · ' + esc(a.motivo) : ''}${a.ncFolio ? ' · NC ' + esc(a.ncFolio) : ''}</div>`));
    return `<div class="card bfc"><div class="row" style="gap:8px;align-items:baseline;flex-wrap:wrap"><b style="font-size:17px">${esc(nom)}</b><span class="muted">${esc(dmy(d.fecha))}</span><span class="grow"></span><b style="font-size:17px">${clp(d.total)}</b></div>
      <div style="margin:2px 0 6px">${esc(d.cliente || '(sin cliente)')}${d.rut ? ' <span class="muted">· ' + esc(d.rut) + '</span>' : ''}</div>
      <div class="bfch">${clase}${est}${deuda}${d.diaCerrado ? '<span class="chip">Día cerrado</span>' : ''}</div>
      <div class="bfl">${lineas.join('')}</div></div>`;
  };
  const buscar = async () => {
    const q = $('#bfq', m).value.trim(), box = $('#bfr', m), b = $('#bfb', m), fin = botonOcupado(b, 'Buscando…');
    S.bfq = q;
    try {
      const r = await api('buscarFolio', S.sess.token, q);
      const partes = [];
      if (r.docs.length) partes.push(`<div class="muted" style="margin-bottom:6px">${r.total} documento${r.total === 1 ? '' : 's'}${r.total > r.docs.length ? ' (se muestran los más recientes; afina la búsqueda)' : ''}</div>${r.docs.map(fila).join('')}`);
      if (r.anotados.length) partes.push(`<h3>Folios anotados por vendedores que aún no llegan de Mi DTE</h3>${r.anotados.map(a => `<div class="card bfc"><b>${esc(a.tipo)} ${esc(a.folio)}</b> · ${esc(dmy(a.fecha))} · ${clp(a.monto)}<br><span class="muted">${esc(a.vendedor)}${a.cliente ? ' · ' + esc(a.cliente) : ''} · ${esc(a.estado)}${a.nota ? ' · ' + esc(a.nota) : ''}</span></div>`).join('')}`);
      if (r.soloPlanilla.length) partes.push(`<h3>Solo en la planilla de créditos (no hay documento importado)</h3>${r.soloPlanilla.map(a => `<div class="card bfc"><b>${esc(a.tipo)} ${esc(a.folio)}</b> · ${esc(dmy(a.fecha))} · ${clp(a.monto)}<br>${esc(a.cliente)}${a.rut ? ' <span class="muted">· ' + esc(a.rut) + '</span>' : ''}<br><span class="muted">Planilla: ${esc(a.estado)}${a.obs ? ' · ' + esc(a.obs) : ''}${a.saldo != null ? ' · la app dice que debe ' + clp(a.saldo) : ''}</span></div>`).join('')}`);
      box.innerHTML = partes.join('') || '<div class="empty">No hay nada con eso. Prueba con el número de folio o parte del nombre del cliente.</div>';
    } catch (e) { box.innerHTML = ''; toast(e.message || 'No se pudo buscar.', true); } finally { fin(); }
  };
  $('#bfb', m).onclick = buscar; $('#bfq', m).onkeydown = e => { if (e.key === 'Enter') buscar(); };
  if (S.bfq) buscar(); else setTimeout(() => { const i = $('#bfq', m); if (i) i.focus(); }, 60);
}
async function vInformes(m) {
  const hoy = hoyCL();
  render(m, `<h2>Informes</h2>
    <div class="card" id="ivd"><b style="font-size:17px">REPORTE DE VENTA</b>
      <p class="muted" style="margin:4px 0 10px">Venta, kilos, folios, RUT, propios y terceros por día y vendedor, con el mes pasado al lado. Se descarga como Excel.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap"><input class="in" type="month" id="ivm" value="${hoy.slice(0, 7)}" max="${hoy.slice(0, 7)}" style="max-width:200px"><button class="btn cu" id="ivb">Descargar Excel</button></div></div>
    <div class="card" id="ipr" style="margin-top:12px"><b style="font-size:17px">LISTA DE PRECIOS</b>
      <p class="muted" style="margin:4px 0 10px">Último precio facturado en Mi DTE de cada producto, ordenado por categoría (una hoja por categoría). Si un producto no se ha facturado, queda el precio de referencia.</p>
      <button class="btn cu" id="ipb">Descargar Excel</button></div>
    <div class="card" id="kgm" style="margin-top:12px"></div>
    <div class="card" id="nbx" style="margin-top:12px"></div>
    ${S.sess.rol === 'GERENCIA' ? '' : '<div class="card" id="pap" style="margin-top:12px"></div>'}`);
  if ($('#pap', m)) papeleraCard($('#pap', m));
  kilosMesCard($('#kgm', m));
  nuboxCard($('#nbx', m));
  $('#ipb', m).onclick = async e => {
    const fin = botonOcupado(e.currentTarget, 'Armando la lista…');
    try { await cargarXLSX(); const r = await api('ultimosPrecios', S.sess.token); XLSX.writeFile(libroPrecios(r), 'Lista de precios ' + r.hoy + '.xlsx'); toast('Excel descargado'); }
    catch (er) { toast(er.message || 'No se pudo armar la lista.', true); }
    fin();
  };
  $('#ivb', m).onclick = async e => {
    const mes = $('#ivm', m).value; if (!mes) return toast('Elige el mes.');
    const fin = botonOcupado(e.currentTarget, 'Armando el reporte…');
    try { await cargarXLSX(); const r = await api('reporteVenta', S.sess.token, mes); XLSX.writeFile(libroReporte(r), 'REPORTE DE VENTA ' + mes + '.xlsx'); toast('Excel descargado'); }
    catch (er) { toast(er.message || 'No se pudo armar el reporte.', true); }
    fin();
  };
}

/* ============ v463: resumen mensual de la cuadratura de kilos por vendedor ============ */
function kilosMesCard(box) {
  const mes0 = hoyCL().slice(0, 7); let mes = S.kgMes || mes0, datos = null;
  const n2 = x => (Math.round(x * 100) / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 });
  box.innerHTML = `<b style="font-size:17px">CUADRATURA DE KILOS DEL MES</b>
    <p class="muted" style="margin:4px 0 10px">Excel con una hoja por vendedor y una tabla por cada día del mes.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><input class="in" type="month" id="kgmm" value="${mes}" max="${mes0}" style="max-width:200px"><button class="btn cu" id="kgmx">Descargar Excel</button><button class="btn" id="kgmv">Ver resumen</button></div>
    <div id="kgmr" style="margin-top:12px"></div>`;
  const res = $('#kgmr', box);
  $('#kgmm', box).onchange = e => { if (e.target.value) { mes = e.target.value; S.kgMes = mes; datos = null; res.innerHTML = ''; } };
  const traer = async () => { if (!datos || datos.mes !== mes) datos = await api('getKilosMes', S.sess.token, mes); return datos; };
  $('#kgmx', box).onclick = async e => {
    if (!$('#kgmm', box).value) return toast('Elige el mes.');
    const fin = botonOcupado(e.currentTarget, 'Armando el Excel…');
    try {
      await traer(); if (!datos.vendedores.length) toast('No hay salidas anotadas en Despacho en ese mes.');
      else { await cargarXLSX(); XLSX.writeFile(libroKilosMes(datos), 'Cuadratura de kilos ' + datos.mes + '.xlsx'); toast('Excel descargado'); }
    } catch (er) { toast(er.message || 'No se pudo armar el Excel.', true); }
    fin();
  };
  $('#kgmv', box).onclick = async e => {
    if (!$('#kgmm', box).value) return toast('Elige el mes.');
    const fin = botonOcupado(e.currentTarget, 'Calculando…');
    try {
      await traer(); const vs = datos.vendedores;
      res.innerHTML = !vs.length ? '<p class="muted">No hay salidas anotadas en Despacho en ese mes.</p>' :
        `<div style="overflow-x:auto"><table class="t"><thead><tr><th>Vendedor</th><th>Días</th><th>Dif. kg</th><th>Faltante $</th><th>Sobrante $</th></tr></thead><tbody>
        ${vs.map(v => `<tr><td>${esc(v.nombre)}</td><td>${v.nDias}</td><td>${n2(v.diferencia)}</td><td>${v.faltante ? clp(v.faltante) : '—'}</td><td>${v.sobrante ? clp(v.sobrante) : '—'}</td></tr>`).join('')}</tbody></table></div>
        <p class="muted" style="margin:6px 0">Suma solo los días con todo el retorno anotado. El detalle día por día está en el Excel.</p>`;
    } catch (er) { toast(er.message || 'No se pudo calcular el resumen.', true); }
    fin();
  };
}
/** Libro: RESUMEN (por vendedor, con total), POR DIA y POR PRODUCTO. */
function libroKilosMes(d) {
  const wb = XLSX.utils.book_new(), vs = d.vendedores, ancho = a => a.map(w => ({ wch: w }));
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], dmy = iso => iso.split('-').reverse().join('-');
  const cabR = ['Vendedor', 'Días contados', 'Salió kg', 'Volvió kg', 'Facturado kg', 'Diferencia kg', 'Faltante $', 'Sobrante $', 'Días con diferencia', 'Días sin todo el retorno (no suman)'];
  const filasR = vs.map(v => [v.nombre, v.nDias, v.salida, v.retorno, v.facturado, v.diferencia, v.faltante, v.sobrante, v.nDifDias, v.diasSinRetorno]);
  const ult = filasR.length + 1, sum = c => ({ t: 'n', f: 'SUM(' + c + '2:' + c + ult + ')', v: filasR.reduce((t, f) => t + f[c.charCodeAt(0) - 65], 0) });
  const wr = XLSX.utils.aoa_to_sheet([cabR].concat(filasR, [['TOTAL', sum('B'), sum('C'), sum('D'), sum('E'), sum('F'), sum('G'), sum('H'), sum('I'), sum('J')]]));
  wr['!cols'] = ancho([26, 12, 12, 12, 13, 14, 14, 14, 16, 22]); wr['!freeze'] = { ySplit: 1 };
  XLSX.utils.book_append_sheet(wb, wr, 'RESUMEN');
  const usados = { RESUMEN: 1 };
  vs.forEach(v => {
    const filas = [[v.nombre.toUpperCase() + ' · cuadratura de kilos ' + d.mes.split('-').reverse().join('-')],
      ['Salió ' + v.salida + ' kg · volvió ' + v.retorno + ' · facturado ' + v.facturado + ' · diferencia ' + v.diferencia + ' kg · faltante $' + v.faltante + ' · sobrante $' + v.sobrante + (v.diasSinRetorno ? ' · ' + v.diasSinRetorno + ' día(s) sin todo el retorno no suman' : '')], []];
    const negr = [0];
    v.dias.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(x => {
      const f = new Date(x.fecha + 'T12:00:00');
      filas.push([DIAS[f.getDay()] + ' ' + dmy(x.fecha) + (x.completo ? '' : ' · FALTA RETORNO (' + x.sinRetorno + ' producto/s): no suma')]);
      filas.push(['Producto', 'Salió', 'Volvió', 'Facturado', 'Diferencia', 'Diferencia $ (+ faltante / − sobrante)']);
      const ini = filas.length + 1, det = x.detalle || [];
      det.forEach(p => filas.push([p.producto, p.salida, p.retorno, p.facturado, p.diferencia, p.pesos]));
      const fin = filas.length;
      const tt = c => det.length ? { t: 'n', f: 'SUM(' + c + ini + ':' + c + fin + ')', v: det.reduce((t, p) => t + p[{ B: 'salida', C: 'retorno', D: 'facturado', E: 'diferencia', F: 'pesos' }[c]], 0) } : 0;
      filas.push(['TOTAL DEL DÍA', tt('B'), tt('C'), tt('D'), tt('E'), tt('F')]); filas.push([]);
    });
    const ws = XLSX.utils.aoa_to_sheet(filas); ws['!cols'] = ancho([44, 11, 11, 12, 12, 24]);
    let nom = v.nombre.replace(/[\\\/\?\*\[\]:]/g, ' ').trim().slice(0, 28) || 'Vendedor', k = 2, base = nom;
    while (usados[nom.toUpperCase()]) nom = base.slice(0, 26) + ' ' + k++;
    usados[nom.toUpperCase()] = 1; XLSX.utils.book_append_sheet(wb, ws, nom);
  });
  return wb;
}

/** v459: libro con una hoja por categoría (último precio facturado, rango del día, precio anterior y precio de referencia). */
function libroPrecios(r) {
  const cab = ['Código', 'Producto', 'Unidad', 'Último precio'];
  const fila = p => [p.codigo, p.producto, p.unidad, p.ultimo !== '' && p.ultimo != null ? p.ultimo : (p.referencia || '')];
  const wb = XLSX.utils.book_new(), cats = {};
  r.productos.forEach(p => (cats[p.categoria || 'SIN CATEGORIA'] = cats[p.categoria || 'SIN CATEGORIA'] || []).push(p));
  const hoja = ps => { const ws = XLSX.utils.aoa_to_sheet([cab].concat(ps.map(fila))); ws['!cols'] = [9, 46, 8, 14].map(w => ({ wch: w })); ws['!freeze'] = { ySplit: 1 }; return ws; };
  XLSX.utils.book_append_sheet(wb, hoja(r.productos.slice().sort((a, b) => String(a.categoria).localeCompare(String(b.categoria)) || String(a.producto).localeCompare(String(b.producto), 'es'))), 'TODOS');
  Object.keys(cats).sort().forEach(k => XLSX.utils.book_append_sheet(wb, hoja(cats[k]), k.replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31)));
  return wb;
}

/* ============ VENTAS PARA NUBOX (v341): planilla «Carga de ventas» para la conciliación bancaria ============ */
const NUBOX_COLS = ['Rut Cliente', 'Cliente', 'Tipo Documento', 'Folio', 'Fecha Emision', 'Fecha Vencimiento', 'Periodo Contable', 'Descripcion', 'Nro Cuenta Auxiliar', 'Centro Costo Auxiliar', 'Sucursal Auxiliar', 'Monto Total', 'Tipo Impuesto', 'Monto Impuesto', 'Nro Cuenta Detalle', 'Centro Costo Detalle', 'Sucursal Detalle', 'Monto Neto', 'Afecto', 'Anulado', 'Tipo2 Impuesto', 'Monto2 Impuesto', 'Tipo3 Impuesto', 'Monto3 Impuesto', 'Tipo4 Impuesto', 'Monto4 Impuesto', 'Tipo5 Impuesto', 'Monto5 Impuesto', 'Ref Tipo Documento', 'Ref Folio'];
const NUBOX_TIPOS = { 33: 'Facturas', 34: 'Facturas exentas', 39: 'Boletas', 41: 'Boletas exentas', 56: 'Notas de débito', 61: 'Notas de crédito' };
/** Fila de la planilla de Nubox (30 columnas, mismo orden que su plantilla). `f` viene de `datosNubox`; refTipo/refFolio de la nota ya revisados. */
function filaNubox(f) {
  const [y, mm, d] = f.fecha.split('-').map(Number), serial = Math.round((Date.UTC(y, mm - 1, d) - Date.UTC(1899, 11, 30)) / 864e5);
  const ref = f.refFolio !== '' && f.refFolio != null;
  const desc = f.tipo === 61 ? (ref ? 'NOTA DE CREDITO ANULA FOLIO ' + f.refFolio : 'NOTA DE CREDITO') : f.tipo === 56 ? (ref ? 'NOTA DE DEBITO AUMENTA FOLIO ' + f.refFolio : 'NOTA DE DEBITO') : (f.tipo === 39 || f.tipo === 41) ? 'BOLETA' : 'VENTA';
  const r = new Array(30).fill(null);
  r[0] = f.rut || null; r[1] = f.cliente || null; r[2] = f.tipo; r[3] = f.folio; r[4] = { t: 'n', v: serial, z: 'dd/mm/yyyy' }; r[7] = desc;
  r[11] = f.total; r[12] = f.afecto ? 'IVA' : null; r[13] = f.afecto ? f.iva : null; r[17] = f.neto; r[18] = f.afecto;
  if (ref) { r[28] = f.refTipo || 33; r[29] = /^\d+$/.test(String(f.refFolio)) ? Number(f.refFolio) : f.refFolio; }
  return r;
}
function nuboxCard(box) {
  const mes0 = hoyCL().slice(0, 7), dPas = new Date(+mes0.slice(0, 4), +mes0.slice(5) - 2, 1);
  let mes = S.nbMes || (dPas.getFullYear() + '-' + String(dPas.getMonth() + 1).padStart(2, '0')), datos = null;
  const rango = ym => { const [y, mm] = ym.split('-').map(Number), ult = new Date(y, mm, 0).getDate(); return [ym + '-01', ym + '-' + String(ult).padStart(2, '0')]; };
  const dmy = iso => String(iso || '').split('-').reverse().join('-');
  box.innerHTML = `<b style="font-size:17px">Ventas para Nubox</b>
    <p class="muted" style="margin:4px 0 10px">Arma la planilla «Carga de ventas» del mes (facturas, boletas y notas de crédito) para subirla a Nubox y conciliar el banco.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label class="muted" style="display:flex;gap:6px;align-items:center">Mes <input type="month" class="in" id="nbm" value="${mes}" max="${mes0}" style="width:auto"></label><button class="btn" id="nbp">Preparar archivo</button></div>
    <div id="nbr" style="margin-top:12px"></div>`;
  const res = $('#nbr', box);
  $('#nbm', box).onchange = e => { if (e.target.value) { mes = e.target.value; S.nbMes = mes; datos = null; res.innerHTML = ''; } };
  $('#nbp', box).onclick = async e => {
    const [d0, d1] = rango(mes), fin = botonOcupado(e.currentTarget, 'Preparando…');
    try { datos = await api('datosNubox', S.sess.token, d0, d1); } catch (er) { fin(); return toast(er.message || 'No se pudo preparar el archivo.', true); }
    fin(); pintar();
  };
  const pintar = () => {
    const fs = datos.filas; if (!fs.length) { res.innerHTML = '<div class="muted">No hay documentos importados en ese mes.</div>'; return; }
    const por = {}; fs.forEach(f => { const x = por[f.tipo] = por[f.tipo] || { n: 0, t: 0 }; x.n++; x.t += f.total; });
    const neta = fs.reduce((a, f) => a + (f.tipo === 61 ? -f.total : f.total), 0);
    const ncs = fs.map((f, i) => ({ f, i })).filter(x => x.f.tipo === 61 || x.f.tipo === 56), sinRef = ncs.filter(x => x.f.refFolio === '').length;
    const avisos = [];
    if (datos.sinRut.length) avisos.push(`<b>${datos.sinRut.length} documento${datos.sinRut.length > 1 ? 's' : ''} sin RUT válido</b> (${datos.sinRut.slice(0, 4).map(x => esc(x.folio)).join(', ')}${datos.sinRut.length > 4 ? '…' : ''}): salen con el RUT vacío y Nubox los rechazaría. Complétalos en el Excel antes de subirlo.`);
    if (datos.sinTipo.length) avisos.push(`<b>${datos.sinTipo.length} documento${datos.sinTipo.length > 1 ? 's' : ''} con tipo no reconocido</b> (${datos.sinTipo.slice(0, 3).map(x => esc(x.tipo + ' ' + x.folio)).join(', ')}): no se incluyen.`);
    const [, h1] = rango(mes);
    if (datos.ultima < h1) avisos.push(`Los documentos llegan hasta el <b>${dmy(datos.ultima)}</b>${mes === mes0 ? ' (el mes sigue en curso)' : ''}. Si falta algo, importa esos días en Mi DTE y vuelve a preparar.`);
    res.innerHTML = `<div class="tw"><table><thead><tr><th>Documento</th><th class="r">Cantidad</th><th class="r">Total</th></tr></thead><tbody>
      ${Object.keys(por).map(Number).sort((a, b) => a - b).map(t => `<tr><td>${NUBOX_TIPOS[t] || t}</td><td class="r">${por[t].n}</td><td class="r">${clp(por[t].t)}</td></tr>`).join('')}
      <tr><td><b>Total del mes</b> <span class="muted">(notas de crédito restan)</span></td><td class="r"><b>${fs.length}</b></td><td class="r"><b>${clp(neta)}</b></td></tr></tbody></table></div>
      <div class="muted" style="margin:6px 0">Documentos del ${dmy(datos.primera)} al ${dmy(datos.ultima)}. Las boletas van con RUT 66666666-6, como en la planilla anterior.</div>
      ${avisos.map(a => `<div class="alert" style="margin:8px 0">${a}</div>`).join('')}
      ${ncs.length ? `<details class="mas" style="margin:8px 0"${sinRef ? ' open' : ''}><summary>Notas de crédito: a qué factura corresponde cada una (${ncs.length - sinRef} de ${ncs.length})</summary>
        <p class="muted" style="margin:6px 0">Nubox pide el folio de la factura que anula cada nota. Cuando una factura del mismo cliente tiene exactamente el mismo monto, la app lo sugiere; revísalo. Si no lo sabes, déjalo vacío y se completa en el Excel.</p>
        <div class="tw"><table><thead><tr><th>Fecha</th><th>Folio NC</th><th>Cliente</th><th class="r">Monto</th><th>Anula folio</th></tr></thead><tbody>
        ${ncs.map(x => `<tr><td>${dmy(x.f.fecha)}</td><td>${esc(x.f.folio)}</td><td>${esc(x.f.cliente || '')}</td><td class="r">${clp(x.f.total)}</td><td><input class="in" data-nr="${x.i}" inputmode="numeric" value="${esc(x.f.refFolio)}" style="width:90px">${x.f.sugerida ? ' <span class="muted">sugerido</span>' : ''}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      <button class="btn" id="nbd" style="margin-top:8px">Descargar archivo para Nubox</button>`;
    res.querySelectorAll('[data-nr]').forEach(inp => inp.oninput = () => { const f = fs[+inp.dataset.nr], v = inp.value.replace(/\D/g, ''); f.refFolio = v; if (!v) f.refTipo = ''; else if (!f.refTipo) f.refTipo = 33; f.sugerida = false; });
    $('#nbd', res).onclick = async e => {
      const fin = botonOcupado(e.currentTarget, 'Armando el Excel…');
      try { await cargarXLSX(); const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet([NUBOX_COLS].concat(fs.map(filaNubox)));
        ws['!cols'] = NUBOX_COLS.map((c, i) => ({ wch: i === 1 || i === 7 ? 34 : 14 }));
        XLSX.utils.book_append_sheet(wb, ws, 'Ventas'); XLSX.writeFile(wb, 'Ventas Nubox ' + mes + '.xlsx'); toast('Archivo descargado'); }
      catch (er) { toast(er.message || 'No se pudo armar el Excel.', true); }
      fin();
    };
  };
}

/* ============ COBRAR A UN CLIENTE (desde la lista de créditos) ============ */
const normTxt = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const normBus = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const fcorta = iso => { const [a, m, d] = String(iso || '').split('-'); return d ? d + '-' + m + '-' + a.slice(2) : ''; };
/** Panel de la sección Cobranza: buscar al cliente, ver lo que debe y registrar el pago de una o varias facturas. */
const TOL_COBRO = 500;      // v344: diferencia máxima ($) aceptada entre el pago y la suma de facturas
async function cobrarDesdeLista(box, alTerminar) {
  box.innerHTML = '<div class="card"><div class="sk" style="height:46px;margin:0"></div></div>';
  let r; try { r = await api('porCobrar', S.sess.token); } catch (e) { box.innerHTML = ''; return; }
  const todos = r.clientes; let clientes = todos;
  const vendsC = S.sess.rol === 'VENDEDOR' ? [] : [...new Set(todos.flatMap(c => c.facturas.map(f => f.vendedor || '')))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  if (!clientes.length) { box.innerHTML = '<div class="card"><b>Por cobrar</b><p class="muted" style="margin:4px 0 0">No hay créditos por cobrar cargados. La encargada puede subir la lista en <b>Importar Mi DTE</b>.</p></div>'; return; }
  const edad = d => d > 60 ? 'bad' : d > 30 ? 'warn' : 'ok';
  box.innerHTML = `<div class="card"><div class="row"><b class="grow" style="font-size:17px">Cobrar a un cliente</b><span class="muted">${clientes.length} con deuda · ${clp(clientes.reduce((a, c) => a + c.deuda, 0))}</span></div>
    ${vendsC.length > 1 ? `<select class="in" id="cvf" style="margin-top:10px"><option value="">Todos los vendedores</option>${vendsC.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>` : ''}
    <input class="in" id="cq" placeholder="Nombre, RUT o folio" autocomplete="off" inputmode="search" style="margin-top:10px"><div id="cres" style="margin-top:8px"></div><div id="cpan"></div></div>`;
  const res = $('#cres', box), pan = $('#cpan', box);
  let verTodos = false;     // v208: por defecto los 8 con más deuda; «Ver todos» muestra la lista completa
  const lista = q => {
    const n = normBus(q), fq = String(q || '').replace(/\D/g, '');         // si lo escrito son números, también se busca entre los folios de cada cliente
    const porFolio = c => fq.length >= 2 ? c.facturas.filter(f => String(f.folio).indexOf(fq) >= 0) : [];
    let xs = (n ? clientes.filter(c => normBus(c.cliente).indexOf(n) >= 0 || normBus(c.rut).indexOf(n) >= 0 || porFolio(c).length) : clientes.slice().sort((a, b) => b.deuda - a.deuda));
    const total = xs.length, lim = verTodos ? total : 8; xs = xs.slice(0, lim);
    res.innerHTML = xs.length ? xs.map(c => { const pf = porFolio(c);
      return `<button type="button" class="cli" data-k="${esc(c.clave)}"><span class="grow"><b>${esc(c.cliente)}</b><small>${c.facturas.length} factura${c.facturas.length > 1 ? 's' : ''}${pf.length ? ' · <b style="color:var(--cu-2)">Folio ' + pf.map(f => esc(f.folio)).slice(0, 3).join(', ') + '</b>' : ''}</small></span><b>${clp(c.deuda)}</b><span class="bt">Elegir</span></button>`; }).join('')
      : '<div class="muted">Ningún cliente con deuda coincide.</div>';
    if (total > lim) res.innerHTML += `<button type="button" class="btn ghost" data-vt="1" style="width:100%;margin-top:6px">Ver todos los clientes (${total})</button>`;
  };
  lista('');
  $('#cq', box).oninput = e => { pan.innerHTML = ''; lista(e.target.value); };
  { const sel = $('#cvf', box); if (sel) sel.onchange = () => {        // filtro por vendedor (oficina): solo sus facturas, con la deuda recalculada
      const v = sel.value;
      clientes = !v ? todos : todos.map(c => { const fs = c.facturas.filter(f => f.vendedor === v); return fs.length ? Object.assign({}, c, { facturas: fs, deuda: fs.reduce((a, f) => a + f.saldo, 0) }) : null; }).filter(Boolean);
      const tt = $('.row .muted', box); if (tt) tt.textContent = clientes.length + ' con deuda · ' + clp(clientes.reduce((a, c) => a + c.deuda, 0));
      pan.innerHTML = ''; lista($('#cq', box).value); }; }
  res.onclick = e => { if (e.target.closest('[data-vt]')) { verTodos = true; lista($('#cq', box).value); return; }
    const b = e.target.closest('.cli'); if (!b || res.dataset.ocupado) return; res.dataset.ocupado = '1';
    const c = clientes.find(x => x.clave === b.dataset.k), fq = String($('#cq', box).value || '').replace(/\D/g, '');
    $$('.cli', res).forEach(x => x.classList.add(x === b ? 'sel' : 'apag'));          // el elegido queda marcado y los demás se desvanecen
    setTimeout(() => { delete res.dataset.ocupado; abrirCliente(c, fq); }, 220); };
  function abrirCliente(c, folioBuscado) {
    res.innerHTML = '';
    const forma = { value: 'EFECTIVO' }, bancoSel = { value: S.cat.bancos[0] };
    pan.innerHTML = `<div class="cpan enter2"><button type="button" class="volver" id="cvolver">‹ Ver otros clientes</button>
      <div class="cselc"><span class="grow"><b>${esc(c.cliente)}</b><small>${c.facturas.length} factura${c.facturas.length > 1 ? 's' : ''} · toca "Cobrar" en la que pagó</small></span><b>${clp(c.deuda)}</b></div>
      ${c.facturas.length > 1 || true ? '<button type="button" class="btn ghost" id="cmv" style="width:100%;margin-top:8px">Pagar varias facturas con un solo pago</button>' : ''}
      <div id="cmulti" hidden></div>
      <div id="cfacs" style="margin-top:8px">${c.facturas.map((f, i) => `<div class="cfac" data-i="${i}"><button type="button" class="cfh" data-i="${i}"><span class="grow"><b>${esc(f.tipo.replace(' Electrónica', ''))} ${esc(f.folio)}</b>${f.cheque ? ' <span class="chip warn">Cheque en cartera</span>' : ''}
          <small>Hace ${f.dias} días${f.venc && f.venc < r.hoy ? ' · <b class="bad">Vencida</b>' : ''}</small></span><b>${clp(f.saldo)}</b><span class="bt">Cobrar</span></button>
        <div class="cform" hidden></div></div>`).join('')}</div></div>`;
    $('#cvolver', pan).onclick = () => { const p = $('.cpan', pan); if (p) p.classList.add('sale2'); setTimeout(() => { pan.innerHTML = ''; lista($('#cq', box).value); res.classList.remove('enter2'); void res.offsetWidth; res.classList.add('enter2'); }, 160); };
    const cerrar = () => $$('.cfac.abierta', pan).forEach(d => { d.classList.remove('abierta'); const f = $('.cform', d); f.hidden = true; f.innerHTML = ''; $('.bt', d).textContent = 'Cobrar'; });
    function abrir(i) {
      const f = c.facturas[i], d = $('.cfac[data-i="' + i + '"]', pan), fm = $('.cform', d);
      if (d.classList.contains('abierta')) { cerrar(); return; }
      cerrar();
      d.classList.add('abierta'); fm.hidden = false; $('.bt', d).textContent = 'Cerrar';
      // Una o más formas de pago (pago mixto): cada línea con su forma, su banco (solo transferencia), sus datos de cheque y su monto.
      const FORMAS_C = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque']];
      let lineas = [{ forma: 'EFECTIVO', banco: S.cat.bancos[0], monto: f.saldo, ch: null }];
      const total = () => lineas.reduce((a, l) => a + (Number(l.monto) || 0), 0);
      const guardarChs = () => $$('.lc', fm).forEach(box => { const l = lineas[+box.dataset.i], c = $('.cheque', box); if (l && c) l.ch = leerCheque(c).datos; });
      const estado = () => { const t = total(), dif = f.saldo - t, e = $('#cest', fm); if (!e) return;
        e.className = 'cest ' + (t <= 0 ? '' : dif === 0 ? 'ok' : dif > 0 ? 'abono' : 'mas');
        e.innerHTML = lineas.length > 1 || t !== f.saldo ? (t <= 0 ? 'Escribe el monto' : `Paga <b>${clp(t)}</b> · ${dif === 0 ? 'cuadra con la factura ✓' : dif > 0 ? 'queda debiendo ' + clp(dif) : 'son ' + clp(-dif) + ' más que la factura'}`) : '';
        const b = $('#cok', fm); if (b) b.textContent = 'Registrar cobro ' + clp(t); };
      const dibujar = () => {
        $('#clin', fm).innerHTML = lineas.map((l, i) => `<div class="lc" data-i="${i}">
          ${lineas.length > 1 ? `<div class="row" style="margin-bottom:6px"><b class="grow muted">Pago ${i + 1}</b><button type="button" class="x" data-del="${i}" aria-label="Quitar este pago">×</button></div>` : ''}
          <div class="chips2" data-f="${i}">${FORMAS_C.map(([v, t]) => `<button type="button" data-v="${v}" class="${l.forma === v ? 'on' : ''}">${t}</button>`).join('')}</div>
          ${l.forma === 'TRANSFERENCIA' ? `<div style="margin-top:10px"><label class="f">Banco</label><select class="in" data-bk="${i}">${S.cat.bancos.map(b => `<option value="${esc(b)}" ${b === l.banco ? 'selected' : ''}>${esc(b.charAt(0) + b.slice(1).toLowerCase())}</option>`).join('')}</select></div>` : ''}
          ${l.forma === 'CHEQUE' ? `<div style="margin-top:10px">${camposCheque(l.ch, 'cobro' + i)}</div>` : ''}
          <div style="margin-top:10px"><label class="f">Monto</label><input class="in n" data-mt="${i}" inputmode="numeric" value="${l.monto || ''}"></div></div>`).join('');
        $$('.cheque', fm).forEach(avisoTipoCheque); estado(); };
      fm.innerHTML = `<div class="csec" style="margin-top:4px">¿Cómo pagó?</div><div id="clin"></div>
        <button type="button" class="btn ghost sm" id="cmas" style="margin-top:10px">+ Pagó una parte de otra forma</button>
        <div id="cest" class="cest"></div>
        <button class="btn cu block" id="cok" type="button" style="margin-top:12px">Registrar cobro</button>`;
      dibujar();
      $('#clin', fm).addEventListener('click', e => {
        const bf = e.target.closest('.chips2 button'), del = e.target.closest('[data-del]');
        if (bf) { guardarChs(); const l = lineas[+bf.parentNode.dataset.f]; l.forma = bf.dataset.v; dibujar(); }
        else if (del) { guardarChs(); lineas.splice(+del.dataset.del, 1); dibujar(); }
      });
      $('#clin', fm).addEventListener('input', e => { const i = e.target.dataset.mt; if (i !== undefined) { lineas[+i].monto = soloDigitos(e.target.value); estado(); } });
      $('#clin', fm).addEventListener('change', e => { const i = e.target.dataset.bk; if (i !== undefined) lineas[+i].banco = e.target.value; });
      $('#cmas', fm).onclick = () => { guardarChs(); const resto = Math.max(0, f.saldo - total());
        if (lineas.length === 1 && resto === 0) lineas[0].monto = Math.round(f.saldo / 2);       // pagó todo en una línea: se parte para repartir
        lineas.push({ forma: lineas.some(l => l.forma === 'EFECTIVO') ? 'TRANSFERENCIA' : 'EFECTIVO', banco: S.cat.bancos[0], monto: Math.max(0, f.saldo - total()), ch: null });
        if (lineas.length > 4) { lineas.pop(); return toast('Máximo 4 formas de pago.', true); }
        dibujar(); };
      $('#cok', fm).onclick = async () => {
        guardarChs();
        const t = total();
        if (!(t > 0)) return toast('Escribe el monto que paga.', true);
        if (lineas.some(l => !(Number(l.monto) > 0))) return toast('Hay un pago sin monto.', true);
        if (t > f.saldo && !confirm('Paga más de lo que debe (' + clp(t) + ' de ' + clp(f.saldo) + '). ¿Registrar igual?')) return;
        const pagos = [];
        for (let i = 0; i < lineas.length; i++) { const l = lineas[i], p = { forma: l.forma, monto: Number(l.monto) };
          if (l.forma === 'TRANSFERENCIA') p.banco = l.banco;
          if (l.forma === 'CHEQUE') { const c = $('.lc[data-i="' + i + '"] .cheque', fm), ch = leerCheque(c); if (ch.error) return toast((lineas.length > 1 ? 'Pago ' + (i + 1) + ': ' : '') + ch.error, true); Object.assign(p, ch.datos); }
          pagos.push(p); }
        const b = $('#cok', fm), libre = botonOcupado(b, 'Registrando cobro…'); fm.classList.add('guardando');
        try {
          const rr = await api('guardarCobro', S.sess.token, S.fecha, { cliente: c.cliente, rut: c.rut }, pagos, [{ folio_key: f.folio_key, folio: f.folio, monto: t }]);
          toast((rr._pendiente ? 'Cobro guardado en el teléfono (sin conexión): ' : 'Cobro registrado: ') + clp(t));
          await alTerminar();
        } finally { libre(); fm.classList.remove('guardando'); }
      };
      d.scrollIntoView({ block: 'nearest' });
    }
    $('#cfacs', pan).onclick = e => { const h = e.target.closest('.cfh'); if (h) abrir(+h.dataset.i); };
    // v343: varias facturas (y otras que no están en la lista) pagadas con UN solo pago (transferencia, cheque o efectivo)
    $('#cmv', pan).onclick = () => { const mv = $('#cmulti', pan), abierto = !mv.hidden; cerrar();
      if (abierto) { mv.hidden = true; mv.innerHTML = ''; $('#cfacs', pan).hidden = false; $('#cmv', pan).textContent = 'Pagar varias facturas con un solo pago'; return; }
      $('#cfacs', pan).hidden = true; mv.hidden = false; $('#cmv', pan).textContent = '‹ Volver a cobrar de a una'; varias(mv); };
    function varias(mv) {
      const FORMAS_C = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque']];
      const sel = {}, extras = [];                       // sel[i] = monto de la factura i (si está marcada); extras = facturas que no están en la lista
      let lineas = [{ forma: 'TRANSFERENCIA', banco: S.cat.bancos[0], monto: 0, ch: null, auto: true }];
      const totalItems = () => Object.keys(sel).reduce((a, i) => a + (Number(sel[i]) || 0), 0) + extras.reduce((a, x) => a + (Number(x.monto) || 0), 0);
      const totalPago = () => lineas.reduce((a, l) => a + (Number(l.monto) || 0), 0);
      const guardarChs = () => $$('.lc', mv).forEach(bx => { const l = lineas[+bx.dataset.i], q = $('.cheque', bx); if (l && q) l.ch = leerCheque(q).datos; });
      const estado = () => {
        const ti = totalItems(); if (lineas.length === 1 && lineas[0].auto) { lineas[0].monto = ti; const inp = $('[data-mt="0"]', mv); if (inp && document.activeElement !== inp) inp.value = ti ? Number(ti).toLocaleString('es-CL') : ''; }
        const tp = totalPago(), dif = ti - tp, e = $('#mvest', mv); if (!e) return;
        e.className = 'cest ' + (ti <= 0 ? '' : dif === 0 ? 'ok' : dif > 0 ? 'abono' : 'mas');
        const peq = dif !== 0 && Math.abs(dif) <= TOL_COBRO && tp > 0;       // v344: margen de $500 de más o de menos
        if (peq) e.className = 'cest ok';
        e.innerHTML = ti <= 0 ? 'Marca las facturas que pagó' : `Facturas <b>${clp(ti)}</b> · Pago <b>${clp(tp)}</b>${dif === 0 ? ' · cuadra ✓' : peq ? ' · cuadra con diferencia de ' + clp(Math.abs(dif)) + ' (se ajusta) ✓' : dif > 0 ? ' · faltan ' + clp(dif) + ' por repartir en el pago' : ' · el pago tiene ' + clp(-dif) + ' de más'}`;
        const b = $('#mvok', mv); if (b) b.textContent = 'Registrar cobro ' + clp(ti); };
      const dibujarF = () => {
        $('#mvf', mv).innerHTML = c.facturas.map((f, i) => { const on = sel[i] !== undefined;
          return `<div class="mvr${on ? ' on' : ''}"><label class="grow"><input type="checkbox" data-s="${i}" ${on ? 'checked' : ''}> <b>${esc(f.tipo.replace(' Electrónica', ''))} ${esc(f.folio)}</b> <small class="muted">debe ${clp(f.saldo)}</small></label>
            ${on ? `<input class="in n" data-m="${i}" inputmode="numeric" value="${sel[i] || ''}" aria-label="Monto que paga">` : ''}</div>`; }).join('')
          + extras.map((x, k) => `<div class="mvr on"><span class="grow"><input class="in" data-ef="${k}" inputmode="numeric" maxlength="8" placeholder="N° de folio" value="${esc(x.folio)}" aria-label="Folio"></span><input class="in n" data-em="${k}" inputmode="numeric" placeholder="Monto" value="${x.monto || ''}"><button type="button" class="x" data-ed="${k}" aria-label="Quitar">×</button></div>`).join('')
          + '<button type="button" class="btn ghost sm" id="mvx" style="margin-top:8px">+ Agregar otra factura que no está en la lista</button>';
        estado(); };
      const dibujarL = () => {
        $('#mvl', mv).innerHTML = lineas.map((l, i) => `<div class="lc" data-i="${i}">
          ${lineas.length > 1 ? `<div class="row" style="margin-bottom:6px"><b class="grow muted">Pago ${i + 1}</b><button type="button" class="x" data-del="${i}" aria-label="Quitar este pago">×</button></div>` : ''}
          <div class="chips2" data-f="${i}">${FORMAS_C.map(([v, t]) => `<button type="button" data-v="${v}" class="${l.forma === v ? 'on' : ''}">${t}</button>`).join('')}</div>
          ${l.forma === 'TRANSFERENCIA' ? `<div style="margin-top:10px"><label class="f">Banco</label><select class="in" data-bk="${i}">${S.cat.bancos.map(b => `<option value="${esc(b)}" ${b === l.banco ? 'selected' : ''}>${esc(b.charAt(0) + b.slice(1).toLowerCase())}</option>`).join('')}</select></div>` : ''}
          ${l.forma === 'CHEQUE' ? `<div style="margin-top:10px">${camposCheque(l.ch, 'mv' + i)}</div>` : ''}
          <div style="margin-top:10px"><label class="f">${lineas.length > 1 ? 'Monto de este pago' : 'Monto del pago'}</label><input class="in n" data-mt="${i}" inputmode="numeric" value="${l.monto || ''}"></div></div>`).join('');
        $$('.cheque', mv).forEach(avisoTipoCheque); estado(); };
      mv.innerHTML = `<div class="csec" style="margin-top:12px">1 · ¿Qué facturas pagó?</div><div id="mvf"></div>
        <div class="csec" style="margin-top:14px">2 · ¿Cómo pagó?</div><div id="mvl"></div>
        <button type="button" class="btn ghost sm" id="mvmas" style="margin-top:10px">+ Pagó una parte de otra forma</button>
        <div id="mvest" class="cest"></div><button class="btn cu block" id="mvok" type="button" style="margin-top:12px">Registrar cobro</button>`;
      dibujarF(); dibujarL();
      $('#mvf', mv).addEventListener('change', e => { const i = e.target.dataset.s; if (i === undefined) return;
        if (e.target.checked) sel[i] = c.facturas[+i].saldo; else delete sel[i]; dibujarF(); });
      $('#mvf', mv).addEventListener('input', e => { const d = e.target.dataset;
        if (d.m !== undefined) sel[d.m] = soloDigitos(e.target.value); else if (d.em !== undefined) extras[+d.em].monto = soloDigitos(e.target.value); else if (d.ef !== undefined) extras[+d.ef].folio = e.target.value.replace(/\D/g, '').slice(0, 8); else return; estado(); });
      $('#mvf', mv).addEventListener('click', e => { if (e.target.id === 'mvx') { extras.push({ folio: '', monto: 0 }); dibujarF(); const q = $$('[data-ef]', mv).pop(); if (q) q.focus(); }
        const x = e.target.closest('[data-ed]'); if (x) { extras.splice(+x.dataset.ed, 1); dibujarF(); } });
      $('#mvl', mv).addEventListener('click', e => { const bf = e.target.closest('.chips2 button'), del = e.target.closest('[data-del]');
        if (bf) { guardarChs(); lineas[+bf.parentNode.dataset.f].forma = bf.dataset.v; dibujarL(); }
        else if (del) { guardarChs(); lineas.splice(+del.dataset.del, 1); if (lineas.length === 1) lineas[0].auto = true; dibujarL(); } });
      $('#mvl', mv).addEventListener('input', e => { const i = e.target.dataset.mt; if (i !== undefined) { lineas[+i].monto = soloDigitos(e.target.value); lineas[+i].auto = false; estado(); } });
      $('#mvl', mv).addEventListener('change', e => { const i = e.target.dataset.bk; if (i !== undefined) lineas[+i].banco = e.target.value; });
      $('#mvmas', mv).onclick = () => { guardarChs(); if (lineas.length >= 4) return toast('Máximo 4 formas de pago.', true);
        const resto = Math.max(0, totalItems() - totalPago()); lineas.forEach(l => { l.auto = false; });
        lineas.push({ forma: lineas.some(l => l.forma === 'EFECTIVO') ? 'TRANSFERENCIA' : 'EFECTIVO', banco: S.cat.bancos[0], monto: resto, ch: null, auto: false }); dibujarL(); };
      $('#mvok', mv).onclick = async () => {
        guardarChs();
        const items = Object.keys(sel).map(i => { const f = c.facturas[+i]; return { folio_key: f.folio_key, folio: f.folio, monto: Number(sel[i]) || 0, saldo: f.saldo }; });
        for (const x of extras) { if (!x.folio) return toast('Escribe el N° de folio de la factura que agregaste.', true); items.push({ folio_key: '', folio: x.folio, monto: Number(x.monto) || 0 }); }
        if (!items.length) return toast('Marca al menos una factura.', true);
        if (items.some(i => !(i.monto > 0))) return toast('Hay una factura sin monto.', true);
        const ti = items.reduce((a, i) => a + i.monto, 0);
        if (lineas.some(l => !(Number(l.monto) > 0))) return toast('Hay un pago sin monto.', true);
        if (Math.abs(ti - totalPago()) > TOL_COBRO) return toast('El pago (' + clp(totalPago()) + ') no coincide con las facturas (' + clp(ti) + ').', true);
        const pasadas = items.filter(i => i.saldo !== undefined && i.monto > i.saldo);
        if (pasadas.length && !confirm('Hay facturas con más de lo que deben (folio ' + pasadas.map(i => i.folio).join(', ') + '). ¿Registrar igual?')) return;
        const pagos = [];
        for (let i = 0; i < lineas.length; i++) { const l = lineas[i], p = { forma: l.forma, monto: Number(l.monto) };
          if (l.forma === 'TRANSFERENCIA') p.banco = l.banco;
          if (l.forma === 'CHEQUE') { const q = $('.lc[data-i="' + i + '"] .cheque', mv), ch = leerCheque(q); if (ch.error) return toast((lineas.length > 1 ? 'Pago ' + (i + 1) + ': ' : '') + ch.error, true); Object.assign(p, ch.datos); }
          pagos.push(p); }
        { const d = ti - pagos.reduce((x, q) => x + q.monto, 0);        // diferencia dentro del margen: se ajusta el pago más grande para que sume lo mismo que las facturas
          if (d !== 0) { const mayor = pagos.reduce((m, q) => q.monto > m.monto ? q : m, pagos[0]); mayor.monto += d; } }
        const b = $('#mvok', mv), libre = botonOcupado(b, 'Registrando cobro…'); mv.classList.add('guardando');
        try {
          const rr = await api('guardarCobro', S.sess.token, S.fecha, { cliente: c.cliente, rut: c.rut }, pagos, items.map(i => ({ folio_key: i.folio_key, folio: i.folio, monto: i.monto })));
          toast((rr._pendiente ? 'Cobro guardado en el teléfono (sin conexión): ' : 'Cobro registrado: ') + clp(ti) + ' en ' + items.length + ' factura' + (items.length > 1 ? 's' : ''));
          await alTerminar();
        } finally { libre(); mv.classList.remove('guardando'); }
      };
    }
    if (folioBuscado && folioBuscado.length >= 2) { const i = c.facturas.findIndex(f => String(f.folio).indexOf(folioBuscado) >= 0); if (i >= 0) abrir(i); }
  }
}

/* ============ COBRANZA, PROVEEDORES, CONSUMO, GASTOS ============ */
const MOV = {
  COBRANZA: { t: 'Cobranza', d: 'Pagos de facturas a crédito.',
    f: [['cliente', 'Cliente'], ['folio', 'Folio que paga (obligatorio)'], ['monto', 'Monto', 'n'], ['forma', 'Forma de pago', 'forma'], ['banco', 'Banco', 'banco'], ['vendedor', 'Vendedor', 'vend']] },
  PROVEEDORES: { t: 'Proveedores', d: 'Pagos a proveedores.',
    f: [['proveedor', 'Proveedor'], ['documento', 'Documento'], ['folio', 'Folio'], ['monto', 'Monto', 'n'], ['forma', 'Forma de pago', 'forma'], ['obs', 'Observación']] },
  CONSUMO: { t: 'Consumo', d: 'Ventas en la bodega.',
    f: [['cliente', 'Cliente'], ['folio', 'Folio'], ['monto', 'Monto', 'n'], ['forma', 'Forma de pago', 'forma'], ['obs', 'Observación']] },
  GASTOS: { t: 'Gastos', d: 'Gastos del día.',
    f: [['concepto', 'Concepto'], ['monto', 'Monto', 'n'], ['respaldo', 'N° de boleta'], ['responsable', 'Responsable', 'vend'], ['obs', 'Observación']] }
};
async function vMov(m, tabla) {
  const cfg = MOV[tabla], esV = S.sess.rol === 'VENDEDOR';
  if (tabla === 'GASTOS' && esV) return vGastosV(m);
  const campos = cfg.f.filter(c => !(esV && c[2] === 'vend'));
  const inp = c => c[2] === 'forma' ? `<select class="in" name="${c[0]}" id="m_${c[0]}">${S.cat.formas.filter(f => f !== 'CREDITO').map(f => `<option value="${f}">${FL[f]}</option>`).join('')}</select>`
    : c[2] === 'banco' ? `<select class="in" name="${c[0]}" id="m_${c[0]}"><option value="">—</option>${S.cat.bancos.map(b => `<option>${b}</option>`).join('')}</select>`
    : c[2] === 'vend' ? `<select class="in" name="${c[0]}" id="m_${c[0]}">${tabla === 'GASTOS' ? '<option value="GENERAL">General / planta</option>' : ''}${opcVend(S.vend, false, false, tabla === 'GASTOS')}</select>`
    : tabla === 'COBRANZA' && c[0] === 'cliente' && clientesLista.length ? `<div class="cpick"><input class="in" id="m_cliente_q" placeholder="Busca y elige el cliente" autocomplete="off"><input type="hidden" name="cliente" id="m_cliente"><input type="hidden" name="rut" id="m_rut"><div id="m_cliente_l" class="cpl" hidden></div></div>`
    : `<input class="in ${c[2] === 'n' ? 'n' : ''}" name="${c[0]}" id="m_${c[0]}" ${c[2] === 'n' ? 'inputmode="numeric"' : ''}>`;
  const rows = await api('listarMov', S.sess.token, tabla, S.fecha);
  const conAdj = !!ADJ[tabla] && tabla !== 'COBRANZA' && tabla !== 'GASTOS';        // la cobranza ya no lleva foto (se registra también sin internet)
  let clientesLista = [];
  if (tabla === 'COBRANZA') {
    try { clientesLista = (await api('listarClientes', S.sess.token) || []).slice(); } catch (e) {}
    // también los clientes con deuda cargada (planilla de crédito) que aún no aparecen en las Ventas Diarias
    try { const pc = await api('porCobrar', S.sess.token); const vistos = new Set(clientesLista.map(c => normBus(c.nombre)));
      ((pc && pc.clientes) || []).forEach(c => { if (c.cliente && !vistos.has(normBus(c.cliente))) { vistos.add(normBus(c.cliente)); clientesLista.push({ rut: c.rut || '', nombre: c.cliente }); } });
      clientesLista.sort((x, y) => String(x.nombre).localeCompare(String(y.nombre), 'es')); } catch (e) {}
  }
  const simple = tabla === 'COBRANZA' && esV;
  const soloVer = false;      // v308: se revirtió v284: la oficina vuelve a registrar y borrar Gastos
  render(m, `<h2>${cfg.t}</h2>${simple ? '' : `<p class="lead">${soloVer ? 'Gastos que registraron los vendedores.' : cfg.d}</p>`}
    ${tabla === 'COBRANZA' ? '<div id="cbx" style="margin-bottom:14px"></div>' + (simple ? '<div id="ml" style="margin-top:6px"></div>' : '') + '<details class="manual"><summary>' + (simple ? 'Registrar un pago sin la lista' : 'Registrar un pago a mano (sin usar la lista)') + '</summary>' : ''}
    <div class="card" ${soloVer ? 'hidden style="display:none"' : ''}>${tabla === 'GASTOS' ? (() => {
        const celda = c => `<div><label class="f" for="m_${c[0]}">${c[1]}</label>${inp(c)}</div>`, extra = c => c[0] === 'respaldo' || c[0] === 'obs';
        return `<div id="fm"><div class="grid g2">${campos.filter(c => !extra(c)).map(celda).join('')}</div>
          <details class="mas"><summary>Agregar N° de boleta u observación</summary><div class="grid g2" style="margin-top:8px">${campos.filter(extra).map(celda).join('')}</div></details></div>`; })()
      : `<div class="grid g3" id="fm">${campos.map(c => `<div><label class="f" for="m_${c[0]}">${c[1]}</label>${inp(c)}</div>`).join('')}</div>`}
      ${tabla === 'COBRANZA' ? `<div id="mch" hidden style="margin-top:12px"><div class="pregunta" style="margin-top:0">Datos del cheque</div>${camposCheque(null, 'mov')}</div>` : ''}
      ${tabla === 'COBRANZA' ? '<div id="mfl"></div><div id="mxl"></div><div id="mxt" class="muted" style="margin-top:8px" hidden></div><div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px 22px"><button type="button" class="linkb" id="mfa" style="background:none;border:0;color:var(--cu,#C2571A);font-weight:700;padding:6px 0;cursor:pointer">+ Con este mismo pago se pagó otra factura</button><button type="button" class="linkb" id="mxa" style="background:none;border:0;color:var(--cu,#C2571A);font-weight:700;padding:6px 0;cursor:pointer">+ Pagó una parte de otra forma</button></div>' : ''}
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn cu" id="ad">Agregar</button></div></div>
    ${tabla === 'COBRANZA' ? '</details>' : ''}
    ${simple ? '' : (tabla === 'COBRANZA' ? '<div id="mf" class="row" style="margin-top:16px;gap:8px;flex-wrap:wrap"></div>' : '') + '<div id="ml" style="margin-top:' + (tabla === 'COBRANZA' ? '8' : '16') + 'px"></div>'}`);
  const botEd = r => tabla === 'COBRANZA' && String(r.id).indexOf('pend_') !== 0 ? `<button class="cedb" data-ed="${r.id}" aria-label="Cambiar forma de pago">Editar</button>` : '';
  let filas = [];
  const fl = { q: '', v: '' };       // v261: filtro de la tabla de Cobranza (oficina)
  function lista(rows) {
    filas = rows;
    if (tabla === 'COBRANZA' && !simple) {
      const mf = $('#mf', m), vs = [...new Set(rows.map(r => r.vendedor).filter(Boolean))];
      if (mf && !mf.dataset.ok) { mf.dataset.ok = '1'; mf.innerHTML = `<input class="in grow" id="mfq" placeholder="Buscar folio o cliente" style="min-width:200px" autocomplete="off"><select class="in" id="mfv" style="width:auto"></select><button class="btn ghost sm" id="mfx" type="button">Descargar Excel</button><button class="btn ghost sm" id="mfb" type="button">Buscar en todos los días</button>`;
        $('#mfb', m).onclick = () => buscarCobranzaTodos();
        $('#mfq', m).oninput = e => { fl.q = e.target.value; lista(filas); }; $('#mfv', m).onchange = e => { fl.v = e.target.value; lista(filas); };
        $('#mfx', m).onclick = async () => { try { await cargarXLSX(); descargarCobranzaDia(fl.vista || [], S.fecha); toast('Excel descargado'); } catch (e) { errorApi(e); } }; }
      const sv = $('#mfv', m); if (sv) { const nm = u => ((S.cat.vendedores || []).find(x => x.usuario === u) || {}).nombre || u;
        sv.innerHTML = '<option value="">Todos los vendedores</option>' + vs.map(u => `<option value="${esc(u)}" ${u === fl.v ? 'selected' : ''}>${esc(nm(u))}</option>`).join('')
          + `<option disabled>──────────</option><option value="@HELADOS" ${fl.v === '@HELADOS' ? 'selected' : ''}>Helados</option><option value="@DISTRIBUIDORES" ${fl.v === '@DISTRIBUIDORES' ? 'selected' : ''}>Distribuidores</option>`;
        if (fl.v && fl.v[0] !== '@' && vs.indexOf(fl.v) < 0) fl.v = ''; }
      const q = normBus(fl.q), qd = fl.q.replace(/\D/g, '');
      rows = rows.filter(r => (!fl.v || (fl.v[0] === '@' ? r.canal === fl.v.slice(1) : r.vendedor === fl.v)) && (!q || normBus(r.cliente).indexOf(q) >= 0 || (qd && String(r.folio).replace(/\D/g, '').indexOf(qd) >= 0)));
      fl.vista = rows;
    }
    if (simple) {
      $('#ml').innerHTML = rows.length ? `<div class="csec" style="margin-top:4px">Cobrado hoy · ${clp(rows.reduce((a, r) => a + r.monto, 0))}</div>` + rows.map(r =>
        `<div class="hrow"><span class="grow">${esc(r.cliente)}<small>Fact. ${esc(r.folio)} · ${FL[r.forma] || esc(r.forma)}${r._pendiente || String(r.id).indexOf('pend_') === 0 ? ' · en el teléfono' : ''}${notaRinde(r)}</small></span><b>${clp(r.monto)}</b>
        <span class="accx">${botEd(r)}<button class="x" style="min-height:34px;width:34px" data-id="${r.id}" aria-label="Borrar">×</button></span></div>`).join('') : '';
      return;
    }
    if (tabla === 'COBRANZA') {      // v279: listado de oficina más corto y con totales por forma de pago
      const nmv = u => ((S.cat.vendedores || []).find(x => x.usuario === u) || {}).nombre || u;
      const tot = rows.reduce((a, r) => a + r.monto, 0), por = {};
      rows.forEach(r => { por[r.forma] = (por[r.forma] || 0) + r.monto; });
      const formaTxt = r => `${esc(FL[r.forma] || r.forma)}${r.banco ? `<small class="sb">${esc(r.banco)}</small>` : ''}`;
      $('#ml').innerHTML = rows.length ? `<div class="csec" style="margin:4px 0 8px;font-size:19px">${S.fecha === hoyCL() ? 'Cobranza de hoy' : 'Cobranza del ' + S.fecha.split('-').reverse().join('-')}</div><div class="cobk"><span><b>${rows.length}</b> pago${rows.length === 1 ? '' : 's'}</span><span class="grow"></span>${Object.keys(por).map(k => `<span>${esc(FL[k] || k)} <b>${clp(por[k])}</b></span>`).join('')}<span class="tt">Total <b>${clp(tot)}</b></span></div>
        <div class="tw"><table class="cobt"><thead><tr><th>Cliente</th><th>Folio</th><th class="r">Monto</th><th>Forma de pago</th><th>Vendedor</th><th></th></tr></thead><tbody>
        ${rows.map(r => `<tr><td class="cl">${esc(r.cliente)}</td><td class="fo">${esc(r.folio)}</td><td class="r">${clp(r.monto)}</td><td>${formaTxt(r)}</td>
          <td>${esc(nmv(r.vendedor))}${r.por && normBus(r.por) !== normBus(nmv(r.vendedor)) ? `<small class="sb">Registró ${esc(r.por)}</small>` : ''}</td>
          <td><span class="accx">${botEd(r)}<button class="x" style="min-height:34px;width:34px" data-id="${r.id}" aria-label="Borrar">×</button></span></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">Sin registros para este día.</div>';
      return;
    }
    const cols = campos.map(c => c[0]);
    $('#ml').innerHTML = rows.length ? `<div class="tw"><table><thead><tr>${campos.map(c => `<th class="${c[2] === 'n' ? 'r' : ''}">${c[1]}</th>`).join('')}${conAdj ? '<th>Respaldo</th>' : ''}<th>Registró</th><th></th></tr></thead><tbody>
      ${rows.map(r => `<tr>${cols.map(k => `<td class="${k === 'monto' ? 'r' : ''}">${k === 'monto' ? clp(r[k]) : k === 'forma' ? (FL[r[k]] || esc(r[k])) : esc(r[k])}</td>`).join('')}
        ${conAdj ? `<td>${chipsAdj(r.adjuntos, tabla, r.id, true)}</td>` : ''}
        <td class="muted">${esc(r.por || '')}${r.rinde ? `<small class="sb">Se rinde el ${esc(r.rinde.split('-').reverse().join('-'))}</small>` : ''}</td>
        <td>${soloVer ? '' : `<span class="accx">${botEd(r)}<button class="x" style="min-height:34px;width:34px" data-id="${r.id}" aria-label="Borrar">×</button></span>`}</td></tr>`).join('')}
      </tbody><tfoot><tr>${cols.map(k => `<td class="r">${k === 'monto' ? clp(rows.filter(r => !r.rinde).reduce((a, r) => a + r.monto, 0)) : ''}</td>`).join('')}${conAdj ? '<td></td>' : ''}<td></td><td></td></tr></tfoot></table></div>`
      : '<div class="empty">Sin registros para este día.</div>';
  }
  lista(rows);
  const recargar = async () => lista(await api('listarMov', S.sess.token, tabla, S.fecha));
  if (tabla === 'COBRANZA') {
    const panel = () => cobrarDesdeLista($('#cbx'), async () => {
      const ka = [S.sess.token], kb = [S.sess.token, tabla, S.fecha];
      if (EN_LINEA && !pendActivos().length) await Promise.all([pedir('porCobrar', ka, claveApi('porCobrar', ka)), pedir('listarMov', kb, claveApi('listarMov', kb))]).catch(() => {});
      lista(await api('listarMov', S.sess.token, tabla, S.fecha)); panel();
    });
    panel();
  }
  if (conAdj) activarAdjuntarDespues($('#ml'), recargar);
  // cobranza: el cliente se elige de la lista (razón social del DTE), no se escribe
  const cq = $('#m_cliente_q');
  if (cq) {
    const cl = $('#m_cliente_l'), elegir = c => { $('#m_cliente').value = c ? c.nombre : ''; $('#m_rut').value = c ? c.rut : ''; cq.value = c ? c.nombre : cq.value; cl.hidden = true; cq.classList.toggle('okc', !!c); };
    const pintar = () => { const n = normBus(cq.value); const xs = (n ? clientesLista.filter(c => normBus(c.nombre).indexOf(n) >= 0 || normBus(c.rut).indexOf(n) >= 0) : clientesLista).slice(0, 8);
      const txt = cq.value.trim();
      cl.innerHTML = (xs.length ? xs.map((c, i) => `<button type="button" class="cli" data-i="${i}"><span class="grow"><b>${esc(c.nombre)}</b><small>${esc(c.rut || 'Sin RUT')}</small></span></button>`).join('') : '<div class="muted" style="padding:8px">Ningún cliente coincide.</div>')
        + (txt.length >= 3 ? `<button type="button" class="cli" data-otro="1"><span class="grow"><b>Usar «${esc(txt)}»</b><small>Cliente que no está en la lista</small></span></button>` : '');
      cl.hidden = false; cl._xs = xs; };
    cq.oninput = () => { elegir(null); pintar(); }; cq.onfocus = () => { pintar(); setTimeout(() => { try { cq.scrollIntoView({ block: 'start' }); } catch (e) {} }, 120); };
    cl.onclick = e => { const o = e.target.closest('[data-otro]'); if (o) return elegir({ nombre: cq.value.trim().toUpperCase(), rut: '' }); const b = e.target.closest('[data-i]'); if (b) elegir(cl._xs[+b.dataset.i]); };
  }
  $('#ml').onclick = async e => {
    const ed = e.target.dataset.ed;
    if (ed) { const r = filas.find(x => String(x.id) === String(ed)); if (r) editarCobranza(r, async () => { olvidarCache(true); purgarListas(); lista(await api('listarMov', S.sess.token, tabla, S.fecha)); }); return; }
    const id = e.target.dataset.id; if (!id) return;
    const rg = filas.find(x => String(x.id) === String(id));
    if (!await confirmarHoja('¿Borrar este registro?', rg ? `<b>${esc(rg.cliente || rg.concepto || rg.proveedor || 'Registro')}</b>${rg.folio ? ' · folio ' + esc(rg.folio) : ''}${rg.monto ? ' · <b>' + clp(rg.monto) + '</b>' : ''}<br>Si te equivocas, la oficina lo puede recuperar.` : 'Si te equivocas, la oficina lo puede recuperar.', 'Sí, borrar')) return;
    await api('borrarMov', S.sess.token, tabla, id); lista(await api('listarMov', S.sess.token, tabla, S.fecha)); };
  // cobranza con cheque: se piden sus datos y el banco pasa a ser el del cheque
  const mf = $('#m_forma'), mch = $('#mch');
  const mbW = $('#m_banco') ? $('#m_banco').parentNode : null;           // el banco solo se pregunta si es transferencia
  const verBanco = () => { const tr = mf.value === 'TRANSFERENCIA' || mf.value === 'DEP_EFECTIVO', mb = $('#m_banco'); if (!mb) return; if (mbW) mbW.hidden = !tr; mb.disabled = !tr; if (!tr) mb.value = ''; };
  if (mf && tabla === 'COBRANZA') verBanco();
  if (mf && mch) mf.onchange = () => { const ch = mf.value === 'CHEQUE'; mch.hidden = !ch; verBanco();
    if (ch) avisoTipoCheque($('.cheque', mch)); };
  // varias formas de pago en un mismo registro a mano (factura que no está en la lista)
  const mxl = $('#mxl'), mxt = $('#mxt');
  const totalMx = () => { let t = soloDigitos(($('#m_monto') || {}).value || 0); $$('[data-mx] [data-x="monto"]', m).forEach(i => t += soloDigitos(i.value || 0)); $$('[data-mf] [data-x="fm"]', m).forEach(i => t += soloDigitos(i.value || 0)); return t; };
  const verTotMx = () => { const n = $$('[data-mx]', m).length + $$('[data-mf]', m).length; if (mxt) { mxt.hidden = !n; mxt.innerHTML = n ? 'Total del pago: <b>' + clp(totalMx()) + '</b>' : ''; } };
  const mfl = $('#mfl');
  if (mfl) {      // v386: un mismo pago (p. ej. un cheque) que paga varias facturas de un cliente que no está en la lista
    $('#mfa').onclick = () => {
      if ($$('[data-mf]', m).length >= 9) return toast('Máximo 10 facturas con un mismo pago.', true);
      if ($$('[data-mx]', m).length) return toast('Usa una sola cosa: varias facturas con un pago, o un pago en varias formas.', true);
      const d = document.createElement('div'); d.setAttribute('data-mf', ''); d.style.cssText = 'margin-top:12px;padding:12px;border:1px solid #e3ded8;border-radius:12px';
      d.innerHTML = `<div class="grid g3"><div><label class="f">Otra factura: N° de folio</label><input class="in" inputmode="numeric" maxlength="8" data-x="ff"></div>
        <div><label class="f">Monto de esa factura</label><input class="in n" inputmode="numeric" data-x="fm"></div>
        <div style="align-self:end;text-align:right"><button type="button" class="x" data-fq style="width:auto;padding:0 12px">Quitar</button></div></div>`;
      mfl.appendChild(d); verTotMx(); const q = d.querySelector('[data-x="ff"]'); if (q) q.focus();
    };
    mfl.onclick = e => { const q = e.target.closest('[data-fq]'); if (q) { q.closest('[data-mf]').remove(); verTotMx(); } };
  }
  if (mxl) {
    $('#mxa').onclick = () => {
      if ($$('[data-mf]', m).length) return toast('Usa una sola cosa: varias facturas con un pago, o un pago en varias formas.', true);
      const n = $$('[data-mx]', m).length; if (n >= 3) return toast('Máximo 4 formas de pago.', true);
      const d = document.createElement('div'); d.setAttribute('data-mx', ''); d.style.cssText = 'margin-top:12px;padding:12px;border:1px solid #e3ded8;border-radius:12px';
      d.innerHTML = `<div class="grid g3"><div><label class="f">Otra forma de pago</label><select class="in" data-x="forma"><option value="EFECTIVO">Efectivo</option><option value="TRANSFERENCIA">Transferencia</option><option value="CHEQUE">Cheque</option></select></div>
        <div data-xb hidden><label class="f">Banco</label><select class="in" data-x="banco"><option value="">—</option>${S.cat.bancos.map(b => `<option>${b}</option>`).join('')}</select></div>
        <div><label class="f">Monto</label><input class="in n" inputmode="numeric" data-x="monto"></div></div>
        <div data-xc hidden style="margin-top:8px">${camposCheque(null, 'mx' + Date.now())}</div>
        <div style="text-align:right;margin-top:6px"><button type="button" class="x" data-xq style="width:auto;padding:0 12px">Quitar</button></div>`;
      mxl.appendChild(d); verTotMx();
    };
    mxl.onchange = e => { const d = e.target.closest('[data-mx]'); if (!d || e.target.dataset.x !== 'forma') return;
      d.querySelector('[data-xb]').hidden = e.target.value !== 'TRANSFERENCIA'; d.querySelector('[data-xc]').hidden = e.target.value !== 'CHEQUE'; };
    mxl.onclick = e => { const q = e.target.closest('[data-xq]'); if (q) { q.closest('[data-mx]').remove(); verTotMx(); } };
    m.addEventListener('input', e => { if (e.target.id === 'm_monto' || (e.target.dataset && (e.target.dataset.x === 'monto' || e.target.dataset.x === 'fm'))) verTotMx(); });
  }
  $('#ad').onclick = async () => {
    const o = {}; $$('[name]', $('#fm')).forEach(x => o[x.name] = x.value);
    o.monto = String(soloDigitos(o.monto));
    if (cq && !o.cliente) return toast('Elige el cliente de la lista.', true);
    if (mch && o.forma === 'CHEQUE') { const r = leerCheque($('.cheque', mch)); if (r.error) return toast(r.error, true); Object.assign(o, r.datos); }
    if (o.monto === '0') return toast('Ingresa el monto.', true);
    if (tabla === 'COBRANZA') { o.folio = String(o.folio || '').replace(/\D/g, ''); if (!o.folio) return toast('Falta el folio de la factura que paga. Es obligatorio.', true); }
    if ((o.forma === 'TRANSFERENCIA' || o.forma === 'DEP_EFECTIVO') && 'banco' in o && !o.banco) return toast('Indica el banco.', true);
    const xs = tabla === 'COBRANZA' ? $$('[data-mx]', m) : [];
    const fs = tabla === 'COBRANZA' ? $$('[data-mf]', m) : [];
    let multi = null, itemsF = null;
    if (fs.length) {
      itemsF = [{ folio_key: '', folio: o.folio, monto: Number(o.monto) }];
      for (const d of fs) {
        const fo = d.querySelector('[data-x="ff"]').value.replace(/\D/g, ''), mo = soloDigitos(d.querySelector('[data-x="fm"]').value || 0);
        if (!fo) return toast('Escribe el N° de folio de cada factura que agregaste.', true);
        if (!(mo > 0)) return toast('Escribe el monto de cada factura que agregaste.', true);
        itemsF.push({ folio_key: '', folio: fo, monto: mo });
      }
      const dup = itemsF.map(i => i.folio).filter((f, i, a) => a.indexOf(f) !== i); if (dup.length) return toast('El folio ' + dup[0] + ' está repetido.', true);
      const tot = itemsF.reduce((a, i) => a + i.monto, 0);
      multi = { pagos: [{ forma: o.forma, banco: o.banco || '', monto: tot, vendedor: o.vendedor || '', cheque_numero: o.cheque_numero, cheque_fecha: o.cheque_fecha, cheque_titular: o.cheque_titular }], total: tot };
    }
    if (xs.length && !fs.length) {
      const pagos = [{ forma: o.forma, banco: o.banco || '', monto: Number(o.monto), vendedor: o.vendedor || '', cheque_numero: o.cheque_numero, cheque_fecha: o.cheque_fecha, cheque_titular: o.cheque_titular }];
      for (const d of xs) {
        const forma = d.querySelector('[data-x="forma"]').value, monto = soloDigitos(d.querySelector('[data-x="monto"]').value || 0);
        if (!(monto > 0)) return toast('Escribe el monto de cada forma de pago.', true);
        const pg = { forma, monto, banco: '', vendedor: o.vendedor || '' };
        if (forma === 'TRANSFERENCIA') { pg.banco = d.querySelector('[data-x="banco"]').value; if (!pg.banco) return toast('Indica el banco de la transferencia.', true); }
        if (forma === 'CHEQUE') { const r = leerCheque($('.cheque', d)); if (r.error) return toast(r.error, true); Object.assign(pg, r.datos); }
        pagos.push(pg);
      }
      multi = { pagos, total: pagos.reduce((a, x) => a + x.monto, 0) };
    }
    const b = $('#ad'), libre = botonOcupado(b, 'Guardando…');
    try {
      const nuevo = multi ? await api('guardarCobro', S.sess.token, S.fecha, { cliente: o.cliente, rut: o.rut || '' }, multi.pagos, itemsF || [{ folio_key: '', folio: o.folio, monto: multi.total }])
        : await api('guardarMov', S.sess.token, tabla, S.fecha, o);
      if (mfl) mfl.innerHTML = ''; if (mxl) { mxl.innerHTML = ''; } verTotMx(); toast(nuevo._pendiente ? 'Guardado en el teléfono (sin conexión)' : 'Agregado');
      $$('input', $('#fm')).forEach(x => x.value = ''); if (cq) cq.classList.remove('okc');
      if (mch) { $$('input:not([type=date])', mch).forEach(x => x.value = ''); $('[data-c="banco"]', mch).value = ''; }
      await recargar();
    } finally { libre(); }
  };
}


/* ---------- Gastos del vendedor (v100): conceptos en botones, solo el monto a mano ---------- */
const CONCEPTOS_GASTO = ['Combustible', 'Peaje', 'Almuerzo', 'Estacionamiento', 'Otro'];
async function vGastosV(m) {
  const rows = await api('listarMov', S.sess.token, 'GASTOS', S.fecha);
  let sel = '';
  render(m, `<h2>Gastos</h2>
    <div class="gtot"><small>Gastado ${S.fecha === hoyCL() ? 'hoy' : 'este día'}</small><b id="gt"></b><small>Se resta de lo que entregas hoy</small></div>
    <div class="card" id="fm">
      <label class="f">¿En qué gastaste?</label>
      <div class="gch" id="gc">${CONCEPTOS_GASTO.map(c => `<button type="button" data-c="${c}">${c}</button>`).join('')}</div>
      <div id="gotro" hidden><input class="in" id="m_otro" placeholder="Ej. Reparación, estacionamiento…" maxlength="60"></div>
      <label class="f" for="m_monto" style="margin-top:6px">Monto</label>
      <input class="in n gmon" id="m_monto" inputmode="numeric" placeholder="$ 0" autocomplete="off">
      <button class="btn cu block" id="ad" style="margin-top:10px">Registrar gasto</button>
      <details class="mas" style="margin-top:8px"><summary>Agregar N° de boleta o nota</summary><div class="grid g2" style="margin-top:8px">
        <div><label class="f" for="m_respaldo">N° de boleta</label><input class="in" id="m_respaldo" inputmode="numeric"></div>
        <div><label class="f" for="m_obs">Nota</label><input class="in" id="m_obs"></div></div></details>
    </div>
    <div class="csec" id="gh"></div><div id="ml"></div>`);
  const lista = rs => {
    $('#gt').textContent = clp(rs.filter(r => !r.rinde).reduce((a, r) => a + r.monto, 0));
    $('#gh').textContent = rs.length ? (S.fecha === hoyCL() ? 'Hoy' : 'Este día') + ' · ' + rs.length : '';
    $('#ml').innerHTML = rs.length ? `<div class="card" style="padding:4px 14px">${rs.map(r => `<div class="hrow"><span class="grow">${esc(r.concepto)}<small>${r.respaldo ? 'Boleta ' + esc(r.respaldo) + ' · ' : ''}${r._pendiente || String(r.id).indexOf('pend_') === 0 ? 'en el teléfono' : ''}${notaRinde(r).replace(/^ · /, r.respaldo || r._pendiente || String(r.id).indexOf('pend_') === 0 ? ' · ' : '')}</small></span><b>${clp(r.monto)}</b>
      <button class="x" style="min-height:34px;width:34px" data-id="${r.id}" aria-label="Borrar">×</button></div>`).join('')}</div>`
      : '<div class="empty">Aún no registras gastos.</div>';
  };
  lista(rows);
  const recargar = async () => lista(await api('listarMov', S.sess.token, 'GASTOS', S.fecha));
  activarAdjuntarDespues($('#ml'), recargar);
  $('#gc').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; sel = b.dataset.c;
    $$('#gc button').forEach(x => x.classList.toggle('on', x === b)); $('#gotro').hidden = sel !== 'Otro'; if (sel === 'Otro') $('#m_otro').focus(); else $('#m_monto').focus(); };
  $('#ml').onclick = async e => { const id = e.target.dataset.id; if (!id || !confirm('¿Borrar este gasto?')) return;
    await api('borrarMov', S.sess.token, 'GASTOS', id); await recargar(); };
  $('#ad').onclick = async () => {
    const concepto = sel === 'Otro' ? $('#m_otro').value.trim() : sel, monto = soloDigitos($('#m_monto').value);
    if (!sel) return toast('Elige en qué gastaste.', true);
    if (!concepto) return toast('Escribe en qué gastaste.', true);
    if (!monto) return toast('Escribe el monto.', true);
    const b = $('#ad'); b.disabled = true;
    try {
      const nuevo = await api('guardarMov', S.sess.token, 'GASTOS', S.fecha, { concepto, monto: String(monto), respaldo: $('#m_respaldo').value, obs: $('#m_obs').value });
      toast(nuevo._pendiente ? 'Guardado en el teléfono (sin conexión)' : 'Gasto registrado');
      sel = ''; $$('#gc button').forEach(x => x.classList.remove('on')); $('#gotro').hidden = true; $('#m_otro').value = ''; $('#m_monto').value = ''; $('#m_respaldo').value = ''; $('#m_obs').value = '';
      await recargar();
    } finally { b.disabled = false; }
  };
}

/* ---------- arranque ---------- */
if (!CONFIG.APPS_SCRIPT_URL || CONFIG.APPS_SCRIPT_URL.indexOf('PEGA_AQUI') >= 0)
  $('#app').innerHTML = '<div class="login"><img class="logo" src="icon-192.png" alt=""><h1>Falta configurar</h1><p class="lead">Pega la URL de la implementación de Apps Script en <b>config.js</b>.</p></div>';
else S.sess ? iniciar().catch(e => sinConexionInicio(e)) : pantallaLogin();
function sinConexionInicio(err) {
  const det = err && err.servidor ? err.message : (err && err.message && !err.red ? 'Detalle: ' + err.message : '');   // v317: dice qué falló
  $('#app').innerHTML = `<div class="login"><img class="logo" src="icon-192.png" alt="" width="96" height="96"><h1>${det && err.servidor ? 'El servidor no responde bien' : 'Sin conexión'}</h1><p class="lead">${det ? esc(det) : 'No se pudo abrir la app. Tus cambios guardados siguen en el teléfono. Revisa tu internet e intenta de nuevo.'}</p>
    <button class="btn cu block" id="rei">Reintentar</button>${VENCIDA ? '<button class="btn ghost block" style="margin-top:8px" id="rin">Ingresar de nuevo con mi clave</button>' : ''}</div>`;
  $('#rei').onclick = () => iniciar().catch(e => sinConexionInicio(e));
  if ($('#rin')) $('#rin').onclick = abrirReingreso;
}

if ('serviceWorker' in navigator) window.addEventListener('load', () => {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  // cuando se instala una versión nueva, se ofrece recargar (no se recarga sola para no perder lo que se está escribiendo)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habia || $('.nuevaver')) return;
    const b = document.createElement('div'); b.className = 'nuevaver'; b.setAttribute('role', 'status');
    b.innerHTML = '<span>Hay una versión nueva de la app.</span><button type="button">Actualizar</button>';
    b.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(b);
  });
});


/* ============ CÓMO VA EL NEGOCIO (solo ADMIN, v50) ============
   Indicadores de un período explicados en lenguaje simple: semáforo por tema, resumen en frases, gráficos y "qué podrías hacer".
   Todo lo calcula el servidor (`getKpis`); acá solo se dibuja. Colores propios (no los de la app). */
async function vDatos(m) {
  const hoy = hoyCL(), sumar = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const mes1 = hoy.slice(0, 8) + '01';
  const PER = { 7: ['7 días', () => [sumar(hoy, -6), hoy]], 30: ['30 días', () => [sumar(hoy, -29), hoy]], 90: ['90 días', () => [sumar(hoy, -89), hoy]],
    mes: ['Este mes', () => [mes1, hoy]], ant: ['Mes pasado', () => { const a = new Date(mes1 + 'T12:00:00'); a.setMonth(a.getMonth() - 1); return [a.toLocaleDateString('en-CA'), sumar(mes1, -1)]; }] };
  S.datos = S.datos || { p: '30', desde: '', hasta: '' };
  const rango = () => S.datos.p === 'x' && S.datos.desde && S.datos.hasta ? [S.datos.desde, S.datos.hasta] : PER[S.datos.p in PER ? S.datos.p : '30'][1]();
  const n1 = n => (Math.round(Number(n) * 10) / 10).toLocaleString('es-CL');
  const kg = n => n1(n) + ' kg', pct = n => n1(n) + '%', plural = (n, a, b) => n === 1 ? a : b;
  const ETQ = { ok: 'Bien', warn: 'Atención', bad: 'Crítico', na: 'Sin dato' };
  const pill = (e, t) => `<span class="dkp ${e}">${t || ETQ[e]}</span>`;
  const mejor = (...xs) => xs.includes('bad') ? 'bad' : xs.includes('warn') ? 'warn' : 'ok';
  const kpi = (t, v, hint, extra) => `<div class="dkk"><span class="dkk-t">${t}</span><b>${v}</b>${extra ? `<div>${extra}</div>` : ''}<small>${hint}</small></div>`;
  const delta = x => x == null ? '' : `<span class="dkp ${x >= 0 ? 'ok' : 'bad'}">${x >= 0 ? '▲ Subió' : '▼ Bajó'} ${pct(Math.abs(x))} vs. período anterior</span>`;
  const aprende = (titulo, items) => `<details class="dkh"><summary>${titulo}</summary><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></details>`;
  const haz = xs => xs.length ? `<div class="dkdo"><b>Qué podrías hacer</b><ul>${xs.map(x => `<li>${x}</li>`).join('')}</ul></div>` : '';
  const ranking = (xs, fmt, opc = {}) => { const mx = Math.max(1, ...xs.map(x => Math.abs(x.v)));
    return xs.length ? xs.map((x, i) => `<div class="dkr1"><div class="dkr1h"><span><em>${i + 1}</em>${esc(x.l)}</span><b>${fmt(x.v)}</b></div>
      <div class="dkt"><i style="width:${Math.max(x.v ? 2 : 0, Math.abs(x.v) / mx * 100)}%;background:${x.c || opc.c || 'var(--c)'}"></i></div>${x.s ? `<small>${x.s}</small>` : ''}</div>`).join('') : '<div class="dkno">Sin datos en este período.</div>'; };
  const grafico = serie => { const n = serie.length, W = 640, H = 150, mx = Math.max(1, ...serie.map(s => s[1])), bw = W / n, conVenta = serie.filter(s => s[1] > 0), prom = conVenta.length ? conVenta.reduce((a, s) => a + s[1], 0) / conVenta.length : 0;
    const mj = serie.reduce((a, s) => s[1] > a[1] ? s : a, serie[0]), yp = H - prom / mx * H;
    return `<svg viewBox="0 0 ${W} ${H + 20}" class="dksvg" role="img" aria-label="Ventas por día">${serie.map((s, i) => { const h = Math.max(s[1] > 0 ? 2 : 0, s[1] / mx * H);
      return `<rect x="${(i * bw + bw * 0.12).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${h.toFixed(1)}" rx="${bw > 6 ? 2 : 0}" class="${s === mj && s[1] > 0 ? 'best' : ''}"><title>${fechaLarga(s[0])}: ${clp(s[1])}</title></rect>`; }).join('')}
      <line x1="0" x2="${W}" y1="${yp.toFixed(1)}" y2="${yp.toFixed(1)}" class="avg"/><text x="${W}" y="${Math.max(11, yp - 4).toFixed(1)}" text-anchor="end" class="dkx">promedio de los días con venta: ${clp(prom)}</text>
      <text x="0" y="${H + 15}" class="dkx">${fcorta(serie[0][0])}</text><text x="${W}" y="${H + 15}" class="dkx" text-anchor="end">${fcorta(serie[n - 1][0])}</text></svg>`; };
  const FCOL = { EFECTIVO: ['Efectivo', '#16A34A'], TRANSFERENCIA: ['Transferencia', '#2563EB'], CHEQUE: ['Cheque', '#0891B2'], CREDITO: ['Crédito (se cobra después)', '#F97316'] };
  const AGING = ['#16A34A', '#84CC16', '#F59E0B', '#F97316', '#DC2626'];

  const html = d => {
    const v = d.ventas, c = d.credito, cb = d.cobranza, k = d.kilos, me = d.mermas, co = d.control;
    // ---- semáforos
    const eV = v.delta == null ? 'na' : v.delta >= 0 ? 'ok' : v.delta > -10 ? 'warn' : 'bad';
    const eC = c.deuda <= 0 ? 'ok' : c.vencidaPct < 15 ? 'ok' : c.vencidaPct < 30 ? 'warn' : 'bad';
    const fPct = v.total > 0 ? k.faltante / v.total * 100 : 0, eK = mejor(fPct >= 2 ? 'bad' : fPct >= 0.5 ? 'warn' : 'ok', me.pctVenta >= 4 ? 'bad' : me.pctVenta >= 2 ? 'warn' : 'ok');
    const problemas = (co.nDiasSinCerrar > 0 ? 1 : 0) + (co.sinDetallar.n > 0 ? 1 : 0) + (co.efectivo.falta > 0 ? 1 : 0), eO = problemas === 0 ? 'ok' : problemas <= 1 ? 'warn' : 'bad';
    const mj = v.serie.reduce((a, s) => s[1] > a[1] ? s : a, v.serie[0]);
    const pagoMalo = c.topAtrasados.slice(0, 3);
    const fila = (t, x) => `<div><span>${t}</span><b>${x}</b></div>`;
    const resumen = [
      ['ventas', 'VENTAS', clp(v.total), [fila('Documentos', v.docs.toLocaleString('es-CL')), fila('Ticket promedio', clp(v.ticket)), fila('Variación vs. período anterior', v.delta == null ? '—' : (v.delta >= 0 ? '+' : '−') + pct(Math.abs(v.delta)))]],
      ['credito', 'CRÉDITO Y COBRANZA', clp(c.deuda), [fila('Deuda vencida', clp(c.vencida) + ' (' + pct(c.vencidaPct) + ')'), fila('Facturas pendientes', c.facturas), fila('Cobrado en el período', clp(cb.total))]],
      ['kilos', 'KILOS Y MERMAS', kg(k.total), [fila('Kilos faltantes', clp(k.faltante)), fila('Mermas y reprocesos', clp(me.monto)), fila('Mermas / venta', pct(me.pctVenta))]],
      ['control', 'ORDEN Y CONTROL', co.nDiasSinCerrar + ' ' + plural(co.nDiasSinCerrar, 'día abierto', 'días abiertos'), [fila('Folios sin detallar', co.sinDetallar.n + ' (' + clp(co.sinDetallar.monto) + ')'), fila('Efectivo faltante', clp(co.efectivo.falta)), fila('Descuentos aprobados', clp((co.descuentos.find(x => x.estado === 'APROBADO') || { monto: 0 }).monto))]]];

    // ---- 1. ventas
    const totPag = v.formas.filter(x => FCOL[x.forma]).reduce((a, x) => a + Math.max(0, x.monto), 0);
    const sVentas = `<section class="dksec" id="dk-ventas" style="--c:#2563EB;--cs:#EAF1FF"><header><i>1</i><div><h3>Ventas</h3><p>¿Cuánto se vendió y quién lo vendió?</p></div></header>
      <div class="dksimple"><b>En simple:</b> en estos ${d.dias} ${plural(d.dias, 'día', 'días')} vendiste <b>${clp(v.total)}</b> en ${v.docs.toLocaleString('es-CL')} documentos.${v.total > 0 ? ` El mejor día fue el ${fechaLarga(mj[0])}, con ${clp(mj[1])}.` : ''}
        De cada $100 vendidos, <b>$${Math.round(v.contadoPct)}</b> se cobraron al momento y <b>$${Math.round(100 - v.contadoPct)}</b> quedaron a crédito.</div>
      <div class="dkks">${kpi('Venta del período', clp(v.total), 'Todo lo facturado menos las notas de crédito.', delta(v.delta))}${kpi('Documentos', v.docs.toLocaleString('es-CL'), 'Facturas y boletas emitidas.')}
        ${kpi('Ticket promedio', clp(v.ticket), 'Lo que vale, en promedio, cada documento.')}${kpi('Venta por día', clp(v.promedioDia), 'Total dividido en los días del período.')}${kpi('Cobrado al momento', pct(v.contadoPct), 'Parte de la venta que no quedó a crédito.')}</div>
      <div class="dkcard"><b>Venta día por día</b><small>Cada barra es un día. La barra más oscura es el mejor día; la línea punteada es el promedio.</small><div class="dkchart">${grafico(v.serie)}</div></div>
      <div class="dkg"><div class="dkcard"><b>¿Cómo te pagaron?</b><small>Reparto de lo vendido según la forma de pago.</small>
          <div class="dkstack">${v.formas.filter(x => FCOL[x.forma] && x.monto > 0).map(x => `<i style="width:${x.monto / Math.max(1, totPag) * 100}%;background:${FCOL[x.forma][1]}" title="${FCOL[x.forma][0]}"></i>`).join('')}</div>
          <div class="dkleg">${v.formas.filter(x => FCOL[x.forma]).map(x => `<div><i style="background:${FCOL[x.forma][1]}"></i><span>${FCOL[x.forma][0]}</span><b>${clp(x.monto)}</b><em>${pct(totPag ? x.monto / totPag * 100 : 0)}</em></div>`).join('')}</div></div>
        <div class="dkcard"><b>Ranking de vendedores</b><small>Quién vendió más. Abajo de cada barra: documentos, ticket promedio y qué parte quedó a crédito.</small>
          ${ranking(v.porVendedor.map(x => ({ l: x.nombre, v: x.venta, s: `${x.docs} docs · ticket ${clp(x.ticket)} · ${pct(x.creditoPct)} a crédito` })), clp)}</div></div>
      ${haz([v.delta != null && v.delta <= -10 ? `Las ventas bajaron ${pct(Math.abs(v.delta))}. Mira el ranking: ¿cayó un vendedor en particular o cayó todo el equipo?` : '', v.contadoPct < 60 && v.total > 0 ? `Solo ${pct(v.contadoPct)} se cobra al momento. Revisa si conviene pedir más pago contado o recortar plazos.` : ''].filter(Boolean))}
      ${aprende('¿Cómo leer esta sección?', ['<b>Ticket promedio</b>: si baja, se está vendiendo en montos más chicos; si sube, vendes más por cliente.', '<b>Crédito</b>: lo que se vende hoy y se cobra después. Más crédito = más plata en la calle y más riesgo.', 'Las <b>notas de crédito</b> (devoluciones o correcciones) se restan de la venta.'])}</section>`;

    // ---- 2. crédito y cobranza
    const credMas = cb.creditoOtorgado > cb.total && cb.creditoOtorgado > 0;
    const peorV = c.porVendedor.slice().sort((a, b) => b.vencida - a.vencida)[0];
    const sCred = `<section class="dksec" id="dk-credito" style="--c:#7C3AED;--cs:#F1EAFE"><header><i>2</i><div><h3>Crédito y cobranza</h3><p>¿Cuánto te deben, desde cuándo y quién debe?</p></div></header>
      <div class="dksimple"><b>En simple:</b> hoy los clientes te deben <b>${clp(c.deuda)}</b> en ${c.facturas} ${plural(c.facturas, 'factura', 'facturas')}. De eso, <b>${clp(c.vencida)}</b> (${pct(c.vencidaPct)}) <u>ya pasó su plazo de pago</u>.
        Una factura impaga tiene en promedio ${c.diasPromedioDeuda} días.${c.diasCobro != null ? ` Cuando te pagan, tardan ${c.diasCobro} ${plural(c.diasCobro, 'día', 'días')} desde que se emitió la factura.` : ''}
        En el período vendiste a crédito <b>${clp(cb.creditoOtorgado)}</b> y cobraste <b>${clp(cb.total)}</b>${credMas ? ': <u>le estás prestando más de lo que recuperas</u>' : ': recuperas más de lo que prestas, la deuda baja'}.</div>
      <div class="dkks">${kpi('Deuda total', clp(c.deuda), `${c.clientes} ${plural(c.clientes, 'cliente', 'clientes')} con facturas pendientes.`)}
        ${kpi('Deuda vencida', clp(c.vencida), 'Facturas que ya pasaron el plazo acordado.', pill(eC, pct(c.vencidaPct) + ' de la deuda'))}
        ${kpi('Días reales de cobro', c.diasCobro == null ? '—' : c.diasCobro + ' días', 'Entre la factura y el pago, en lo cobrado del período.')}
        ${kpi('Cobrado en el período', clp(cb.total), 'Pagos de clientes anotados en Cobranza.', delta(cb.delta))}
        ${kpi('Cheques en cartera', clp(c.cheques.cartera), `${c.cheques.n} ${plural(c.cheques.n, 'cheque', 'cheques')} por cobrar${c.cheques.proximos7 ? ` · ${clp(c.cheques.proximos7)} cobrables esta semana` : ''}.`)}</div>
      <div class="dkcard"><b>¿Cuánto tiempo llevan las facturas sin pagarse?</b><small>Mientras más a la derecha, más difícil es recuperar la plata.</small>
        <div class="dkvenc"><div><span style="width:${100 - c.vencidaPct}%" class="ok"></span><span style="width:${c.vencidaPct}%" class="bad"></span></div><em>${pct(100 - c.vencidaPct)} dentro del plazo · ${pct(c.vencidaPct)} vencido</em></div>
        ${ranking(c.aging.map((a, i) => ({ l: a.tramo, v: a.monto, c: AGING[i], s: `${a.facturas} ${plural(a.facturas, 'factura', 'facturas')}` })), clp)}</div>
      <div class="dkg"><div class="dkcard"><b>A quién cobrar primero</b><small>Los clientes con más días de atraso (desde que pasó su plazo).</small>
          ${ranking(c.topAtrasados.map(x => ({ l: x.cliente, v: x.vencida, c: '#DC2626', s: `${x.atraso} días de atraso · ${x.ultimoPago ? 'último pago el ' + fcorta(x.ultimoPago) : 'sin pagos registrados'}` })), clp)}</div>
        <div class="dkcard"><b>Los que más te deben</b><small>Ordenados por monto adeudado. Lo rojo es la parte vencida.</small>
          ${ranking(c.topDeudores.map(x => ({ l: x.cliente, v: x.deuda, s: x.vencida ? `${clp(x.vencida)} vencidos` : 'al día' })), clp)}</div></div>
      <div class="dkcard"><b>Deuda por vendedor</b><small>Lo que cada vendedor tiene por cobrar. Rojo = vencido; verde = aún dentro del plazo.</small>
        ${c.porVendedor.length ? c.porVendedor.map(x => { const mx = Math.max(1, ...c.porVendedor.map(y => y.deuda)); return `<div class="dkr1"><div class="dkr1h"><span>${esc(x.vendedor)}</span><b>${clp(x.deuda)}</b></div><div class="dkt dkt2"><i style="width:${x.vencida / mx * 100}%;background:#DC2626"></i><i style="width:${(x.deuda - x.vencida) / mx * 100}%;background:#16A34A"></i></div><small>${clp(x.vencida)} vencidos</small></div>`; }).join('') : '<div class="dkno">Sin deuda.</div>'}</div>
      ${haz([pagoMalo.length ? `Empieza por llamar a <b>${pagoMalo.map(x => esc(x.cliente)).join(', ')}</b>: suman ${clp(pagoMalo.reduce((a, x) => a + x.vencida, 0))} vencidos.` : '', credMas ? 'Estás vendiendo a crédito más rápido de lo que cobras. Considera no dar nuevo crédito a clientes con facturas vencidas.' : '',
        peorV && peorV.vencida > 0 ? `<b>${esc(peorV.vendedor)}</b> concentra la mayor deuda vencida (${clp(peorV.vencida)}). Conviene sentarse a revisar su cartera.` : '', c.cheques.proximos7 > 0 ? `Programa el cobro de ${clp(c.cheques.proximos7)} en cheques a fecha que vencen esta semana.` : ''].filter(Boolean))}
      ${aprende('¿Cómo leer esta sección?', ['<b>Deuda vencida</b>: una factura se considera vencida cuando pasaron más días que el plazo del cliente (o, si no tiene, el de tu política: 7, 14, 21 o 28 días según el monto).', '<b>Días reales de cobro</b>: cuánto demoran en pagar de verdad. Compáralo con el plazo que les das.', '<b>Cheque en cartera</b>: sigue siendo deuda hasta que se cobra en el banco.', 'La deuda y su antigüedad son <b>al día de hoy</b>, no cambian con el período elegido.'])}</section>`;

    // ---- 3. kilos y mermas
    const peorK = k.porVendedor.filter(x => x.pesos > 0)[0];
    const sKilos = `<section class="dksec" id="dk-kilos" style="--c:#0F766E;--cs:#E3F6F3"><header><i>3</i><div><h3>Kilos y mermas</h3><p>¿Se está perdiendo producto?</p></div></header>
      <div class="dksimple"><b>En simple:</b> se facturaron <b>${kg(k.total)}</b>. ${k.faltante > 0 ? `Comparando lo que salió de bodega con lo que volvió y lo que se facturó, <b>faltan kilos por ${clp(k.faltante)}</b>: es producto que salió y no aparece vendido ni devuelto.` : 'No hay kilos faltantes en este período.'}
        Las mermas y reprocesos suman <b>${clp(me.monto)}</b> (${pct(me.pctVenta)} de la venta).</div>
      <div class="dkks">${kpi('Kilos facturados', kg(k.total), 'Solo productos que se venden por kilo.')}${kpi('Precio promedio por kilo', clp(k.precioPromedio), 'Venta de esos productos dividida en los kilos.')}
        ${kpi('Kilos faltantes en plata', clp(k.faltante), 'Salió, no volvió y no se facturó.', pill(fPct >= 2 ? 'bad' : fPct >= 0.5 ? 'warn' : 'ok', pct(fPct) + ' de la venta'))}
        ${kpi('Mermas y reprocesos', clp(me.monto), 'Producto que volvió y no se pudo vender (monto de las notas de crédito).', pill(me.pctVenta >= 4 ? 'bad' : me.pctVenta >= 2 ? 'warn' : 'ok', pct(me.pctVenta) + ' de la venta'))}</div>
      <div class="dkg"><div class="dkcard"><b>Productos que más se venden</b><small>En kilos, durante el período.</small>${ranking(k.productos.map(x => ({ l: x.producto, v: x.kilos, s: clp(x.monto) + ' vendidos' })), kg)}</div>
        <div class="dkcard"><b>Diferencia de kilos por vendedor</b><small>Rojo = faltan kilos (se descuenta). Verde = sobran a favor del vendedor.</small>
          ${ranking(k.porVendedor.map(x => ({ l: x.vendedor, v: x.pesos, c: x.pesos > 0 ? '#DC2626' : '#16A34A', s: `${kg(Math.abs(x.kilos))} ${x.kilos > 0 ? 'faltan' : 'sobran'}` })), x => clp(Math.abs(x)))}</div></div>
      <div class="dkcard"><b>Devoluciones</b><small>Producto que volvió a la bodega con nota de crédito.</small>
        <div class="dkleg">${me.porTipo.map(x => `<div><i style="background:${x.tipo === 'MERMA' ? '#DC2626' : '#F59E0B'}"></i><span>${x.tipo === 'MERMA' ? 'Merma (se descarta)' : x.tipo === 'REPROCESO' ? 'Reproceso (vuelve a producción)' : esc(x.tipo)}</span><b>${clp(x.monto)}</b><em>${x.n} ${plural(x.n, 'caso', 'casos')}</em></div>`).join('')}</div>
        ${me.productos.length ? `<small style="margin-top:8px">Productos que más vuelven: ${me.productos.map(x => `${esc(x.producto)} (${n1(x.cantidad)})`).join(', ')}</small>` : ''}</div>
      ${haz([peorK ? `Revisa con <b>${esc(peorK.vendedor)}</b> las diferencias de kilos (${clp(peorK.pesos)}): ¿falta registrar retornos o hay producto sin facturar?` : '', me.pctVenta >= 2 ? `Las mermas son ${pct(me.pctVenta)} de la venta. Mira qué productos vuelven más y por qué (motivo en Devoluciones).` : ''].filter(Boolean))}
      ${aprende('¿Cómo leer esta sección?', ['<b>Kilos faltantes</b> = kilos que salieron de bodega − kilos que volvieron − kilos facturados. Solo cuenta días donde ya se registró todo el retorno.', '<b>Merma</b> se descarta; <b>reproceso</b> vuelve a producción. Ambas se respaldan con nota de crédito.'])}</section>`;

    // ---- 4. control
    const desc = Object.fromEntries(co.descuentos.map(x => [x.estado, x]));
    const eD = co.descuentoPct >= 5 ? 'bad' : co.descuentoPct >= 2 ? 'warn' : 'ok';
    const efMalos = co.efectivo.contados - co.efectivo.cuadran;
    const sControl = `<section class="dksec" id="dk-control" style="--c:#B45309;--cs:#FDF1DD"><header><i>4</i><div><h3>Orden y control</h3><p>¿Está todo cerrado, detallado y cuadrado?</p></div></header>
      <div class="dksimple"><b>En simple:</b> ${problemas === 0 ? 'todo está en orden: no hay días sin cerrar, folios sin detallar ni efectivo faltante.' : `hay ${problemas} ${plural(problemas, 'tema pendiente', 'temas pendientes')}: ${[co.nDiasSinCerrar ? `<b>${co.nDiasSinCerrar}</b> ${plural(co.nDiasSinCerrar, 'día', 'días')} con ventas sin cerrar la rendición` : '', co.sinDetallar.n ? `<b>${co.sinDetallar.n}</b> ${plural(co.sinDetallar.n, 'folio', 'folios')} de días anteriores sin detallar (${clp(co.sinDetallar.monto)})` : '', co.efectivo.falta ? `el efectivo contado quedó <b>${clp(co.efectivo.falta)}</b> bajo lo esperado` : ''].filter(Boolean).join('; ')}.`}</div>
      <div class="dkks">${kpi('Días sin cerrar', co.nDiasSinCerrar, 'Días con ventas cuya rendición sigue abierta.', pill(co.nDiasSinCerrar === 0 ? 'ok' : co.nDiasSinCerrar > 3 ? 'bad' : 'warn'))}
        ${kpi('Folios sin detallar', co.sinDetallar.n, `${clp(co.sinDetallar.monto)} de días anteriores sin saber cómo se pagaron.`, pill(co.sinDetallar.n === 0 ? 'ok' : 'warn'))}
        ${kpi('Efectivo que no cuadró', clp(co.efectivo.falta), `${co.efectivo.cuadran} de ${co.efectivo.contados} ${plural(co.efectivo.contados, 'conteo cuadró', 'conteos cuadraron')}${co.efectivo.sobra ? ` · sobraron ${clp(co.efectivo.sobra)}` : ''}.`, pill(co.efectivo.falta === 0 ? 'ok' : 'bad'))}
        ${kpi('Descuentos aprobados', clp((desc.APROBADO || { monto: 0 }).monto), 'Rebajas autorizadas sobre el precio.', pill(eD, pct(co.descuentoPct) + ' de la venta'))}${kpi('Gastos', clp(co.gastos.total), 'Gastos anotados por los responsables.')}</div>
      <div class="dkg"><div class="dkcard"><b>Efectivo faltante por vendedor</b><small>Contado en caja frente a lo que debía entregar.</small>
          ${ranking(co.efectivo.porVendedor.map(x => ({ l: x.vendedor, v: x.falta, c: '#DC2626', s: `${x.dias} ${plural(x.dias, 'día', 'días')} sin cuadrar${x.sobra ? ' · sobró ' + clp(x.sobra) : ''}` })), clp)}</div>
        <div class="dkcard"><b>Folios sin detallar por vendedor</b><small>Documentos de días anteriores que aún no tienen forma de pago.</small>
          ${ranking(co.sinDetallar.porVendedor.map(x => ({ l: x.vendedor, v: x.n, s: clp(x.monto) })), x => x + ' folios')}</div></div>
      <div class="dkg"><div class="dkcard"><b>Descuentos</b><small>Según su estado.</small><div class="dkleg">${co.descuentos.length ? co.descuentos.map(x => `<div><i style="background:${x.estado === 'APROBADO' ? '#16A34A' : x.estado === 'RECHAZADO' ? '#DC2626' : '#F59E0B'}"></i><span>${({ APROBADO: 'Aprobados', PENDIENTE: 'Pendientes de aprobar', RECHAZADO: 'Rechazados' })[x.estado] || esc(x.estado)}</span><b>${clp(x.monto)}</b><em>${x.n} ${plural(x.n, 'caso', 'casos')}</em></div>`).join('') : '<div class="dkno">Sin descuentos en este período.</div>'}</div></div>
        <div class="dkcard"><b>Gastos por concepto</b><small>En qué se gastó.</small>${ranking(co.gastos.porConcepto.map(x => ({ l: x.concepto, v: x.monto })), clp)}</div></div>
      ${co.diasSinCerrar.length ? `<div class="dkcard"><b>Días con la rendición abierta</b><small>Cierra estos días para que nadie pueda cambiar sus cifras.</small><div class="dkchips">${co.diasSinCerrar.map(f => `<span>${fcorta(f)}</span>`).join('')}${co.nDiasSinCerrar > co.diasSinCerrar.length ? `<em>y ${co.nDiasSinCerrar - co.diasSinCerrar.length} más</em>` : ''}</div></div>` : ''}
      ${haz([co.nDiasSinCerrar ? `Cierra las ${co.nDiasSinCerrar} rendiciones pendientes: mientras más días abiertos, más difícil cuadrar.` : '', co.sinDetallar.n ? 'Pide a los vendedores con folios sin detallar que los completen; sin eso no se sabe cuánto es crédito.' : '', co.efectivo.falta ? `Hubo ${efMalos} ${plural(efMalos, 'conteo', 'conteos')} con diferencia. Revisa con los vendedores de la lista antes de que pase más tiempo.` : '', eD !== 'ok' ? `Los descuentos son ${pct(co.descuentoPct)} de la venta. Revisa quién los pide y por qué.` : ''].filter(Boolean))}
      ${aprende('¿Cómo leer esta sección?', ['<b>Rendición abierta</b>: el día no se ha cerrado, así que sus cifras todavía se pueden cambiar.', '<b>Folio sin detallar</b>: se emitió pero nadie ha dicho si fue efectivo, transferencia, cheque o crédito.', '<b>Efectivo que no cuadró</b>: lo contado (billetes y monedas) frente a lo que el vendedor debía entregar.'])}</section>`;

    return `<div class="dk"><div class="dkhead"><div><h2>Indicadores de gestión</h2>
        <p>Período del <b>${fechaLarga(d.desde)}</b> al <b>${fechaLarga(d.hasta)}</b> (${d.dias} ${plural(d.dias, 'día', 'días')})</p></div></div>
      <div class="dkbar"><div class="dkseg" id="dkp">${Object.keys(PER).map(x => `<button type="button" data-p="${x}" class="${S.datos.p === x ? 'on' : ''}">${PER[x][0]}</button>`).join('')}</div>
        <label class="dkd">Desde <input type="date" class="in" id="dkd1" value="${d.desde}" max="${hoy}"></label><label class="dkd">Hasta <input type="date" class="in" id="dkd2" value="${d.hasta}" max="${hoy}"></label></div>
      <h4 class="dkh4">Resumen del período</h4>
      <div class="dksem">${resumen.map(r => `<button type="button" class="dks" data-ir="dk-${r[0]}"><small>${r[1]}</small><b>${r[2]}</b>${r[3].join('')}<em>Ver detalle ↓</em></button>`).join('')}</div>
      ${sVentas}${sCred}${sKilos}${sControl}
      <p class="dkfoot">Calculado el ${esc(String(d.generado).slice(0, 16))}. Las notas de crédito se restan de la venta. Los porcentajes en verde, amarillo y rojo son referencias generales; ajústalas a lo que sea normal para tu empresa.</p></div>`;
  };
  const cargar = async recarga => {
    const [desde, hasta] = rango();
    const d = await api('getKpis', S.sess.token, desde, hasta);
    if (recarga) S.silencio = true;
    try { render(m, html(d)); } finally { S.silencio = false; }
    m.querySelectorAll('#dkp button').forEach(b => b.onclick = () => { S.datos.p = b.dataset.p; cargar(true).catch(() => {}); });
    m.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { const t = $('#' + b.dataset.ir, m); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    const cambio = () => { const a = $('#dkd1', m).value, z = $('#dkd2', m).value; if (a && z) { S.datos = { p: 'x', desde: a, hasta: z }; cargar(true).catch(() => {}); } };
    $('#dkd1', m).onchange = cambio; $('#dkd2', m).onchange = cambio;
  };
  await cargar(false);
}

/* ---- v82: toques repetidos ---- un botón que se aprieta muchas veces seguidas solo cuenta una vez (menos los de + / − y los marcados data-rep) */
(function () {
  const ult = new WeakMap();
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button, .btn, [role=button]');
    if (!b || b.hasAttribute('data-rep') || b.closest('[data-rep]')) return;
    const tx = (b.textContent || '').trim(); if (tx === '+' || tx === '−' || tx === '-' || b.closest('.pr .nin, .nin, .stp, .pad')) return;
    const t = Date.now(), a = ult.get(b);
    if (a && t - a < 900) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    ult.set(b, t);
  }, true);
})();


/* ============ NOTAS DE CRÉDITO POR EMITIR (v127) ============ */
async function vNotasCredito(m) {
  const hoy = hoyCL(), mes0 = hoy.slice(0, 7);
  let mes = S.ncMes || mes0, fil = S.ncFil || 'pend', q = '';
  const rango = ym => { const [y, mm] = ym.split('-').map(Number), ult = new Date(y, mm, 0).getDate(); return [ym + '-01', ym + '-' + String(ult).padStart(2, '0')]; };
  const [d0, d1] = rango(mes);
  const r = await api('listarNotasCredito', S.sess.token, d0, d1);
  const todos = r.filas, pend = todos.filter(x => x.estado === 'POR_EMITIR'), emi = todos.filter(x => x.estado === 'EMITIDA');
  const suma = xs => xs.reduce((a, x) => a + x.monto, 0), norm = t => normBus(t || '');
  const nombreMes = new Date(+mes.slice(0, 4), +mes.slice(5) - 1, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
  const FIL = { pend: ['Por emitir', x => x.estado === 'POR_EMITIR'], emi: ['Ya emitidas', x => x.estado === 'EMITIDA'], todas: ['Todas', () => true] };
  render(m, `<h2>Notas de crédito</h2><p class="lead" style="margin:0 0 12px">Se juntan por cliente para emitirlas en Mi DTE a fin de mes.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px"><label class="muted" style="display:flex;gap:6px;align-items:center">Mes <input type="month" class="in" id="ncm" value="${mes}" max="${mes0}" style="width:auto"></label>
      <button class="btn ghost" id="ncx">Descargar Excel</button>
      ${S.sess.rol === 'GERENCIA' ? '' : '<button class="btn cu" id="ncs">Subir las NC emitidas en Mi DTE</button><input type="file" id="ncfi" accept=".xlsx,.xls,.csv" class="sr">'}</div>
    ${(r.sinAnotar || []).length ? `<details class="mas" style="margin:0 0 12px"><summary>${r.sinAnotar.length} NC emitida${r.sinAnotar.length === 1 ? '' : 's'} en Mi DTE que ningún vendedor anotó · ${clp(r.sinAnotar.reduce((a, x) => a + x.total, 0))}</summary>
      <div class="muted" style="margin:6px 0">Se subieron de Mi DTE pero no calzan con ninguna nota anotada en un folio. Quedan guardadas aquí; no cambian ninguna venta.</div>
      ${r.sinAnotar.map(x => `<div class="row" style="gap:10px;padding:5px 0;border-top:1px solid var(--line,#e5e2de)"><span class="grow">NC ${esc(x.folio)} <span class="muted">· ${fcorta(x.fecha)} · ${esc(x.cliente)} ${esc(x.rut)}</span></span><b>${clp(x.total)}</b></div>`).join('')}</details>` : ''}
    <div class="kpis"><div><span>Por emitir</span><b>${clp(suma(pend))}</b><small>${pend.length} nota${pend.length === 1 ? '' : 's'} · ${new Set(pend.map(x => x.rut || x.cliente)).size} cliente(s)</small></div>
      <div><span>Ya emitidas</span><b>${clp(suma(emi))}</b><small>${emi.length} nota${emi.length === 1 ? '' : 's'}</small></div></div>
    <div class="row" style="margin:14px 0 8px;flex-wrap:wrap"><div class="seg" id="ncf">${Object.keys(FIL).map(k => `<button type="button" data-f="${k}" class="${k === fil ? 'on' : ''}">${FIL[k][0]} <small>${todos.filter(FIL[k][1]).length}</small></button>`).join('')}</div>
      <input class="in grow" id="ncq" placeholder="Buscar cliente, RUT, folio o vendedor" style="min-width:200px"></div>
    <div id="ncl"></div>
    <div class="sticky-foot" id="ncb" hidden><div class="card"><div><div class="muted"><span id="ncn">0</span> seleccionadas</div><b id="nct" style="font-size:20px"></b></div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><input class="in" id="ncf2" inputmode="numeric" placeholder="N° de la nota en Mi DTE" style="width:190px">
      <button class="btn cu" id="nce">Marcar emitida</button><button class="btn ghost" id="ncv" hidden>Devolver a «por emitir»</button></div></div></div>`);
  const sel = new Set();
  const lista = () => {
    const xs = todos.filter(FIL[fil][1]).filter(x => !q || [x.cliente, x.rut, x.folio, x.vendedor].some(t => norm(t).indexOf(norm(q)) >= 0));
    const por = new Map(); xs.forEach(x => { const k = x.rut || x.cliente; if (!por.has(k)) por.set(k, []); por.get(k).push(x); });
    $('#ncl').innerHTML = xs.length ? [...por.values()].map(g => `<div class="cfac" style="display:block;margin-bottom:10px">
      <div class="row" style="gap:10px"><span class="grow"><b>${esc(g[0].cliente)}</b> <span class="muted">${esc(g[0].rut)}</span></span><b>${clp(suma(g))}</b></div>
      ${g.map(x => `<label class="row" style="gap:10px;padding:6px 0;border-top:1px solid var(--line,#e5e2de)"><input type="checkbox" data-k="${esc(x.clave)}" ${sel.has(x.clave) ? 'checked' : ''}>
        <span class="grow">${esc(x.documento)} ${esc(x.folio)} <span class="muted">· ${fcorta(x.fecha)} · ${esc(x.vendedor)}</span>${x.nota ? `<div class="muted">${esc(x.nota)}</div>` : ''}</span>
        ${x.estado === 'EMITIDA' ? `<span class="chip ok">NC ${esc(x.ncFolio)}</span>` : '<span class="chip warn">Por emitir</span>'}<b>${clp(x.monto)}</b></label>`).join('')}</div>`).join('')
      : `<div class="empty">${fil === 'pend' ? 'No hay notas de crédito por emitir en ' + esc(nombreMes) + '.' : 'Nada en esta lista.'}</div>`;
    barra();
  };
  const barra = () => { const xs = todos.filter(x => sel.has(x.clave)); $('#ncb').hidden = !xs.length; $('#ncn').textContent = xs.length; $('#nct').textContent = clp(suma(xs));
    const hay = xs.some(x => x.estado === 'EMITIDA'); $('#ncv').hidden = !hay; $('#nce').hidden = false; };
  $('#ncf').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; fil = S.ncFil = b.dataset.f; sel.clear(); $$('#ncf button').forEach(x => x.classList.toggle('on', x === b)); lista(); };
  $('#ncq').oninput = e => { q = e.target.value; lista(); };
  $('#ncl').onchange = e => { const k = e.target.dataset.k; if (k === undefined) return; e.target.checked ? sel.add(k) : sel.delete(k); barra(); };
  $('#ncm').onchange = e => { if (!e.target.value) return; S.ncMes = e.target.value; ir('notascred', true); };
  const marcar = async folio => {
    const xs = [...sel]; if (!xs.length) return;
    if (folio !== '' && !/^\d+$/.test(folio)) return toast('Escribe el N° de la nota de crédito (solo números).', true);
    const bs = [$('#nce'), $('#ncv')]; bs.forEach(b => b.disabled = true);
    try { await api('marcarNotaEmitida', S.sess.token, xs, folio, hoy);
      toast(folio ? 'Marcadas como emitidas' : 'Devueltas a «por emitir»'); olvidarCache(true); ir('notascred', true); } finally { bs.forEach(b => b.disabled = false); }
  };
  $('#nce').onclick = () => marcar($('#ncf2').value.trim());
  $('#ncv').onclick = () => marcar('');
  /** v477: sube Ventas Diarias de Mi DTE con las NC emitidas a fin de mes; la app las guarda y las une con las anotadas (por RUT y monto). */
  if ($('#ncs')) {
    $('#ncs').onclick = () => $('#ncfi').click();
    $('#ncfi').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const b = $('#ncs'), fin = botonOcupado(b, 'Leyendo…');
      try {
        await cargarXLSX(); const lib = leerLibro(await f.arrayBuffer());
        if (lib.tipo !== 'dte') throw new Error('Sube el informe «Ventas Diarias» de Mi DTE (el que trae las notas de crédito con su folio y total).');
        const filas = lib.filas.filter(x => /nota de cr/i.test(String(x.Documento || ''))).map(x => ({ folio: x.Folio, fecha: isoFecha(x.Fecha), total: Math.abs(Number(x.Total) || 0), rut: x.RUT, cliente: x['Nombre Cliente'] }));
        if (!filas.length) throw new Error('Ese archivo no trae notas de crédito.');
        const vp = await api('cargarNCEmitidas', S.sess.token, filas, false);
        const li = (xs, vacio) => xs.length ? xs.slice(0, 12).map(x => `<div style="padding:3px 0">NC ${esc(x.folio)} · ${esc(x.cliente)} · <b>${clp(x.total)}</b>${x.lineas > 1 ? ` <span class="muted">(${x.lineas} folios)</span>` : ''}${x.ambigua ? ' <span class="muted">(hay varias combinaciones posibles)</span>' : ''}</div>`).join('') + (xs.length > 12 ? `<div class="muted">y ${xs.length - 12} más…</div>` : '') : `<div class="muted">${vacio}</div>`;
        const ok = await confirmarHoja('Notas de crédito emitidas', `<div><b>${vp.total}</b> nota${vp.total === 1 ? '' : 's'} de crédito en el archivo${vp.yaEstaban ? ` (${vp.yaEstaban} ya estaban cargadas)` : ''}.</div>
          <div style="margin-top:10px"><b>Calzan con lo anotado por los vendedores (${vp.calzan.length}):</b>${li(vp.calzan, 'Ninguna.')}</div>
          <div style="margin-top:10px"><b>Nadie las anotó (${vp.sinAnotar.length}):</b>${li(vp.sinAnotar, 'Ninguna.')}<div class="muted" style="margin-top:4px">Quedan guardadas; no cambian ninguna venta.</div></div>`, 'Guardar');
        if (!ok) return;
        const r2 = await api('cargarNCEmitidas', S.sess.token, filas, true);
        toast(`Guardadas ${r2.total - r2.yaEstaban} nota(s). ${r2.lineasMarcadas} anotada(s) marcadas como emitidas.`); olvidarCache(true); ir('notascred', true);
      } catch (x) { toast(x.message || String(x), true); } finally { fin(); }
    };
  }
  $('#ncx').onclick = async () => {
    if (!todos.length) return toast('No hay notas de crédito en este mes.', true);
    await cargarXLSX(); const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([['Razón social', 'RUT', 'Documento', 'Folio', 'Fecha', 'Vendedor', 'Monto NC', 'Motivo', 'Estado', 'N° NC emitida']]
      .concat(todos.map(x => [x.cliente, x.rut, x.documento, x.folio, x.fecha, x.vendedor, x.monto, x.nota, x.estado === 'EMITIDA' ? 'Emitida' : 'Por emitir', x.ncFolio])));
    ws['!cols'] = [{ wch: 40 }, { wch: 13 }, { wch: 20 }, { wch: 9 }, { wch: 11 }, { wch: 18 }, { wch: 11 }, { wch: 30 }, { wch: 11 }, { wch: 13 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Notas de crédito'); XLSX.writeFile(wb, 'Notas de credito ' + mes + '.xlsx');
  };
  lista();
}

/* ===== CAJA CHICA (v148): saldo, gastos por reponer y movimientos ===== */
function pedirMonto(titulo, detalle, monto, conNota, alOk) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">${esc(titulo)}</div><div class="muted" style="margin-bottom:10px">${esc(detalle)}</div>
    <label class="f" for="pmM">Monto</label><input class="in n gmon" id="pmM" inputmode="numeric" autocomplete="off" value="${monto || ''}" placeholder="$ 0">
    ${conNota ? '<label class="f" for="pmN" style="margin-top:10px">Nota <span class="muted">(opcional)</span></label><input class="in" id="pmN" autocomplete="off" placeholder="Ej.: retiro del banco">' : ''}
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="pmX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="pmOk" type="button">Guardar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov);
  $('#pmX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  setTimeout(() => $('#pmM', ov).focus(), 60);
  $('#pmOk', ov).onclick = async () => {
    const m = Number(soloDigitos($('#pmM', ov).value)); if (!(m > 0)) return toast('Escribe un monto.', true);
    const b = $('#pmOk', ov), fin = botonOcupado(b, 'Guardando…');
    try { await alOk(m, conNota ? $('#pmN', ov).value : ''); cerrar(); } catch (e) { fin(); throw e; }
  };
}
/** v150: elegir un día, ver cuánto efectivo se recaudó y sacar un monto para la caja chica. */
/** v430: cajas chicas separadas (Bodega / Fábrica). Select con la caja; `pre` va primero si ya se sabe. */
const CAJAS_CC = [['BODEGA', 'Bodega'], ['FABRICA', 'Fábrica']];
const cajaNom = k => (CAJAS_CC.find(c => c[0] === k) || [0, 'Bodega'])[1];
const opcCaja = pre => pre && CAJAS_CC.some(c => c[0] === pre) ? CAJAS_CC.filter(c => c[0] === pre).concat(CAJAS_CC.filter(c => c[0] !== pre)) : [['', 'Elige la caja…']].concat(CAJAS_CC);
function sacarCajaChica(fecha0, alOk, caja0) {
  const ov = document.createElement('div'); ov.className = 'ov'; const hoy = hoyCL(), BIL = [20000, 10000, 5000, 2000, 1000];
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Sacar caja chica"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Sacar caja chica del efectivo</div>
    <div class="muted" style="margin-bottom:10px">Elige el día y cuánto sacas de cada billete y de cada moneda contados. Los billetes se descuentan del efectivo a depositar de ese día; las monedas bajan del pozo de monedas.</div>
    <label class="f" for="scC">¿Para qué caja chica?</label><select class="in" id="scC">${opcCaja(caja0).map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>
    <label class="f" for="scD" style="margin-top:10px">Día</label><input class="in" type="date" id="scD" max="${hoy}" value="${fecha0 || hoy}">
    <div class="dbox" style="margin:10px 0"><span>Billetes y monedas disponibles ese día</span><b id="scE">…</b><small id="scS"></small></div>
    <div class="bill">${BIL.map(b => `<label><span>${clp(b)}</span><input class="in n" inputmode="numeric" data-sb="${b}" placeholder="0" aria-label="Total que se saca en billetes de ${clp(b)}"><em class="sub" data-sd="${b}"></em></label>`).join('')}</div>
    <div class="bill mons">${MONEDAS.map(b => `<label><span>Monedas de ${clp(b)}</span><input class="in n" inputmode="numeric" data-sm="${b}" placeholder="0" aria-label="Total que se saca en monedas de ${clp(b)}"><em class="sub" data-smd="${b}"></em></label>`).join('')}</div>
    <div class="dbox" style="margin:10px 0"><span>Total caja chica</span><b id="scT">$0</b></div>
    <label class="f" for="scN">Para qué <span class="muted">(opcional)</span></label><input class="in" id="scN" autocomplete="off" placeholder="Ej.: fondo para gastos">
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="scX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="scOk" type="button">Guardar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#scX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  let disp = {}, dispM = {};
  const montos = () => { const o = {}, om = {}; let t = 0; $$('[data-sb]', ov).forEach(i => { const m = soloDigitos(i.value), b = Number(i.dataset.sb); o[b] = m / b; t += m; });
    $$('[data-sm]', ov).forEach(i => { const m = soloDigitos(i.value), b = Number(i.dataset.sm); om[b] = m / b; t += m; }); return { cant: o, mon: om, total: t }; };
  const pintar = () => { let ok = true; $$('[data-sb]', ov).forEach(i => { const m = soloDigitos(i.value), b = Number(i.dataset.sb), c = m / b, hay = disp[b] || 0;
      const msg = m % b ? 'Debe ser múltiplo de ' + clp(b) : c > hay ? 'Solo hay ' + hay + ' billete(s)' : ''; if (msg) ok = false;
      $('[data-sd="' + b + '"]', ov).innerHTML = msg ? '<span style="color:var(--bad,#b3261e)">' + msg + '</span>' : (hay ? 'hay ' + hay : ''); });
    $$('[data-sm]', ov).forEach(i => { const m = soloDigitos(i.value), b = Number(i.dataset.sm), c = m / b, hay = dispM[b] || 0;
      const msg = m % b ? 'Debe ser múltiplo de ' + clp(b) : c > hay ? 'Solo hay ' + hay + ' moneda(s)' : ''; if (msg) ok = false;
      $('[data-smd="' + b + '"]', ov).innerHTML = msg ? '<span style="color:var(--bad,#b3261e)">' + msg + '</span>' : (hay ? 'hay ' + hay : ''); });
    $('#scT', ov).textContent = clp(montos().total); return ok; };
  ov.addEventListener('input', e => { if (e.target.matches('[data-sb],[data-sm]')) pintar(); });
  const cargar = async () => { $('#scE', ov).textContent = '…'; $('#scS', ov).textContent = '';
    try { const e = await api('efectivoCajaChica', S.sess.token, $('#scD', ov).value); disp = e.billetes || {}; dispM = e.monedas || {};
      $('#scE', ov).textContent = clp(e.disponible + (e.monedasDisponible || 0));
      $('#scS', ov).textContent = !e.contado ? 'Ese día aún no hay billetes ni monedas contados: cuéntalos y guarda el conteo en Efectivo del día.' : BIL.map(b => (disp[b] || 0) + ' × ' + clp(b)).join(' · ') + ' · monedas ' + MONEDAS.map(b => (dispM[b] || 0) + ' × ' + clp(b)).join(' · ') + (e.ya ? ' · ya sacado en billetes ' + clp(e.ya) : '') + (e.yaMonedas ? ' · ya sacado en monedas ' + clp(e.yaMonedas) : ''); pintar(); }
    catch (x) { disp = {}; dispM = {}; $('#scE', ov).textContent = '—'; $('#scS', ov).textContent = String(x.message || x); } };
  $('#scD', ov).onchange = cargar; cargar(); setTimeout(() => { const i = $('[data-sb]', ov); if (i) i.focus(); }, 60);
  $('#scOk', ov).onclick = async () => {
    if (!$('#scC', ov).value) return toast('Elige si es la caja chica de Bodega o de Fábrica.', true);
    const { cant, mon, total } = montos(); if (!(total > 0)) return toast('Escribe cuánto sacas de cada billete y de cada moneda.', true);
    if (!pintar()) return toast('Revisa los montos: cada uno debe ser múltiplo de su billete o moneda y no pasar lo disponible.', true);
    const b = $('#scOk', ov), fin = botonOcupado(b, 'Guardando…');
    try { const o = await api('guardarCajaChica', S.sess.token, 'INGRESO', { caja: $('#scC', ov).value, fecha: $('#scD', ov).value, billetes: cant, monedas: mon, obs: $('#scN', ov).value }); olvidarCache(true); purgarListas(); toast(o.aviso || 'Caja chica anotada', !!o.aviso); cerrar(); await alOk(); } catch (e) { fin(); throw e; }
  };
}
/** v403: reponer gastos con el detalle de billetes (lo que no es billete queda como monedas). */
function detBil(b, monto, mo) { const BIL = [20000, 10000, 5000, 2000, 1000], MON = [500, 100, 50, 10], t = BIL.reduce((a, d) => a + ((b && b[d]) || 0) * d, 0), tm = MON.reduce((a, d) => a + ((mo && mo[d]) || 0) * d, 0); if (!t && !tm) return '';
  const p = BIL.filter(d => b && b[d]).map(d => b[d] + ' × ' + clp(d)); MON.filter(d => mo && mo[d]).forEach(d => p.push(mo[d] + ' × ' + clp(d))); if (!tm && monto - t > 0) p.push('monedas ' + clp(monto - t)); return ' (' + p.join(' · ') + ')'; }
function reponerGastos(x, alOk) {
  const ov = document.createElement('div'); ov.className = 'ov'; const BIL = [20000, 10000, 5000, 2000, 1000];
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Reponer gastos"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Reponer gastos de ${esc(x.n)}</div>
    <div class="muted" style="margin-bottom:10px">Gastos del ${esc(fechaCortaTxt(x.f))}. Se suma a la rendición de ese día y baja el saldo de la caja chica. Anota cuánto entregas de cada billete y de cada moneda; deben sumar el monto. Las monedas no se depositan.</div>
    <label class="f" for="rpC">¿De qué caja chica sale?</label><select class="in" id="rpC">${opcCaja(x.c).map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>
    <label class="f" for="rpM" style="margin-top:10px">Monto a reponer</label><input class="in n" inputmode="numeric" id="rpM" value="${esc(String(x.m))}">
    <div class="bill" style="margin-top:10px">${BIL.map(b => `<label><span>${clp(b)}</span><input class="in n" inputmode="numeric" data-rb="${b}" placeholder="0" aria-label="Total en billetes de ${clp(b)}"><em class="sub" data-rd="${b}"></em></label>`).join('')}</div>
    <div class="bill" style="margin-top:10px">${MONEDAS.map(b => `<label><span>${clp(b)}</span><input class="in n" inputmode="numeric" data-rm="${b}" placeholder="0" aria-label="Total en monedas de ${clp(b)}"><em class="sub" data-rmd="${b}"></em></label>`).join('')}</div>
    <div class="dbox" style="margin:10px 0"><span>Falta por anotar</span><b id="rpMo">$0</b></div>
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="rpX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="rpOk" type="button">Reponer</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#rpX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const calc = () => { const mt = soloDigitos($('#rpM', ov).value); let t = 0, ok = true; const cant = {}, mon = {};
    $$('[data-rb]', ov).forEach(i => { const m = soloDigitos(i.value), b = Number(i.dataset.rb); t += m; cant[b] = m / b; const bad = m % b; if (bad) ok = false;
      $('[data-rd="' + b + '"]', ov).innerHTML = bad ? '<span style="color:var(--bad,#b3261e)">Debe ser múltiplo de ' + clp(b) + '</span>' : ''; });
    $$('[data-rm]', ov).forEach(i => { const m = soloDigitos(i.value), b = Number(i.dataset.rm); t += m; mon[b] = m / b; const bad = m % b; if (bad) ok = false;
      $('[data-rmd="' + b + '"]', ov).innerHTML = bad ? '<span style="color:var(--bad,#b3261e)">Debe ser múltiplo de ' + clp(b) + '</span>' : ''; });
    const fa = mt - t; $('#rpMo', ov).textContent = t > mt ? 'Sobran ' + clp(t - mt) : fa > 9 ? 'Faltan ' + clp(fa) + ' (se guarda igual)' : fa > 0 ? 'Cuadra ✓ (' + clp(fa) + ' sueltos, no hay moneda menor a $10)' : 'Cuadra ✓'; return { mt, t, cant, mon, ok }; };
  ov.addEventListener('input', calc); calc(); setTimeout(() => { const i = $('[data-rb]', ov); if (i) i.focus(); }, 60);
  $('#rpOk', ov).onclick = async () => { const { mt, t, cant, mon, ok } = calc();
    if (!$('#rpC', ov).value) return toast('Elige de qué caja chica sale: Bodega o Fábrica.', true);
    if (!(mt > 0)) return toast('Escribe el monto.', true); if (!ok) return toast('Revisa billetes y monedas: cada monto debe ser múltiplo de su valor.', true);
    const b = $('#rpOk', ov), fin = botonOcupado(b, 'Guardando…');
    try { const o = await api('guardarCajaChica', S.sess.token, 'REPOSICION', { caja: $('#rpC', ov).value, fechaGasto: x.f, vendedor: x.v, monto: mt, billetes: cant, monedas: mon }); olvidarCache(true); purgarListas(); toast(o.aviso || 'Reposición anotada', !!o.aviso); cerrar(); await alOk(); } catch (e) { fin(); throw e; } };
}
/** v171: hoja con campos para anotar un gasto de la caja chica o un depósito de monedas. campos: [{id, label, tipo, ph, valor, opciones}] */
/** Cambiar cómo pagó un cobro ya registrado (efectivo / transferencia / cheque). */
function editarCobranza(r, alGuardar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  let forma = ['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE'].indexOf(r.forma) >= 0 ? r.forma : 'EFECTIVO';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Cambiar forma de pago"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Editar pago</div>
    <div class="muted" style="margin-bottom:10px">${esc(r.cliente)} · Fact. ${esc(r.folio)} · <b>${clp(r.monto)}</b><br>Ahora dice: ${FL[r.forma] || esc(r.forma)}${r.banco ? ' · ' + esc(nombreBanco(r.banco)) : ''}</div>
    ${S.sess.rol === 'VENDEDOR' ? '' : `<label class="f" for="ecV">Vendedor</label><select class="in" id="ecV" style="margin-bottom:10px"><option value="">— sin vendedor —</option>${opcVend(r.vendedor, false, true)}</select>`}
    <div class="seg" id="ecF">${['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE'].map(f => `<button type="button" data-f="${f}">${FL[f]}</button>`).join('')}</div>
    <div id="ecB" style="margin-top:10px" hidden><label class="f" for="ecBs">¿A qué banco?</label><select class="in" id="ecBs">${S.cat.bancos.map(b => `<option value="${esc(b)}" ${b === r.banco ? 'selected' : ''}>${esc(nombreBanco(b))}</option>`).join('')}</select></div>
    <div id="ecC" style="margin-top:10px" hidden>${camposCheque(r.forma === 'CHEQUE' ? r : null, 'edit')}</div>
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="ecX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="ecOk" type="button">Guardar cambio</button></div></div></div>`;
  document.body.appendChild(ov);
  const pintar = () => { $$('#ecF button', ov).forEach(b => b.classList.toggle('on', b.dataset.f === forma)); $('#ecB', ov).hidden = forma !== 'TRANSFERENCIA'; $('#ecC', ov).hidden = forma !== 'CHEQUE'; if (forma === 'CHEQUE') avisoTipoCheque($('.cheque', ov)); };
  $('#ecF', ov).onclick = e => { const b = e.target.closest('[data-f]'); if (b) { forma = b.dataset.f; pintar(); } };
  pintar();
  const cerrar = () => cerrarHoja(ov); $('#ecX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  $('#ecOk', ov).onclick = async () => {
    const vNuevo = $('#ecV', ov) ? $('#ecV', ov).value : '';
    if (forma === (r.forma) && forma === 'EFECTIVO' && (!vNuevo || vNuevo === r.vendedor)) return cerrar();
    const o = { forma, vendedor: vNuevo };
    if (forma === 'TRANSFERENCIA') o.banco = $('#ecBs', ov).value;
    if (forma === 'CHEQUE') { const c = leerCheque($('.cheque', ov)); if (c.error) return toast(c.error, true); Object.assign(o, c.datos); }
    const b = $('#ecOk', ov), fin = botonOcupado(b, 'Guardando…');
    try { await api('editarCobranza', S.sess.token, r.id, o); cerrar(); toast('Cambio guardado ✓'); await alGuardar(); } catch (e) { fin(); toast(e.message || 'No se pudo cambiar.', true); }
  };
}

// v374: carga única del inventario inicial de un día desde una planilla (solo escribe el saldo inicial; no toca lo anotado ese día)
function leerSaldosPlanilla(ws) {
  const f = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }), out = [], T = x => String(x == null ? '' : x).trim().toUpperCase();
  const num = x => { if (typeof x === 'number') return x; let t = String(x).trim(); if (t.includes('.') && t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(',', '.'); return t !== '' && isFinite(t) ? Number(t) : null; };
  // v384: planilla «Nómina» (Sección, Código, Producto, Kilos, Unidades, Packs / Cajas, Un. por pack/caja): el servidor elige la columna según la unidad del producto
  for (let i = 0; i < Math.min(f.length, 10); i++) {
    const cab = f[i].map(T), is = cab.findIndex(x => /^SECCI/.test(x)), ip = cab.indexOf('PRODUCTO'), ik = cab.indexOf('KILOS'), iu = cab.indexOf('UNIDADES'), ipk = cab.findIndex(x => /^PACKS/.test(x)), ipu = cab.findIndex(x => /^UN\. POR PACK/.test(x)), ic = cab.findIndex(x => /^C.DIGO/.test(x));
    if (ip < 0 || is < 0 || (ik < 0 && iu < 0)) continue;
    const v = x => { const n = num(x); return n === null ? '' : n; };
    for (let j = i + 1; j < f.length; j++) { const nom = String(f[j][ip] || '').trim(); if (!nom) continue;
      out.push({ seccion: String(f[j][is] || '').trim(), codigo: ic >= 0 ? String(f[j][ic] || '').trim() : '', nombre: nom, kilos: ik >= 0 ? v(f[j][ik]) : '', unidades: iu >= 0 ? v(f[j][iu]) : '', packs: ipk >= 0 ? v(f[j][ipk]) : '', packUn: ipu >= 0 ? v(f[j][ipu]) : '' }); }
    if (out.length) return out;
  }
  // planilla del bodeguero: bloque «PRODUCTOS … INVENTARIO FINAL» (terminados) y bloque de cámara «STOCK FINAL»
  for (let i = 0; i < f.length; i++) {
    const cab = f[i].map(T); let cn = -1, cc = -1;
    if (cab[0] === 'PRODUCTOS') { cn = 0; cc = cab.indexOf('INVENTARIO FINAL'); }
    else if (cab.indexOf('STOCK FINAL') >= 0 && cab.indexOf('STOCK INICIAL') >= 0) { cn = 0; cc = cab.indexOf('STOCK FINAL'); }
    if (cc < 0) continue;
    for (let j = i + 1; j < f.length; j++) { const nom = String(f[j][cn] || '').trim(); if (!nom) break; const q = num(f[j][cc]); if (q !== null) out.push({ nombre: nom, cantidad: q }); }
  }
  if (out.length) return out;
  // formato simple: encabezado con Producto (o Código) y una columna de cantidad
  for (let i = 0; i < Math.min(f.length, 15); i++) {
    const cab = f[i].map(T), ip = cab.findIndex(x => /^(PRODUCTO|NOMBRE|DESCRIPCION)/.test(x)), ic = cab.findIndex(x => /^(CODIGO|CÓDIGO)/.test(x)),
      iq = cab.findIndex(x => /^(CANTIDAD|SALDO|STOCK|INICIAL|FINAL|INVENTARIO)/.test(x));
    if ((ip < 0 && ic < 0) || iq < 0) continue;
    for (let j = i + 1; j < f.length; j++) { const q = num(f[j][iq]); if (q === null) continue; out.push({ nombre: ip >= 0 ? String(f[j][ip]).trim() : '', codigo: ic >= 0 ? String(f[j][ic]).trim() : '', cantidad: q }); }
    if (out.length) return out;
  }
  return out;
}
function cargarSaldoInicialUI(alTerminar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Cargar saldo inicial</div>
    <div class="muted" style="margin-bottom:8px">Sube la planilla del inventario (Excel). Solo se fija con cuánto parte cada producto el día elegido; el Despacho, las entradas y lo que ya se anotó ese día no se tocan.</div>
    <label class="f" for="csF">Día que parte con este saldo</label><input class="in" type="date" id="csF" value="${S.fecha}" max="${hoyCL()}">
    <label class="f" for="csA" style="margin-top:10px">Planilla</label><input class="in" type="file" id="csA" accept=".xlsx,.xls,.csv">
    <div id="csH" style="margin-top:8px"></div>
    <label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:15px"><input type="checkbox" id="csQ" style="margin-top:3px"><span>Este conteo es de <b>ahora</b>: ya tiene descontadas las salidas de ese día (el stock de hoy queda justo como lo contado y los retornos se suman encima).</span></label>
    <div id="csR" style="margin-top:8px"></div>
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="csX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="csOk" type="button" disabled>Cargar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#csX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  let wb = null, items = [];
  const previa = async () => {
    const hoja = $('#csS', ov) ? $('#csS', ov).value : wb.SheetNames[wb.SheetNames.length - 1];
    items = leerSaldosPlanilla(wb.Sheets[hoja]); $('#csOk', ov).disabled = true; if (items.length && 'kilos' in items[0] && !$('#csQ', ov).dataset.t) { $('#csQ', ov).checked = true; $('#csQ', ov).dataset.t = '1'; }
    if (!items.length) { $('#csR', ov).innerHTML = '<div class="empty">No encontré productos con cantidad en esa hoja.</div>'; return; }
    try {
      const r = await api('cargarSaldoInicial', S.sess.token, $('#csF', ov).value, items, false, $('#csQ', ov).checked);
      $('#csR', ov).innerHTML = `<div><b>${r.ok.length}</b> productos se cargarían${r.sinCoincidencia.length ? ` · <b style="color:#b45309">${r.sinCoincidencia.length} sin coincidencia</b>` : ''}</div>
        ${r.sinCoincidencia.length ? `<div class="muted" style="margin-top:4px">No se cargarán: ${r.sinCoincidencia.map(x => esc(x.nombre) + ' (' + esc(x.motivo) + ')').join(', ')}</div>` : ''}
        <details class="mas" style="margin-top:6px"><summary>Ver lo que se cargaría</summary>${r.ok.map(x => `<div>${esc(x.nombre)} · <b>${x.cantidad}</b> ${x.unidad === 'KG' ? 'kg' : 'un.'}${x.inicial !== x.cantidad ? ` <span class="muted">(parte el día con ${x.inicial})</span>` : ''}</div>`).join('')}</details>`;
      $('#csOk', ov).disabled = !r.ok.length;
    } catch (e) { $('#csR', ov).innerHTML = `<div class="empty">${esc(e.message || 'No se pudo revisar.')}</div>`; }
  };
  $('#csF', ov).onchange = () => { if (wb) previa(); }; $('#csQ', ov).onchange = () => { $('#csQ', ov).dataset.t = '1'; if (wb) previa(); };
  $('#csA', ov).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; $('#csR', ov).innerHTML = 'Leyendo…';
    try {
      await cargarXLSX(); wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      $('#csH', ov).innerHTML = wb.SheetNames.length > 1 ? `<label class="f" for="csS">Hoja (día)</label><select class="in" id="csS">${wb.SheetNames.map((n, i) => `<option${i === wb.SheetNames.length - 1 ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : '';
      if ($('#csS', ov)) $('#csS', ov).onchange = previa; previa();
    } catch (er) { $('#csR', ov).innerHTML = `<div class="empty">${esc(er.message || 'No se pudo leer el archivo.')}</div>`; }
  };
  $('#csOk', ov).onclick = async () => {
    const b = $('#csOk', ov), fin = botonOcupado(b, 'Cargando…');
    try { const r = await api('cargarSaldoInicial', S.sess.token, $('#csF', ov).value, items, true, $('#csQ', ov).checked); olvidarCache(true); cerrar(); toast(`Saldo inicial cargado: ${r.cargados} productos ✓`); if (alTerminar) alTerminar(); }
    catch (e) { fin(); toast(e.message || 'No se pudo cargar.', true); }
  };
}
/** Lee la planilla de cheques de la empresa (hoja CALENDARIO): una fila por cheque. Cartera = sin "COBRADO"; PROTESTADO se carga como protestado; los cobrados no se cargan. */
function leerChequesPlanilla(ws) {
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  const hi = rows.findIndex(r => r.some(c => /^razon social/.test(norm(c))) && r.some(c => /^monto$/.test(norm(c))));
  if (hi < 0) return [];
  const h = rows[hi].map(c => norm(c));
  const ix = f => h.findIndex(t => f.test(t));
  const c = { emp: ix(/^empresa/), rec: ix(/^fecha de recepcion/), cli: ix(/^razon social/), monto: ix(/^monto$/), cobro: ix(/^fecha de cobro/), banco: ix(/^banco/), cobrado: ix(/^cobrado/), folio: ix(/^folio$/), num: ix(/^n.? ?de documento/) };
  const fecha = v => typeof v === 'number' ? serialAFecha(v) : (m => m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '')(String(v || '').match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/));
  const out = [];
  rows.slice(hi + 1).forEach(r => {
    const monto = Number(r[c.monto]), cli = String(r[c.cli] || '').replace(/\s+/g, ' ').trim(), cob = String(r[c.cobrado] || '').trim().toUpperCase();
    if (!(monto > 0) || !cli || cob === 'SI' || cob === 'SÍ') return;
    out.push({ empresa: String(r[c.emp] || '').trim(), recibido: fecha(r[c.rec]), cliente: cli, monto: Math.round(monto), fechaCheque: fecha(r[c.cobro]),
      banco: String(r[c.banco] || '').trim(), numero: String(r[c.num] || '').trim(), folios: String(r[c.folio] || '').trim(), estado: cob === 'PROTESTADO' ? 'PROTESTADO' : 'CARTERA' });
  });
  return out;
}
function cargarChequesUI(alTerminar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Cargar planilla de cheques</div>
    <div class="muted" style="margin-bottom:8px">Sube la planilla de cheques (Excel). Se cargan los que no están cobrados y los protestados; los cobrados no. Subirla otra vez no duplica. No cambia lo que debe ningún cliente.</div>
    <input class="in" type="file" id="ccA" accept=".xlsx,.xls">
    <div id="ccR" style="margin-top:8px"></div>
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="ccX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="ccOk" type="button" disabled>Cargar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#ccX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  let filas = [];
  $('#ccA', ov).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; $('#ccR', ov).innerHTML = 'Leyendo…'; $('#ccOk', ov).disabled = true;
    try {
      await cargarXLSX(); const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const nom = wb.SheetNames.find(n => leerChequesPlanilla(wb.Sheets[n]).length) || wb.SheetNames[0]; filas = leerChequesPlanilla(wb.Sheets[nom]);
      if (!filas.length) { $('#ccR', ov).innerHTML = '<div class="empty">No encontré cheques por cargar. Busco las columnas «Razon social», «Monto» y «Cobrado».</div>'; return; }
      const r = await api('cargarChequesCartera', S.sess.token, filas, false);
      $('#ccR', ov).innerHTML = `<div><b>${r.nuevos}</b> cheques nuevos por <b>${clp(r.monto)}</b>${r.yaEstaban ? ` · ${r.yaEstaban} ya estaban` : ''}${r.protestados ? ` · ${r.protestados} protestados` : ''}</div>
        ${r.descartados.length ? `<div class="muted" style="margin-top:4px;color:#b45309">No se cargarán: ${r.descartados.map(esc).join(', ')}</div>` : ''}
        <details class="mas" style="margin-top:6px"><summary>Ver los cheques</summary>${filas.map(x => `<div>${esc(x.cliente)} · <b>${clp(x.monto)}</b> · cobro ${esc(x.fechaCheque || '—')}${x.estado === 'PROTESTADO' ? ' · protestado' : ''}</div>`).join('')}</details>`;
      $('#ccOk', ov).disabled = false;
    } catch (er) { $('#ccR', ov).innerHTML = `<div class="empty">${esc(er.message || 'No se pudo leer el archivo.')}</div>`; }
  };
  $('#ccOk', ov).onclick = async () => {
    const b = $('#ccOk', ov), fin = botonOcupado(b, 'Cargando…');
    try { const r = await api('cargarChequesCartera', S.sess.token, filas, true); olvidarCache(true); cerrar(); toast(`Cheques cargados: ${r.total} ✓`); if (alTerminar) alTerminar(); }
    catch (e) { fin(); toast(e.message || 'No se pudo cargar.', true); }
  };
}
function buscarCobranzaTodos() {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Buscar cobranzas"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Buscar cobranzas en todos los días</div>
    <div class="muted" style="margin-bottom:8px">Escribe el cliente, RUT, folio o monto. Sale la fecha, quién la registró y cuándo.</div>
    <div class="row" style="gap:8px"><input class="in grow" id="bcq" placeholder="Ej: Dulce Aroma, 41556 o 24602" autocomplete="off"><button class="btn cu" id="bcb" type="button">Buscar</button></div>
    <div id="bcr" style="margin-top:12px;max-height:55vh;overflow:auto"></div>
    <div class="row" style="margin-top:12px"><span class="grow"></span><button class="btn ghost" id="bcx" type="button">Cerrar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#bcx', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const buscar = async () => {
    const q = $('#bcq', ov).value.trim(), box = $('#bcr', ov), b = $('#bcb', ov), fin = botonOcupado(b, 'Buscando…');
    try {
      const r = await api('buscarCobranza', S.sess.token, q);
      box.innerHTML = r.filas.length ? `<div class="muted" style="margin-bottom:6px">${r.total} pago${r.total === 1 ? '' : 's'}${r.total > r.filas.length ? ' (se muestran los más recientes)' : ''}</div>
        <table class="t"><thead><tr><th>Día</th><th>Cliente</th><th>Folio</th><th>Monto</th><th>Forma</th><th>Vendedor</th><th>Registró</th></tr></thead><tbody>${r.filas.map(x => `<tr><td>${esc(x.fecha)}</td><td style="white-space:normal">${esc(x.cliente)}</td><td>${esc(x.folio)}</td><td style="white-space:nowrap">${clp(x.monto)}</td><td>${esc(x.forma)}${x.banco ? '<br><span class="muted">' + esc(x.banco) + '</span>' : ''}</td><td>${esc(x.vendedor)}</td><td>${esc(x.por)}<br><span class="muted">${esc((x.registrado || '').slice(0, 16))}</span></td></tr>`).join('')}</tbody></table>`
        : '<div class="muted">No hay pagos con eso.</div>';
    } catch (e) { box.innerHTML = ''; toast(e.message || 'No se pudo buscar.', true); } finally { fin(); }
  };
  $('#bcb', ov).onclick = buscar; $('#bcq', ov).onkeydown = e => { if (e.key === 'Enter') buscar(); };
  setTimeout(() => $('#bcq', ov).focus(), 60);
}
function confirmarHoja(titulo, detalle, textoOk) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div><div class="body"><div style="font-weight:700;font-size:19px;margin-bottom:6px">${esc(titulo)}</div><div class="muted" style="margin-bottom:6px">${detalle}</div><div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="cfN" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="cfS" type="button">${esc(textoOk)}</button></div></div></div>`;
    document.body.appendChild(ov);
    const fin = v => { cerrarHoja(ov); res(v); };
    $('#cfN', ov).onclick = () => fin(false); $('#cfS', ov).onclick = () => fin(true); ov.onclick = e => { if (e.target === ov) fin(false); };
  });
}
function hojaForm(titulo, detalle, campos, textoOk, alOk) {
  const ov = document.createElement('div'); ov.className = 'ov';
  const campo = c => `<label class="f" for="hf_${c.id}" style="margin-top:10px">${c.label}</label>` + (c.opciones
    ? `<select class="in" id="hf_${c.id}">${c.opciones.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select>`
    : `<input class="in${c.tipo === 'monto' ? ' n gmon' : ''}" id="hf_${c.id}" ${c.tipo === 'monto' ? 'inputmode="numeric"' : c.tipo === 'fecha' ? `type="date" max="${hoyCL()}"` : ''} autocomplete="off" placeholder="${esc(c.ph || '')}" value="${esc(c.valor || '')}">`);
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">${esc(titulo)}</div><div class="muted" style="margin-bottom:6px">${detalle}</div>
    ${campos.map(campo).join('')}
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="hfX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="hfOk" type="button">${esc(textoOk)}</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#hfX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  setTimeout(() => { const p = $('.in', ov); if (p) p.focus(); }, 60);
  $('#hfOk', ov).onclick = async () => {
    const v = {}; campos.forEach(c => { const el = $('#hf_' + c.id, ov); v[c.id] = c.tipo === 'monto' ? Number(soloDigitos(el.value)) : el.value.trim(); });
    const b = $('#hfOk', ov), fin = botonOcupado(b, 'Guardando…');
    try { await alOk(v); cerrar(); } catch (e) { fin(); throw e; }
  };
}
const detalleGastos = l => (l || []).length ? `<div class="muted" style="margin-top:4px">${l.map(g => `<div>• ${esc(g.concepto || 'Gasto')} <b>${clp(g.monto)}</b>${g.obs ? ' · ' + esc(g.obs) : ''}</div>`).join('')}</div>` : '';
async function vCajaChica(m) {
  const r = await api('getCajaChica', S.sess.token), puede = S.sess.rol !== 'GERENCIA';
  const llamar = async (fn, ...a) => { const x = await api(fn, S.sess.token, ...a); olvidarCache(true); purgarListas(); return x; };
  const cj = r.cajas || {}, sel = S.ccCaja || '', key = sel === 'SIN' ? '' : sel, k0 = sel === '' ? r : (cj[key] || { saldo: 0, ingresos: 0, repuesto: 0, gastosCaja: 0 }), pre = CAJAS_CC.some(c => c[0] === sel) ? sel : '';
  const delC = x => !sel || (x.caja || '') === key, chipC = x => !sel ? `<span class="chip ${x.caja ? 'ok' : 'warn'}">${cajaNom(x.caja || '')}</span> ` : '';
  render(m, `<h2>Caja chica</h2>
    <div class="seg" role="tablist" aria-label="Caja chica" style="margin:6px 0 12px"><button type="button" data-cc="" class="${sel === '' ? 'on' : ''}">Todas</button>${CAJAS_CC.map(c => `<button type="button" data-cc="${c[0]}" class="${sel === c[0] ? 'on' : ''}">${c[1]}</button>`).join('')}${cj[''] ? `<button type="button" data-cc="SIN" class="${sel === 'SIN' ? 'on' : ''}">Sin asignar</button>` : ''}</div>
    ${!sel ? `<div class="kpis" style="margin-bottom:8px">${CAJAS_CC.map(c => `<div><span>Saldo · ${c[1]}</span><b>${clp((cj[c[0]] || {}).saldo || 0)}</b></div>`).join('')}${cj[''] ? `<div><span>Saldo · Sin asignar</span><b>${clp(cj[''].saldo)}</b></div>` : ''}</div>` : ''}
    <div class="kpis"><div class="cash"><span>Saldo de caja chica${sel ? ' · ' + cajaNom(sel === 'SIN' ? '' : sel) : ' (total)'}</span><b>${clp(k0.saldo)}</b>${k0.saldo < 0 ? '<small>Falta anotar plata que entró a la caja</small>' : ''}</div>
      <div><span>Ha entrado</span><b>${clp(k0.ingresos)}</b></div><div><span>Repuesto a vendedores</span><b>${clp(k0.repuesto)}</b></div><div><span>Gastos de la caja</span><b>${clp(k0.gastosCaja || 0)}</b></div></div>
    ${puede ? '<div class="row" style="margin:12px 0;gap:8px;flex-wrap:wrap"><button class="btn cu" id="ccIn" type="button">+ Sacar caja chica del efectivo de un día</button><button class="btn ghost" id="ccGa" type="button">+ Anotar un gasto de la caja chica</button></div>' : ''}
    <h3>Por día ${r.pendientes.length ? `<small class="muted">· faltan reponer ${clp(r.pendientes.reduce((t, x) => t + x.falta, 0))}</small>` : ''}</h3>
    ${(r.dias || []).length ? r.dias.map(d => `<section class="ccd"><header class="ccdh"><b>${fechaLarga(d.fecha)}</b>${d.estado === 'CERRADA' ? ' <span class="muted">· día cerrado</span>' : ''}
      <span class="grow"></span>${d.gastos ? `<span class="chip ${d.falta ? 'warn' : 'ok'}">${d.falta ? 'Falta reponer ' + clp(d.falta) : 'Repuesto ✓'}</span>` : ''}</header>
      ${d.vendedores.length ? `<div class="ccs"><div class="ccst">Gastos de vendedores</div>${d.vendedores.map(x => `<div class="ccr"><span class="grow"><b>${esc(x.nombre)}</b>
        <div class="muted">Gastó ${clp(x.gastos)}${x.repuesto ? ' · repuesto ' + clp(x.repuesto) : ''}</div>${detalleGastos(x.detalle)}
        ${x.repos.filter(delC).map(q => `<div class="muted">${chipC(q)}Repuesto ${clp(q.monto)} el ${fcorta(q.fecha)}${detBil(q.billetes, q.monto, q.monedas)}${puede ? ` <button class="x" type="button" data-d="${esc(q.id)}" aria-label="Borrar reposición">×</button>` : ''}</div>`).join('')}</span>
        <b class="ccm">${x.falta ? clp(x.falta) : '✓'}</b>${puede && x.falta ? `<button class="btn cu sm" type="button" data-f="${d.fecha}" data-v="${esc(x.vendedor)}" data-n="${esc(x.nombre)}" data-m="${x.falta}" data-c="${esc(pre)}">Reponer</button>` : '<span></span>'}</div>`).join('')}
        <div class="ccsum"><span>Total del día</span><span>Gastado <b>${clp(d.gastos)}</b> · Repuesto <b>${clp(d.repuesto)}</b> · Falta <b>${clp(d.falta)}</b></span></div></div>` : ''}
      ${d.gastosCaja.filter(delC).length ? `<div class="ccs"><div class="ccst">Gastos de la caja chica</div>${d.gastosCaja.filter(delC).map(x => `<div class="ccr"><span class="grow">${chipC(x)}${esc(x.obs)}<div class="muted">${esc(x.por)}</div></span><b class="ccm">− ${clp(x.monto)}</b>${puede ? `<button class="x" type="button" data-d="${esc(x.id)}" aria-label="Borrar">×</button>` : '<span></span>'}</div>`).join('')}</div>` : ''}
      ${d.ingresos.filter(delC).length ? `<div class="ccs"><div class="ccst">Plata sacada del efectivo</div>${d.ingresos.filter(delC).map(x => `<div class="ccr"><span class="grow">${chipC(x)}${[[20000, x.billetes], [10000, x.billetes], [5000, x.billetes], [2000, x.billetes], [1000, x.billetes], [500, x.monedas], [100, x.monedas], [50, x.monedas], [10, x.monedas]].filter(q => q[1] && q[1][q[0]]).map(q => q[1][q[0]] + ' × ' + clp(q[0])).join(' · ') || 'Caja chica'}${x.obs ? ' · ' + esc(x.obs) : ''}<div class="muted">${esc(x.por)}</div></span><b class="ccm">+ ${clp(x.monto)}</b>${puede ? `<button class="x" type="button" data-d="${esc(x.id)}" aria-label="Borrar">×</button>` : '<span></span>'}</div>`).join('')}</div>` : ''}
    </section>`).join('') : '<div class="empty">Aún no hay movimientos.</div>'}`);
  $$('[data-cc]', m).forEach(b => b.onclick = () => { S.ccCaja = b.dataset.cc; ir('cajachica', true); });
  const bi = $('#ccIn', m);
  if (bi) bi.onclick = () => sacarCajaChica(S.fecha, async () => ir('cajachica', true), pre);
  const bg = $('#ccGa', m);
  if (bg) bg.onclick = () => hojaForm('Gasto de la caja chica', 'Algo que se pagó directo con la plata de la caja chica. Baja el saldo.',
    [{ id: 'c', label: '¿De qué caja chica?', opciones: opcCaja(pre) }, { id: 'o', label: 'En qué se gastó', ph: 'Ej.: bolsas, artículos de aseo' }, { id: 'm', label: 'Monto', tipo: 'monto', ph: '$ 0' }, { id: 'f', label: 'Día del gasto', tipo: 'fecha', valor: hoyCL() }], 'Guardar gasto',
    async v => { if (!v.c) throw new Error('Elige de qué caja chica es: Bodega o Fábrica.'); if (!v.o) throw new Error('Escribe en qué se gastó.'); if (!(v.m > 0)) throw new Error('Escribe el monto.'); await llamar('guardarCajaChica', 'GASTO', { caja: v.c, fecha: v.f, monto: v.m, obs: v.o }); toast('Gasto anotado'); ir('cajachica', true); });
  $$('[data-f]', m).forEach(b => b.onclick = () => { const x = b.dataset;
    reponerGastos(x, async () => ir('cajachica', true)); });
  $$('[data-d]', m).forEach(b => b.onclick = async () => { if (!confirm('¿Borrar este movimiento?')) return; await llamar('borrarCajaChica', b.dataset.d); toast('Movimiento borrado'); ir('cajachica', true); });
}
/** v171: pozo de monedas — lo que se cuenta en monedas cada día entra al pozo; un depósito de monedas lo baja. */
// v382: «Bancos» (Caja): lo que fue a los bancos del día elegido (transferencias de ventas y cobranza + depósitos de efectivo)
async function vBancos(m) {
  const ins = await api('getInspeccion', S.sess.token, S.fecha, '');
  const BS = ['BICE', 'ESTADO', 'SANTANDER', 'ITAU'], bn = b => BS.includes(String(b || '').toUpperCase()) ? String(b).toUpperCase() : 'OTRO';
  const z = () => ({ venta: 0, cob: 0, dep: 0 }), tot = {}, por = [];
  [...BS, 'OTRO'].forEach(b => tot[b] = z());
  ((ins && ins.vendedores) || []).forEach(v => { const f = {}; [...BS, 'OTRO'].forEach(b => f[b] = z());
    Object.keys(v.transf || {}).forEach(b => (v.transf[b] || []).forEach(x => { const k = bn(b), q = x.tipo === 'COBRANZA' ? 'cob' : 'venta'; f[k][q] += x.monto || 0; tot[k][q] += x.monto || 0; }));
    (v.depositos || []).forEach(d => { const k = bn(d.banco); f[k].dep += d.monto || 0; tot[k].dep += d.monto || 0; });
    const suma = [...BS, 'OTRO'].reduce((a, b) => a + f[b].venta + f[b].cob + f[b].dep, 0); if (suma) por.push([v.nombre || v.usuario, f, suma]); });
  const t3 = o => o.venta + o.cob + o.dep, bancos = [...BS, 'OTRO'].filter(b => b !== 'OTRO' || t3(tot[b]) > 0), gran = bancos.reduce((a, b) => a + t3(tot[b]), 0);
  render(m, `<div class="row"><div class="grow"><h2>Bancos</h2><p class="lead" style="margin:0">${fechaLarga(S.fecha)}</p></div></div>
    ${gran ? `<div class="kpis" style="margin-top:14px">${bancos.map(b => `<div><span>${b === 'OTRO' ? 'Otro banco' : b}</span><b>${clp(t3(tot[b]))}</b></div>`).join('')}<div class="cash"><span>Total a bancos</span><b>${clp(gran)}</b></div></div>
    <h3>Por banco</h3><div class="tw"><table class="t"><thead><tr><th>Banco</th><th class="m">Transferencias de ventas</th><th class="m">Transferencias de cobranza</th><th class="m">Depósitos de efectivo</th><th class="m">Total</th></tr></thead><tbody>
      ${bancos.map(b => `<tr><td><b>${b === 'OTRO' ? 'Otro banco' : b}</b></td><td class="m">${clp(tot[b].venta)}</td><td class="m">${clp(tot[b].cob)}</td><td class="m">${clp(tot[b].dep)}</td><td class="m"><b>${clp(t3(tot[b]))}</b></td></tr>`).join('')}
      <tr><td><b>Total</b></td><td class="m">${clp(bancos.reduce((a, b) => a + tot[b].venta, 0))}</td><td class="m">${clp(bancos.reduce((a, b) => a + tot[b].cob, 0))}</td><td class="m">${clp(bancos.reduce((a, b) => a + tot[b].dep, 0))}</td><td class="m"><b>${clp(gran)}</b></td></tr></tbody></table></div>
    <h3 style="margin-top:18px">Por vendedor</h3><div class="tw"><table class="t"><thead><tr><th>Vendedor</th>${bancos.map(b => `<th class="m">${b === 'OTRO' ? 'Otro' : b}</th>`).join('')}<th class="m">Total</th></tr></thead><tbody>
      ${por.map(([n, f, su]) => `<tr><td>${esc(n)}</td>${bancos.map(b => `<td class="m">${t3(f[b]) ? clp(t3(f[b])) : '—'}</td>`).join('')}<td class="m"><b>${clp(su)}</b></td></tr>`).join('')}</tbody></table></div>
    <p class="muted" style="font-size:.85em;margin:10px 0">Incluye transferencias de ventas y de cobranza y los depósitos de efectivo que registraron los vendedores. No incluye cheques, el depósito de billetes del Conteo de efectivo (no tiene banco) ni los depósitos de monedas del pozo.</p>`
    : '<div class="empty">No hay transferencias ni depósitos a bancos en este día.</div>'}`);
}

async function vPozo(m) {
  const r = await api('getPozoMonedas', S.sess.token), puede = S.sess.rol !== 'GERENCIA';
  const llamar = async (fn, ...a) => { const x = await api(fn, S.sess.token, ...a); olvidarCache(true); purgarListas(); return x; };
  render(m, `<h2>Pozo de monedas</h2>
    <p class="lead" style="margin:0 0 12px">Las monedas contadas se acumulan aquí hasta depositarlas.</p>
    <div class="kpis"><div class="cash"><span>Monedas en el pozo</span><b>${clp(r.saldo)}</b></div><div><span>Han entrado</span><b>${clp(r.entro)}</b></div><div><span>Depositado</span><b>${clp(r.depositado)}</b></div>${r.cajaChica ? `<div><span>Sacado para caja chica</span><b>${clp(r.cajaChica)}</b></div>` : ''}</div>
    ${puede ? '<div class="row" style="margin:12px 0"><button class="btn cu" id="pzDep" type="button">+ Anotar un depósito de monedas</button></div>' : ''}
    <h3>Depósitos de monedas</h3>
    ${r.depositos.length ? `<table class="t"><thead><tr><th>Día</th><th>Detalle</th><th class="m">Monto</th><th></th></tr></thead><tbody>${r.depositos.map(x => `<tr><td>${fcorta(x.fecha)}</td>
      <td>${esc(x.banco)}${x.operacion ? ' · N° ' + esc(x.operacion) : ''}${x.obs ? ' ' + esc(x.obs) : ''}<div class="muted">${esc(x.por)}</div></td><td class="m"><b>− ${clp(x.monto)}</b></td>
      ${puede ? `<td><button class="x" type="button" data-d="${esc(x.id)}" aria-label="Borrar">×</button></td>` : '<td></td>'}</tr>`).join('')}</tbody></table>` : '<div class="empty">Aún no hay depósitos de monedas.</div>'}
    <h3 style="margin-top:18px">Monedas que han entrado (por día)</h3>
    ${r.entradas.length ? `<table class="t"><thead><tr><th>Día</th><th class="m">Monedas contadas</th></tr></thead><tbody>${r.entradas.map(x => `<tr><td>${fcorta(x.fecha)}</td><td class="m"><b>+ ${clp(x.monto)}</b></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Todavía no se han contado monedas.</div>'}`);
  const b = $('#pzDep', m);
  if (b) b.onclick = () => hojaForm('Depósito de monedas', 'En el pozo hay ' + clp(r.saldo) + '. El monto que depositas baja el pozo.',
    [{ id: 'm', label: 'Monto depositado', tipo: 'monto', ph: '$ 0' }, { id: 'f', label: 'Día', tipo: 'fecha', valor: hoyCL() }, { id: 'b', label: 'Banco', opciones: [['', 'Sin indicar']].concat((S.cat.bancos || ['BICE', 'ESTADO', 'SANTANDER', 'ITAU']).map(x => [x, x])) }, { id: 'n', label: 'N° de operación (opcional)' }], 'Guardar depósito',
    async v => { if (!(v.m > 0)) throw new Error('Escribe el monto.'); if (v.m > r.saldo) throw new Error('En el pozo solo hay ' + clp(r.saldo) + '.'); await llamar('guardarDepositoMonedas', { fecha: v.f, monto: v.m, banco: v.b, operacion: v.n }); toast('Depósito anotado'); ir('pozo', true); });
  $$('[data-d]', m).forEach(x => x.onclick = async () => { if (!confirm('¿Borrar este depósito? Las monedas vuelven al pozo.')) return; await llamar('borrarDepositoMonedas', x.dataset.d); toast('Depósito borrado'); ir('pozo', true); });
}

/* ===== EDITAR LA PLANILLA DE INVENTARIO (v149): el bodeguero agrega, renombra, oculta y reordena productos y columnas de salida ===== */
/* v416: en la app solo se puede mover un producto de categoría. Agregar, quitar y ordenar se hace subiendo la planilla de productos (actualizarProductosUI). Vale desde hoy. */
async function abrirEditorPlanilla(alGuardar) {
  const cfg = await api('getConfigInventario', S.sess.token);
  const prods = cfg.productos.filter(p => !p.oculto).map(p => Object.assign({ orig: p.seccion }, p));
  let sec = S.secInv && S.secInv !== 'TODOS' ? S.secInv : 'TERMINADOS';
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet ancha" role="dialog" aria-modal="true" aria-label="Cambiar de categoría"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Cambiar un producto de categoría</div>
    <p class="muted" style="margin:4px 0 10px">Solo puedes cambiar la categoría (terminados, congelados, laminados, cámara). El cambio vale desde hoy; los días anteriores se quedan como estaban.</p>
    <div class="seg" id="edS" style="margin-bottom:10px"></div><div id="edL"></div></div>
    <div class="foot"><button class="btn ghost" id="edX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="edOk" type="button">Guardar</button></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov), secs = cfg.secciones, nSec = id => (secs.find(q => q.id === id) || {}).nombre || id;
  const movidos = () => prods.filter(p => p.seccion !== p.orig);
  $('#edX', ov).onclick = () => { if (movidos().length && !confirm('Hay cambios sin guardar. ¿Salir igual?')) return; cerrar(); };
  const pintar = () => {
    $('#edS', ov).innerHTML = secs.map(x => `<button type="button" data-s="${x.id}" class="${x.id === sec ? 'on' : ''}">${esc(x.nombre)}</button>`).join('');
    const xs = prods.filter(p => p.seccion === sec);
    $('#edL', ov).innerHTML = xs.map(p => `<div class="edr" data-c="${esc(p.codigo)}"><span class="grow" style="font-weight:600">${esc(p.nombre)}</span>
      <select class="in" data-sec aria-label="Categoría de ${esc(p.nombre)}">${secs.map(q => `<option value="${q.id}"${q.id === p.seccion ? ' selected' : ''}>${esc(q.nombre)}</option>`).join('')}</select></div>`).join('') || '<div class="empty">No hay productos en esta categoría.</div>';
    const n = movidos().length; $('#edOk', ov).disabled = !n; $('#edOk', ov).textContent = n ? `Guardar (${n})` : 'Guardar';
  };
  ov.addEventListener('click', e => { const bs = e.target.closest('[data-s]'); if (bs) { sec = bs.dataset.s; pintar(); } });
  ov.addEventListener('change', e => { const r = e.target.closest('[data-c]'); if (!r || !e.target.matches('[data-sec]')) return;
    const p = prods.find(x => String(x.codigo) === r.dataset.c); p.seccion = e.target.value; toast(`«${p.nombre}» pasa a ${nSec(p.seccion)}`); pintar(); });
  $('#edOk', ov).onclick = async () => {
    const b = $('#edOk', ov), fin = botonOcupado(b, 'Guardando…');
    try { const r = await api('guardarConfigInventario', S.sess.token, { productos: movidos().map(p => ({ codigo: p.codigo, seccion: p.seccion })) }); olvidarCache(true); purgarListas(); toast(`Listo: ${r.movidos} producto${r.movidos === 1 ? '' : 's'} movido${r.movidos === 1 ? '' : 's'} desde hoy ✓`); cerrar(); if (alGuardar) alGuardar(); }
    catch (e) { fin(); toast(e.message || 'No se pudo guardar.', true); }
  };
  pintar();
}
/** v416: lee la planilla de productos (Sección, Código, Producto [, Unidad]); la «Nómina» del bodeguero (con Kilos, Unidades…) también sirve: se ignoran las cantidades. */
function leerProductosPlanilla(ws) {
  const f = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }), T = x => String(x == null ? '' : x).trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), out = [];
  for (let i = 0; i < Math.min(f.length, 15); i++) {
    const cab = f[i].map(T), is = cab.findIndex(x => /^SECCION|^CATEGORIA/.test(x)), ip = cab.findIndex(x => /^(PRODUCTO|DESCRIPCION|NOMBRE)/.test(x)), ic = cab.findIndex(x => /^CODIGO/.test(x)), iu = cab.findIndex(x => /^UNIDAD$/.test(x));
    const ivg = cab.findIndex(x => /^VIGENCIA/.test(x)), idc = cab.findIndex(x => /^DESCRIPCION/.test(x));
    if (is < 0 && idc >= 0 && ic >= 0) {   // v417/v418: listado de productos de Mi DTE (Código, Descripción, Precio, Impuesto, Familia, Vigencia): sin sección; la Familia se ignora; los no vigentes se omiten
      for (let j = i + 1; j < f.length; j++) { const nom = String(f[j][ip] || '').replace(/\s+/g, ' ').trim(), cod = String(f[j][ic] || '').trim(), vg = ivg >= 0 ? T(f[j][ivg]) : 'TRUE';
        if (!nom && !cod) continue; if (/^(FALSE|NO|0)$/.test(vg)) continue; out.push({ seccion: '', codigo: cod, nombre: nom, unidad: '', dte: true }); }
      if (out.length) return out; continue; }
    if (is < 0 || ip < 0) continue;
    for (let j = i + 1; j < f.length; j++) { const nom = String(f[j][ip] || '').trim(), sec = String(f[j][is] || '').trim(), cod = ic >= 0 ? String(f[j][ic] || '').trim() : '';
      if (!nom && !cod) continue; out.push({ seccion: sec, codigo: cod, nombre: nom, unidad: iu >= 0 ? String(f[j][iu] || '').trim() : '' }); }
    if (out.length) return out;
  }
  return out;
}
/** v416: «Actualizar productos desde planilla» (ADMIN/RENDICION/SUPERVISOR): vista previa con lo nuevo, lo movido y lo que se quita; vale desde hoy y no toca días anteriores. */
function actualizarProductosUI(alTerminar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet ancha" role="dialog" aria-modal="true" aria-label="Actualizar productos"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px;margin-bottom:4px">Actualizar productos desde una planilla</div>
    <div class="muted" style="margin-bottom:8px">La planilla debe traer <b>Sección</b>, <b>Código</b> y <b>Producto</b> (y, si quieres, <b>Unidad</b>: KG o UN). También sirve el listado de productos de Mi DTE tal como baja (Código, Descripción…; la familia se ignora): lo que ya está conserva su sección y solo se te pregunta por los nuevos. Los productos nuevos se crean, los que cambian de sección se mueven y los que ya no vienen se quitan de la lista. Vale desde el día que elijas (por defecto hoy): los días anteriores no cambian. No cambia nombres.</div>
    <div class="row" style="gap:8px;margin-bottom:8px"><button class="btn ghost sm" id="apB" type="button">Bajar la lista actual</button></div>
    <label class="f" for="apD">Vale desde el día</label><input class="in" type="date" id="apD" max="${hoyCL()}" min="${sumarDias(hoyCL(), -45)}" value="${hoyCL()}" style="width:auto"><div class="muted" style="margin:2px 0 8px">Los días anteriores a esta fecha quedan como estaban. Para sumar un producto que se necesita en un día pasado, elige ese día.</div>
    <label class="f" for="apA">Planilla (Excel)</label><input class="in" type="file" id="apA" accept=".xlsx,.xls,.csv">
    <div id="apH" style="margin-top:8px"></div><div id="apR" style="margin-top:8px"></div>
    <div class="row" style="margin-top:14px;gap:8px"><button class="btn ghost" id="apX" type="button">Cancelar</button><span class="grow"></span><button class="btn cu" id="apOk" type="button" disabled>Aplicar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => cerrarHoja(ov); $('#apX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  let wb = null, items = [], elegidas = {};
  const dteModo = () => items.length && items.every(x => x.dte), opciones = () => ({ dte: dteModo(), asignar: elegidas, desde: $('#apD', ov).value || hoyCL() });
  const li = (t, a, cls) => a.length ? `<details class="mas" style="margin-top:6px"${cls === 'q' ? ' open' : ''}><summary><b>${a.length}</b> ${t}</summary>${a.map(x => `<div>${x}</div>`).join('')}</details>` : '';
  const previa = async () => {
    const hoja = $('#apS', ov) ? $('#apS', ov).value : wb.SheetNames[0];
    items = leerProductosPlanilla(wb.Sheets[hoja]); elegidas = elegidas || {}; $('#apOk', ov).disabled = true;
    if (!items.length) { $('#apR', ov).innerHTML = '<div class="empty">No encontré productos. La hoja necesita las columnas Sección y Producto.</div>'; return; }
    try {
      const r = await api('actualizarNominaInventario', S.sess.token, items, false, opciones());
      if (!r.ok) { $('#apR', ov).innerHTML = `<div class="empty" style="text-align:left"><b>Corrige la planilla:</b>${r.errores.slice(0, 12).map(x => `<div>${esc(x)}</div>`).join('')}</div>`; return; }
      const cambios = r.nuevos.length + r.movidos.length + r.mostrar.length + r.quitar.length + (r.retro || []).length, sinS = r.sinSeccion || [];
      const selS = c => `<select class="in" data-sc="${esc(c)}" style="width:auto;max-width:230px"><option value="">Elige sección…</option><option value="TERMINADOS">Productos terminados</option><option value="CONGELADOS">Congelados y cárnicos</option><option value="LAMINADOS">Laminados, quesos y verduras</option><option value="CAMARA">Cámara de carnes</option><option value="NO">No va en el inventario</option></select>`;
      $('#apR', ov).innerHTML = `<div><b>${r.total}</b> productos en la planilla · <b>${r.iguales}</b> sin cambios${cambios ? '' : ' · <b style="color:#15803d">todo calza, no hay nada que actualizar</b>'}</div>
        ${r.seccionesSinTocar.length ? `<div class="muted" style="margin-top:4px">La planilla no trae: ${esc(r.seccionesSinTocar.join(', '))}. Esas secciones no se tocan.</div>` : ''}
        ${r.advertencias.length ? `<div style="margin-top:6px;color:#b45309">${r.advertencias.map(x => '⚠ ' + esc(x)).join('<br>')}</div>` : ''}
        ${sinS.length ? `<div style="margin-top:8px;padding:8px;border:1px solid #f0b429;border-radius:8px;background:#fffbeb"><b>${sinS.length} producto${sinS.length === 1 ? '' : 's'} que la app no conoce.</b> Elige dónde va cada uno (o «No va en el inventario»; no se vuelve a preguntar). <button class="btn ghost sm" id="apNo" type="button">Marcar todos como «No va»</button>${sinS.map(x => `<div class="row" style="gap:8px;padding:5px 0;align-items:center"><span class="grow">${esc(x.nombre)} <span class="muted">· ${esc(x.codigo)}</span></span>${selS(x.codigo || x.nombre)}</div>`).join('')}</div>` : ''}
        ${li('nuevos (se crean)', r.nuevos.map(x => `${esc(x.nombre)} <span class="muted">· ${esc(x.seccion)}${x.codigo ? ' · ' + esc(x.codigo) : ''}</span>`))}
        ${li('se mueven de sección', r.movidos.map(x => `${esc(x.nombre)} <span class="muted">· ${esc(x.de)} → ${esc(x.a)}</span>`))}
        ${li('se agregan a días anteriores (ya existían desde hoy)', (r.retro || []).map(x => `${esc(x.nombre)} <span class="muted">· ${esc(x.seccion)} · desde el ${esc(fcorta(r.desde))}</span>`))}
        ${li('vuelven a mostrarse', r.mostrar.map(x => `${esc(x.nombre)} <span class="muted">· ${esc(x.seccion)}</span>`))}
        ${li('se quitan de la lista (no se borran)', r.quitar.map(x => `${esc(x.nombre)} <span class="muted">· ${esc(x.seccion)}${Math.abs(Number(x.stock) || 0) > 0.0001 ? ' · <b style="color:#b45309">stock ' + x.stock + '</b>' : ''}</span>`), 'q')}
        ${li('con nombre distinto al de la app (se mantiene el nombre actual)', r.nombresDistintos.map(x => `${esc(x.actual)} <span class="muted">→ planilla: ${esc(x.planilla)}</span>`))}`;
      $('#apOk', ov).disabled = !cambios || sinS.length > 0;
      const apNo = $('#apNo', ov); if (apNo) apNo.onclick = () => { sinS.forEach(x => { const k = x.codigo || x.nombre; if (!elegidas[k]) elegidas[k] = 'NO'; }); previa(); };
      $$('select[data-sc]', ov).forEach(sel => { sel.value = elegidas[sel.dataset.sc] || ''; sel.onchange = () => { elegidas[sel.dataset.sc] = sel.value; if (sel.value) previa(); }; });
    } catch (e) { $('#apR', ov).innerHTML = `<div class="empty">${esc(e.message || 'No se pudo revisar.')}</div>`; }
  };
  $('#apA', ov).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; $('#apR', ov).innerHTML = 'Leyendo…';
    try { await cargarXLSX(); wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      $('#apH', ov).innerHTML = wb.SheetNames.length > 1 ? `<label class="f" for="apS">Hoja</label><select class="in" id="apS">${wb.SheetNames.map(n => `<option>${esc(n)}</option>`).join('')}</select>` : '';
      if ($('#apS', ov)) $('#apS', ov).onchange = previa; previa();
    } catch (er) { $('#apR', ov).innerHTML = `<div class="empty">${esc(er.message || 'No se pudo leer el archivo.')}</div>`; }
  };
  $('#apB', ov).onclick = async () => {
    try { await cargarXLSX(); const c = await api('getConfigInventario', S.sess.token), nom = id => (c.secciones.find(x => x.id === id) || {}).nombre || id;
      const filas = [['Sección', 'Código', 'Producto', 'Unidad']].concat(c.productos.filter(p => !p.oculto).map(p => [nom(p.seccion), p.codigo, p.nombre, p.unidad]));
      const wb2 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet(filas), 'Productos'); XLSX.writeFile(wb2, 'Productos inventario ' + hoyCL() + '.xlsx'); toast('Lista descargada'); }
    catch (e) { toast(e.message || 'No se pudo bajar la lista.', true); }
  };
  $('#apD', ov).onchange = () => { if (items.length) previa(); };
  $('#apOk', ov).onclick = async () => {
    const b = $('#apOk', ov), fin = botonOcupado(b, 'Aplicando…');
    try { const r = await api('actualizarNominaInventario', S.sess.token, items, true, opciones()); olvidarCache(true); purgarListas(); cerrar();
      toast(r.sinCambios ? 'No había cambios.' : `Lista actualizada desde ${r.desde === hoyCL() ? 'hoy' : fcorta(r.desde)}: ${r.nuevos.length} nuevos · ${r.movidos.length + r.mostrar.length} movidos · ${r.quitar.length} quitados${(r.retro || []).length ? ' · ' + r.retro.length + ' agregados a días anteriores' : ''} ✓`); if (alTerminar) alTerminar(); }
    catch (e) { fin(); toast(e.message || 'No se pudo aplicar.', true); }
  };
}


/* ===== SUPERMERCADOS Y DISTRIBUIDORES (v182): una pantalla por canal, solo lectura ===== */
/** Supermercados (v257): solo lo facturado del día elegido (para el Reporte de venta) y, plegado y sin énfasis, lo que deben. */
async function vSuper(m) {
  const f = S.fecha, mes1 = f.slice(0, 8) + '01';
  const [r, rm, sc] = await Promise.all([api('getCanal', S.sess.token, 'SUPERMERCADOS', f, f), api('getCanal', S.sess.token, 'SUPERMERCADOS', mes1, f), api('getSuperCreditos', S.sess.token).catch(() => null)]);
  const neto = n => Math.round((Number(n) || 0) / 1.19);
  const deben = rm.clientes.filter(c => c.deuda > 0).sort((a, b) => b.deuda - a.deuda);
  render(m, `<h2>Supermercados</h2>
    
    <div class="card"><div class="muted">Facturado el ${esc(fechaLarga(f))}</div>
      <div style="font-size:30px;font-weight:800;margin:2px 0">${clp(r.venta)}</div>
      <div class="muted">${clp(neto(r.venta))} sin IVA (el que va al Reporte de venta) · ${r.docs} documento${r.docs === 1 ? '' : 's'}</div>
      ${r.clientes.length ? `<div style="margin-top:10px">${r.clientes.map(c => `<div class="row" style="gap:10px;padding:5px 0;border-top:1px solid #eee"><span class="grow">${esc(c.cliente)}</span><b>${clp(c.venta)}</b></div>`).join('')}</div>` : '<div class="muted" style="margin-top:8px">Nada facturado este día.</div>'}</div>
    ${tablaKilosSuper(r.kilosProd, 'Kilos que salieron el ' + fechaLarga(f))}
    <div class="muted" style="margin:10px 2px">En el mes (hasta este día): <b>${clp(rm.venta)}</b> con IVA · ${clp(neto(rm.venta))} sin IVA</div>
    <div id="scr"></div>
    ${sc && sc.cargado ? '' : `<details class="mas" style="margin-top:14px"><summary>Lo que deben (${deben.length ? clp(rm.deuda) : 'nada'})</summary>`}
      ${deben.length ? `<div class="tw" style="margin-top:8px"><table><thead><tr><th>Cliente</th><th class="r">Debe</th><th class="r">Vencido</th></tr></thead><tbody>${deben.map(c => `<tr><td>${esc(c.cliente)}</td><td class="r">${clp(c.deuda)}</td><td class="r">${c.vencida ? clp(c.vencida) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No hay deuda registrada.</p>'}${sc && sc.cargado ? '' : '</details>'}`);
  pintarSuperCred(m, sc);
}
/** v312: kilos por producto de lo que sale a supermercados (Despacho) y lo facturado. */
function tablaKilosSuper(kp, titulo) {
  const kg = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('es-CL');
  const xs = (kp || []).filter(o => o.salida || o.facturado);
  if (!xs.length) return `<div class="card" style="margin-top:12px"><b>${esc(titulo)}</b><div class="muted" style="margin-top:6px">No hay kilos anotados este día.</div></div>`;
  const t = k => xs.reduce((a, o) => a + (o[k] || 0), 0), neto = o => o.salida - o.retorno;
  return `<div class="card" style="margin-top:12px"><b>${esc(titulo)}</b>
    <div class="tw" style="margin-top:8px"><table><thead><tr><th>Producto</th><th class="r">Salió</th><th class="r">Facturado</th></tr></thead><tbody>
    ${xs.map(o => `<tr><td>${esc(o.producto)}</td><td class="r">${o.salida ? kg(neto(o)) + ' kg' : '—'}${o.retorno ? `<div class="muted">volvieron ${kg(o.retorno)}</div>` : ''}</td><td class="r">${o.facturado ? kg(o.facturado) + ' kg' : '—'}</td></tr>`).join('')}
    <tr><td><b>Total</b></td><td class="r"><b>${kg(t('salida') - t('retorno'))} kg</b></td><td class="r"><b>${kg(t('facturado'))} kg</b></td></tr></tbody></table></div></div>`;
}
/** Cobranza de supermercados (v259): se sube la planilla de la encargada de créditos y aquí se ve cómo van las facturas. */
function leerCobranzaSuper(wb) {
  const nombre = wb.SheetNames.find(n => /ventas/i.test(n) && /super/i.test(n)) || wb.SheetNames.find(n => /ventas/i.test(n));
  if (!nombre) throw new Error('No encontré la hoja «VENTAS SUPERMERCADO» en el archivo.');
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: '' });
  const nh = c => normTxt(String(c)).replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const tiene = (r, ...ns) => r.some(c => { const h = nh(c); return ns.some(n => h === n || h.indexOf(n) === 0); });
  const hi = rows.findIndex(r => tiene(r, 'ESTADO') && tiene(r, 'FOLIO', 'N FOLIO', 'NUMERO'));
  if (hi < 0) throw new Error('La hoja «' + nombre + '» no tiene las columnas Folio y Estado. Encabezados: ' + (rows.slice(0, 3).map(r => r.filter(c => c !== '').join(' | ')).filter(Boolean).join(' // ') || 'ninguno').slice(0, 300));
  const H = rows[hi].map(nh), col = (...ns) => { for (const n of ns) { const i = H.findIndex(h => h === n); if (i >= 0) return i; } for (const n of ns) { const i = H.findIndex(h => h.indexOf(n) === 0); if (i >= 0) return i; } return -1; };
  const cF = col('FOLIO', 'N FOLIO', 'NUMERO'), cD = col('FECHA', 'EMISION'), cR = col('RUT'), cV = col('DIGITO', 'DV'), cN = col('NOMBRE', 'RAZON SOCIAL', 'CLIENTE'), cT = col('TOTAL', 'MONTO TOTAL', 'MONTO'), cE = col('ESTADO'), cC = col('DIAS CREDITO', 'DIAS PAGO', 'DIAS'), cO = col('OTROS', 'OBSERVACION', 'NOTA');
  const falta = [['Folio', cF], ['Fecha', cD], ['Nombre', cN], ['Total', cT], ['Estado', cE]].filter(x => x[1] < 0).map(x => x[0]);
  if (falta.length) throw new Error('Faltan columnas en la hoja «' + nombre + '»: ' + falta.join(', ') + '. Encabezados que encontré: ' + rows[hi].filter(c => c !== '').join(' | ').slice(0, 300));
  const fec = v => { if (v instanceof Date) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
    if (typeof v === 'number') return serialAFecha(v); return isoFecha(v); };
  const cli = {}, facturas = []; let hasta = '';
  rows.slice(hi + 1).forEach(r => {
    const nombre = String(r[cN] || '').trim(), est = String(r[cE] || '').trim().toUpperCase(); if (!nombre || !est) return;
    const f = fec(r[cD]), total = Math.round(Number(r[cT]) || 0); if (f > hasta) hasta = f;
    const rut = r[cR] ? String(r[cR]).replace(/\D/g, '') + (cV >= 0 && r[cV] !== '' ? '-' + r[cV] : '') : '';
    const o = cli[nombre] = cli[nombre] || { cliente: nombre, rut, pagadas_n: 0, pagadas_monto: 0, _d: 0, _dn: 0 };
    if (est === 'PENDIENTE') facturas.push({ cliente: nombre, rut, folio: String(r[cF]), fecha: f, total, nota: cO >= 0 ? String(r[cO] || '').trim() : '' });
    else if (est === 'PAGADA' || est === 'PAGADO') { o.pagadas_n++; o.pagadas_monto += total; const d = cC >= 0 ? Number(r[cC]) : NaN; if (d > 0) { o._d += d; o._dn++; } }
  });
  const clientes = Object.keys(cli).map(k => { const o = cli[k]; return { cliente: o.cliente, rut: o.rut, pagadas_n: o.pagadas_n, pagadas_monto: o.pagadas_monto, dias_prom: o._dn ? o._d / o._dn : 0 }; })
    .filter(c => c.pagadas_n || facturas.some(f => f.cliente === c.cliente));
  return { facturas, clientes, hasta };
}
function pintarSuperCred(m, sc) {
  const box = $('#scr', m); if (!box) return;
  const edita = !/^(GERENCIA)$/.test(S.sess.rol || '');
  const dias = d => d > 60 ? 'bad' : d > 30 ? 'warn' : 'ok';
  const cab = `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><h3 style="margin:0" class="grow">Cobranza de supermercados</h3>${edita ? `<button class="btn ${sc && sc.cargado ? 'ghost' : 'cu'} sm" id="scu">${sc && sc.cargado ? 'Subir planilla nueva' : 'Subir planilla de cobranza'}</button><input type="file" id="scf" accept=".xlsx,.xls" hidden>` : ''}</div>`;
  if (!sc || !sc.cargado) { box.innerHTML = `<div class="card" style="margin-top:14px">${cab}<p class="muted" style="margin:8px 0 0">Aún no se sube la planilla de cobranza. Súbela para ver cuánto debe cada supermercado y desde cuándo.</p></div>`; }
  else box.innerHTML = `<div class="card" style="margin-top:14px">${cab}
    <div class="muted" style="margin:4px 0 10px">Planilla cargada ${esc(fcorta(String(sc.cargado).slice(0, 10)))}${sc.cargadoPor ? ' por ' + esc(sc.cargadoPor) : ''}${sc.hasta ? ' · facturas hasta el ' + esc(fcorta(sc.hasta)) : ''}</div>
    <div class="kpis"><div><span>Pendiente de pago</span><b>${clp(sc.total)}</b><small>${sc.facturas} factura${sc.facturas === 1 ? '' : 's'}</small></div>
      <div><span>Con más de 60 días</span><b>${clp(sc.mas60)}</b></div></div>
    <div style="margin-top:10px">${sc.clientes.map(c => `<details class="cfac" style="display:block;margin-bottom:8px"><summary class="row" style="gap:10px;cursor:pointer">
      <span class="grow"><b>${esc(c.cliente)}</b><div class="muted">${c.pagadas_n ? 'Pagó ' + c.pagadas_n + ' facturas (' + clp(c.pagadas_monto) + ')' + (c.dias_prom ? ' · demora ' + Math.round(c.dias_prom) + ' días en pagar' : '') : 'Sin facturas pagadas en la planilla'}</div></span>
      ${c.pendiente ? `${c.mas60 ? '<span class="chip bad">' + clp(c.mas60) + ' sobre 60 días</span>' : ''}<b>${clp(c.pendiente)}</b>` : '<span class="chip ok">Al día</span>'}</summary>
      ${c.facturas.length ? `<div class="tw" style="margin-top:8px"><table><thead><tr><th>Factura</th><th>Emitida</th><th class="r">Total</th><th>Días</th><th>Nota</th></tr></thead><tbody>${c.facturas.map(f => `<tr><td>${esc(f.folio)}</td><td>${fcorta(f.fecha)}</td><td class="r">${clp(f.total)}</td><td><span class="chip ${dias(f.dias)}">${f.dias}</span></td><td>${esc(f.nota)}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>`).join('')}</div></div>`;
  const b = $('#scu', box), fi = $('#scf', box);
  if (b) b.onclick = () => fi.click();
  if (fi) fi.onchange = async () => { const f = fi.files[0]; if (!f) return; b.disabled = true; const t0 = b.textContent; b.textContent = 'Leyendo…';
    try { await cargarXLSX(); const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true }), d = leerCobranzaSuper(wb);
      b.textContent = 'Guardando…'; const r = await api('cargarSuperCreditos', S.sess.token, d);
      toast('Listo: ' + r.facturas + ' facturas pendientes en ' + r.clientes + ' clientes'); ir(S.tab, true);
    } catch (e) { toast(e.message || 'No se pudo leer el archivo'); b.disabled = false; b.textContent = t0; } fi.value = ''; };
}
async function vCanal(m, canal) {
  if (canal === 'SUPERMERCADOS') return vSuper(m);
  const esSuper = canal === 'SUPERMERCADOS', hoy = hoyCL(), mes1 = hoy.slice(0, 8) + '01';
  const sumar = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const PER = { 7: ['7 días', () => [sumar(hoy, -6), hoy]], 30: ['30 días', () => [sumar(hoy, -29), hoy]], 90: ['90 días', () => [sumar(hoy, -89), hoy]],
    mes: ['Este mes', () => [mes1, hoy]], ant: ['Mes pasado', () => { const a = new Date(mes1 + 'T12:00:00'); a.setMonth(a.getMonth() - 1); return [a.toLocaleDateString('en-CA'), sumar(mes1, -1)]; }],
    rango: ['Elegir días', () => { let a = st.d0 || hoy, b = st.d1 || hoy; if (a > b) [a, b] = [b, a]; return [a, b]; }] };
  S.canal = S.canal || {}; const st = S.canal[canal] = S.canal[canal] || { p: 'mes', q: '' };
  const [d0, d1] = PER[st.p in PER ? st.p : 'mes'][1]();
  const [r, rd] = await Promise.all([api('getCanal', S.sess.token, canal, d0, d1), esSuper ? null : api('getDistDias', S.sess.token, d0, d1)]);
  const nombre = esSuper ? 'Supermercados' : 'Distribuidores', kgf = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('es-CL') + ' kg';
  const pctC = r.venta > 0 ? Math.round(r.formas.credito / Math.max(1, r.formas.efectivo + r.formas.transferencia + r.formas.cheque + r.formas.credito) * 100) : 0;
  const dif = r.kilos.facturados - r.kilos.despachados;
  render(m, `<h2>${nombre}</h2>
    
    <div id="bsc"></div>
    <div class="seg" id="cp" style="margin-bottom:12px">${Object.keys(PER).filter(k => k !== 'rango' || !esSuper).map(k => `<button type="button" data-p="${k}" class="${k === st.p ? 'on' : ''}">${PER[k][0]}</button>`).join('')}</div>
    ${st.p === 'rango' && !esSuper ? `<div class="row" style="gap:10px;flex-wrap:wrap;margin:-4px 0 12px;align-items:flex-end"><div><label class="f" for="cd0">Desde</label><input class="in" id="cd0" type="date" max="${hoy}" value="${d0}"></div><div><label class="f" for="cd1">Hasta</label><input class="in" id="cd1" type="date" max="${hoy}" value="${d1}"></div></div>` : ''}
    ${rd ? distResumenHtml(rd) : ''}
    <div class="kpis"><div><span>Venta neta</span><b>${clp(r.venta)}</b><small>${r.docs} documento${r.docs === 1 ? '' : 's'} · ${r.nClientes} cliente${r.nClientes === 1 ? '' : 's'}</small></div>
      <div><span>Debe hoy</span><b>${clp(r.deuda)}</b><small>${r.vencida ? clp(r.vencida) + ' vencido' : 'nada vencido'}</small></div>
      <div><span>Ticket promedio</span><b>${clp(r.ticket)}</b><small>por documento</small></div>
      <div><span>Kilos facturados</span><b>${kgf(r.kilos.facturados)}</b><small>salieron ${kgf(r.kilos.despachados)}${r.kilos.salida ? (Math.abs(dif) > 0.5 ? ' · dif. ' + (dif > 0 ? '+' : '') + kgf(dif) : ' · calza') : ''}</small></div></div>
    ${r.sinDetallar ? `<div class="alert warn">${r.sinDetallar} documento${r.sinDetallar === 1 ? '' : 's'} aún sin detallar la forma de pago: por eso el desglose de abajo puede quedar corto.</div>` : ''}
    <h3>Cómo pagaron (lo ya detallado)</h3>
    <div class="kpis"><div><span>Efectivo</span><b>${clp(r.formas.efectivo)}</b></div><div><span>Transferencia</span><b>${clp(r.formas.transferencia)}</b></div>
      <div><span>Cheque</span><b>${clp(r.formas.cheque)}</b></div><div><span>Crédito</span><b>${clp(r.formas.credito)}</b><small>${pctC}% del total</small></div></div>
    <h3>Por cliente</h3>
    <input class="in" id="cq" placeholder="Buscar cliente o RUT" value="${esc(st.q)}" style="max-width:360px;margin-bottom:8px">
    <div id="cl"></div>
    <h3>Qué compraron</h3>
    ${r.productos.length ? `<div class="tw"><table><thead><tr><th>Producto</th><th class="r">Cantidad</th><th class="r">Monto</th></tr></thead><tbody>${r.productos.map(x => `<tr><td>${esc(x.producto)}</td><td class="r">${x.unidad === 'KG' ? kgf(x.cantidad) : x.cantidad.toLocaleString('es-CL') + (x.unidad ? ' un' : '')}</td><td class="r">${clp(x.total)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Sin productos facturados en el período.</div>'}
    <h3>Lo que salió de bodega</h3>
    ${r.kilos.porDestino.length ? `<div class="tw"><table><thead><tr><th>${esSuper ? 'Destino' : 'Distribuidor'}</th><th class="r">Salió</th><th class="r">Volvió</th><th class="r">Neto</th></tr></thead><tbody>${r.kilos.porDestino.map(x => `<tr><td>${esc(x.nombre)}</td><td class="r">${kgf(x.salida)}</td><td class="r">${kgf(x.retorno)}</td><td class="r">${kgf(x.salida - x.retorno)}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">Solo productos por kilo, según lo que anota el bodeguero en Despacho.</p>` : '<div class="empty">No hay salidas anotadas en Despacho para este período.</div>'}`);
  const norm = t => normBus(t || '');
  const lista = () => {
    const xs = r.clientes.filter(c => !st.q || norm(c.cliente + ' ' + c.rut).indexOf(norm(st.q)) >= 0);
    $('#cl').innerHTML = xs.length ? xs.map(c => `<details class="cfac" style="display:block;margin-bottom:8px"><summary class="row" style="gap:10px;cursor:pointer">
        <span class="grow"><b>${esc(c.cliente)}</b> <span class="muted">${esc(c.rut)}</span><div class="muted">${c.docs} doc. · última compra ${fcorta(c.ultima)}${c.nc ? ' · NC ' + clp(c.nc) : ''}</div></span>
        ${c.vencida ? '<span class="chip bad">Vencido ' + clp(c.vencida) + '</span>' : c.deuda ? '<span class="chip warn">Debe ' + clp(c.deuda) + '</span>' : '<span class="chip ok">Al día</span>'}<b>${clp(c.venta)}</b></summary>
        <div class="tw" style="margin-top:8px"><table><thead><tr><th>Fecha</th><th>Documento</th><th class="r">Total</th><th>Crédito</th></tr></thead><tbody>${c.documentos.map(d => `<tr><td>${fcorta(d.fecha)}</td><td>${esc(d.tipo)} ${esc(d.folio)}</td><td class="r">${clp(d.total)}</td><td>${d.total < 0 ? '<span class="chip ok">Baja el crédito</span>' : '<span class="chip warn">Fue a crédito</span>' + (/contado/i.test(d.condicion || '') ? ' <span class="muted">(Mi DTE decía contado)</span>' : '')}</td></tr>`).join('')}</tbody></table></div></details>`).join('')
      : '<div class="empty">No hay ventas en este período.</div>';
  };
  if (!esSuper) pintarBoletasSinCliente($('#bsc', m));
  lista();
  $('#cq').oninput = e => { st.q = e.target.value; lista(); };
  $('#cp').onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; st.p = b.dataset.p; if (st.p === 'rango' && !st.d0) { st.d0 = d0; st.d1 = d1; } ir(S.tab, true); };
  const f0 = $('#cd0', m), f1 = $('#cd1', m);
  if (f0 && f1) f0.onchange = f1.onchange = () => { if (!f0.value || !f1.value) return; st.d0 = f0.value; st.d1 = f1.value; ir(S.tab, true); };
  if (rd) {
    const bx = $('#ddX', m); if (bx) bx.onclick = async () => { const fin = botonOcupado(bx, 'Armando…'); try { await cargarXLSX(); descargarDistDias(rd); toast('Excel descargado'); } catch (e) { toast(e.message || 'No se pudo armar el Excel', true); } finally { fin(); } };
    const bd = $('#ddD', m); if (bd) bd.onclick = () => abrirDetalleDist(rd, () => ir(S.tab, true));
  }
}

/* ===== Distribuidores: resumen de ventas por día y detalle de la forma de pago folio por folio ===== */
const DD_DIA = f => new Date(f + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '');
function distResumenHtml(rd) {
  const t = rd.total, un = rd.dias.length === 1;
  const fila = (a, b, x) => `<tr><td>${a}</td><td class="r">${x.docs}</td><td class="r">${clp(x.bruto)}</td><td class="r">${x.nc ? '− ' + clp(x.nc) : '—'}</td><td class="r"><b>${clp(x.neto)}</b></td></tr>`;
  return `<div class="card" style="margin:0 0 14px"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><span class="grow"><b>Resumen de ventas</b><div class="muted">${un ? 'Del ' + fcorta(rd.desde) : 'Del ' + fcorta(rd.desde) + ' al ' + fcorta(rd.hasta)} · montos con IVA</div></span>
      <button class="btn ghost sm" id="ddX" type="button">Descargar Excel</button></div>
    ${rd.dias.length ? `<div class="tw" style="margin-top:8px"><table><thead><tr><th>Día</th><th class="r">Docs</th><th class="r">Facturado</th><th class="r">Notas de crédito</th><th class="r">Venta neta</th></tr></thead><tbody>
      ${rd.dias.map(x => fila(DD_DIA(x.fecha) + ' ' + fcorta(x.fecha), '', x)).join('')}
      <tr style="font-weight:700;border-top:2px solid var(--line)"><td>Total</td><td class="r">${t.docs}</td><td class="r">${clp(t.bruto)}</td><td class="r">${t.nc ? '− ' + clp(t.nc) : '—'}</td><td class="r">${clp(t.neto)}</td></tr></tbody></table></div>
      <details class="mas" style="margin-top:8px"><summary>Por distribuidor</summary><div class="tw"><table><thead><tr><th>Distribuidor</th><th class="r">Docs</th><th class="r">Facturado</th><th class="r">Notas de crédito</th><th class="r">Venta neta</th></tr></thead><tbody>
      ${rd.distribuidores.map(x => fila(esc(x.tarjeta), '', x)).join('')}</tbody></table></div></details>` : '<div class="empty" style="margin-top:8px">No hay ventas a distribuidores en este período.</div>'}
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid var(--line-2)"><span class="grow"><b>Forma de pago de cada folio</b><div class="muted">${rd.porDetallar ? rd.porDetallar + ' folio' + (rd.porDetallar === 1 ? '' : 's') + ' sin detallar' : 'Todos los folios están detallados'} · solo es un registro, la deuda baja con Cobranza</div></span>
      ${S.sess.rol !== 'GERENCIA' ? '<button class="btn cu sm" id="ddD" type="button">Detallar folios</button>' : ''}</div></div>`;
}
function descargarDistDias(rd) {
  const sn = x => Math.round(x / 1.19), T = (f, v) => f ? { t: 'n', f, v, z: '#,##0' } : { t: 'n', v, z: '#,##0' };
  const n = rd.dias.length;
  // hoja 1: por día
  const a = [['Día', 'Fecha', 'Documentos', 'Facturado (con IVA)', 'Notas de crédito', 'Venta neta (con IVA)', 'Venta neta (sin IVA)']];
  rd.dias.forEach((x, i) => { const r = i + 2; a.push([DD_DIA(x.fecha), fcorta(x.fecha), x.docs, T(null, x.bruto), T(null, -x.nc), T('D' + r + '+E' + r, x.neto), T('ROUND(F' + r + '/1.19,0)', sn(x.neto))]); });
  const u = n + 1, t = rd.total; a.push(['TOTAL', '', { t: 'n', f: 'SUM(C2:C' + u + ')', v: t.docs }, T('SUM(D2:D' + u + ')', t.bruto), T('SUM(E2:E' + u + ')', -t.nc), T('SUM(F2:F' + u + ')', t.neto), T('SUM(G2:G' + u + ')', rd.dias.reduce((q, x) => q + sn(x.neto), 0))]);
  const w1 = XLSX.utils.aoa_to_sheet(a); w1['!cols'] = [7, 11, 12, 20, 16, 20, 20].map(wch => ({ wch })); w1['!freeze'] = { xSplit: 0, ySplit: 1 };
  // hoja 2: distribuidor × día (venta neta con IVA)
  const L = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const b = [['Distribuidor'].concat(rd.dias.map(x => DD_DIA(x.fecha) + ' ' + fcorta(x.fecha)), ['TOTAL'])];
  rd.distribuidores.forEach((d, i) => { const r = i + 2; b.push([d.tarjeta].concat(rd.dias.map(x => T(null, Math.round(x.por[d.tarjeta] || 0))), [T('SUM(B' + r + ':' + L(n) + r + ')', d.neto)])); });
  const ub = rd.distribuidores.length + 1; b.push(['TOTAL'].concat(rd.dias.map((x, j) => T('SUM(' + L(j + 1) + '2:' + L(j + 1) + ub + ')', x.neto)), [T('SUM(' + L(n + 1) + '2:' + L(n + 1) + ub + ')', t.neto)]));
  const w2 = XLSX.utils.aoa_to_sheet(b); w2['!cols'] = [{ wch: 26 }].concat(rd.dias.map(() => ({ wch: 13 })), [{ wch: 14 }]); w2['!freeze'] = { xSplit: 1, ySplit: 1 };
  // hoja 3: cada documento
  const fp = d => d.nc ? 'Nota de crédito' : !d.pagos.length ? 'Sin detallar' : d.pagos.map(p => (p.forma === 'TRANSFERENCIA' ? 'Transferencia ' + p.banco : FL[p.forma] || p.forma) + (d.pagos.length > 1 ? ' ' + clp(p.monto) : '')).join(' + ');
  const c = [['Fecha', 'Documento', 'Folio', 'Distribuidor', 'Cliente', 'RUT', 'Total', 'Forma de pago (registro)']];
  rd.docs.forEach(d => c.push([fcorta(d.fecha), d.tipo, d.folio, d.tarjeta, d.cliente, d.rut, T(null, d.total), fp(d)]));
  const w3 = XLSX.utils.aoa_to_sheet(c); w3['!cols'] = [10, 18, 9, 18, 36, 13, 13, 30].map(wch => ({ wch })); w3['!freeze'] = { xSplit: 0, ySplit: 1 };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, w1, 'POR DIA'); XLSX.utils.book_append_sheet(wb, w2, 'POR DISTRIBUIDOR'); XLSX.utils.book_append_sheet(wb, w3, 'DETALLE');
  XLSX.writeFile(wb, 'Ventas distribuidores ' + rd.desde + (rd.hasta !== rd.desde ? ' a ' + rd.hasta : '') + '.xlsx');
}
function abrirDetalleDist(rd, alCerrar) {
  const docs = rd.docs.filter(d => !d.nc), sel = {}, cheques = {}; let filtro = 'pend', q = '', abierto = null, tocado = false;
  const OPC = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque'], ['CREDITO', 'Crédito']];
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Detallar folios de distribuidores"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Detallar folios de distribuidores</div>
    <p class="muted" style="margin:4px 0 10px">Elige cómo pagó cada folio. Es solo un registro: la deuda del distribuidor no cambia, baja cuando se cobra en Cobranza.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px"><div class="seg" id="ddf"><button type="button" data-f="pend" class="on">Por detallar</button><button type="button" data-f="todos">Todos</button></div>
      <input class="in grow" id="ddq" placeholder="Buscar distribuidor, folio o RUT" autocomplete="off" style="min-width:160px"></div>
    <div id="ddl"></div><div class="muted" id="ddr" style="margin-top:10px"></div></div>
    <div class="foot"><button class="btn ghost" id="cx">Cerrar</button><button class="btn cu grow" id="ok"></button></div></div>`;
  document.body.appendChild(ov);
  const norm = t => normBus(t || '');
  const etiq = d => !d.pagos.length ? '' : d.pagos.length > 1 ? 'Varias formas' : d.pagos[0].forma === 'TRANSFERENCIA' ? 'Transferencia ' + d.pagos[0].banco : (FL[d.pagos[0].forma] || d.pagos[0].forma);
  const visibles = () => docs.filter(d => (filtro === 'todos' || d.estado !== 'DETALLADO' || sel[d.folio_key]) && (!q || norm([d.cliente, d.tarjeta, d.folio, d.rut].join(' ')).includes(norm(q))));
  const pintar = () => {
    const xs = visibles(); let dia = '';
    $('#ddl', ov).innerHTML = xs.length ? xs.map(d => { const s = sel[d.folio_key], k = esc(d.folio_key);
      const cab = d.fecha !== dia ? `<div class="muted" style="font-weight:700;margin:12px 0 2px">${DD_DIA(d.fecha)} ${fcorta(d.fecha)}</div>` : ''; dia = d.fecha;
      return cab + `<div class="ddrow" data-k="${k}" style="padding:10px 0;border-bottom:1px solid var(--line-2)">
        <div class="row" style="gap:8px;align-items:flex-start;flex-wrap:wrap"><div class="grow"><b>${esc(d.tarjeta)}</b> <span class="muted">${esc(d.tipo)} ${esc(d.folio)}</span><div class="muted">${esc(d.cliente)}</div></div>
          <div style="text-align:right"><b>${clp(d.total)}</b>${!s && etiq(d) ? `<div><span class="chip ${d.pagos.length === 1 && d.pagos[0].forma === 'CREDITO' ? 'warn' : 'ok'}">${esc(etiq(d))}</span></div>` : ''}</div></div>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${OPC.map(o => `<button type="button" class="btn sm ${s && s[0] === o[0] ? 'cu' : 'ghost'}" data-o="${o[0]}">${o[1]}</button>`).join('')}</div>
        ${s && s[0] === 'TRANSFERENCIA' ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><span class="muted">¿A qué banco?</span>${S.cat.bancos.map(b => `<button type="button" class="btn sm ${s[1] === b ? 'cu' : 'ghost'}" data-b="${esc(b)}">${esc(b)}</button>`).join('')}</div>` : ''}
        ${s && s[0] === 'CHEQUE' ? `<div class="vch" data-k="${k}" style="margin-top:6px">${camposCheque(cheques[d.folio_key], 'dd' + d.folio_key)}</div>` : ''}</div>`; }).join('')
      : `<div class="empty">${filtro === 'pend' ? 'No quedan folios por detallar en este período.' : 'No hay folios con ese filtro.'}</div>`;
    $$('.vch .cheque', ov).forEach(avisoTipoCheque);
    const n = Object.keys(sel).length; $('#ok', ov).disabled = !n; $('#ok', ov).innerHTML = n ? `Guardar ${n} folio${n > 1 ? 's' : ''}` : 'Elige la forma de pago';
    const pend = docs.filter(d => d.estado !== 'DETALLADO').length; $('#ddr', ov).textContent = pend ? pend + ' folio' + (pend === 1 ? '' : 's') + ' por detallar en el período' : 'Todos los folios del período están detallados';
  };
  $('#ddf', ov).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filtro = b.dataset.f; $$('#ddf button', ov).forEach(x => x.classList.toggle('on', x === b)); pintar(); };
  $('#ddq', ov).oninput = e => { q = e.target.value; pintar(); };
  $('#ddl', ov).onclick = e => {
    const row = e.target.closest('.ddrow'); if (!row) return; const k = row.dataset.k, d = docs.find(x => x.folio_key === k);
    const o = e.target.closest('[data-o]'); if (o) { if (sel[k] && sel[k][0] === o.dataset.o) delete sel[k]; else sel[k] = [o.dataset.o, '']; tocado = true; pintar();
      if (sel[k] && sel[k][0] === 'CHEQUE') { const sb = $('.vch[data-k="' + k + '"] [data-c="banco"]', ov); if (sb) { sb.scrollIntoView({ block: 'center' }); sb.focus(); } } return; }
    const b = e.target.closest('[data-b]'); if (b && sel[k]) { sel[k][1] = b.dataset.b; try { localStorage.setItem('rn_banco_' + S.sess.usuario, b.dataset.b); } catch (x) {} pintar(); }
  };
  $('#ddl', ov).addEventListener('input', e => { const c = e.target.closest('.vch'); if (c) cheques[c.dataset.k] = leerCheque(c).datos; });
  $('#ddl', ov).addEventListener('change', e => { const c = e.target.closest('.vch'); if (c) cheques[c.dataset.k] = leerCheque(c).datos; });
  const cerrar = () => { cerrarHoja(ov); if (tocado && alCerrar) alCerrar(); };
  $('#cx', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  $('#ok', ov).onclick = async e => {
    const ks = Object.keys(sel), items = [];
    for (const k of ks) { const d = docs.find(x => x.folio_key === k), s = sel[k];
      if (s[0] === 'TRANSFERENCIA' && !s[1]) { toast('Folio ' + d.folio + ': elige el banco de la transferencia.', true); const r = $('.ddrow[data-k="' + k + '"]', ov); if (r) r.scrollIntoView({ block: 'center' }); return; }
      let linea = { forma: s[0], banco: s[1] || '', monto: d.total };
      if (s[0] === 'CHEQUE') { const r = leerCheque($('.vch[data-k="' + k + '"]', ov)); if (r.error) { toast('Folio ' + d.folio + ': ' + r.error.toLowerCase(), true); const c = $('.vch[data-k="' + k + '"]', ov); if (c) c.scrollIntoView({ block: 'center' }); return; } cheques[k] = r.datos; linea = Object.assign(linea, r.datos); }
      items.push({ fecha: d.fecha, folio_key: k, pagos: [linea] }); }
    const fin = botonOcupado(e.target, 'Guardando…'); let bien = 0; const malos = [];
    try {
      for (let i = 0; i < items.length; i += 100) {
        const lote = items.slice(i, i + 100), r = await api('guardarDetalleDist', S.sess.token, lote);
        lote.forEach((it, j) => { const ri = (r.resultados || [])[j], d = docs.find(x => x.folio_key === it.folio_key);
          if (ri && ri.ok) { bien++; d.estado = 'DETALLADO'; d.pagos = it.pagos.map(p => ({ forma: p.forma, banco: p.banco || '', monto: p.monto })); const o = rd.docs.find(x => x.folio_key === it.folio_key); if (o) { o.estado = d.estado; o.pagos = d.pagos; } delete sel[it.folio_key]; }
          else malos.push('Folio ' + d.folio + ': ' + ((ri && ri.error) || 'no se pudo guardar')); }); }
      rd.porDetallar = rd.docs.filter(x => !x.nc && x.estado !== 'DETALLADO').length; olvidarCache(false);
      if (bien) { tocado = true; toast(bien + ' folio' + (bien === 1 ? '' : 's') + ' guardado' + (bien === 1 ? '' : 's')); }
      if (malos.length) toast(malos.slice(0, 2).join(' · ') + (malos.length > 2 ? ' · y ' + (malos.length - 2) + ' más' : ''), true);
    } catch (x) {} finally { fin(); pintar(); }
  };
  pintar();
}

/** v260: «CLIENTE BOLETA» de oficina/bodega: se asigna cada boleta a un distribuidor (queda en su crédito). */
async function pintarBoletasSinCliente(box) {
  if (!box || S.sess.rol === 'GERENCIA') return;
  let r; try { r = await api('listarBoletasSinCliente', S.sess.token); } catch (e) { return; }
  if (!r || !r.boletas.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="card" style="margin:0 0 12px;border-left:4px solid var(--cu,#C2571A)"><div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
    <span class="grow"><b>${r.boletas.length} boleta${r.boletas.length === 1 ? '' : 's'} sin cliente</b><div class="muted">Salen como «CLIENTE BOLETA». Si son de un distribuidor, asígnalas para que queden en su crédito.</div></span>
    <button class="btn cu sm" id="bscB" type="button">Asignar</button></div></div>`;
  $('#bscB', box).onclick = () => abrirBoletasSinCliente(r, () => pintarBoletasSinCliente(box));
}
function abrirBoletasSinCliente(r, alCerrar) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Boletas sin cliente"><div class="grip"></div><div class="body">
    <div style="font-weight:700;font-size:19px">Boletas sin cliente</div>
    <p class="muted" style="margin:2px 0 8px">Toca la boleta y elige a qué distribuidor corresponde. Las que no son de un distribuidor se dejan como están (venta en bodega).</p>
    <div id="bsl" style="max-height:56vh;overflow:auto"></div>
    <div class="row" style="margin-top:10px"><button class="btn ghost" id="bsX" type="button">Cerrar</button></div></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => { cerrarHoja(ov); if (alCerrar) alCerrar(); }; $('#bsX', ov).onclick = cerrar; ov.onclick = e => { if (e.target === ov) cerrar(); };
  const lista = $('#bsl', ov);
  const pintar = () => {
    lista.innerHTML = r.boletas.length ? r.boletas.map((b, i) => `<div class="row" style="gap:8px;padding:8px 0;border-bottom:1px solid #eee;flex-wrap:wrap;align-items:center">
      <span class="grow"><b>Boleta ${esc(b.folio)}</b> <span class="muted">${fcorta(b.fecha)}</span></span><b>${clp(b.total)}</b>
      <select class="in" data-i="${i}" style="width:auto;max-width:190px"><option value="">Asignar a…</option>${r.distribuidores.map((d, j) => `<option value="${j}">${esc(d.tarjeta)}</option>`).join('')}</select></div>`).join('')
      : '<div class="empty">Listo: no quedan boletas sin cliente.</div>';
  };
  lista.onchange = async e => {
    const sel = e.target.closest('select'); if (!sel || sel.value === '') return;
    const b = r.boletas[Number(sel.dataset.i)], d = r.distribuidores[Number(sel.value)]; sel.disabled = true;
    try { await api('asignarClienteDoc', S.sess.token, b.folio_key, d.nombre, d.rut); r.boletas.splice(r.boletas.indexOf(b), 1); olvidarCache(false); purgarListas(); toast('Boleta ' + b.folio + ' → ' + d.tarjeta); pintar(); }
    catch (x) { sel.disabled = false; sel.value = ''; toast(x.message || 'No se pudo asignar', true); }
  };
  pintar();
}


/* ===== v424: CLIENTES DE HELADOS (base de la ruta, unida por RUT con la razón social del DTE) ===== */
const HEL_DIAS = [['LU', 'Lun'], ['MA', 'Mar'], ['MI', 'Mié'], ['JU', 'Jue'], ['VI', 'Vie'], ['SA', 'Sáb'], ['DO', 'Dom']];
function csvFilas(txt) {                         // CSV con ; y comillas
  txt = String(txt).replace(/^\uFEFF/, ''); const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const filas = []; let f = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) { const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { f.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; f.push(c); c = ''; if (f.some(x => x !== '')) filas.push(f); f = []; }
    else c += ch; }
  f.push(c); if (f.some(x => x !== '')) filas.push(f); return filas;
}
function leerClientesHelados(txt) {
  const filas = csvFilas(txt), norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const hi = filas.findIndex(r => r.some(x => norm(x) === 'rut') && r.some(x => norm(x) === 'nombre')); if (hi < 0) throw new Error('No parece el archivo «asignación por cliente»: no encuentro las columnas RUT y Nombre.');
  const h = filas[hi].map(norm), col = n => h.indexOf(norm(n)), g = (r, n) => { const i = col(n); return i < 0 ? '' : String(r[i] || '').trim(); };
  const dd = ['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo'];
  return filas.slice(hi + 1).filter(r => g(r, 'Nombre') && r.length > 3).map(r => ({ cod: g(r, 'Cod cliente'), rut: g(r, 'RUT'), nombre: g(r, 'Nombre'), sucursal: g(r, 'Sucursal'), direccion: g(r, 'Direccion'), comuna: g(r, 'Comuna'), ruta: g(r, 'Ruta'), vendedor: g(r, 'Vendedor'), fono: g(r, 'Fono'), contacto: g(r, 'Contacto'),
    dias: HEL_DIAS.filter((d, i) => g(r, 'Visita ' + dd[i]) !== '').map(d => d[0]) }));
}
async function vClientesHelados(m) {
  const r = await api('getClientesHelados', S.sess.token), puede = S.sess.rol !== 'GERENCIA', xs = r.clientes;
  const rutas = Array.from(new Set(xs.map(c => c.ruta.trim()).filter(Boolean))).sort(), vends = Array.from(new Set(xs.map(c => c.vend).filter(Boolean))).sort();
  const sinT = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const nombre = c => c.razon || c.nombre, nDte = xs.filter(c => c.razon).length;
  const ruts = new Set(xs.filter(c => c.rut).map(c => c.rut)), rutsDte = new Set(xs.filter(c => c.rut && c.razon).map(c => c.rut));
  S.hcR = S.hcR || ''; S.hcD = S.hcD || ''; S.hcV = S.hcV || '';
  render(m, `<h2>Clientes de helados</h2>
    ${puede ? `<div class="row" style="margin:6px 0 10px"><label class="bt" for="hcF" style="cursor:pointer">${xs.length ? 'Actualizar la base de clientes' : 'Cargar la base de clientes'}</label><input type="file" id="hcF" accept=".csv,text/csv" hidden>${r.cargado ? `<span class="muted" style="margin-left:10px">Cargada el ${esc(r.cargado.slice(0, 10))}${r.cargadoPor ? ' por ' + esc(r.cargadoPor) : ''}</span>` : ''}</div><div id="hcP"></div>` : ''}
    ${xs.length ? `<div class="kpis"><div><span>Locales</span><b>${xs.length}</b></div><div><span>Clientes (por RUT)</span><b>${ruts.size}</b></div><div class="${rutsDte.size < ruts.size ? '' : 'ok'}"><span>Con razón social del DTE</span><b>${rutsDte.size}</b><small>${ruts.size - rutsDte.size} aún no aparecen en Mi DTE</small></div><div><span>Deben</span><b>${clp(xs.reduce((a, c, i, l) => a + (l.findIndex(z => z.rut && z.rut === c.rut) === i ? c.deuda : 0), 0))}</b></div></div>
    <div class="row" style="margin:8px 0;gap:8px;flex-wrap:wrap"><input class="in" id="hcQ" placeholder="Buscar nombre, RUT o dirección" style="flex:1;min-width:200px">
      <select class="in" id="hcRu" style="width:auto"><option value="">Todas las rutas</option>${rutas.map(x => `<option ${S.hcR === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <select class="in" id="hcDi" style="width:auto"><option value="">Cualquier día</option>${HEL_DIAS.map(d => `<option value="${d[0]}" ${S.hcD === d[0] ? 'selected' : ''}>Visita ${d[1]}</option>`).join('')}</select>
      ${vends.length > 1 ? `<select class="in" id="hcVe" style="width:auto"><option value="">Todos los vendedores</option>${vends.map(x => `<option ${S.hcV === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : ''}</div>
    <div id="hcT"></div>` : '<p class="muted">Todavía no hay clientes cargados. Sube el archivo «asignación por cliente» (CSV).</p>'}`);
  const tabla = () => { const q = sinT($('#hcQ', m).value), ru = $('#hcRu', m).value, di = $('#hcDi', m).value, ve = $('#hcVe', m) ? $('#hcVe', m).value : ''; S.hcR = ru; S.hcD = di; S.hcV = ve;
    const l = xs.filter(c => (!ru || c.ruta.trim() === ru) && (!di || c.dias.indexOf(di) >= 0) && (!ve || c.vend === ve) && (!q || sinT([nombre(c), c.nombre, c.rutFmt, c.rut, c.dir, c.suc, c.comuna].join(' ')).includes(q)));
    $('#hcT', m).innerHTML = l.length ? `<table class="t"><thead><tr><th>Cliente</th><th>RUT</th><th>Local</th><th>Comuna</th><th>Ruta</th><th>Visita</th><th class="m">Debe</th></tr></thead><tbody>${l.map(c => `<tr><td><b>${esc(nombre(c))}</b>${c.razon && sinT(c.razon) !== sinT(c.nombre) ? `<br><small class="muted">En la ruta: ${esc(c.nombre)}</small>` : ''}${!c.razon && c.rut ? '<br><small class="muted">Aún no está en Mi DTE</small>' : ''}</td><td style="white-space:nowrap">${esc(c.rutFmt) || '<span class="muted">sin RUT</span>'}</td><td style="white-space:normal">${esc(c.suc && c.suc !== 'Dirección principal' ? c.suc + ' · ' : '')}${esc(c.dir)}</td><td>${esc(c.comuna)}</td><td>${esc(c.ruta)}</td><td>${c.dias.length ? c.dias.map(d => HEL_DIAS.find(z => z[0] === d)[1]).join(', ') : '<span class="muted">—</span>'}</td><td class="m">${c.deuda ? clp(c.deuda) : '—'}</td></tr>`).join('')}</tbody></table><p class="muted">${l.length} de ${xs.length} locales</p>` : '<p class="muted">Ningún cliente coincide.</p>'; };
  if (xs.length) { ['#hcQ', '#hcRu', '#hcDi', '#hcVe'].forEach(s => { const e = $(s, m); if (e) e.oninput = e.onchange = tabla; }); tabla(); }
  const fi = $('#hcF', m);
  if (fi) fi.onchange = async () => { const f = fi.files[0]; if (!f) return; const box = $('#hcP', m);
    try { const filas = leerClientesHelados(await f.text()), pv = await api('cargarClientesHelados', S.sess.token, filas, false);
      box.innerHTML = `<div class="card"><b>Esto es lo que traería el archivo</b><p style="margin:6px 0">${pv.locales} locales de ${pv.ruts} clientes (por RUT). ${pv.enDte} ya tienen razón social en Mi DTE y ${pv.sinDte} aún no.${pv.sinRut ? ` ${pv.sinRut} sin RUT.` : ''}${pv.omitidos ? ` Se omitieron ${pv.omitidos} (pruebas o repetidos).` : ''}${pv.antes ? ` Reemplaza los ${pv.antes} que ya había.` : ''}</p><div class="row"><button class="bt" id="hcOk">Cargar</button> <button class="bt sec" id="hcNo">Cancelar</button></div></div>`;
      $('#hcNo', m).onclick = () => { box.innerHTML = ''; fi.value = ''; };
      $('#hcOk', m).onclick = async e => { e.target.disabled = true; try { await api('cargarClientesHelados', S.sess.token, filas, true); toast('Clientes cargados'); ir('clihel', true); } catch (er) { e.target.disabled = false; toast(er.message, true); } };
    } catch (er) { toast(er.message, true); fi.value = ''; } };
}
