<?php
// Bloque 2b: folios adelantados (el vendedor anota el folio antes de que llegue de Mi DTE y la app los cruza). Port de APPS_SCRIPT.js (v68–v303).

const FORMAS_ADELANTO = ['EFECTIVO','TRANSFERENCIA','CREDITO','CHEQUE','NOTA_CREDITO'];

function forma_adel(array $ls): array {
    $pp = array_values(array_filter($ls, fn($x) => $x['forma'] !== 'NOTA_CREDITO'));
    return ['forma' => count($pp) > 1 ? 'MIXTO' : (count($pp) ? $pp[0]['forma'] : 'NOTA_CREDITO'), 'banco' => $pp ? ($pp[0]['banco'] ?? '') : ''];
}
function lineas_de(array $a): array {
    $l = json_decode((string)$a['pagos'], true);
    if (is_array($l) && $l) return $l;
    return [['forma' => $a['forma'], 'banco' => $a['banco'] ?? '', 'monto' => num($a['monto'])]];
}
function key_norm(string $k): string {
    if (!preg_match('/^([A-Z]*)-(.*)$/', $k, $m)) return $k;
    return $m[1] . '-' . preg_replace('/^0+(?=\d)/', '', preg_replace('/\.0+$/', '', trim($m[2])));
}
function folio_norm($f): string { return preg_replace('/^0+(?=\d)/', '', preg_replace('/\.0+$/', '', (string)$f)); }

/** Documentos recientes indexados por folio_key normalizado y por N° de folio. */
function indice_docs(string $desdeFecha): array {
    $st = pdo()->prepare('SELECT * FROM DOCUMENTOS WHERE fecha >= ? ORDER BY _id'); $st->execute([$desdeFecha]);
    $docs = []; $porFolio = []; $conDocs = [];
    foreach ($st->fetchAll() as $r) {
        $d = fila_a_obj('DOCUMENTOS', $r); $k = key_norm($d['folio_key']); $docs[$k] = $d;
        $n = implode('-', array_slice(explode('-', $k), 1)); $porFolio[$n][] = $d;
        if ((string)$d['importado'] > ($conDocs[$d['fecha']] ?? '')) $conDocs[$d['fecha']] = (string)$d['importado'];
    }
    return [$docs, $porFolio, $conDocs];
}
function doc_de_adelanto(array $a, array $docs, array $porFolio): ?array {
    $e = $docs[key_norm($a['folio_key'])] ?? null; if ($e) return $e;
    $c = array_values(array_filter($porFolio[folio_norm($a['folio'])] ?? [], fn($x) => !preg_match('/nota de cr/i', $x['tipo']) && !es_guia($x['tipo'])));
    foreach ($c as $x) if ($x['vendedor'] === $a['vendedor']) return $x;
    return $c[0] ?? null;
}
function desde_adelantos(array $lista): string {
    $min = hoy(); foreach ($lista as $a) if ($a['fecha'] !== '' && $a['fecha'] < $min) $min = $a['fecha'];
    return suma_dias($min, -10);
}
function poner_cliente_boleta(array $a, array &$d): bool {
    if (trim((string)$a['cliente']) === '' || !preg_match('/bol/i', $d['tipo']) || !es_boleta_generica($d)) return false;
    $d['cliente'] = mb_strtoupper(trim($a['cliente'])); $d['rut'] = trim((string)$a['rut']); return true;
}
/** Aplica muchos adelantos juntos: reemplaza los pagos de esos folios y marca los documentos como detallados. lista = [[a, d], …] */
function aplicar_adelantos(array $lista): void {
    if (!$lista) return;
    $viejos = []; foreach ($lista as [$a, $d]) foreach (consultar('PAGOS', ['folio_key' => $d['folio_key']]) as $x) $viejos[] = $x['_row'];
    borrar('PAGOS', $viejos);
    $filas = []; foreach ($lista as [$a, $d]) foreach (lineas_de($a) as $p) $filas[] = fila_pago($d, $p, $a['vendedor']);
    agregar('PAGOS', $filas);
    foreach ($lista as [$a, $d]) { $d['estado'] = 'DETALLADO'; $ch = ['estado' => 'DETALLADO']; if (poner_cliente_boleta($a, $d)) { $ch['cliente'] = $d['cliente']; $ch['rut'] = $d['rut']; } cambiar('DOCUMENTOS', $d['_row'], $ch); }
}

/** Cruza los folios adelantados con los documentos de Mi DTE. Estados: APLICADO, REVISAR, ESPERANDO. */
function cruzar_adelantos_real(): array {
    $pend = array_values(array_filter(leer('ADELANTOS'), fn($a) => $a['estado'] === 'ESPERANDO' || $a['estado'] === 'REVISAR'));
    if (!$pend) return ['aplicados' => 0, 'revisar' => 0, 'sinLlegar' => 0];
    [$docs, $porFolio, $conDocs] = indice_docs(desde_adelantos($pend));
    $descKey = []; foreach (leer('DESCUENTOS') as $x) if ($x['estado'] === 'PENDIENTE' || $x['estado'] === 'APROBADO') $descKey[$x['folio_key']] = 1;
    $anul = []; $tieneAnul = function ($d) use (&$anul) { $f = $d['fecha']; if (!isset($anul[$f])) { $anul[$f] = []; foreach (anulaciones_de($f) as $x) if ($x['estado'] !== 'RECHAZADA') $anul[$f][$x['folio_key']] = 1; } return !empty($anul[$f][$d['folio_key']]); };
    $tol = (float)CFGN('TOLERANCIA_ADELANTO'); $aAplicar = []; $aplicados = 0; $revisar = 0; $sinLlegar = 0;
    foreach ($pend as $a) {
        $d = doc_de_adelanto($a, $docs, $porFolio); $nota = ''; $ajust = false; $cambia = [];
        if (!$d) {
            if (!empty($conDocs[$a['fecha']]) && (string)$a['registrado'] <= $conDocs[$a['fecha']]) { $estado = 'REVISAR'; $nota = 'Se importó Mi DTE después de que lo anotaste y el folio ' . $a['folio'] . ' no aparece. Revisa el número o espera la próxima carga.'; $sinLlegar++; }
            else $estado = 'ESPERANDO';
        } elseif ($d['estado'] === 'DETALLADO') { $estado = 'APLICADO'; $nota = 'El folio ya estaba detallado.'; }
        elseif ($d['vendedor'] !== $a['vendedor']) { $estado = 'REVISAR'; $nota = 'Mi DTE lo asignó a otro terminal/vendedor.'; }
        elseif (abs(round(num($d['total'])) - round(num($a['monto']))) > $tol) {
            $estado = 'REVISAR'; $dif = round(num($d['total'])) - round(num($a['monto']));
            $nota = 'Anotaste $' . round(num($a['monto'])) . ' y en Mi DTE el folio es de $' . round(num($d['total'])) . ($dif < 0 ? ' (anotaste $' . (-$dif) . ' de más: revisa si se cobró de más)' : '') . '.' . ($dif > 0 ? ' Si la diferencia es una nota de crédito por hacer, tócalo y queda como nota de crédito.' : '');
        } elseif (isset($descKey[$d['folio_key']])) { $estado = 'REVISAR'; $nota = 'Tiene un descuento: detállalo normal.'; }
        elseif ($tieneAnul($d)) { $estado = 'REVISAR'; $nota = 'Tiene una anulación o nota de crédito: detállalo normal.'; }
        else {
            $dif = round(num($d['total'])) - round(num($a['monto'])); $avisos = [];
            if (key_norm($d['folio_key']) !== key_norm($a['folio_key'])) {
                $avisos[] = 'Mi DTE lo trae como ' . (preg_match('/bol/i', $d['tipo']) ? 'Boleta' : 'Factura') . ' (anotaste ' . (preg_match('/bol/i', $a['tipo']) ? 'Boleta' : 'Factura') . '): se detalló igual por el N° de folio.';
                $a['tipo'] = $d['tipo']; $a['folio_key'] = $d['folio_key'];
            }
            if ($dif != 0) {
                $ls = lineas_de($a); $k = -1;
                foreach ($ls as $i => $x) if ($x['forma'] !== 'NOTA_CREDITO' && ($k < 0 || num($x['monto']) > num($ls[$k]['monto']))) $k = $i;
                if ($k >= 0 && num($ls[$k]['monto']) + $dif > 0) { $ls[$k]['monto'] = num($ls[$k]['monto']) + $dif; $a['pagos'] = json_encode($ls, JSON_UNESCAPED_UNICODE); }
                $avisos[] = 'Diferencia de $' . abs($dif) . ' con Mi DTE (anotaste $' . round(num($a['monto'])) . ', el folio es de $' . round(num($d['total'])) . '): se usó el monto de Mi DTE.'; $a['monto'] = round(num($d['total']));
            }
            $nota = implode(' ', $avisos); $ajust = true; $aAplicar[] = [$a, $d]; $estado = 'APLICADO'; $aplicados++;
        }
        if ($estado === 'REVISAR') $revisar++;
        if ($a['estado'] !== $estado || $a['nota'] !== $nota || $ajust) {
            actualizar('ADELANTOS', $a['_row'], array_merge($a, ['estado' => $estado, 'nota' => $nota, 'resuelto' => ahora()]));
        }
    }
    aplicar_adelantos($aAplicar);
    return ['aplicados' => $aplicados, 'revisar' => $revisar, 'sinLlegar' => $sinLlegar];
}

function validar_adelanto(array $u, $fecha, $tipo, $folio, $monto, $pagos, $vendedor, $cliente = null, $rut = null): array {
    $cli = ['cliente' => '', 'rut' => ''];
    if (is_string($pagos)) { $pagos = [['forma' => $pagos, 'banco' => (string)$vendedor]]; $vendedor = $cliente; }
    else $cli = limpiar_cliente_arg($cliente, $rut);
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)$vendedor; if ($v === '') falla('Indica el vendedor.');
    $fecha = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha) ? (string)$fecha : hoy();
    asegurar_abierta($fecha, $v);
    $t = preg_match('/bol/i', (string)$tipo) ? 'Boleta Electrónica' : 'Factura Electrónica'; $f = ltrim(preg_replace('/\D/', '', (string)$folio), '0');
    if ($f === '') falla('Escribe el número de folio.');
    if (strlen($f) > 5) falla('El folio tiene como máximo 5 números. Revisa que no sobre un dígito.');
    $m = (int)preg_replace('/\D/', '', (string)($monto ?? '')); if (!($m > 0)) falla('Escribe el monto del folio.');
    $ls = [];
    foreach ((array)$pagos as $p) {
        $fo = $p['forma'] ?? '';
        if (!in_array($fo, FORMAS_ADELANTO, true)) falla('Forma de pago no válida: ' . $fo);
        if ($fo === 'TRANSFERENCIA' && empty($p['banco'])) falla('Indica el banco de la transferencia.');
        $mm = (count($pagos) === 1 && empty($p['monto'])) ? $m : (int)preg_replace('/\D/', '', (string)($p['monto'] ?? ''));
        if (!($mm > 0)) falla('Falta el monto de uno de los pagos.');
        $o = ['forma' => $fo, 'banco' => $fo === 'NOTA_CREDITO' ? '' : ($p['banco'] ?? ''), 'monto' => $mm, 'referencia' => ''];
        if ($fo === 'NOTA_CREDITO' && isset($p['nc']) && is_array($p['nc'])) $o['nc'] = $p['nc'];
        $ls[] = $fo === 'CHEQUE' ? array_merge($o, datos_cheque($p)) : $o;
    }
    if (!$ls) falla('Indica cómo pagó.');
    if (count(array_filter($ls, fn($x) => $x['forma'] === 'NOTA_CREDITO')) > 1) falla('Solo puede haber una nota de crédito por folio.');
    if (array_sum(array_map(fn($p) => $p['monto'], $ls)) !== $m) falla('Los pagos no suman el monto del folio ($' . $m . ').');
    if (!preg_match('/bol/i', (string)$tipo)) $cli = ['cliente' => '', 'rut' => ''];
    if (preg_match('/bol/i', (string)$tipo) && trim($cli['cliente']) === '' && array_filter($ls, fn($x) => $x['forma'] === 'CREDITO')) falla('La boleta a crédito necesita la razón social del cliente. Elígela de la lista o escribe el nombre.');   // v490
    return ['v' => $v, 'fecha' => $fecha, 't' => $t, 'f' => $f, 'm' => $m, 'ls' => $ls, 'key' => folio_key($t, $f), 'cliente' => $cli['cliente'], 'rut' => $cli['rut']];
}
function reg_adelanto(array $p, string $id): array {
    $fa = forma_adel($p['ls']);
    return ['id' => $id, 'fecha' => $p['fecha'], 'vendedor' => $p['v'], 'tipo' => $p['t'], 'folio' => $p['f'], 'folio_key' => $p['key'], 'monto' => $p['m'], 'forma' => $fa['forma'], 'banco' => $fa['banco'],
        'estado' => 'ESPERANDO', 'nota' => '', 'registrado' => ahora(), 'resuelto' => '', 'pagos' => json_encode($p['ls'], JSON_UNESCAPED_UNICODE), 'cliente' => $p['cliente'], 'rut' => $p['rut']];
}
function adelantos_de_key(string $key): array { return consultar('ADELANTOS', ['folio_key' => $key]); }

function adelantarFolio($token, $fecha = null, $tipo = '', $folio = '', $monto = 0, $pagos = [], $vendedor = '', $cliente = '', $rut = '') {
    $u = auth($token); $p = validar_adelanto($u, $fecha, $tipo, $folio, $monto, $pagos, $vendedor, $cliente, $rut);
    return con_candado(function () use ($p) {
        $prev = adelantos_de_key($p['key']);
        foreach ($prev as $a) if ($a['estado'] === 'APLICADO') return ['estado' => 'APLICADO', 'nota' => 'Ese folio ya estaba detallado.', 'id' => $prev[0]['id']];
        $reg = reg_adelanto($p, uid());
        if ($prev) { $reg['id'] = $prev[0]['id']; actualizar('ADELANTOS', $prev[0]['_row'], $reg); } else agregar('ADELANTOS', [$reg]);
        cruzar_adelantos_real();
        $fin = adelantos_de_key($p['key'])[0];
        return ['estado' => $fin['estado'], 'nota' => $fin['nota'], 'id' => $fin['id']];
    });
}
/** items = [[fecha, tipo, folio, monto, pagos, vendedor, cliente, rut], …] → un resultado por folio, en el mismo orden. */
function adelantarVarios($token, $items = []) {
    $u = auth($token); $items = array_slice((array)$items, 0, 200);
    $res = array_fill(0, count($items), null); $ok = [];
    foreach ($items as $i => $it) {
        try { $ok[] = ['i' => $i, 'p' => validar_adelanto($u, $it[0] ?? null, $it[1] ?? '', $it[2] ?? '', $it[3] ?? 0, $it[4] ?? [], $it[5] ?? '', $it[6] ?? '', $it[7] ?? '')]; }
        catch (Falla $e) { $res[$i] = ['ok' => false, 'error' => $e->getMessage()]; }
    }
    if (!$ok) return ['resultados' => $res];
    return con_candado(function () use ($ok, &$res) {
        $nuevos = [];
        foreach ($ok as $o) {
            $p = $o['p']; $prev = adelantos_de_key($p['key']);
            if (array_filter($prev, fn($a) => $a['estado'] === 'APLICADO')) { $res[$o['i']] = ['ok' => true, 'estado' => 'APLICADO', 'nota' => 'Ese folio ya estaba detallado.']; continue; }
            $reg = reg_adelanto($p, ($nuevos[$p['key']]['id'] ?? ($prev[0]['id'] ?? uid())));
            if ($prev) actualizar('ADELANTOS', $prev[0]['_row'], $reg); else $nuevos[$p['key']] = $reg;
            $res[$o['i']] = ['ok' => true, 'key' => $p['key']];
        }
        agregar('ADELANTOS', array_values($nuevos));
        cruzar_adelantos_real();
        $fin = []; foreach (leer('ADELANTOS') as $a) $fin[$a['folio_key']] = $a;
        foreach ($res as &$r) if ($r && !empty($r['ok']) && isset($r['key'])) { $a = $fin[$r['key']] ?? null; $r['estado'] = $a ? $a['estado'] : 'ESPERANDO'; $r['nota'] = $a ? $a['nota'] : ''; unset($r['key']); }
        return ['resultados' => $res];
    });
}
function reintentarAdelantos($token) { auth($token); return con_candado(fn() => cruzar_adelantos_real()); }

function en_dia_adel(array $a, string $fecha): bool {
    if ($a['fecha'] === $fecha) return true;
    $w = ventana_ra($fecha); return !empty($w['trae'][$a['vendedor']]) && $a['fecha'] === suma_dias($fecha, -1);
}
function listarAdelantos($token, $fecha = null, $vendedor = '') {
    $u = auth($token); $fecha = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha) ? (string)$fecha : hoy();
    $v = $u['rol'] === 'VENDEDOR' ? $u['usuario'] : (string)$vendedor;
    $as = array_values(array_filter(consultar('ADELANTOS', ['fecha' => $fecha]) + [], fn($a) => !$v || $a['vendedor'] === $v));
    $ayer = suma_dias($fecha, -1); $w = ventana_ra($fecha);
    if ($w['trae']) foreach (consultar('ADELANTOS', ['fecha' => $ayer]) as $a) if (!empty($w['trae'][$a['vendedor']]) && (!$v || $a['vendedor'] === $v)) $as[] = $a;
    if (!$as) return [];
    [$docs, $porFolio] = indice_docs(desde_adelantos($as));
    $out = [];
    foreach ($as as $a) {
        $d = doc_de_adelanto($a, $docs, $porFolio); $ls = lineas_de($a);
        $out[] = ['id' => $a['id'], 'pagos' => $ls, 'rut' => $a['rut'], 'tipo' => preg_match('/bol/i', $a['tipo']) ? 'Boleta' : 'Factura', 'folio' => $a['folio'], 'monto' => num($a['monto']), 'forma' => $a['forma'], 'banco' => $a['banco'],
            'estado' => $a['estado'], 'nota' => $a['nota'], 'vendedor' => $a['vendedor'], 'nc' => array_sum(array_map(fn($x) => $x['forma'] === 'NOTA_CREDITO' ? num($x['monto']) : 0, $ls)),
            'cliente' => $a['cliente'], 'anotado' => $a['registrado'], 'resuelto' => $a['resuelto'], 'llego' => (bool)$d, 'docCliente' => $d ? $d['cliente'] : '', 'docTotal' => $d ? num($d['total']) : 0, 'docEstado' => $d ? $d['estado'] : ''];
    }
    return array_reverse($out);
}
/** Deshace un adelanto APLICADO (borra los pagos que creó y deja el folio por detallar). */
function deshacer_adelanto(array $a): void {
    if ($a['estado'] !== 'APLICADO' || preg_match('/ya estaba detallado/i', (string)$a['nota'])) return;
    [$docs, $porFolio] = indice_docs(desde_adelantos([$a])); $d = doc_de_adelanto($a, $docs, $porFolio); if (!$d) return;
    asegurar_abierta($d['fecha'], (string)$d['vendedor']);
    borrar('PAGOS', array_map(fn($x) => $x['_row'], array_filter(consultar('PAGOS', ['folio_key' => $d['folio_key']]), fn($x) => $x['registrado_por'] === $a['vendedor'])));
    cambiar('DOCUMENTOS', $d['_row'], ['estado' => 'PENDIENTE']);
}
function adelanto_por_id($id): ?array { foreach (consultar('ADELANTOS', ['id' => (string)$id]) as $a) return $a; return null; }

function editarAdelanto($token, $id = '', $tipo = '', $folio = '', $monto = 0, $pagos = [], $cliente = '', $rut = '') {
    $u = auth($token);
    return con_candado(function () use ($u, $id, $tipo, $folio, $monto, $pagos, $cliente, $rut) {
        $a = adelanto_por_id($id); if (!$a) falla('No se encontró el folio anotado.');
        if ($u['rol'] === 'VENDEDOR' && $a['vendedor'] !== $u['usuario']) falla('Este folio no es tuyo.');
        deshacer_adelanto($a);
        $p = validar_adelanto($u, $a['fecha'], $tipo, $folio, $monto, $pagos, $a['vendedor'], $cliente, $rut);
        foreach (consultar('ADELANTOS', ['folio_key' => $p['key']]) as $x) if ($x['id'] !== $a['id']) falla('Ese folio ya está anotado.');
        $fa = forma_adel($p['ls']);
        actualizar('ADELANTOS', $a['_row'], array_merge($a, ['tipo' => $p['t'], 'folio' => $p['f'], 'folio_key' => $p['key'], 'monto' => $p['m'], 'forma' => $fa['forma'], 'banco' => $fa['banco'],
            'estado' => 'ESPERANDO', 'nota' => '', 'resuelto' => '', 'pagos' => json_encode($p['ls'], JSON_UNESCAPED_UNICODE), 'cliente' => $p['cliente'], 'rut' => $p['rut']]));
        cruzar_adelantos_real();
        $fin = adelanto_por_id($a['id']);
        return ['estado' => $fin['estado'], 'nota' => $fin['nota'], 'id' => $fin['id']];
    });
}
function borrarAdelanto($token, $id = '') {
    $u = auth($token);
    return con_candado(function () use ($u, $id) {
        $a = adelanto_por_id($id); if (!$a) return true;
        if ($u['rol'] === 'VENDEDOR' && $a['vendedor'] !== $u['usuario']) falla('Este folio no es tuyo.');
        deshacer_adelanto($a); papelera_guardar($u, 'ADELANTOS', $a); borrar('ADELANTOS', [$a['_row']]); return true;
    });
}
/** El vendedor anotó menos que Mi DTE por una nota de crédito por hacer: aplica y deja la diferencia como línea NOTA_CREDITO. */
function aplicarAdelantoConNC($token, $id = '') {
    $u = auth($token);
    return con_candado(function () use ($u, $id) {
        $a = adelanto_por_id($id); if (!$a) falla('No encontré ese folio anotado.');
        if ($u['rol'] === 'VENDEDOR' && $a['vendedor'] !== $u['usuario']) falla('Este folio no es tuyo.');
        if ($a['estado'] === 'APLICADO') return ['estado' => 'APLICADO', 'diferencia' => 0];
        [$docs, $porFolio] = indice_docs(desde_adelantos([$a])); $d = doc_de_adelanto($a, $docs, $porFolio);
        if (!$d) falla('Ese folio aún no llega de Mi DTE.');
        if ($d['vendedor'] !== $a['vendedor']) falla('Mi DTE lo asignó a otro vendedor.');
        asegurar_abierta($d['fecha'], (string)$d['vendedor']);
        $dif = round(num($d['total'])) - round(num($a['monto']));
        if (!($dif > 0)) falla('El monto anotado no es menor al de Mi DTE.');
        if ($d['estado'] === 'DETALLADO') falla('El folio ya está detallado.');
        foreach (consultar('DESCUENTOS', ['folio_key' => $d['folio_key']]) as $x) if ($x['estado'] === 'PENDIENTE' || $x['estado'] === 'APROBADO') falla('Tiene un descuento: detállalo normal.');
        $ls = array_merge(lineas_de($a), [['forma' => 'NOTA_CREDITO', 'banco' => '', 'monto' => $dif]]);
        $a['pagos'] = json_encode($ls, JSON_UNESCAPED_UNICODE);
        aplicar_adelantos([[$a, $d]]);
        actualizar('ADELANTOS', $a['_row'], array_merge($a, ['estado' => 'APLICADO', 'nota' => 'Diferencia de $' . $dif . ' registrada como nota de crédito por emitir.', 'resuelto' => ahora()]));
        return ['estado' => 'APLICADO', 'diferencia' => $dif];
    });
}
