<?php
// Bloque 9a: anulaciones de folio / notas de crédito por folio (v72). Port de solicitarAnulacion, listarAnulaciones,
// anulacionesPendientes, resolverAnulacion y borrarAnulacion.
const ROLES_AUTORIZAN = ['ADMIN', 'SUPERVISOR'];

function formato_anul(array $a, array $docs): array {
    $d = $docs[$a['folio_key']] ?? null;
    return ['id' => $a['id'], 'fecha' => $a['fecha'], 'vendedor' => $a['vendedor'], 'tipo' => preg_match('/bol/i', (string)$a['tipo']) ? 'Boleta' : 'Factura', 'folio' => $a['folio'], 'folio_key' => $a['folio_key'],
        'cliente' => $a['cliente'] ?: ($d['cliente'] ?? ''), 'modo' => $a['modo'], 'lineas' => lineas_anul($a), 'monto' => r0(num($a['monto'])), 'motivo' => $a['motivo'], 'reemplazo' => $a['reemplazo'],
        'vuelve' => (string)$a['vuelve'] === 'SI', 'estado' => $a['estado'], 'nc_folio' => $a['nc_folio'], 'nota' => $a['nota'], 'totalDoc' => $d ? r0(num($d['total'])) : 0, 'existe' => (bool)$d,
        'registrado_por' => $a['registrado_por'], 'resuelto_por' => $a['resuelto_por']];
}
function solicitarAnulacion($token, $fecha = '', $tipo = '', $folio = '', $modo = '', $lineas = [], $monto = '', $motivo = '', $reemplazo = '', $vuelve = false, $vendedor = '') {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR', 'ADMIN']);
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)$vendedor; if ($v === '') falla('Indica el vendedor.');
    $fecha = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha) ? (string)$fecha : hoy(); asegurar_abierta($fecha);
    $t = preg_match('/bol/i', (string)$tipo) ? 'Boleta Electrónica' : 'Factura Electrónica'; $f = ltrim(preg_replace('/\D/', '', (string)$folio), '0');
    if ($f === '') falla('Escribe el número del folio que se anula.');
    $modo = $modo === 'PARCIAL' ? 'PARCIAL' : 'COMPLETO';
    $ls = [];
    foreach ((array)$lineas as $l) { $l = (array)$l;
        $cant = (float)str_replace(',', '.', (string)($l['cantidad'] ?? '')); $m = (int)preg_replace('/\D/', '', (string)($l['monto'] ?? ''));
        if (!($cant > 0)) falla('Falta la cantidad en uno de los productos.'); if (!($m > 0)) falla('Falta el monto en uno de los productos.');
        $ls[] = ['codigo' => (string)($l['codigo'] ?? ''), 'producto' => mb_substr((string)($l['producto'] ?? ''), 0, 80), 'unidad' => ($l['unidad'] ?? '') === 'UN' ? 'UN' : 'KG', 'cantidad' => round($cant * 100) / 100, 'monto' => $m]; }
    if ($modo === 'PARCIAL' && !$ls) falla('Agrega al menos un producto con sus kilos y su monto.');
    return con_candado(function () use ($u, $v, $fecha, $t, $f, $modo, $ls, $monto, $motivo, $reemplazo, $vuelve) {
        $key = folio_key($t, $f); $d = null; foreach (consultar('DOCUMENTOS', ['folio_key' => $key]) as $x) { $d = $x; break; }
        if ($d && $u['rol'] === 'VENDEDOR' && $d['vendedor'] !== $u['usuario']) falla('Ese folio no es tuyo.');
        $previas = array_values(array_filter(consultar('ANULACIONES', ['folio_key' => $key]), fn($a) => $a['estado'] !== 'RECHAZADA'));
        foreach ($previas as $a) if ($a['modo'] === 'COMPLETO') falla('Ese folio ya tiene una anulación completa.');
        if ($modo === 'COMPLETO' && $previas) falla('Ese folio ya tiene anulaciones por partes: pide que se rechacen antes de anularlo completo.');
        $m = $modo === 'COMPLETO' ? ($d ? r0(num($d['total'])) : (int)preg_replace('/\D/', '', (string)$monto)) : array_sum(array_column($ls, 'monto'));
        if (!($m > 0)) falla($modo === 'COMPLETO' ? 'Escribe el monto total del folio.' : 'El monto debe ser mayor que cero.');
        if ($d) {
            $yaDesc = 0; foreach (consultar('DESCUENTOS', ['folio_key' => $key]) as $x) if ($x['estado'] !== 'RECHAZADO') $yaDesc += r0(num($x['monto']));
            $yaAnul = 0; foreach ($previas as $x) $yaAnul += r0(num($x['monto']));
            if ($m + $yaAnul + $yaDesc > r0(num($d['total']))) falla('Lo anulado ($' . ($m + $yaAnul) . ') más descuentos supera el total del folio ($' . r0(num($d['total'])) . ').');
        }
        $reg = ['id' => uid(), 'fecha' => $fecha, 'vendedor' => $v, 'tipo' => $t, 'folio' => $f, 'folio_key' => $key, 'cliente' => $d ? $d['cliente'] : '', 'modo' => $modo, 'lineas' => json_encode($ls, JSON_UNESCAPED_UNICODE),
            'monto' => $m, 'motivo' => mb_substr((string)$motivo, 0, 200), 'reemplazo' => preg_replace('/\D/', '', (string)$reemplazo), 'vuelve' => $vuelve ? 'SI' : 'NO', 'estado' => 'PENDIENTE', 'nc_folio' => '', 'nota' => '',
            'registrado_por' => $u['usuario'], 'registrado' => ahora(), 'resuelto_por' => '', 'resuelto' => ''];
        agregar('ANULACIONES', [$reg]); return ['id' => $reg['id'], 'monto' => $m, 'existe' => (bool)$d];
    });
}
function listarAnulaciones($token, $fecha = '', $vendedor = '') {
    $u = auth($token); $fecha = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha) ? (string)$fecha : hoy();
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)$vendedor;
    $docs = []; foreach (por_fecha('DOCUMENTOS', $fecha) as $d) $docs[$d['folio_key']] = $d;
    $out = []; foreach (anulaciones_de($fecha) as $a) if (!$v || $a['vendedor'] === $v) $out[] = formato_anul($a, $docs);
    return array_reverse($out);
}
function anulacionesPendientes($token) {
    auth($token, ROLES_AUTORIZAN); $nom = []; foreach (leer('USUARIOS') as $x) $nom[$x['usuario']] = $x['nombre'];
    $docs = []; foreach (leer('DOCUMENTOS') as $d) $docs[$d['folio_key']] = $d;
    $o = []; foreach (anulaciones_de() as $a) if ($a['estado'] === 'PENDIENTE') $o[] = array_merge(formato_anul($a, $docs), ['vendedorNombre' => $nom[$a['vendedor']] ?? $a['vendedor']]);
    return $o;
}
function resolverAnulacion($token, $id = '', $aprobar = false, $ncFolio = '', $nota = '') {
    $u = auth($token, ROLES_AUTORIZAN);
    return con_candado(function () use ($u, $id, $aprobar, $ncFolio, $nota) {
        $a = null; foreach (leer('ANULACIONES') as $x) if ((string)$x['id'] === (string)$id) { $a = $x; break; } if (!$a) falla('Anulación no encontrada.');
        asegurar_abierta($a['fecha']);
        cambiar('ANULACIONES', $a['_row'], ['estado' => $aprobar ? 'APROBADA' : 'RECHAZADA', 'resuelto_por' => $u['usuario'], 'resuelto' => ahora(),
            'nc_folio' => $aprobar ? ltrim(preg_replace('/\D/', '', (string)$ncFolio), '0') : '', 'nota' => mb_substr((string)$nota, 0, 200)]);
        $d = null; foreach (consultar('DOCUMENTOS', ['folio_key' => $a['folio_key']]) as $x) { $d = $x; break; }
        if ($d) {
            $desc = 0; foreach (consultar('DESCUENTOS', ['folio_key' => $d['folio_key']]) as $x) if ($x['estado'] === 'APROBADO') $desc += num($x['monto']);
            $nc = 0; foreach (consultar('ANULACIONES', ['folio_key' => $d['folio_key']]) as $x) if ($x['estado'] === 'APROBADA') $nc += num($x['monto']);
            $pagos = consultar('PAGOS', ['folio_key' => $d['folio_key']]); $pagado = 0; foreach ($pagos as $x) $pagado += num($x['monto']);
            $rest = r0(num($d['total']) - $desc - $nc);
            if ($rest <= 0) { if ($pagos) borrar('PAGOS', array_column($pagos, '_row')); if ($d['estado'] !== 'DETALLADO') cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'DETALLADO']); }
            elseif ($d['estado'] === 'DETALLADO' && r0($pagado) !== $rest) cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'PENDIENTE']);
        }
        return true;
    });
}
function borrarAnulacion($token, $id = '') {
    $u = auth($token);
    return con_candado(function () use ($u, $id) {
        foreach (leer('ANULACIONES') as $a) if ((string)$a['id'] === (string)$id) {
            if ($u['rol'] === 'VENDEDOR' && $a['vendedor'] !== $u['usuario']) falla('Esta anulación no es tuya.');
            if ($a['estado'] !== 'PENDIENTE') falla('Esa anulación ya fue resuelta; pide a supervisión que la revise.');
            asegurar_abierta($a['fecha']); papelera_guardar($u, 'ANULACIONES', $a); borrar('ANULACIONES', [$a['_row']]); return true; }
        return true;
    });
}
