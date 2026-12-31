<?php
// Bloque 2a: detallar folios (forma de pago de cada documento). Port de guardarDetalle, guardarDetalleVarios, guardarVarios, asignarClienteDoc.

const FORMAS = ['EFECTIVO','TRANSFERENCIA','DEP_EFECTIVO','CHEQUE','CREDITO','NOTA_CREDITO'];
const BANCOS_EMPRESA = ['BICE','ESTADO','SANTANDER','ITAU'];

/** Un cheque debe traer número, banco emisor y fecha de cobro; el titular es opcional. */
function datos_cheque(array $p): array {
    $numero = preg_replace('/\D/', '', (string)($p['cheque_numero'] ?? ''));
    $fecha = substr((string)($p['cheque_fecha'] ?? ''), 0, 10);
    if ($numero === '') falla('Falta el número del cheque.');
    if (empty($p['banco'])) falla('Falta el banco del cheque.');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha)) falla('Falta la fecha del cheque.');
    return ['cheque_numero' => $numero, 'cheque_fecha' => $fecha, 'cheque_titular' => trim((string)($p['cheque_titular'] ?? '')), 'referencia' => 'Cheque N° ' . $numero];
}
function pagos_limpios(array $pagos): array {
    $out = [];
    foreach ($pagos as $p) {
        if (num($p['monto'] ?? 0) <= 0) continue;
        $f = $p['forma'] ?? '';
        if (!in_array($f, FORMAS, true)) falla('Forma de pago inválida: ' . $f);
        if (($f === 'TRANSFERENCIA' || $f === 'DEP_EFECTIVO') && empty($p['banco'])) falla('Indica el banco de la transferencia/depósito.');
        $out[] = $f === 'CHEQUE' ? array_merge($p, datos_cheque($p)) : $p;
    }
    return $out;
}
/** v400: texto de la nota de crédito: qué productos, cuánto y por qué. $p['nc'] = {items:[{producto,cantidad}], motivo, detalle}. */
function nc_texto(array $p): string {
    $n = $p['nc'] ?? null; if (!is_array($n)) return '';
    $it = []; foreach ((array)($n['items'] ?? []) as $x) { $pr = trim((string)($x['producto'] ?? '')); $ca = trim((string)($x['cantidad'] ?? '')); if ($pr !== '' || $ca !== '') $it[] = trim($pr . ($ca !== '' ? ' ' . $ca : '')); }
    $mo = trim((string)($n['motivo'] ?? '')); $de = trim((string)($n['detalle'] ?? ''));
    $t = implode('; ', $it) . ($mo !== '' ? ' · ' . $mo . ($de !== '' ? ': ' . $de : '') : ($de !== '' ? ' · ' . $de : ''));
    return mb_substr($t, 0, 250);
}
function fila_pago(array $d, array $p, string $por): array {
    if (($p['forma'] ?? '') === 'NOTA_CREDITO' && empty($p['referencia'])) $p['referencia'] = nc_texto($p);
    return ['id' => uid(), 'folio_key' => $d['folio_key'], 'fecha' => $d['fecha'], 'vendedor' => $d['vendedor'], 'forma' => $p['forma'], 'banco' => $p['banco'] ?? '',
        'monto' => num($p['monto']), 'referencia' => $p['referencia'] ?? '', 'registrado_por' => $por, 'registrado' => ahora(),
        'cheque_numero' => $p['cheque_numero'] ?? '', 'cheque_fecha' => $p['cheque_fecha'] ?? '', 'cheque_titular' => $p['cheque_titular'] ?? ''];
}
function doc_por_key(string $k): ?array { foreach (consultar('DOCUMENTOS', ['folio_key' => $k]) as $d) return $d; return null; }

function guardarDetalle($token, $fecha = '', $folio_key = '', $pagos = [], $_sinUso = null, $minimo = false) {
    $u = auth($token); asegurar_abierta((string)$fecha);
    return con_candado(function () use ($u, $folio_key, $pagos, $minimo) {
        $d = doc_por_key((string)$folio_key); if (!$d) falla('Documento no encontrado');
        if ($u['rol'] === 'VENDEDOR' && $d['vendedor'] !== $u['usuario']) falla('Este documento no es tuyo.');
        $limpios = pagos_limpios((array)$pagos);
        $suma = array_sum(array_map(fn($p) => num($p['monto']), $limpios));
        $aprobado = 0; foreach (consultar('DESCUENTOS', ['folio_key' => $d['folio_key']]) as $x) if ($x['estado'] === 'APROBADO') { $aprobado = num($x['monto']); break; }
        if (es_nc($d['tipo'])) { cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'DETALLADO']); return ['folio_key' => $d['folio_key'], 'estado' => 'DETALLADO']; }   // v486
        $desc = $aprobado + (nc_aprob_de($d['fecha'])[$d['folio_key']] ?? 0);
        if (round($suma + $desc) !== round(num($d['total']))) falla('La suma (' . ($suma + $desc) . ') no cuadra con el total del documento (' . num($d['total']) . ').');
        borrar('PAGOS', array_map(fn($x) => $x['_row'], consultar('PAGOS', ['folio_key' => $d['folio_key']])));
        agregar('PAGOS', array_map(fn($p) => fila_pago($d, $p, $u['usuario']), $limpios));
        cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'DETALLADO']);
        if ($minimo) return ['folio_key' => $d['folio_key'], 'estado' => 'DETALLADO'];
        foreach (docs_del_dia($d['fecha'], $d['vendedor']) as $x) if ($x['folio_key'] === $d['folio_key']) return $x;
        return ['folio_key' => $d['folio_key'], 'estado' => 'DETALLADO'];
    });
}

/** Varios detalles de folio en una sola petición (la cola del detalle rápido). items = [{fecha, folio_key, pagos}] */
function guardarDetalleVarios($token, $items = []) {
    $u = auth($token); $items = array_slice((array)$items, 0, 100);
    return con_candado(function () use ($u, $items) {
        $res = array_fill(0, count($items), null); $listos = []; $keys = []; $abiertas = []; $ncPorFecha = [];
        foreach ($items as $i => $it) {
            try {
                $fecha = (string)($it['fecha'] ?? ''); $key = (string)($it['folio_key'] ?? '');
                if (!isset($abiertas[$fecha])) { try { asegurar_abierta($fecha); $abiertas[$fecha] = ''; } catch (Falla $e) { $abiertas[$fecha] = $e->getMessage(); } }
                if ($abiertas[$fecha] !== '') falla($abiertas[$fecha]);
                $d = doc_por_key($key); if (!$d) falla('Documento no encontrado');
                if ($u['rol'] === 'VENDEDOR' && $d['vendedor'] !== $u['usuario']) falla('Este documento no es tuyo.');
                if (isset($keys[$key])) falla('Folio repetido en el envío.');
                $limpios = pagos_limpios((array)($it['pagos'] ?? []));
                $suma = array_sum(array_map(fn($p) => num($p['monto']), $limpios));
                $ap = 0; foreach (consultar('DESCUENTOS', ['folio_key' => $key]) as $x) if ($x['estado'] === 'APROBADO') { $ap = num($x['monto']); break; }
                if (!isset($ncPorFecha[$d['fecha']])) $ncPorFecha[$d['fecha']] = nc_aprob_de($d['fecha']);
                $desc = $ap + ($ncPorFecha[$d['fecha']][$key] ?? 0);
                if (round($suma + $desc) !== round(num($d['total']))) falla('La suma (' . ($suma + $desc) . ') no cuadra con el total del documento (' . num($d['total']) . ').');
                $keys[$key] = 1; $listos[] = [$d, $limpios]; $res[$i] = ['ok' => true, 'folio_key' => $key, 'estado' => 'DETALLADO'];
            } catch (Falla $e) { $res[$i] = ['ok' => false, 'error' => $e->getMessage()]; }
        }
        if ($listos) {
            $viejos = []; foreach (array_keys($keys) as $k) foreach (consultar('PAGOS', ['folio_key' => $k]) as $x) $viejos[] = $x['_row'];
            borrar('PAGOS', $viejos);
            $filas = []; foreach ($listos as [$d, $ls]) foreach ($ls as $p) $filas[] = fila_pago($d, $p, $u['usuario']);
            agregar('PAGOS', $filas);
            foreach (array_keys($keys) as $k) foreach (consultar('DESCUENTOS', ['folio_key' => $k]) as $x) if ($x['estado'] === 'PENDIENTE') borrar('DESCUENTOS', [$x['_row']]);
            foreach ($listos as [$d, $_]) cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'DETALLADO']);
        }
        return ['resultados' => $res];
    });
}

/** Detalla varios folios de una vez, cada uno pagado completo con una sola forma. items: [{folio_key, forma, banco}] */
function guardarVarios($token, $fecha = '', $items = []) {
    $u = auth($token); $fecha = (string)$fecha; asegurar_abierta($fecha);
    return con_candado(function () use ($u, $fecha, $items) {
        $docs = []; foreach (consultar('DOCUMENTOS', ['fecha' => $fecha]) as $d) $docs[$d['folio_key']] = $d;
        $descs = por_fecha('DESCUENTOS', $fecha); $ncs = nc_aprob_de($fecha);
        $ok = []; $saltados = 0;
        foreach ((array)$items as $it) {
            $d = $docs[$it['folio_key'] ?? ''] ?? null;
            if (!$d || ($u['rol'] === 'VENDEDOR' && $d['vendedor'] !== $u['usuario'])) { $saltados++; continue; }
            $f = $it['forma'] ?? '';
            if (!in_array($f, FORMAS, true)) falla('Forma de pago inválida: ' . $f);
            if (($f === 'TRANSFERENCIA' || $f === 'DEP_EFECTIVO') && empty($it['banco'])) falla('Falta el banco de la transferencia.');
            $ds = array_values(array_filter($descs, fn($x) => $x['folio_key'] === $d['folio_key']));
            $pend = false; foreach ($ds as $x) if ($x['estado'] === 'PENDIENTE') $pend = true;
            if ($d['estado'] === 'DETALLADO' || $pend) { $saltados++; continue; }
            $aprob = array_sum(array_map(fn($x) => num($x['monto']), array_filter($ds, fn($x) => $x['estado'] === 'APROBADO'))) + ($ncs[$d['folio_key']] ?? 0);
            $ch = $f === 'CHEQUE' ? datos_cheque($it) : [];
            $ok[] = [$d, array_merge(['forma' => $f, 'banco' => $it['banco'] ?? '', 'monto' => num($d['total']) - $aprob], $ch)];
        }
        $viejos = []; foreach ($ok as [$d, $_]) foreach (consultar('PAGOS', ['folio_key' => $d['folio_key']]) as $x) $viejos[] = $x['_row'];
        borrar('PAGOS', $viejos);
        agregar('PAGOS', array_map(fn($z) => fila_pago($z[0], $z[1], $u['usuario']), array_values(array_filter($ok, fn($z) => $z[1]['monto'] > 0))));
        foreach ($ok as [$d, $_]) cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'DETALLADO']);
        return ['guardados' => count($ok), 'saltados' => $saltados, 'docs' => docs_del_dia($fecha, $u['rol'] === 'VENDEDOR' ? $u['usuario'] : '')];
    });
}

function limpiar_cliente_arg($cliente, $rut): array {
    $c = substr(mb_strtoupper(trim(preg_replace('/\s+/u', ' ', (string)($cliente ?? '')))), 0, 80);
    $r = substr(strtoupper(preg_replace('/[^0-9kK-]/', '', (string)($rut ?? ''))), 0, 12);
    return ['cliente' => $c, 'rut' => $c !== '' ? $r : ''];
}
/** Indica a qué cliente corresponde una boleta genérica. */
function asignarClienteDoc($token, $folio_key = '', $cliente = '', $rut = '') {
    $u = auth($token, ['VENDEDOR','RENDICION','SUPERVISOR','ADMIN']);
    $c = limpiar_cliente_arg($cliente, $rut); if ($c['cliente'] === '') falla('Elige o escribe el cliente.');
    return con_candado(function () use ($u, $folio_key, $c) {
        $d = doc_por_key((string)$folio_key); if (!$d) falla('Documento no encontrado.');
        if ($u['rol'] === 'VENDEDOR' && $d['vendedor'] !== $u['usuario']) falla('Este documento no es tuyo.');
        if (!preg_match('/bol/i', $d['tipo'])) falla('Solo las boletas llevan este cliente; las facturas ya traen el suyo.');
        asegurar_abierta($d['fecha'], (string)$d['vendedor']);
        cambiar('DOCUMENTOS', $d['_row'], ['cliente' => $c['cliente'], 'rut' => $c['rut']]);
        return ['cliente' => $c['cliente'], 'rut' => $c['rut']];
    });
}

/** La encargada elige a qué rendición va un folio: un vendedor, Helados o venta en bodega. destino '' = vuelve a la regla automática. */
function asignarFolioDestino($token, $folio_key = '', $destino = '') {
    $u = auth($token, ['RENDICION','SUPERVISOR','ADMIN']);
    $destino = trim((string)$destino);
    if ($destino !== '') {
        $ok = false;
        if ($destino === HELADOS_USR) $ok = hel_activo();
        else foreach (leer('USUARIOS') as $x) if ($x['usuario'] === $destino && $x['rol'] === 'VENDEDOR' && $x['activo'] !== 'FALSE' && !no_rend($destino)) $ok = true;
        if (!$ok) falla('Ese destino no es válido.');
    }
    return con_candado(function () use ($u, $folio_key, $destino) {
        $d = doc_por_key((string)$folio_key); if (!$d) falla('Documento no encontrado.');
        $mapa = folio_destino_mapa(true); $k = (string)$folio_key;
        $orig = isset($mapa[$k]) ? (string)$mapa[$k][1] : (string)$d['vendedor'];
        asegurar_abierta($d['fecha'], vendedor_rend($d));
        if ($destino !== '') asegurar_abierta($d['fecha'], $destino);
        if ($destino === '') unset($mapa[$k]); else $mapa[$k] = [$destino, $orig];
        config_guardar('FOLIO_DESTINO', json_encode($mapa, JSON_UNESCAPED_UNICODE));
        folio_destino_mapa(true);
        $real = ($destino !== '' && $destino !== HELADOS_USR) ? $destino : $orig;
        if ($real !== $d['vendedor']) cambiar('DOCUMENTOS', $d['_row'], ['vendedor' => $real]);
        error_log('FOLIO_DESTINO ' . $u['usuario'] . ' folio ' . $d['folio'] . ' ' . $d['fecha'] . ' -> ' . ($destino ?: 'automático'));
        return ['folio_key' => $k, 'destino' => $destino, 'nombre' => $destino === '' ? '' : nombre_rend($destino)];
    });
}

/** v439: la encargada pasa un folio (factura/boleta) a otro día, aunque ya esté importado o detallado. Mueve el documento, sus líneas de kilos, sus pagos, descuentos y anulaciones. Ambos días deben estar abiertos. */
function moverFolioDia($token, $folio_key = '', $fecha_nueva = '') {
    $u = auth($token, ['RENDICION','SUPERVISOR','ADMIN']);
    $nf = norm_fecha($fecha_nueva);
    if ($nf === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $nf)) falla('Elige el día al que se pasa el folio.');
    if ($nf > hoy()) falla('No se puede pasar un folio a un día futuro.');
    return con_candado(function () use ($u, $folio_key, $nf) {
        $k = (string)$folio_key;
        $d = doc_por_key($k); if (!$d) falla('Documento no encontrado.');
        if (es_nc($d['tipo']) || preg_match('/gu[ií]a/iu', (string)$d['tipo'])) falla('Solo se pueden pasar facturas y boletas.');
        $ant = (string)$d['fecha'];
        if ($ant === $nf) falla('El folio ya está en ese día.');
        $vend = vendedor_rend($d);
        asegurar_abierta($ant, $vend);
        asegurar_abierta($nf, $vend);
        cambiar('DOCUMENTOS', $d['_row'], ['fecha' => $nf]);
        $n = ['lineas' => 0, 'pagos' => 0];
        foreach (consultar('VENTAS_DETALLE', ['folio_key' => $k]) as $r) { cambiar('VENTAS_DETALLE', $r['_row'], ['fecha' => $nf]); $n['lineas']++; }
        foreach (consultar('PAGOS', ['folio_key' => $k]) as $r) { cambiar('PAGOS', $r['_row'], ['fecha' => $nf]); $n['pagos']++; }
        foreach (['DESCUENTOS', 'ANULACIONES'] as $t) foreach (consultar($t, ['folio_key' => $k]) as $r) cambiar($t, $r['_row'], ['fecha' => $nf]);
        error_log('FOLIO_MOVIDO_DIA ' . $u['usuario'] . ' folio ' . $d['folio'] . ' ' . $ant . ' -> ' . $nf);
        return ['folio_key' => $k, 'desde' => $ant, 'hasta' => $nf] + $n;
    });
}
