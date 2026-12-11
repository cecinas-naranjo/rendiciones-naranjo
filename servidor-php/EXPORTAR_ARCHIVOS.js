// ============================================================
// EXPORTAR A ARCHIVOS (plan B) — pegar como ARCHIVO NUEVO en el proyecto de Apps Script de la planilla.
// No necesita que Google se conecte al servidor: deja los datos en archivos dentro de tu Drive
// (carpeta "Migracion Naranjo"), tú los descargas y los subes con la página https://naranjo.lst.cl/cargar.html
// Ejecutar: exportarAArchivos. No modifica nada de la planilla. Usa SCHEMA, valores_ y normFecha_ del APPS_SCRIPT.js.
// ============================================================
const PARTE_FILAS_ = 3000;

function celdaArch_(h, v) {
  if (v instanceof Date) {
    if (h === 'fecha' || h === 'cheque_fecha' || h === 'fecha_gasto') return normFecha_(v);
    if (h === 'creado' || h === 'bloqueado_hasta') return v.toISOString();
    return Utilities.formatDate(v, CFG.TZ, 'yyyy-MM-dd HH:mm:ss');
  }
  if (h === 'fecha' && v !== '') return normFecha_(v);
  return v === '' ? null : v;
}
function exportarAArchivos() {
  const it = DriveApp.getFoldersByName('Migracion Naranjo');
  while (it.hasNext()) it.next().setTrashed(true); // empieza de cero cada vez
  const carpeta = DriveApp.createFolder('Migracion Naranjo');
  const resumen = {};
  Object.keys(SCHEMA).forEach(t => {
    const head = SCHEMA[t], vals = valores_(t).filter(r => r.some(c => c !== '' && c !== null));
    const filas = vals.map(r => head.map((h, j) => celdaArch_(h, r[j])));
    const partes = Math.max(1, Math.ceil(filas.length / PARTE_FILAS_));
    for (let p = 0; p < partes; p++) {
      const obj = { tabla: t, cols: head, parte: p + 1, partes: partes, filas: filas.slice(p * PARTE_FILAS_, (p + 1) * PARTE_FILAS_) };
      carpeta.createFile(t + '_' + ('00' + (p + 1)).slice(-3) + '.json', JSON.stringify(obj), MimeType.PLAIN_TEXT);
    }
    resumen[t] = filas.length;
    Logger.log(t + ': ' + filas.length + ' filas (' + partes + ' archivo' + (partes > 1 ? 's' : '') + ')');
  });
  Logger.log('LISTO. Carpeta en tu Drive: ' + carpeta.getUrl());
  Logger.log('Resumen: ' + JSON.stringify(resumen));
}
