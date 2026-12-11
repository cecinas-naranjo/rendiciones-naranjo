// ============================================================
// EXPORTAR A MYSQL — se pega como un ARCHIVO NUEVO en el mismo proyecto de Apps Script de la planilla
// (Archivos → + → Secuencia de comandos → pegar este código). Usa las funciones del APPS_SCRIPT.js (SCHEMA, valores_, normFecha_).
// Envía cada hoja al servidor nuevo (importar.php), en tandas. No modifica nada de la planilla.
// 1) Completa URL_IMPORTAR y CLAVE_MIGRACION (la misma que 'migracion_clave' de config.php del servidor).
// 2) Ejecuta exportarAMySQL. Si se corta por tiempo, vuelve a ejecutarla: sigue donde quedó. Ver → Registros muestra el avance.
// 3) Para empezar de cero: ejecuta reiniciarExportacion y luego exportarAMySQL.
// ============================================================
const URL_IMPORTAR = 'https://naranjo.lst.cl/importar.php';
const CLAVE_MIGRACION = 'PEGAR-AQUI-LA-CLAVE-DE-MIGRACION';
const TANDA_ = 400, LIMITE_MS_ = 5 * 60 * 1000;

function celdaExport_(h, v) {
  if (v instanceof Date) {
    if (h === 'fecha' || h === 'cheque_fecha' || h === 'fecha_gasto') return normFecha_(v);
    if (h === 'creado' || h === 'bloqueado_hasta') return v.toISOString();
    return Utilities.formatDate(v, CFG.TZ, 'yyyy-MM-dd HH:mm:ss');
  }
  if (h === 'fecha' && v !== '') return normFecha_(v);
  return v === '' ? null : v;
}
function exportarTabla_(t) {
  const head = SCHEMA[t], vals = valores_(t).filter(r => r.some(c => c !== '' && c !== null));
  const filas = vals.map(r => head.map((h, j) => celdaExport_(h, r[j])));
  let enviadas = 0, primera = true;
  do {
    const lote = filas.slice(enviadas, enviadas + TANDA_);
    const resp = UrlFetchApp.fetch(URL_IMPORTAR, { method: 'post', contentType: 'text/plain', muteHttpExceptions: true,
      payload: JSON.stringify({ clave: CLAVE_MIGRACION, tabla: t, cols: head, filas: lote, reemplazar: primera }) });
    let j; try { j = JSON.parse(resp.getContentText()); } catch (e) { throw new Error(t + ': el servidor respondió algo que no es JSON (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 200)); }
    if (!j.ok) throw new Error(t + ': ' + j.error);
    enviadas += lote.length; primera = false;
  } while (enviadas < filas.length);
  return filas.length;
}
function exportarAMySQL() {
  const ini = Date.now(), props = PropertiesService.getScriptProperties();
  const hechas = JSON.parse(props.getProperty('EXPORT_HECHAS') || '{}');
  const tablas = Object.keys(SCHEMA);
  for (const t of tablas) {
    if (hechas[t] !== undefined) continue;
    if (Date.now() - ini > LIMITE_MS_) { Logger.log('Se acabó el tiempo. Vuelve a ejecutar exportarAMySQL para seguir (faltan ' + tablas.filter(x => hechas[x] === undefined).join(', ') + ').'); return; }
    hechas[t] = exportarTabla_(t); props.setProperty('EXPORT_HECHAS', JSON.stringify(hechas));
    Logger.log(t + ': ' + hechas[t] + ' filas enviadas');
  }
  Logger.log('LISTO. Resumen: ' + JSON.stringify(hechas));
}
function reiniciarExportacion() { PropertiesService.getScriptProperties().deleteProperty('EXPORT_HECHAS'); Logger.log('Listo: la próxima ejecución empieza de cero.'); }
