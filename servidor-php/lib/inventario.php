<?php
// Bloque 7: Inventario de bodega. Port de inventarioDia_, getInventario, guardarInventario, agregarProductoInv, getConfigInventario,
// guardarConfigInventario y aplicarNominaInventario (la nómina ya viene aplicada en los datos migrados: no se repite).
// Las columnas de salida personalizadas (INV_DEST) se guardan en la tabla _config.

const ROLES_INV = ['BODEGA', 'RENDICION', 'SUPERVISOR'];
function r3($x): float { return round($x * 1000) / 1000; }
function obj(array $a) { return $a ? $a : new stdClass(); }
function config_leer(string $k) {
    pdo()->exec('CREATE TABLE IF NOT EXISTS _config (clave VARCHAR(60) PRIMARY KEY, valor TEXT)');
    $s = pdo()->prepare('SELECT valor FROM _config WHERE clave = ?'); $s->execute([$k]); $v = $s->fetchColumn();
    return $v === false ? null : $v;
}
function config_guardar(string $k, string $v): void {
    pdo()->exec('CREATE TABLE IF NOT EXISTS _config (clave VARCHAR(60) PRIMARY KEY, valor TEXT)');
    $s = pdo()->prepare('DELETE FROM _config WHERE clave = ?'); $s->execute([$k]);
    $s = pdo()->prepare('INSERT INTO _config (clave, valor) VALUES (?, ?)'); $s->execute([$k, $v]);
}
function inv_destinos(): array {
    $g = json_decode((string)config_leer('INV_DEST'), true) ?: []; $base = CFGN('DEST_SECCION'); $o = [];
    foreach (['TERMINADOS', 'CONGELADOS', 'LAMINADOS'] as $sec) $o[$sec] = array_values(array_filter(isset($g[$sec]) && is_array($g[$sec]) ? $g[$sec] : ($base[$sec] ?? []), fn($x) => $x !== 'SUPERMERCADO'));
    return $o;
}
function productos_inv(bool $conOcultos = false): array {
    $out = [];
    foreach (leer_productos() as $p) {
        if ($p['seccion'] === '' || strtoupper($p['activo']) === 'FALSE') continue;
        if (!$conOcultos && (inv_oculto($p) || en_lista((array)CFGN('NO_VIGENTES'), $p))) continue;
        $out[] = ['codigo' => code_key($p['codigo']), 'nombre' => $p['nombre_vis'] !== '' ? $p['nombre_vis'] : nombre_vis(nombre_inv_de($p)), 'seccion' => $p['seccion'], 'unidad' => unidad_inv($p),
            'unidadVenta' => $p['unidad'], 'kgUn' => kg_unidad($p), 'pack' => pack_de($p), 'modo' => modo_de($p), 'oculto' => inv_oculto($p),
            'orden' => $p['orden_inv'] !== '' ? num($p['orden_inv']) : 5000 + num($p['orden'])];
    }
    usort($out, fn($a, $b) => $a['orden'] <=> $b['orden']); return $out;
}
function destino_desp(string $v): string {
    if (strpos($v, 'DIST:') === 0) return strtoupper(substr($v, 5));
    return CFGN('DESTINO_DE_VENDEDOR')[$v] ?? '';
}
function inventario_dia(string $fecha): array {
    $prods = productos_inv(); $dv = CFGN('DESTINO_DE_VENDEDOR');
    $vend = vendedores(); $colVend = array_values(array_map(fn($v) => $v['usuario'], array_filter($vend, fn($v) => !isset($dv[$v['usuario']]))));
    $dia = [];
    $D = function ($c, $f) use (&$dia) { $k = $c . '|' . $f; if (!isset($dia[$k])) $dia[$k] = ['saldo' => null, 'ingreso' => 0, 'ingreso2' => 0, 'cuad' => 0, 'salVend' => [], 'retVend' => [], 'otras' => [], 'otrasMan' => [], 'conteo' => null]; return $k; };
    $fechas = [];
    foreach (leer('INVENTARIO_MOV') as $m) { if ($m['fecha'] > $fecha) continue;
        $k = $D(code_key($m['codigo']), $m['fecha']); $q = num($m['cantidad']); $fechas[$m['fecha']] = 1; $x = &$dia[$k];
        if ($m['tipo'] === 'SALDO_INICIAL') $x['saldo'] = $q;
        elseif ($m['tipo'] === 'INGRESO') { if ($m['destino'] === 'FAB2') $x['ingreso2'] += $q; elseif ($m['destino'] === 'CUAD') $x['cuad'] += $q; else $x['ingreso'] += $q; }
        elseif ($m['tipo'] === 'SALIDA') { $x['otras'][$m['destino']] = ($x['otras'][$m['destino']] ?? 0) + $q; $x['otrasMan'][$m['destino']] = ($x['otrasMan'][$m['destino']] ?? 0) + $q; }
        elseif ($m['tipo'] === 'CONTEO') $x['conteo'] = $q;
        unset($x); }
    $pm = []; foreach ($prods as $p) $pm[$p['codigo']] = $p;
    foreach (leer('DESPACHO') as $d) { if ($d['fecha'] > $fecha) continue;
        $c = code_key($d['codigo']); $k = $D($c, $d['fecha']); $fechas[$d['fecha']] = 1; $x = &$dia[$k];
        $sal = num($d['salida']); $ret = num($d['retorno']); $pr = $pm[$c] ?? null;
        if ($pr && $pr['unidad'] === 'UN' && $pr['unidadVenta'] !== 'UN') {
            $est = fn($un) => ($un !== '' && $un !== null) ? num($un) : 0; $sal = $est($d['salida_un'] ?? ''); $ret = $est($d['retorno_un'] ?? ''); }
        if ($pr && $pr['unidad'] === 'UN') {
            $aUn = fn($v) => $v == round($v) ? $v : ($pr['kgUn'] > 0 ? round($v / $pr['kgUn']) : round($v)); $sal = $aUn($sal); $ret = $aUn($ret); }
        $dest = destino_desp((string)$d['vendedor']);
        if ($dest) $x['otras'][$dest] = ($x['otras'][$dest] ?? 0) + $sal - $ret;
        else { $x['salVend'][$d['vendedor']] = ($x['salVend'][$d['vendedor']] ?? 0) + $sal; $x['retVend'][$d['vendedor']] = ($x['retVend'][$d['vendedor']] ?? 0) + $ret; }
        unset($x); }
    $orden = array_values(array_filter(array_keys($fechas), fn($f) => $f < $fecha)); sort($orden);
    $cierre = function ($x, $ini) { $t = $ini - array_sum($x['salVend']) - array_sum($x['otras']) + $x['ingreso'] + $x['ingreso2'] + $x['cuad'] + array_sum($x['retVend']); return [$t, $x['conteo'] !== null ? $x['conteo'] : $t]; };
    $vacio = ['saldo' => null, 'ingreso' => 0, 'ingreso2' => 0, 'cuad' => 0, 'salVend' => [], 'retVend' => [], 'otras' => [], 'otrasMan' => [], 'conteo' => null];
    $filas = [];
    foreach ($prods as $p) {
        $stock = 0; $conH = false;
        foreach ($orden as $f) { $x = $dia[$p['codigo'] . '|' . $f] ?? null; if (!$x) continue; $conH = true; $ini = $x['saldo'] !== null ? $x['saldo'] : $stock; $stock = $cierre($x, $ini)[1]; }
        $x = $dia[$p['codigo'] . '|' . $fecha] ?? $vacio;
        $inicial = $x['saldo'] !== null ? $x['saldo'] : $stock; [$teo, $fin] = $cierre($x, $inicial);
        $filas[] = array_merge($p, ['inicial' => r3($inicial), 'inicialManual' => $x['saldo'] !== null, 'conHistoria' => $conH || $x['saldo'] !== null,
            'salVend' => obj($x['salVend']), 'retVend' => obj($x['retVend']), 'otras' => obj($x['otras']), 'otrasManual' => obj($x['otrasMan']), 'ingreso' => r3($x['ingreso']), 'ingreso2' => r3($x['ingreso2']),
            'cuad' => r3($x['cuad']), 'conteo' => $x['conteo'], 'teorico' => r3($teo), 'final' => r3($fin), 'ajuste' => $x['conteo'] !== null ? r3($x['conteo'] - $teo) : 0]);
    }
    return ['fecha' => $fecha, 'vendedores' => array_map(function ($u) use ($vend) { $n = $u; foreach ($vend as $v) if ($v['usuario'] === $u) $n = $v['nombre'] ?: $u; return ['usuario' => $u, 'nombre' => $n]; }, $colVend),
        'destinos' => CFGN('DESTINOS'), 'destinosSec' => inv_destinos(), 'distribuidores' => CFGN('DISTRIBUIDORES'), 'secciones' => array_map(fn($x) => ['id' => $x[0], 'nombre' => $x[1]], negocio()['SECCIONES_INV']), 'filas' => $filas];
}
/** v380: productos de la nómina de Mi DTE que faltan en PRODUCTOS (se crean una sola vez, con su código y nombre exactos). */
const NOMINA_EXTRA = [['LAMINADOS', 'QUESO UNTABLE CHEDDAR TONADITA 10X100GR', 'PTR008', 'QUESO POTE TONADITA UNTABLE CLASICO 6X180G', 'UN'],
    ['CAMARA', 'TRUTRO ENTERO INTERFOLIADO 15 KILOS', 'PC301', 'TRUTRO CUARTO', 'KG']];
function asegurar_nomina_extra(): void {
    static $hecho = false; if ($hecho) return; $hecho = true;
    $marca = 'NOMINA_EXTRA_v2'; if (config_leer($marca) !== null) return;
    con_candado(function () use ($marca) {
        $prods = leer('PRODUCTOS'); $nuevos = [];
        foreach (NOMINA_EXTRA as [$sec, $nombre, $cod, $despuesDe, $uni]) {
            foreach ($prods as $x) if (code_key($x['codigo']) === code_key($cod)) continue 2;
            $ord = 5000; foreach ($prods as $x) if ($x['seccion'] === $sec && $x['orden_inv'] !== '') { $ord = max($ord, 0); if (clave_inv(nombre_inv_de($x)) === clave_inv($despuesDe)) $ord = num($x['orden_inv']) + 5; }
            if ($ord === 5000) foreach ($prods as $x) if ($x['seccion'] === $sec && $x['orden_inv'] !== '') $ord = max($ord === 5000 ? 0 : $ord, num($x['orden_inv']) + 10);
            $nuevos[] = ['codigo' => $cod, 'nombre' => $nombre, 'categoria' => $sec, 'unidad' => $uni ?? 'UN', 'precio' => '', 'orden' => 900, 'activo' => 'TRUE', 'seccion' => $sec, 'nombre_inv' => $nombre, 'orden_inv' => $ord, 'inv_oculto' => ''];
        }
        if ($nuevos) { agregar('PRODUCTOS', $nuevos); olvidar('PRODUCTOS'); global $MEMO; unset($MEMO['__prod']); }
        config_guardar($marca, date('c'));
    });
}
function getInventario($token, $fecha = '') {
    $u = auth($token, ['BODEGA', 'RENDICION', 'SUPERVISOR', 'GERENCIA', 'STOCK']); asegurar_nomina_extra();
    $fecha = norm_fecha($fecha) ?: hoy(); $r = inventario_dia($fecha);
    if ($u['rol'] === 'STOCK') { $ok = ['TERMINADOS' => 1, 'CAMARA' => 1];
        $r['secciones'] = array_values(array_filter($r['secciones'], fn($x) => isset($ok[$x['id']]))); $r['filas'] = array_values(array_filter($r['filas'], fn($f) => isset($ok[$f['seccion']]))); }
    $r['nominaPendiente'] = false; return $r;
}
function guardarInventario($token, $fecha = '', $filas = []) {
    $u = auth($token, ROLES_INV); $fecha = norm_fecha($fecha) ?: hoy();
    return con_candado(function () use ($u, $fecha, $filas) {
        $cod = []; foreach ((array)$filas as $f) $cod[code_key($f['codigo'])] = $f;
        $quitar = [];
        foreach (consultar('INVENTARIO_MOV', ['fecha' => $fecha]) as $m) { $c = code_key($m['codigo']);
            if (isset($cod[$c]) && ($m['tipo'] !== 'SALDO_INICIAL' || array_key_exists('inicial', $cod[$c]) && $cod[$c]['inicial'] !== null)) $quitar[] = $m['_row']; }
        if ($quitar) borrar('INVENTARIO_MOV', $quitar);
        $nuevos = []; $ts = ahora();
        $add = function ($c, $tipo, $destino, $q) use (&$nuevos, $fecha, $u, $ts) {
            if ($q === '' || $q === null || !is_numeric(str_replace(',', '.', (string)$q))) return; $q = num($q);
            if ($tipo !== 'CONTEO' && $tipo !== 'SALDO_INICIAL' && $q == 0) return;
            $nuevos[] = ['key' => implode('|', [$fecha, $c, $tipo, $destino]), 'fecha' => $fecha, 'codigo' => $c, 'tipo' => $tipo, 'destino' => $destino, 'cantidad' => $q, 'obs' => '', 'registrado_por' => $u['usuario'], 'registrado' => $ts]; };
        $inv = null;
        foreach ((array)$filas as $f) { $c = code_key($f['codigo']);
            if (isset($f['inicial']) && $f['inicial'] !== '') {
                if ($u['rol'] === 'BODEGA') { $inv = $inv ?: inventario_dia($fecha); foreach ($inv['filas'] as $x) if ($x['codigo'] === $c && $x['conHistoria'] && !$x['inicialManual']) falla('El inventario inicial de ' . $c . ' viene del día anterior. Si no calza, registra un conteo físico.'); }
                $add($c, 'SALDO_INICIAL', '', $f['inicial']); }
            $add($c, 'INGRESO', '', $f['ingreso'] ?? ''); $add($c, 'INGRESO', 'FAB2', $f['ingreso2'] ?? ''); $add($c, 'INGRESO', 'CUAD', $f['cuad'] ?? '');
            foreach ((array)($f['otras'] ?? []) as $d => $q) $add($c, 'SALIDA', norm_txt($d), $q);
            $add($c, 'CONTEO', '', $f['conteo'] ?? ''); }
        if ($nuevos) agregar('INVENTARIO_MOV', $nuevos);
        olvidar('INVENTARIO_MOV'); return inventario_dia($fecha);
    });
}
function agregarProductoInv($token, $p = []) {
    auth($token, ROLES_INV);
    $sec = null; foreach (negocio()['SECCIONES_INV'] as $x) if ($x[0] === ($p['seccion'] ?? '')) $sec = $x; if (!$sec) falla('Sección inválida.');
    $nombre = strtoupper(trim((string)($p['nombre'] ?? ''))); if ($nombre === '') falla('Escribe el nombre del producto.');
    return con_candado(function () use ($p, $sec, $nombre) {
        $prods = leer('PRODUCTOS'); $ex = null;
        foreach ($prods as $x) if ($x['seccion'] === $p['seccion'] && clave_inv(nombre_inv_de($x)) === clave_inv($nombre)) { $ex = $x; break; }
        if ($ex) { cambiar('PRODUCTOS', $ex['_row'], ['activo' => 'TRUE', 'inv_oculto' => '']); olvidar('PRODUCTOS'); global $MEMO; unset($MEMO['__prod']); return true; }
        $fin = 10; foreach ($prods as $x) if ($x['seccion'] === $p['seccion'] && $x['orden_inv'] !== '') $fin = max($fin, num($x['orden_inv']) + 10);
        $usados = []; foreach ($prods as $x) $usados[code_key($x['codigo'])] = 1;
        $b0 = ($p['seccion'] === 'CAMARA' ? '?CAM-' : '?') . substr(clave_inv($nombre), 0, 18); $codigo = $b0; $n = 2; while (isset($usados[code_key($codigo)])) $codigo = $b0 . $n++;
        agregar('PRODUCTOS', [['codigo' => $codigo, 'nombre' => $nombre, 'categoria' => $p['seccion'] === 'CAMARA' ? 'MATERIA PRIMA' : $p['seccion'], 'unidad' => $p['unidad'] ?? $sec[2], 'precio' => '', 'orden' => 900,
            'activo' => 'TRUE', 'seccion' => $p['seccion'], 'nombre_inv' => $nombre, 'orden_inv' => $fin, 'inv_oculto' => '']]);
        global $MEMO; unset($MEMO['__prod']); return true;
    });
}
function getConfigInventario($token) {
    auth($token, ROLES_INV);
    return ['secciones' => array_map(fn($x) => ['id' => $x[0], 'nombre' => $x[1]], negocio()['SECCIONES_INV']), 'destinos' => inv_destinos(), 'distribuidores' => CFGN('DISTRIBUIDORES'),
        'productos' => array_map(fn($p) => ['codigo' => $p['codigo'], 'nombre' => $p['nombre'], 'seccion' => $p['seccion'], 'unidad' => $p['unidad'], 'oculto' => $p['oculto']], productos_inv(true))];
}
function guardarConfigInventario($token, $cfg = []) {
    auth($token, ROLES_INV); $cfg = (array)$cfg;
    return con_candado(function () use ($cfg) {
        $por = []; foreach (leer('PRODUCTOS') as $p) $por[code_key($p['codigo'])] = $p;
        $secs = array_map(fn($q) => $q[0], negocio()['SECCIONES_INV']); $seq = []; $vistos = [];
        foreach ((array)($cfg['productos'] ?? []) as $x) { $p = $por[code_key($x['codigo'])] ?? null; if (!$p || $p['seccion'] === '') continue;
            $sec = in_array($x['seccion'] ?? '', $secs, true) ? $x['seccion'] : $p['seccion'];
            $clave = $sec . '|' . clave_inv(nombre_inv_de($p)); if (isset($vistos[$clave])) falla('«' . nombre_inv_de($p) . '» está repetido en la sección ' . $sec . '.'); $vistos[$clave] = 1;
            $seq[$sec] = ($seq[$sec] ?? 0) + 1; $ord = $seq[$sec] * 10; $ocu = !empty($x['oculto']);
            if ($p['seccion'] === $sec && inv_oculto($p) === $ocu && (string)$p['orden_inv'] === (string)$ord) continue;
            cambiar('PRODUCTOS', $p['_row'], ['seccion' => $sec, 'inv_oculto' => $ocu ? 'TRUE' : '', 'orden_inv' => $ord]); }
        $dest = [];
        foreach (['TERMINADOS', 'CONGELADOS', 'LAMINADOS'] as $sec) { $v = array_values(array_filter(array_map('norm_txt', (array)(($cfg['destinos'] ?? [])[$sec] ?? inv_destinos()[$sec])), fn($x) => $x && $x !== 'SUPERMERCADO')); $dest[$sec] = array_values(array_unique($v)); }
        config_guardar('INV_DEST', json_encode($dest)); global $MEMO; unset($MEMO['__prod']); olvidar('PRODUCTOS');
        return ['ok' => true];
    });
}
function aplicarNominaInventario($token) { auth($token, ROLES_INV); return ['ok' => true, 'yaAplicada' => true]; }

/**
 * Carga única del inventario inicial de un día (p. ej. lo que quedó el viernes) desde una planilla.
 * SOLO escribe filas SALDO_INICIAL de esa fecha: no toca Despacho, ingresos, salidas, conteos ni nada anotado ese día.
 * items = [{codigo?, nombre?, cantidad}]. aplicar=false → solo muestra qué haría (vista previa).
 */
function cargarSaldoInicial($token, $fecha = '', $items = [], $aplicar = false, $conSalidas = false) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']); $fecha = norm_fecha($fecha) ?: hoy();
    $prods = productos_inv(true); $porCod = []; $porNom = []; $porNomSec = [];
    foreach (leer_productos() as $p) { $c = code_key($p['codigo']); foreach ([$p['nombre'], $p['nombre_inv'], $p['nombre_vis']] as $n) if ($n !== '') $porNom[clave_inv($n)] = $c; }
    foreach ($prods as $p) { $porCod[$p['codigo']] = $p; $porNom[clave_inv($p['nombre'])] = $p['codigo']; $porNomSec[clave_inv($p['nombre']) . '|' . $p['seccion']] = $p['codigo']; }
    // v384: con la planilla «Nómina» (kilos / unidades / packs) la cantidad se elige según la unidad en que el inventario cuenta el producto
    $secDe = ['PRODUCTOS TERMINADOS' => 'TERMINADOS', 'CAMARA DE CARNES' => 'CAMARA', 'CONGELADOS Y CARNICOS' => 'CONGELADOS', 'LAMINADOS, QUESOS Y VERDURAS' => 'LAMINADOS'];
    $dia = $conSalidas ? array_column(inventario_dia($fecha)['filas'], null, 'codigo') : [];
    $ok = []; $sin = []; $vistos = [];
    foreach ((array)$items as $it) {
        $nom = trim((string)($it['nombre'] ?? ''));
        $sec = $secDe[strtoupper(strtr(trim((string)($it['seccion'] ?? '')), ['Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'á' => 'A', 'é' => 'E', 'í' => 'I', 'ó' => 'O', 'ú' => 'U']))] ?? '';
        $c = ''; if (!empty($it['codigo']) && isset($porCod[code_key($it['codigo'])])) $c = code_key($it['codigo']);
        if ($c === '' && $nom !== '') $c = ($sec !== '' ? ($porNomSec[clave_inv($nom) . '|' . $sec] ?? '') : '') ?: ($porNom[clave_inv($nom)] ?? '');
        if ($c === '' || !isset($porCod[$c])) { $sin[] = ['nombre' => $nom ?: (string)($it['codigo'] ?? ''), 'motivo' => 'no está en el inventario']; continue; }
        $p = $porCod[$c];
        if (array_key_exists('kilos', $it) || array_key_exists('unidades', $it) || array_key_exists('packs', $it)) {
            $kg = $it['kilos'] ?? ''; $un = $it['unidades'] ?? ''; $pk = $it['packs'] ?? ''; $isn = fn($v) => $v !== '' && $v !== null && is_numeric(str_replace(',', '.', (string)$v));
            if ($p['unidad'] === 'KG') $cantS = $isn($kg) ? $kg : ($isn($un) ? $un : '');
            elseif ($isn($un)) $cantS = $un;
            elseif ($isn($pk)) $cantS = $p['modo'] === 'CAJA' ? $pk : num($pk) * max(1, (float)($p['pack'] ?: ($it['packUn'] ?? 1)));
            elseif ($isn($kg) && $p['kgUn'] > 0) $cantS = round(num($kg) / $p['kgUn']);
            else $cantS = 0;   // casilla vacía = no hay
        } else $cantS = $it['cantidad'] ?? '';
        if ($cantS === '' || $cantS === null || !is_numeric(str_replace(',', '.', (string)$cantS))) { $sin[] = ['nombre' => $nom ?: $c, 'motivo' => 'sin cantidad']; continue; }
        if (isset($vistos[$c])) { $sin[] = ['nombre' => $nom ?: $c, 'motivo' => 'repetido en la planilla']; continue; } $vistos[$c] = 1;
        $cant = num($cantS); $ini = $cant;
        if ($conSalidas && isset($dia[$c])) { $x = $dia[$c];   // lo contado ya no tiene las salidas de hoy: se devuelven para que el stock de ahora sea justo lo contado
            $ini = $cant + array_sum((array)$x['salVend']) + array_sum((array)$x['otras']) - array_sum((array)$x['retVend']) - $x['ingreso'] - $x['ingreso2'] - $x['cuad']; }
        $ok[] = ['codigo' => $c, 'nombre' => $p['nombre'], 'unidad' => $p['unidad'], 'cantidad' => round($cant, 3), 'inicial' => round($ini, 3)];
    }
    if (!$aplicar) return ['aplicado' => false, 'fecha' => $fecha, 'ok' => $ok, 'sinCoincidencia' => $sin, 'conSalidas' => (bool)$conSalidas];
    if (!$ok) falla('No hay ningún producto para cargar.');
    return con_candado(function () use ($u, $fecha, $ok, $sin) {
        $cods = array_column($ok, 'codigo'); $quitar = [];
        foreach (consultar('INVENTARIO_MOV', ['fecha' => $fecha]) as $m) if ($m['tipo'] === 'SALDO_INICIAL' && in_array(code_key($m['codigo']), $cods, true)) $quitar[] = $m['_row'];
        if ($quitar) borrar('INVENTARIO_MOV', $quitar);
        $ts = ahora(); $nuevos = [];
        foreach ($ok as $o) $nuevos[] = ['key' => implode('|', [$fecha, $o['codigo'], 'SALDO_INICIAL', '']), 'fecha' => $fecha, 'codigo' => $o['codigo'], 'tipo' => 'SALDO_INICIAL', 'destino' => '', 'cantidad' => $o['inicial'], 'obs' => 'Carga desde planilla', 'registrado_por' => $u['usuario'], 'registrado' => $ts];
        agregar('INVENTARIO_MOV', $nuevos); olvidar('INVENTARIO_MOV');
        error_log('cargarSaldoInicial ' . $fecha . ' por ' . $u['usuario'] . ': ' . count($nuevos) . ' productos');
        return ['aplicado' => true, 'fecha' => $fecha, 'cargados' => count($nuevos), 'ok' => $ok, 'sinCoincidencia' => $sin];
    });
}
