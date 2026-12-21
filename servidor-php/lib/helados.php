<?php
// Bloque 9c: inventario de helados (todo a mano, sin relación con Mi DTE) y archivo para Nubox.
// Port de getHelados, guardarHelados, borrarHelados y datosNubox.
const HELADOS_DESDE = '2026-10-05';
const HELADOS_ITEMS = [
    ["CR-6x20", "COOKIES & CREAM 20 x125g", "Paleta Cremosa", 247, 59],
    ["FR-1x20", "FRAMBUESA 20 x130g", "Paletas Frutales", 161, 34],
    ["RE-4x20", "FRAMBUESA CON LECHE CONDENSADA 20 x135g", "Paleta Rellena", 161, 37],
    ["CR-1x20", "CHOCOLATE BROWNIE 20 x125g", "Paleta Cremosa", 185, 66],
    ["FR-2x20", "FRUTILLA 20 x135g", "Paletas Frutales", 124, 47],
    ["RE-7x20", "MARACUYA CON LECHE CONDENSADA 20 x135g", "Paleta Rellena", 115, 38],
    ["FR-4x20", "MARACUYA 20 x130g", "Paletas Frutales", 122, 49],
    ["FR-5x20", "PINA 20 x135g", "Paletas Frutales", 67, 14],
    ["CR-4x20", "MANJAR BROWNIE 20 x130g", "Paleta Cremosa", 95, 44],
    ["CR-2x20", "CHOCOLATE CON ALMENDRAS 20 x125g", "Paleta Cremosa", 120, 75],
    ["RE-3x20", "COCO CREMA DE AVELLANAS CACAO 20 x115g", "Paleta Rellena", 60, 18],
    ["RE-8x20", "PLATANO CON MANJAR 20 x125g", "Paleta Rellena", 61, 21],
    ["GNY-13", "GALLETA NY Chocolate Nutella 140x12g", "Galletas Rellenas", 60, 21],
    ["GNY-4", "GALLETA NY Oreo Manjar 140x12g", "Galletas Rellenas", 54, 19],
    ["GNY-11", "GALLETA NY Red Velvet 140x12g", "Galletas Rellenas", 53, 18],
    ["CR-7x20", "YOGURT GRIEGO 20 x125g", "Paleta Cremosa", 45, 19],
    ["CR-3x20", "FRUTILLA A LA CREMA 20 x110g", "Paleta Cremosa", 66, 41],
    ["CR-10x20", "CHOCOLATE COOKIES CREAM 20 x125g", "Paleta Cremosa", 63, 40],
    ["GNY-10", "GALLETA NY Chocolate Chip 110x12g", "Galletas Simples", 35, 15],
    ["GNY-12", "GALLETA NY Pie de limón 140x12g", "Galletas Rellenas", 27, 16],
    ["GNY-7", "GALLETA NY Chocolate Mantequilla de Mani Crunchy 140x12g", "Galletas Rellenas", 26, 15],
    ["GNY-3", "GALLETA NY Chocolate Almendras Manjar 140x12g", "Galletas Rellenas", 31, 21],
    ["GNY-2", "GALLETA NY Cheesecake de maracuya 140x12g", "Galletas Rellenas", 14, 4],
    ["GNY-1", "GALLETA NY Frambuesa con Leche Condensada 140x12g", "Galletas Rellenas", 15, 8],
    ["GNY-9", "GALLETA NY Cumpleanera Chips 110x12g", "Galletas Simples", 13, 9],
    ["GNY-6", "GALLETA NY Coco Nutella 140x12g", "Galletas Rellenas", 7, 6],
    ["GNY-5", "GALLETA NY Limon Glaseado 110x12g", "Galletas Simples", 3, 3]
];

function helados_datos(): array {
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'] ?: $u['usuario'];
    $info = []; $ac = []; foreach (HELADOS_ITEMS as $x) { $info[$x[0]] = $x; $ac[$x[0]] = ['ini' => 0, 'ing' => 0, 'sal' => 0, 'aju' => 0]; }
    $movs = leer('HELADOS_MOV');
    foreach ($movs as $m) { if (!isset($ac[$m['codigo']])) continue; $c = num($m['cantidad']); $a = &$ac[$m['codigo']];
        if ($m['tipo'] === 'INICIAL') $a['ini'] += $c; elseif ($m['tipo'] === 'INGRESO') $a['ing'] += $c; elseif ($m['tipo'] === 'SALIDA') $a['sal'] += $c; elseif ($m['tipo'] === 'AJUSTE') $a['aju'] += $c; unset($a); }
    $semanas = max(1, dias_entre(hoy(), HELADOS_DESDE) / 7); $totVend = 0; foreach (HELADOS_ITEMS as $x) $totVend += $ac[$x[0]]['sal'];
    $prods = [];
    foreach (HELADOS_ITEMS as $x) { $a = $ac[$x[0]]; $stock = $a['ini'] + $a['ing'] + $a['aju'] - $a['sal']; $porSem = $a['sal'] / $semanas; $pct = $totVend > 0 ? $a['sal'] / $totVend : 0;
        $prods[] = ['codigo' => $x[0], 'nombre' => $x[1], 'categoria' => $x[2], 'inicial' => $a['ini'], 'ingresos' => $a['ing'], 'salidas' => $a['sal'], 'ajustes' => $a['aju'], 'stock' => $stock, 'vendido' => $a['sal'],
            'porSemana' => round($porSem * 10) / 10, 'pct' => $pct, 'alcanza' => $porSem > 0 ? round($stock / $porSem * 10) / 10 : null, 'semaforo' => $pct >= 0.05 ? 'VERDE' : ($pct >= 0.02 ? 'AMARILLO' : 'ROJO')]; }
    $orden = $prods; usort($orden, fn($p, $q) => $q['vendido'] <=> $p['vendido']); $rk = []; foreach ($orden as $i => $p) $rk[$p['codigo']] = ($i && $orden[$i - 1]['vendido'] == $p['vendido']) ? $rk[$orden[$i - 1]['codigo']] : $i + 1;
    foreach ($prods as &$p) $p['ranking'] = $rk[$p['codigo']]; unset($p);
    $lotes = [];
    foreach ($movs as $m) { if ($m['lote'] === 'INI' || $m['lote'] === 'HIST') continue; $k = (string)$m['lote'];
        if (!isset($lotes[$k])) $lotes[$k] = ['lote' => $k, 'fecha' => norm_fecha($m['fecha']), 'tipo' => $m['tipo'], 'documento' => $m['documento'] ?: '', 'obs' => $m['obs'] ?: '', 'por' => $nom[$m['registrado_por']] ?? ($m['registrado_por'] ?: ''), 'registrado' => $m['registrado'] ?: '', 'items' => []];
        $lotes[$k]['items'][] = ['codigo' => $m['codigo'], 'nombre' => isset($info[$m['codigo']]) ? $info[$m['codigo']][1] : $m['codigo'], 'cantidad' => num($m['cantidad'])]; }
    $hist = array_values($lotes); usort($hist, fn($a, $b) => strcmp((string)$b['registrado'], (string)$a['registrado']));
    return ['productos' => $prods, 'semanas' => round($semanas * 10) / 10, 'desde' => HELADOS_DESDE, 'stock' => array_sum(array_column($prods, 'stock')), 'vendido' => $totVend, 'ingresos' => array_sum(array_column($prods, 'ingresos')), 'movimientos' => array_slice($hist, 0, 80)];
}
function getHelados($token) { auth($token, ['BODEGA', 'RENDICION', 'SUPERVISOR', 'GERENCIA']); return helados_datos(); }
function guardarHelados($token, $datos = []) {
    $u = auth($token, ['BODEGA', 'RENDICION', 'SUPERVISOR']); $datos = (array)$datos; $tipo = strtoupper((string)($datos['tipo'] ?? ''));
    if (!in_array($tipo, ['INGRESO', 'SALIDA', 'AJUSTE'], true)) falla('Tipo de movimiento no válido.');
    $items = []; foreach ((array)($datos['items'] ?? []) as $i) { $i = (array)$i; $c = r0(num($i['cantidad'] ?? 0)); $cod = (string)($i['codigo'] ?? ''); if ($cod !== '' && $c != 0) $items[] = ['codigo' => $cod, 'cantidad' => $c]; }
    if (!$items) falla('Anota la cantidad de al menos un producto.');
    if ($tipo !== 'AJUSTE') foreach ($items as $i) if ($i['cantidad'] < 0) falla('Las cantidades deben ser positivas.');
    $doc = trim((string)($datos['documento'] ?? '')); if ($tipo !== 'AJUSTE' && $doc === '') falla($tipo === 'INGRESO' ? 'Escribe el N° de la factura recibida.' : 'Escribe el N° de la guía, factura o a quién se vendió.');
    return con_candado(function () use ($u, $datos, $tipo, $items, $doc) {
        $st = []; foreach (helados_datos()['productos'] as $p) $st[$p['codigo']] = $p;
        foreach ($items as $i) { if (!isset($st[$i['codigo']])) falla('Producto desconocido: ' . $i['codigo']);
            if ($tipo === 'SALIDA' && $i['cantidad'] > $st[$i['codigo']]['stock']) falla($st[$i['codigo']]['nombre'] . ': solo hay ' . $st[$i['codigo']]['stock'] . ' en stock.');
            if ($tipo === 'AJUSTE' && $st[$i['codigo']]['stock'] + $i['cantidad'] < 0) falla($st[$i['codigo']]['nombre'] . ': el stock no puede quedar negativo.'); }
        $lote = uid(); $f = norm_fecha($datos['fecha'] ?? '') ?: hoy(); $ahora = ahora(); $filas = [];
        foreach ($items as $i) $filas[] = ['id' => uid(), 'lote' => $lote, 'fecha' => $f, 'tipo' => $tipo, 'codigo' => $i['codigo'], 'cantidad' => $i['cantidad'], 'documento' => $tipo === 'AJUSTE' ? ($doc ?: 'Conteo físico') : $doc,
            'obs' => trim((string)($datos['obs'] ?? '')), 'registrado_por' => $u['usuario'], 'registrado' => $ahora];
        agregar('HELADOS_MOV', $filas); return ['ok' => true, 'lote' => $lote];
    });
}
function borrarHelados($token, $lote = '') {
    auth($token, ['BODEGA', 'RENDICION', 'SUPERVISOR']);
    return con_candado(function () use ($lote) {
        if ($lote === 'INI' || $lote === 'HIST') falla('Ese registro viene de la planilla y no se borra.');
        $xs = array_values(array_filter(leer('HELADOS_MOV'), fn($m) => (string)$m['lote'] === (string)$lote)); if (!$xs) falla('No se encontró el registro.');
        borrar('HELADOS_MOV', array_column($xs, '_row')); return ['ok' => true];
    });
}

/* ---------- archivo para Nubox (v341) ---------- */
function rut_nubox($rut): string {
    $t = strtoupper(preg_replace('/[.\s]/', '', (string)$rut));
    if (preg_match('/^\d{1,9}-[\dK]$/', $t)) return $t; if (preg_match('/^\d{1,9}$/', $t)) return $t . '-' . dv_rut($t); return '';
}
function tipo_nubox($t): int {
    $s = strtolower(strtr((string)$t, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'Á' => 'a', 'É' => 'e', 'Í' => 'i', 'Ó' => 'o', 'Ú' => 'u']));
    if (preg_match('/nota de cred/', $s)) return 61; if (preg_match('/nota de deb/', $s)) return 56;
    if (preg_match('/boleta/', $s)) return preg_match('/exent/', $s) ? 41 : 39; if (preg_match('/factura/', $s)) return preg_match('/exent/', $s) ? 34 : 33; return 0;
}
function datosNubox($token, $desde = '', $hasta = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']); $desde = norm_fecha($desde); $hasta = norm_fecha($hasta);
    if (!$desde || !$hasta || $desde > $hasta) falla('Elige un período válido.'); if (suma_dias($desde, 400) < $hasta) falla('El período puede ser de hasta 13 meses.');
    $todos = leer('DOCUMENTOS'); $digs = fn($r) => substr(ltrim(preg_replace('/[^0-9]/', '', (string)$r), '0'), 0, 8);
    $facts = [];
    foreach ($todos as $d) { $t = tipo_nubox($d['tipo']); if ($t !== 33 && $t !== 34) continue; $k = $digs($d['rut']); if ($k !== '') $facts[$k][] = ['tipo' => $t, 'folio' => $d['folio'], 'fecha' => norm_fecha($d['fecha']), 'total' => r0(num($d['total']))]; }
    $filas = []; $sinRut = []; $sinTipo = []; $primera = ''; $ultima = '';
    foreach ($todos as $d) {
        $f = norm_fecha($d['fecha']); if (!$f || $f < $desde || $f > $hasta) continue; $tipo = tipo_nubox($d['tipo']); $total = r0(num($d['total']));
        if (!$tipo) { $sinTipo[] = ['tipo' => (string)$d['tipo'], 'folio' => $d['folio'], 'total' => $total]; continue; }
        $boleta = $tipo === 39 || $tipo === 41; $afecto = $tipo !== 34 && $tipo !== 41; $rutDoc = rut_nubox($d['rut']); $gen = $boleta && (!$rutDoc || preg_match('/^66666666-/', $rutDoc)); $rut = $gen ? '66666666-6' : $rutDoc;
        if (!$rut) $sinRut[] = ['tipo' => (string)$d['tipo'], 'folio' => $d['folio'], 'cliente' => (string)$d['cliente'], 'total' => $total];
        $neto = $afecto ? r0($total / 1.19) : $total; $iva = $afecto ? $total - $neto : 0; $fo = trim((string)$d['folio']);
        $fil = ['rut' => $rut, 'cliente' => $gen ? '' : trim((string)$d['cliente']), 'tipo' => $tipo, 'folio' => preg_match('/^\d+$/', $fo) ? (int)$fo : $fo, 'fecha' => $f, 'total' => $total, 'neto' => $neto, 'iva' => $iva, 'afecto' => $afecto ? 1 : 0, 'refTipo' => '', 'refFolio' => '', 'sugerida' => false];
        if ($tipo === 61 || $tipo === 56) { $cs = array_values(array_filter($facts[$digs($d['rut'])] ?? [], fn($x) => $x['total'] === $total && $x['fecha'] <= $f)); usort($cs, fn($a, $b) => strcmp($b['fecha'], $a['fecha']));
            if ($cs) { $fil['refTipo'] = $cs[0]['tipo']; $fil['refFolio'] = $cs[0]['folio']; $fil['sugerida'] = true; } }
        if (!$primera || $f < $primera) $primera = $f; if ($f > $ultima) $ultima = $f; $filas[] = $fil;
    }
    usort($filas, fn($a, $b) => strcmp($a['fecha'], $b['fecha']) ?: ($a['tipo'] <=> $b['tipo']) ?: ((int)$a['folio'] <=> (int)$b['folio']));
    return ['desde' => $desde, 'hasta' => $hasta, 'filas' => $filas, 'sinRut' => $sinRut, 'sinTipo' => $sinTipo, 'primera' => $primera, 'ultima' => $ultima];
}

/* ===== v424: clientes de helados (base cargada desde el CSV de la ruta; se une por RUT con CLIENTES) ===== */
function hel_clientes_leer(): array {
    $v = (string)config_leer('HELADOS_CLIENTES'); if ($v === '') return [];
    $z = base64_decode($v, true); $j = $z === false ? false : @gzuncompress($z);
    return ($j === false ? [] : (json_decode($j, true) ?: []));
}
/** Conjunto de RUT de la base de helados: con dígito y también sin él (Mi DTE a veces trae el RUT sin dígito). Se arma una vez por petición. */
function hel_ruts(): array {
    static $set = null;
    if ($set === null) { $set = []; foreach (hel_clientes_leer() as $c) { $r = rut_norm($c['rut'] ?? ''); if ($r !== '') { $set[$r] = 1; if (strlen($r) > 2) $set[substr($r, 0, -1)] = 1; } } }
    return $set;
}
function hel_activo(): bool { return (string)config_leer('HELADOS_CLIENTES') !== ''; }
function hel_clientes_limpiar(array $filas): array {
    $out = []; $omit = 0; $vistos = [];
    foreach ($filas as $f) {
        $f = (array)$f; $nombre = trim((string)($f['nombre'] ?? '')); $rut = rut_norm($f['rut'] ?? ''); $vend = trim((string)($f['vendedor'] ?? ''));
        if ($nombre === '' || stripos($vend, 'prueba') !== false || stripos($nombre, 'prueba') !== false) { $omit++; continue; }
        $suc = trim((string)($f['sucursal'] ?? '')); $dir = trim((string)($f['direccion'] ?? ''));
        $k = $rut . '|' . norm_txt($suc !== '' ? $suc : $dir) . '|' . norm_txt($nombre); if (isset($vistos[$k])) { $omit++; continue; } $vistos[$k] = 1;
        $dias = []; foreach ((array)($f['dias'] ?? []) as $d) if (in_array($d, ['LU', 'MA', 'MI', 'JU', 'VI', 'SA', 'DO'], true)) $dias[] = $d;
        $out[] = ['cod' => trim((string)($f['cod'] ?? '')), 'rut' => $rut, 'nombre' => mb_substr($nombre, 0, 120), 'suc' => mb_substr($suc, 0, 80), 'dir' => mb_substr($dir, 0, 120), 'comuna' => trim((string)($f['comuna'] ?? '')),
            'ruta' => trim((string)($f['ruta'] ?? '')), 'vend' => $vend, 'dias' => $dias, 'fono' => trim((string)($f['fono'] ?? '')), 'contacto' => mb_substr(trim((string)($f['contacto'] ?? '')), 0, 60)];
    }
    return [$out, $omit];
}
function cargarClientesHelados($token, $filas = [], $aplicar = false) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']); $filas = (array)$filas;
    if (!$filas) falla('El archivo no trae clientes.'); if (count($filas) > 3000) falla('El archivo trae demasiados clientes.');
    [$lista, $omit] = hel_clientes_limpiar($filas);
    if (!$lista) falla('No se encontró ningún cliente válido. Revisa que sea el archivo «asignación por cliente».');
    $dte = []; foreach (leer('CLIENTES') as $c) { $k = rut_norm($c['rut']); if ($k !== '' && trim($c['razon_social']) !== '') $dte[$k] = 1; }
    $ruts = []; $enDte = 0; $sinRut = 0; foreach ($lista as $c) { if ($c['rut'] === '') { $sinRut++; continue; } $ruts[$c['rut']] = 1; }
    foreach ($ruts as $k => $_) if (isset($dte[(string)$k])) $enDte++;
    $antes = hel_clientes_leer(); $res = ['locales' => count($lista), 'ruts' => count($ruts), 'enDte' => $enDte, 'sinDte' => count($ruts) - $enDte, 'sinRut' => $sinRut, 'omitidos' => $omit, 'antes' => count($antes), 'aplicado' => false];
    if ($aplicar) { config_guardar('HELADOS_CLIENTES', base64_encode(gzcompress(json_encode($lista, JSON_UNESCAPED_UNICODE), 6))); config_guardar('HELADOS_CLIENTES_INFO', json_encode(['fecha' => ahora(), 'por' => $u['nombre'] ?: $u['usuario']], JSON_UNESCAPED_UNICODE)); $res['aplicado'] = true; }
    return $res;
}
function getClientesHelados($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
    $lista = hel_clientes_leer(); $info = json_decode((string)config_leer('HELADOS_CLIENTES_INFO'), true) ?: [];
    $razon = []; foreach (leer('CLIENTES') as $c) { $k = rut_norm($c['rut']); if ($k !== '' && trim($c['razon_social']) !== '') $razon[$k] = trim($c['razon_social']); }
    $deuda = []; if ($lista) { $s = saldos_clientes(); foreach (['clientes', 'supermercados', 'distribuidores'] as $g) foreach (($s[$g] ?? []) as $c) { $k = rut_norm($c['rut'] ?? ''); if ($k !== '') $deuda[$k] = ($deuda[$k] ?? 0) + max(0, num($c['deuda'] ?? 0)); } }
    $out = []; foreach ($lista as $c) { $k = (string)$c['rut']; $c['rutFmt'] = $k !== '' ? rut_fmt($k) : ''; $c['razon'] = $razon[$k] ?? ''; $c['deuda'] = r0($deuda[$k] ?? 0); $out[] = $c; }
    return ['clientes' => $out, 'cargado' => $info['fecha'] ?? '', 'cargadoPor' => $info['por'] ?? ''];
}
