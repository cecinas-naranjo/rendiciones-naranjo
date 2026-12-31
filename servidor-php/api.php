<?php
// Rendiciones Naranjo — API (reemplaza al Apps Script). Misma forma de llamada:
//   POST  cuerpo {"fn":"nombre","args":[...]}  (text/plain)  →  {"ok":true,"data":...}  o  {"ok":false,"error":"..."}
mb_internal_encoding('UTF-8');
$rutaConfig = __DIR__ . '/config.php';
if (!file_exists($rutaConfig)) { header('Content-Type: application/json'); echo json_encode(['ok' => false, 'error' => 'Falta config.php en el servidor.']); exit; }
$CONFIG = require $rutaConfig;
date_default_timezone_set($CONFIG['zona_horaria'] ?? 'America/Santiago');
$MEMO = [];
require __DIR__ . '/lib/util.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/catalogo.php';
require __DIR__ . '/lib/dias.php';
require __DIR__ . '/lib/importar.php';
require __DIR__ . '/lib/detalle.php';
require __DIR__ . '/lib/adelantos.php';
require __DIR__ . '/lib/movs.php';
require __DIR__ . '/lib/despacho.php';
require __DIR__ . '/lib/xlsx.php';
require __DIR__ . '/lib/resumen.php';
require __DIR__ . '/lib/archivo.php';
require __DIR__ . '/lib/creditos.php';
require __DIR__ . '/lib/inventario.php';
require __DIR__ . '/lib/caja.php';
require __DIR__ . '/lib/anulaciones.php';
require __DIR__ . '/lib/canales.php';
require __DIR__ . '/lib/distribuidores.php';
require __DIR__ . '/lib/helados.php';
require __DIR__ . '/lib/adjuntos.php';
require __DIR__ . '/lib/reporte.php';
require __DIR__ . '/lib/kpis.php';
require __DIR__ . '/lib/precios.php';
require __DIR__ . '/lib/kilosmes.php';
require __DIR__ . '/lib/papelera.php';
require __DIR__ . '/lib/buscar.php';

// Permite que la app (GitHub Pages) llame a este servidor desde otro dominio.
$origen = $_SERVER['HTTP_ORIGIN'] ?? '';
$permitidos = (array)cfg('origenes_permitidos', []);
if ($origen !== '' && (!$permitidos || in_array($origen, $permitidos, true))) { header('Access-Control-Allow-Origin: ' . $origen); header('Vary: Origin'); }
header('Access-Control-Allow-Methods: POST, GET, OPTIONS'); header('Access-Control-Allow-Headers: Content-Type'); header('Access-Control-Max-Age: 86400');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

// Funciones disponibles (al portar una nueva, agregarla aquí). Consultas que no escriben: se pueden agrupar con batch.
$API = [
    'ping' => fn() => true, 'batch' => 'batch',
    'login' => 'login', 'cambiarClaveInicial' => 'cambiarClaveInicial', 'cambiarMiClave' => 'cambiarMiClave', 'logout' => 'logout', 'entrarComo' => 'entrarComo',
    'listarUsuariosAdmin' => 'listarUsuariosAdmin', 'guardarUsuario' => 'guardarUsuario', 'restablecerClave' => 'restablecerClave',
    'vendedoresReemplazo' => 'vendedoresReemplazo', 'reemplazarA' => 'reemplazarA',
    'catalogo' => 'catalogo',
    'importarDTE' => 'importarDTE', 'importarDetalle' => 'importarDetalle', 'listarTerminales' => 'listarTerminales', 'asignarTerminal' => 'asignarTerminal', 'asignarTerminalDia' => 'asignarTerminalDia',
    'reasignarSinVendedor' => 'reasignarSinVendedor', 'misDocumentos' => 'misDocumentos',
    'guardarDetalle' => 'guardarDetalle', 'guardarDetalleVarios' => 'guardarDetalleVarios', 'guardarVarios' => 'guardarVarios', 'asignarClienteDoc' => 'asignarClienteDoc', 'asignarFolioDestino' => 'asignarFolioDestino', 'moverFolioDia' => 'moverFolioDia',
    'adelantarFolio' => 'adelantarFolio', 'adelantarVarios' => 'adelantarVarios', 'reintentarAdelantos' => 'reintentarAdelantos', 'listarAdelantos' => 'listarAdelantos',
    'editarAdelanto' => 'editarAdelanto', 'borrarAdelanto' => 'borrarAdelanto', 'aplicarAdelantoConNC' => 'aplicarAdelantoConNC',
    'listarMov' => 'listarMov', 'buscarCobranza' => 'buscarCobranza', 'buscarFolio' => 'buscarFolio', 'guardarMov' => 'guardarMov', 'editarCobranza' => 'editarCobranza', 'borrarMov' => 'borrarMov', 'guardarCobro' => 'guardarCobro',
    'listarClientes' => 'listarClientes', 'porCobrar' => 'porCobrar', 'getSaldosClientes' => 'getSaldosClientes',
    'efectivoParaDepositar' => 'efectivoParaDepositar', 'guardarDeposito' => 'guardarDeposito', 'borrarDeposito' => 'borrarDeposito',
    'getDespacho' => 'getDespacho', 'saveDespacho' => 'saveDespacho', 'getSugerido' => 'getSugerido', 'listarDevoluciones' => 'listarDevoluciones',
    'guardarDevolucion' => 'guardarDevolucion', 'asignarDevolucionCliente' => 'asignarDevolucionCliente', 'completarDevolucion' => 'completarDevolucion', 'borrarDevolucion' => 'borrarDevolucion',
    'getResumen' => 'getResumen', 'getInspeccion' => 'getInspeccion', 'cerrarRendicion' => 'cerrarRendicion', 'reabrirRendicion' => 'reabrirRendicion', 'archivoRendicion' => 'archivoRendicion',
    'vistaPreviaRendicion' => 'vistaPreviaRendicion', 'vistaPreviaVendedor' => 'vistaPreviaVendedor', 'getConteoEfectivo' => 'getConteoEfectivo', 'guardarConteoEfectivo' => 'guardarConteoEfectivo', 'getAvance' => 'getAvance', 'getMismoDia' => 'getMismoDia', 'marcarMismoDia' => 'marcarMismoDia',
    'cargarCreditos' => 'cargarCreditos', 'vincularRut' => 'vincularRut', 'reintentarRut' => 'reintentarRut', 'asignarVendedor' => 'asignarVendedor',
    'listarCheques' => 'listarCheques', 'marcarCheque' => 'marcarCheque', 'cargarChequesCartera' => 'cargarChequesCartera', 'listarNotasCredito' => 'listarNotasCredito', 'marcarNotaEmitida' => 'marcarNotaEmitida', 'cargarNCEmitidas' => 'cargarNCEmitidas',
    'historialCreditos' => 'historialCreditos', 'listarBoletasSinCliente' => 'listarBoletasSinCliente',
    'getInventario' => 'getInventario', 'guardarInventario' => 'guardarInventario', 'agregarProductoInv' => 'agregarProductoInv', 'getConfigInventario' => 'getConfigInventario',
    'getCajaChica' => 'getCajaChica', 'guardarCajaChica' => 'guardarCajaChica', 'efectivoCajaChica' => 'efectivoCajaChica', 'borrarCajaChica' => 'borrarCajaChica',
    'getPozoMonedas' => 'getPozoMonedas', 'guardarDepositoMonedas' => 'guardarDepositoMonedas', 'borrarDepositoMonedas' => 'borrarDepositoMonedas',
    'solicitarAnulacion' => 'solicitarAnulacion', 'listarAnulaciones' => 'listarAnulaciones', 'anulacionesPendientes' => 'anulacionesPendientes', 'resolverAnulacion' => 'resolverAnulacion', 'borrarAnulacion' => 'borrarAnulacion',
    'historial' => 'historial', 'getCanal' => 'getCanal', 'getDistDias' => 'getDistDias', 'guardarDetalleDist' => 'guardarDetalleDist', 'cargarSuperCreditos' => 'cargarSuperCreditos', 'getSuperCreditos' => 'getSuperCreditos',
    'getHelados' => 'getHelados', 'cargarClientesHelados' => 'cargarClientesHelados', 'getClientesHelados' => 'getClientesHelados', 'guardarHelados' => 'guardarHelados', 'borrarHelados' => 'borrarHelados', 'datosNubox' => 'datosNubox', 'reporteVenta' => 'reporteVenta', 'getKpis' => 'getKpis', 'ultimosPrecios' => 'ultimosPrecios', 'getKilosMes' => 'getKilosMes',
    'listarBorrados' => 'listarBorrados', 'recuperarBorrado' => 'recuperarBorrado',
    'subirAdjunto' => 'subirAdjunto', 'borrarAdjunto' => 'borrarAdjunto',
    'guardarConfigInventario' => 'guardarConfigInventario', 'aplicarNominaInventario' => 'aplicarNominaInventario', 'cargarSaldoInicial' => 'cargarSaldoInicial', 'actualizarNominaInventario' => 'actualizarNominaInventario',
];
$LECTURAS = ['ping' => 1, 'catalogo' => 1, 'listarUsuariosAdmin' => 1, 'vendedoresReemplazo' => 1, 'listarTerminales' => 1, 'misDocumentos' => 1, 'listarAdelantos' => 1,
    'listarMov' => 1, 'buscarCobranza' => 1, 'buscarFolio' => 1, 'listarClientes' => 1, 'porCobrar' => 1, 'getSaldosClientes' => 1, 'efectivoParaDepositar' => 1, 'getDespacho' => 1, 'getSugerido' => 1, 'listarDevoluciones' => 1,
    'getResumen' => 1, 'getInspeccion' => 1, 'archivoRendicion' => 1, 'getConteoEfectivo' => 1, 'getAvance' => 1, 'getMismoDia' => 1,
    'listarCheques' => 1, 'listarNotasCredito' => 1, 'historialCreditos' => 1, 'listarBoletasSinCliente' => 1, 'getInventario' => 1, 'getConfigInventario' => 1, 'getCajaChica' => 1, 'efectivoCajaChica' => 1, 'getPozoMonedas' => 1, 'listarAnulaciones' => 1, 'anulacionesPendientes' => 1, 'historial' => 1, 'getCanal' => 1, 'getDistDias' => 1, 'getSuperCreditos' => 1, 'getHelados' => 1, 'getClientesHelados' => 1, 'datosNubox' => 1, 'reporteVenta' => 1, 'getKpis' => 1, 'ultimosPrecios' => 1, 'getKilosMes' => 1, 'listarBorrados' => 1];
// Guardados que agregan filas: si la app los reenvía (se cortó internet), se reconocen por su `op` y no se duplican.
$NO_REPETIR = ['guardarMov' => 1, 'guardarCobro' => 1, 'guardarDeposito' => 1, 'guardarDevolucion' => 1, 'solicitarAnulacion' => 1];

function batch($llamadas = []) {
    global $API, $LECTURAS; $out = [];
    foreach ((array)$llamadas as $l) {
        try {
            if (empty($LECTURAS[$l[0]]) || $l[0] === 'batch') falla('Solo se pueden agrupar consultas: ' . $l[0]);
            $out[] = ['ok' => true, 'data' => call_user_func_array($API[$l[0]], $l[1] ?? [])];
        } catch (Falla $e) { $out[] = ['ok' => false, 'error' => $e->getMessage()]; }
        catch (Throwable $e) { error_log('[batch ' . $l[0] . '] ' . $e); $out[] = ['ok' => false, 'error' => 'Error del servidor.']; }
    }
    return $out;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {   // equivale a doGet: sirve para comprobar que el servidor responde
    $db = true; try { pdo()->query('SELECT 1'); } catch (Throwable $e) { $db = false; }
    responder(['ok' => true, 'app' => 'Rendiciones Naranjo', 'servidor' => 'php', 'base_de_datos' => $db]); exit;
}

try {
    $req = json_decode(file_get_contents('php://input'), true);
    if (!is_array($req) || !isset($req['fn'])) falla('Petición inválida.');
    $fn = (string)$req['fn'];
    if (!isset($API[$fn])) falla('Acción desconocida: ' . $fn);
    $op = !empty($req['op']) ? substr((string)$req['op'], 0, 40) : '';
    if ($op && !empty($req['rep']) && isset($NO_REPETIR[$fn])) {
        $st = pdo()->prepare('SELECT 1 FROM OPERACIONES WHERE op = ?'); $st->execute([$op]);
        if ($st->fetch()) { responder(['ok' => true, 'data' => ['duplicado' => true]]); exit; }
    }
    $data = call_user_func_array($API[$fn], is_array($req['args'] ?? null) ? $req['args'] : []);
    if ($op && isset($NO_REPETIR[$fn])) con_candado(function () use ($op, $fn) {
        $n = (int)pdo()->query('SELECT COUNT(*) FROM OPERACIONES')->fetchColumn();
        if ($n > 3000) pdo()->exec('DELETE FROM OPERACIONES WHERE _id IN (SELECT _id FROM (SELECT _id FROM OPERACIONES ORDER BY _id LIMIT 1500) x)');
        agregar('OPERACIONES', [['op' => $op, 'fn' => $fn, 'fecha' => ahora()]]);
    });
    responder(['ok' => true, 'data' => $data]);
} catch (Falla $e) {
    responder(['ok' => false, 'error' => $e->getMessage()]);
} catch (Throwable $e) {
    $ref = substr(md5(uniqid('', true)), 0, 6);
    error_log("[api $ref] " . $e);
    responder(['ok' => false, 'error' => 'Error del servidor (ref ' . $ref . ').' . (cfg('depurar') ? ' ' . $e->getMessage() : '')]);
}
