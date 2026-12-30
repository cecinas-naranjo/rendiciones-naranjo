<?php
// Bloque 4: Despacho (salida y retorno), carga sugerida y devoluciones/mermas. Port de getDespacho/saveDespacho/getSugerido/devoluciones de APPS_SCRIPT.js.

const DESP_ROLES = ['BODEGA', 'RENDICION', 'SUPERVISOR'];
const DEV_ROLES = ['BODEGA', 'RENDICION', 'SUPERVISOR'];
const DEV_TIPOS = ['MERMA', 'REPROCESO'];

function lineas_anul(array $a): array { $l = json_decode((string)($a['lineas'] ?: '[]'), true); return is_array($l) ? $l : []; }
/** Kilos anulados y aprobados del día (solo productos por kilo). */
function anul_kg(string $fecha): array {
    $unidad = []; foreach (leer_productos() as $p) $unidad[code_key($p['codigo'])] = $p['unidad'];
    $det = array_values(array_filter(por_fecha('VENTAS_DETALLE', $fecha), fn($r) => !es_guia_flag($r['es_guia'])));
    $out = [];
    foreach (anulaciones_de($fecha) as $a) {
        if ($a['estado'] !== 'APROBADA') continue;
        $ls = lineas_anul($a);
        if (!$ls && $a['modo'] === 'COMPLETO') foreach ($det as $r) if ($r['folio_key'] === $a['folio_key']) $ls[] = ['codigo' => $r['codigo'], 'producto' => $r['producto'], 'unidad' => $unidad[code_key($r['codigo'])] ?? 'KG', 'cantidad' => num($r['cantidad'])];
        foreach ($ls as $l) {
            $c = code_key($l['codigo'] ?? ''); $un = $unidad[$c] ?? ($l['unidad'] ?? 'KG'); if ($un === 'UN') continue;
            $kg = num($l['cantidad'] ?? 0); if ($kg > 0) $out[] = ['vendedor' => $a['vendedor'], 'codigo' => $c, 'producto' => $l['producto'] ?? '', 'kg' => $kg];
        }
    }
    return $out;
}
function anul_vuelve(string $fecha): array {
    $r = [];
    foreach (anulaciones_de($fecha) as $a) if ($a['estado'] === 'APROBADA' && (string)$a['vuelve'] === 'SI')
        foreach (lineas_anul($a) as $l) $r[] = ['vendedor' => $a['vendedor'], 'folio' => $a['folio'], 'producto' => $l['producto'] ?? '', 'unidad' => $l['unidad'] ?? 'KG', 'cantidad' => num($l['cantidad'] ?? 0)];
    return $r;
}
function un_o_vacio($v) { return ($v === '' || $v === null) ? '' : (float)$v; }

function getDespacho($token, $fecha, $vendedor) {
    auth($token, DESP_ROLES);
    $oculto = !empty(ventana_ra($fecha)['ocultas'][$vendedor]);   // v110: el día antes de rendir con el siguiente, el bodeguero ve lo suyo tal cual
    $f = $oculto ? 'por_fecha_raw' : 'por_fecha';
    $det = array_values(array_filter($f('VENTAS_DETALLE', $fecha), fn($r) => $r['vendedor'] === $vendedor));
    $facturado = []; $guias = [];
    foreach ($det as $r) {
        $c = code_key($r['codigo']);
        if (es_guia_flag($r['es_guia'])) $guias[$r['folio']][$c] = ($guias[$r['folio']][$c] ?? 0) + num($r['cantidad']);
        else $facturado[$c] = ($facturado[$c] ?? 0) + num($r['cantidad']);
    }
    foreach (anul_kg($fecha) as $x) if ($x['vendedor'] === $vendedor) $facturado[$x['codigo']] = ($facturado[$x['codigo']] ?? 0) - $x['kg'];
    $filas = [];
    foreach ($f('DESPACHO', $fecha) as $r) if ($r['vendedor'] === $vendedor)
        $filas[] = ['codigo' => code_key($r['codigo']), 'salida' => $r['salida'], 'retorno' => $r['retorno'], 'salidaUn' => un_o_vacio($r['salida_un']), 'retornoUn' => un_o_vacio($r['retorno_un']), 'obs' => $r['obs']];
    $g = []; foreach ($guias as $fo => $l) $g[] = ['folio' => (string)$fo, 'lineas' => $l];
    return ['vuelven' => array_values(array_filter(anul_vuelve($fecha), fn($x) => $x['vendedor'] === $vendedor)), 'filas' => $filas, 'retornoBloqueado' => $oculto,
        'facturado' => (object)$facturado, 'hayDetalle' => count($det) > 0, 'guias' => $g,
        'cerrada' => estado_dia($fecha) === 'CERRADA' || estado_dia(dia_rinde($fecha, $vendedor)) === 'CERRADA'];   // v409: día cerrado = Despacho y retorno solo lectura
}

function saveDespacho($token, $fecha, $vendedor, $filas) {
    $u = auth($token, DESP_ROLES);
    asegurar_abierta($fecha);
    asegurar_abierta($fecha, $vendedor);   // v409: quien rinde con el día siguiente: también debe estar abierto ese día
    return con_candado(function () use ($u, $fecha, $vendedor, $filas) {
        $prods = []; foreach (leer_productos() as $p) $prods[code_key($p['codigo'])] = $p;
        $map = []; foreach (por_fecha_raw('DESPACHO', $fecha) as $r) if ($r['vendedor'] === $vendedor) $map[code_key($r['codigo'])] = $r;
        $w = ventana_ra($fecha);
        $bloqRet = !empty($w['ocultas'][$vendedor]);   // v113: el día antes de rendir, el retorno no se puede anotar
        $prevMap = [];
        if (!empty($w['trae'][$vendedor])) foreach (por_fecha_raw('DESPACHO', suma_dias($fecha, -1)) as $r) if ($r['vendedor'] === $vendedor) $prevMap[code_key($r['codigo'])] = $r;
        $resta = function ($v, $prev) { if ($v === '' || $v === null || !$prev) return $v; $r = num($v) - num($prev); return $r > 0 ? round($r * 1000) / 1000 : ''; };
        $un = fn($nuevo, $previo) => $nuevo === null ? ($previo === null ? '' : $previo) : ($nuevo === '' ? '' : num($nuevo));
        $nuevos = []; $borrar = [];
        foreach ((array)$filas as $f) {
            $cod = code_key($f['codigo'] ?? ''); $pv = $prevMap[$cod] ?? null; $e = $map[$cod] ?? null;
            $sal = ($f['salida'] ?? '') === '' ? '' : $resta(num($f['salida']), $pv['salida'] ?? null);
            $ret = $bloqRet ? ($e ? $e['retorno'] : '') : (($f['retorno'] ?? '') === '' ? '' : $resta(num($f['retorno']), $pv['retorno'] ?? null));
            $sUn = array_key_exists('salidaUn', $f) ? $f['salidaUn'] : null; $rUn = array_key_exists('retornoUn', $f) ? $f['retornoUn'] : null;
            $salidaUn = ($pv && $sUn !== null) ? $resta($un($sUn, ''), $pv['salida_un']) : $un($sUn, $e ? $e['salida_un'] : null);
            $retornoUn = $bloqRet ? ($e ? $e['retorno_un'] : '') : (($pv && $rUn !== null) ? $resta($un($rUn, ''), $pv['retorno_un']) : $un($rUn, $e ? $e['retorno_un'] : null));
            if ($e) {
                if ($sal === '' && $ret === '' && $salidaUn === '' && $retornoUn === '') { $borrar[] = $e['_row']; continue; }   // v161
                $e = array_merge($e, ['salida' => $sal, 'retorno' => $ret, 'salida_un' => $salidaUn, 'retorno_un' => $retornoUn, 'obs' => $f['obs'] ?? '', 'actualizado_por' => $u['usuario'], 'actualizado' => ahora()]);
                actualizar('DESPACHO', $e['_row'], $e);
            } elseif ($sal !== '' || $ret !== '' || $salidaUn !== '' || $retornoUn !== '') {
                $p = $prods[$cod] ?? [];
                $nuevos[] = ['id' => uid(), 'fecha' => $fecha, 'vendedor' => $vendedor, 'codigo' => $cod, 'producto' => $p['nombre'] ?? '', 'unidad' => $p['unidad'] ?? '',
                    'salida' => $sal, 'retorno' => $ret, 'salida_un' => $salidaUn, 'retorno_un' => $retornoUn, 'obs' => $f['obs'] ?? '', 'actualizado_por' => $u['usuario'], 'actualizado' => ahora()];
            }
        }
        agregar('DESPACHO', $nuevos);
        if ($borrar) borrar('DESPACHO', $borrar);
        return true;
    });
}

/* ---- carga sugerida ---- */
function getSugerido($token, $fecha, $vendedor = '') {
    auth($token, DESP_ROLES);
    $fecha = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha) ? (string)$fecha : hoy();
    return sugerido($fecha, (string)$vendedor);
}
function sugerido(string $fecha, string $vendedor): array {
    $DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    $N = (int)CFGN('SUG_DIAS'); $COL = (float)CFGN('SUG_COLCHON'); $dia = dia_sem($fecha);
    $todas = array_values(array_filter(consultar('VENTAS_DETALLE', ['vendedor' => $vendedor]), fn($x) => !es_guia_flag($x['es_guia']) && $x['fecha'] < $fecha));
    $fechasDe = function (array $d) { $f = array_keys(array_flip(array_column($d, 'fecha'))); rsort($f); return $f; };
    $det = array_values(array_filter($todas, fn($x) => dia_sem($x['fecha']) === $dia)); $base = 'dia';
    $fechas = array_slice($fechasDe($det), 0, $N);
    if (count($fechas) < 2) { $base = 'general'; $fechas = array_slice($fechasDe($todas), 0, $N); }
    if (!$fechas) return ['sinHistoria' => true, 'vendedor' => $vendedor];
    $usa = array_flip($fechas); $det = array_values(array_filter($todas, fn($x) => isset($usa[$x['fecha']])));
    $porDia = [];
    foreach ($det as $x) { $c = code_key($x['codigo']); $porDia[$c][$x['fecha']] = ($porDia[$c][$x['fecha']] ?? 0) + num($x['cantidad']); }
    $items = []; $totalKg = 0; $totalUn = 0;
    foreach (leer_productos() as $p) {
        $c = code_key($p['codigo']); $d = $porDia[$c] ?? null; if (!$d || !vigente($p)) continue;
        $vals = array_map(fn($f) => $d[$f] ?? 0, $fechas); $ult = $vals[0];
        if (count($vals) >= 3) array_splice($vals, array_search(min($vals), $vals), 1);   // se descarta el día más bajo
        $prom = array_sum($vals) / count($vals) * (1 + $COL);
        $kgU = kg_unidad($p); $esUN = strtoupper($p['unidad']) === 'UN';
        if ($esUN) {
            $fp = in_array(modo_de($p), ['PACK_VENTA', 'PACK_ANOTA'], true) ? pack_de($p) : 1;
            $un = (int)round($prom * $fp); if ($un > 0) { $items[$c] = ['un' => $un, 'kg' => 0, 'kgUn' => 0, 'ult' => (int)round($ult * $fp)]; $totalUn += $un; } continue; }
        if ($kgU) { $un = (int)round($prom / $kgU); $kg = round($un * $kgU * 10) / 10; if ($un > 0) { $items[$c] = ['un' => $un, 'kg' => $kg, 'kgUn' => $kgU, 'ult' => (int)round($ult / $kgU)]; $totalKg += $kg; $totalUn += $un; } continue; }
        $kg = round($prom * 2) / 2; if ($kg > 0) { $items[$c] = ['un' => 0, 'kg' => $kg, 'kgUn' => 0, 'ult' => round($ult * 10) / 10]; $totalKg += $kg; }
    }
    return ['vendedor' => $vendedor, 'base' => $base, 'diaNombre' => $DIAS[$dia], 'nDias' => count($fechas), 'desde' => end($fechas), 'hasta' => $fechas[0], 'items' => (object)$items,
        'totalKg' => round($totalKg * 10) / 10, 'totalUn' => $totalUn];
}

/* ---- devoluciones y mermas ---- */
/** v480: precio del día por producto = el precio unitario que más se repite en las líneas del día (ponderado por cantidad; si empatan, el mayor).
 *  Un mismo producto tiene un solo precio por día: lo que salga más barato es descuento y NO cambia este precio. Sin facturación ese día: el precio de PRODUCTOS. */
function precios_kg(array $detV): array {
    $c = [];   /* código => [precio => cantidad] */
    foreach ($detV as $x) { $cant = num($x['cantidad']); if ($cant <= 0) continue; $u = (int)round(num($x['total']) / $cant); if ($u <= 0) continue; $k = code_key($x['codigo']); $c[$k][$u] = ($c[$k][$u] ?? 0) + $cant; }
    $p = [];
    foreach ($c as $k => $m) { $best = 0; $bq = -1; foreach ($m as $u => $q) if ($q > $bq + 1e-9 || (abs($q - $bq) <= 1e-9 && $u > $best)) { $best = $u; $bq = $q; } $p[$k] = $best; }
    foreach (leer_productos() as $x) { $k = code_key($x['codigo']); if (!isset($p[$k])) $p[$k] = num($x['precio']); }
    return $p;
}
function valor_devolucion(array $p, $cantidad, string $fecha, string $origen): int {
    $pr = 0;
    try { $pk = precios_kg(array_values(array_filter(por_fecha('VENTAS_DETALLE', $fecha), fn($x) => !es_guia_flag($x['es_guia'])))); $c = code_key($p['codigo']); $pr = $pk[$origen . '|' . $c] ?? $pk[$c] ?? 0; } catch (Throwable $e) {}
    return (int)round(num($cantidad) * ($pr > 0 ? $pr : num($p['precio'])));
}
const DEV_EN_FOLIO = 'EN FOLIO';
/** Lo que una devolución resta de la rendición: 0 si ya se descontó con la nota de crédito del folio (evita descontar dos veces). */
function dev_resta(array $x): int { return trim((string)$x['nota_credito']) === DEV_EN_FOLIO ? 0 : (int)round(num($x['monto'])); }
function listarDevoluciones($token, $fecha) {
    $u = auth($token, array_merge(DEV_ROLES, ['VENDEDOR']));
    $r = array_values(array_filter(por_fecha_raw('DEVOLUCIONES', $fecha), fn($x) => $u['rol'] !== 'VENDEDOR' || $x['origen'] === $u['usuario']));
    $r = array_map(function ($x) { unset($x['_row']); $x['cantidad'] = num($x['cantidad']); $x['monto'] = num($x['monto']); $x['adjuntos'] = adjuntos_de($x); return $x; }, $r);
    usort($r, fn($a, $b) => strcmp((string)$b['registrado'], (string)$a['registrado']));
    return $r;
}
function guardarDevolucion($token, $fecha, $o) {
    $u = auth($token, DEV_ROLES);
    asegurar_abierta($fecha);
    $tipo = strtoupper((string)($o['tipo'] ?? ''));
    if (!in_array($tipo, DEV_TIPOS, true)) falla('Indica si es merma o reproceso.');
    $cant = num($o['cantidad'] ?? 0); if (!($cant > 0)) falla('Ingresa la cantidad.');
    $p = null; foreach (leer_productos() as $x) if (code_key($x['codigo']) === code_key($o['codigo'] ?? '')) { $p = $x; break; }
    if (!$p) falla('Elige el producto.');
    return con_candado(function () use ($u, $fecha, $o, $tipo, $cant, $p) {
        $monto = round(num($o['monto'] ?? 0)) > 0 ? (int)round(num($o['monto'])) : valor_devolucion($p, $cant, $fecha, (string)($o['origen'] ?? ''));
        $r = ['id' => uid(), 'fecha' => $fecha, 'tipo' => $tipo, 'monto' => $monto, 'origen' => (string)($o['origen'] ?? ''), 'cliente' => trim((string)($o['cliente'] ?? '')), 'rut' => trim((string)($o['rut'] ?? '')),
            'codigo' => code_key($p['codigo']), 'producto' => $p['nombre'], 'unidad' => $p['unidad'], 'cantidad' => $cant, 'nota_credito' => trim((string)($o['nota_credito'] ?? '')),
            'motivo' => trim((string)($o['motivo'] ?? '')), 'obs' => trim((string)($o['obs'] ?? '')), 'registrado_por' => $u['usuario'], 'registrado' => ahora()];
        agregar('DEVOLUCIONES', [$r]); return $r;
    });
}
function dev_por_id($id): ?array { foreach (leer('DEVOLUCIONES') as $x) if ((string)$x['id'] === (string)$id) return $x; return null; }
function asignarDevolucionCliente($token, $id, $cliente, $rut = '') {
    $u = auth($token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR']);
    $nom = trim((string)$cliente); if ($nom === '') falla('Elige el cliente.');
    return con_candado(function () use ($u, $id, $nom, $rut) {
        $r = dev_por_id($id); if (!$r) falla('No se encontró la devolución. Actualiza la pantalla e inténtalo de nuevo.');
        if ($u['rol'] === 'VENDEDOR' && $r['origen'] !== $u['usuario']) falla('Esta devolución no es tuya.');
        asegurar_abierta($r['fecha']);
        $k = rut_norm($rut); $mc = null; if ($k !== '') foreach (leer('CLIENTES') as $c) if (rut_norm($c['rut']) === $k) { $mc = $c; break; }
        $r['cliente'] = $mc ? $mc['razon_social'] : $nom; $r['rut'] = $mc ? $mc['rut'] : trim((string)$rut);
        actualizar('DEVOLUCIONES', $r['_row'], $r); return true;
    });
}
function completarDevolucion($token, $id, $datos) {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    return con_candado(function () use ($id, $datos) {
        $r = dev_por_id($id); if (!$r) falla('No se encontró la devolución. Actualiza la pantalla e inténtalo de nuevo.');
        asegurar_abierta($r['fecha']);
        if (array_key_exists('nota_credito', (array)$datos)) $r['nota_credito'] = trim((string)$datos['nota_credito']);
        if (array_key_exists('enFolio', (array)$datos)) { if ($datos['enFolio']) $r['nota_credito'] = DEV_EN_FOLIO; elseif (trim((string)$r['nota_credito']) === DEV_EN_FOLIO) $r['nota_credito'] = ''; }
        if (isset($datos['monto']) && $datos['monto'] !== '') { $m = (int)round(num($datos['monto'])); if ($m < 0) falla('El monto no puede ser negativo.'); $r['monto'] = $m; }
        actualizar('DEVOLUCIONES', $r['_row'], $r); return true;
    });
}
function borrarDevolucion($token, $id) {
    $u = auth($token, DEV_ROLES);
    return con_candado(function () use ($id, $u) {
        $r = dev_por_id($id); if (!$r) return true;
        asegurar_abierta($r['fecha']);
        papelera_guardar($u, 'DEVOLUCIONES', $r); borrar('DEVOLUCIONES', [$r['_row']]); return true;
    });
}
