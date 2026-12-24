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
/* ---- v416: versiones de la nómina por fecha ----
   Cada vez que se cambia la lista (planilla o mover de categoría) se guarda una «foto» de cómo estaba ANTES, válida para los días anteriores
   al cambio (clave NH:<fecha del cambio> en _config; items [codigo, seccion, orden_inv, oculto]). Un día F usa la foto más cercana con fecha > F;
   si no hay, usa la lista vigente. Así los días pasados se siguen viendo como se anotaron. */
function nomina_estado_actual(): array {
    $o = []; foreach (leer('PRODUCTOS') as $p) { if ($p['seccion'] === '' || strtoupper($p['activo']) === 'FALSE') continue;
        $o[] = [code_key($p['codigo']), $p['seccion'], (string)$p['orden_inv'], inv_oculto($p) ? 1 : 0]; }
    return $o;
}
function nomina_foto_antes(string $desde): void {
    $k = 'NH:' . $desde; if (config_leer($k) !== null) return;   // ya hay foto de lo que regía antes de esa fecha
    // v422: si ya hay fotos posteriores, lo que regía antes de «desde» es la más cercana (no la lista de hoy)
    $sig = null; foreach (pdo()->query("SELECT clave FROM _config WHERE clave LIKE 'NH:%'")->fetchAll(PDO::FETCH_COLUMN) as $c) { $d = substr($c, 3); if ($d > $desde && ($sig === null || $d < $sig)) $sig = $d; }
    config_guardar($k, $sig !== null ? (string)config_leer('NH:' . $sig) : json_encode(nomina_estado_actual()));
}
/* v421: un cambio puede valer desde un día pasado. La foto NH:<desde> guarda lo anterior (días < desde); los productos tocados se ponen también en las fotos posteriores
   (NH:d con d > desde), que son las que usarían los días entre «desde» y hoy. */
function nomina_parchar_fotos(string $desde, array $codigos): void {
    if (!$codigos) return; $nuevo = [];
    foreach (leer('PRODUCTOS') as $p) { $ck = (string)code_key($p['codigo']); if (isset($codigos[$ck]) && $p['seccion'] !== '') $nuevo[$ck] = [$ck, $p['seccion'], (string)$p['orden_inv'], inv_oculto($p) ? 1 : 0]; }
    foreach (pdo()->query("SELECT clave FROM _config WHERE clave LIKE 'NH:%'")->fetchAll(PDO::FETCH_COLUMN) as $c) {
        $d = substr($c, 3); if ($d <= $desde) continue;
        $it = []; foreach ((array)json_decode((string)config_leer($c), true) as $x) $it[(string)$x[0]] = $x;
        foreach ($nuevo as $ck => $x) $it[$ck] = $x;
        config_guardar($c, json_encode(array_values($it)));
    }
}
function nomina_foto_de(string $fecha): ?array {
    global $MEMO;
    if (!isset($MEMO['__nh'])) {
        pdo()->exec('CREATE TABLE IF NOT EXISTS _config (clave VARCHAR(60) PRIMARY KEY, valor TEXT)');
        $MEMO['__nh'] = []; foreach (pdo()->query("SELECT clave FROM _config WHERE clave LIKE 'NH:%'")->fetchAll(PDO::FETCH_COLUMN) as $c) $MEMO['__nh'][] = substr($c, 3);
        sort($MEMO['__nh']);
    }
    foreach ($MEMO['__nh'] as $d) if ($d > $fecha) {
        if (!isset($MEMO['__nhf'][$d])) { $MEMO['__nhf'][$d] = []; foreach ((array)json_decode((string)config_leer('NH:' . $d), true) as $x) $MEMO['__nhf'][$d][$x[0]] = [$x[1], $x[2], $x[3]]; }
        return $MEMO['__nhf'][$d];
    }
    return null;
}
function productos_inv(bool $conOcultos = false, ?string $fecha = null): array {
    $out = []; $foto = $fecha ? nomina_foto_de($fecha) : null;
    foreach (leer_productos() as $p) {
        if ($foto !== null) { $f = $foto[code_key($p['codigo'])] ?? null; if (!$f) continue;   // no existía en esa fecha
            $p['seccion'] = $f[0]; $p['orden_inv'] = $f[1]; $p['inv_oculto'] = $f[2] ? 'TRUE' : ''; $p['activo'] = 'TRUE'; }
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
    $prods = productos_inv(false, $fecha); $dv = CFGN('DESTINO_DE_VENDEDOR');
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
    $cierre = function ($x, $ini) { $t = $ini - array_sum($x['salVend']) - array_sum($x['otras']) + $x['ingreso'] + $x['ingreso2'] + $x['cuad'] + array_sum($x['retVend']); return [$t, $x['conteo'] !== null ? $x['conteo'] + array_sum($x['retVend']) + $x['ingreso'] + $x['ingreso2'] : $t]; };   // v436/v441: el conteo se hace antes de los retornos y de las entradas de fábrica; ambos se suman encima
    $vacio = ['saldo' => null, 'ingreso' => 0, 'ingreso2' => 0, 'cuad' => 0, 'salVend' => [], 'retVend' => [], 'otras' => [], 'otrasMan' => [], 'conteo' => null];
    $filas = [];
    foreach ($prods as $p) {
        $stock = 0; $conH = false;
        foreach ($orden as $f) { $x = $dia[$p['codigo'] . '|' . $f] ?? null; if (!$x) continue; $conH = true; $ini = $x['saldo'] !== null ? $x['saldo'] : $stock; $stock = $cierre($x, $ini)[1]; }
        $x = $dia[$p['codigo'] . '|' . $fecha] ?? $vacio;
        $inicial = $x['saldo'] !== null ? $x['saldo'] : $stock; [$teo, $fin] = $cierre($x, $inicial);
        $filas[] = array_merge($p, ['inicial' => r3($inicial), 'inicialManual' => $x['saldo'] !== null, 'conHistoria' => $conH || $x['saldo'] !== null,
            'salVend' => obj($x['salVend']), 'retVend' => obj($x['retVend']), 'otras' => obj($x['otras']), 'otrasManual' => obj($x['otrasMan']), 'ingreso' => r3($x['ingreso']), 'ingreso2' => r3($x['ingreso2']),
            'cuad' => r3($x['cuad']), 'conteo' => $x['conteo'], 'teorico' => r3($teo), 'final' => r3($fin), 'ajuste' => $x['conteo'] !== null ? r3($x['conteo'] - ($teo - array_sum($x['retVend']) - $x['ingreso'] - $x['ingreso2'])) : 0]);
    }
    return ['fecha' => $fecha, 'vendedores' => array_map(function ($u) use ($vend) { $n = $u; foreach ($vend as $v) if ($v['usuario'] === $u) $n = $v['nombre'] ?: $u; return ['usuario' => $u, 'nombre' => $n]; }, $colVend),
        'destinos' => CFGN('DESTINOS'), 'destinosSec' => inv_destinos(), 'distribuidores' => CFGN('DISTRIBUIDORES'), 'secciones' => array_map(fn($x) => ['id' => $x[0], 'nombre' => $x[1]], negocio()['SECCIONES_INV']), 'filas' => $filas];
}
/** v380: productos de la nómina de Mi DTE que faltan en PRODUCTOS (se crean una sola vez, con su código y nombre exactos). */
const NOMINA_EXTRA = [['LAMINADOS', 'QUESO UNTABLE CHEDDAR TONADITA 10X100GR', 'PTR008', 'QUESO POTE TONADITA UNTABLE CLASICO 6X180G', 'UN'],
    ['CAMARA', 'TRUTRO ENTERO INTERFOLIADO 15 KILOS', 'PC301', 'TRUTRO CUARTO', 'KG']];
function asegurar_nomina_extra(): void {
    static $hecho = false; if ($hecho) return; $hecho = true;
    // v423: el trutro interfoliado (PC301) debe verse desde el viernes 18-12: se pone en las fotos de los días 18 en adelante (una sola vez)
    $mr = 'RETRO_PC301_v1';
    if (config_leer($mr) === null) { $ck = (string)code_key('PC301'); $hay = false; foreach (leer('PRODUCTOS') as $p) if ((string)code_key($p['codigo']) === $ck && $p['seccion'] !== '') $hay = true;
        if ($hay) { nomina_parchar_fotos('2026-12-18', [$ck => 1]); nomina_reset_memo(); config_guardar($mr, date('c')); } }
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
function nomina_reset_memo(): void { global $MEMO; unset($MEMO['__prod'], $MEMO['__nh'], $MEMO['__nhf']); olvidar('PRODUCTOS'); }
function getConfigInventario($token) {
    auth($token, ROLES_INV);
    return ['secciones' => array_map(fn($x) => ['id' => $x[0], 'nombre' => $x[1]], negocio()['SECCIONES_INV']), 'destinos' => inv_destinos(), 'distribuidores' => CFGN('DISTRIBUIDORES'),
        'productos' => array_map(fn($p) => ['codigo' => $p['codigo'], 'nombre' => $p['nombre'], 'seccion' => $p['seccion'], 'unidad' => $p['unidad'], 'oculto' => $p['oculto']], productos_inv(true)),
        'ultima' => json_decode((string)config_leer('NOMINA_ULTIMA'), true) ?: null];
}
/** v416: en la app solo se puede mover un producto de categoría (no agregar, renombrar, ocultar ni reordenar). Vale desde hoy: los días anteriores no cambian. */
function guardarConfigInventario($token, $cfg = []) {
    $u = auth($token, ROLES_INV); $cfg = (array)$cfg;
    return con_candado(function () use ($cfg, $u) {
        $por = []; foreach (leer('PRODUCTOS') as $p) $por[code_key($p['codigo'])] = $p;
        $secs = array_map(fn($q) => $q[0], negocio()['SECCIONES_INV']);
        $mover = [];
        foreach ((array)($cfg['productos'] ?? []) as $x) { $p = $por[code_key($x['codigo'] ?? '')] ?? null; if (!$p || $p['seccion'] === '' || inv_oculto($p)) continue;
            $sec = (string)($x['seccion'] ?? ''); if (!in_array($sec, $secs, true)) falla('Sección inválida.');
            if ($sec !== $p['seccion']) $mover[] = [$p, $sec]; }
        if (!$mover) return ['ok' => true, 'movidos' => 0];
        $fin = []; foreach ($por as $p) if ($p['seccion'] !== '' && $p['orden_inv'] !== '') $fin[$p['seccion']] = max($fin[$p['seccion']] ?? 0, num($p['orden_inv']));
        $clavesPor = []; foreach ($por as $p) if ($p['seccion'] !== '' && !inv_oculto($p) && strtoupper($p['activo']) !== 'FALSE') $clavesPor[$p['seccion'] . '|' . clave_inv(nombre_inv_de($p))] = code_key($p['codigo']);
        foreach ($mover as [$p, $sec]) { $k = $sec . '|' . clave_inv(nombre_inv_de($p)); if (isset($clavesPor[$k]) && $clavesPor[$k] !== code_key($p['codigo'])) falla('«' . nombre_inv_de($p) . '» ya existe en esa categoría.'); }
        nomina_foto_antes(hoy());
        foreach ($mover as [$p, $sec]) { $fin[$sec] = ($fin[$sec] ?? 0) + 10; cambiar('PRODUCTOS', $p['_row'], ['seccion' => $sec, 'orden_inv' => $fin[$sec]]); }
        nomina_reset_memo();
        config_guardar('NOMINA_ULTIMA', json_encode(['fecha' => hoy(), 'por' => $u['nombre'] ?: $u['usuario'], 'tipo' => 'mover', 'movidos' => count($mover)]));
        return ['ok' => true, 'movidos' => count($mover)];
    });
}
/* ---- v416: actualizar la lista de productos desde una planilla (Sección, Código, Producto [, Unidad]) ---- */
function nomina_seccion_de($t): string {
    $k = clave_inv($t); if ($k === '') return '';
    foreach (negocio()['SECCIONES_INV'] as $s) if ($k === clave_inv($s[0]) || $k === clave_inv($s[1])) return $s[0];
    foreach (['TERMINAD' => 'TERMINADOS', 'CONGELAD' => 'CONGELADOS', 'LAMINAD' => 'LAMINADOS', 'CAMARA' => 'CAMARA'] as $f => $id) if (strpos($k, $f) !== false) return $id;
    return '';
}
/** v419: en la planilla «023», «0022» o «000011» NO son 23, 22 ni 11 (son insumos distintos en Mi DTE): un código con ceros al inicio se compara tal cual. */
function cod_plan(string $c): string { $c = trim($c); return preg_match('/^0\d+$/', $c) ? '0:' . $c : code_key($c); }
/** Compara la planilla con la lista vigente. $aplicar = false solo muestra; true además escribe (vale desde hoy). */
function actualizarNominaInventario($token, $items = [], $aplicar = false, $opc = []) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']); $items = (array)$items;
    if (!$items) falla('La planilla no trae productos.');
    $hacer = function () use ($items, $aplicar, $u, $opc) {
        $desde = norm_fecha((string)($opc['desde'] ?? '')) ?: hoy();
        if ($desde > hoy()) falla('La fecha de inicio no puede ser futura.');
        if ($desde < date('Y-m-d', strtotime(hoy() . ' -45 days'))) falla('La fecha de inicio no puede ser de hace más de 45 días.');
        $dte = !empty($opc['dte']); $asignar = (array)($opc['asignar'] ?? []); $ignorar = json_decode((string)config_leer('NOMINA_IGNORAR'), true) ?: []; $ignNuevos = []; $sinSec = [];
        $prods = leer('PRODUCTOS'); $secUni = []; foreach (negocio()['SECCIONES_INV'] as $s) $secUni[$s[0]] = $s[2] ?: 'UN';
        $porCod = []; $porNom = [];
        foreach ($prods as $p) { if ($p['seccion'] !== '' || strtoupper($p['activo']) !== 'FALSE') { $porCod[code_key($p['codigo'])][] = $p; } $porNom[clave_inv(nombre_inv_de($p))][] = $p; $porNom[clave_inv($p['nombre'])][] = $p; }
        $elegir = function (array $c, string $sec) { foreach ($c as $p) if ($p['seccion'] === $sec) return $p; foreach ($c as $p) if ($p['seccion'] !== '' && !inv_oculto($p)) return $p; return $c[0]; };
        $errores = []; $cods = []; $noms = []; $lista = []; $secIncl = [];
        foreach ($items as $i => $x) { $fila = $i + 2;
            $sec = nomina_seccion_de($x['seccion'] ?? ''); $nombre = strtoupper(trim((string)($x['nombre'] ?? ''))); $cod = trim((string)($x['codigo'] ?? ''));
            if ($nombre === '' && $cod === '') continue;
            if ($sec === '' && $dte && trim((string)($x['seccion'] ?? '')) === '') {   // v417: listado de Mi DTE (sin Sección): lo que ya existe conserva su sección; lo nuevo se elige en pantalla
                $ck0 = $cod !== '' && $cod[0] !== '?' ? cod_plan($cod) : ''; $cand = $ck0 !== '' ? ($porCod[$ck0] ?? null) : null; if (!$cand) $cand = $porNom[clave_inv($nombre)] ?? null;
                if ($cand) { $pp = $elegir($cand, ''); $sec = $pp['seccion']; }
                if ($sec === '') { $clave = $ck0 !== '' ? (string)$ck0 : clave_inv($nombre);
                    if (in_array($clave, $ignorar, true)) continue;
                    $a = strtoupper(trim((string)($asignar[$cod] ?? $asignar[$clave] ?? '')));
                    if ($a === 'NO') { $ignNuevos[] = $clave; continue; }
                    $sec = nomina_seccion_de($a); if ($sec === '') { $sinSec[] = ['codigo' => $cod, 'nombre' => $nombre]; continue; } }
            }
            if ($sec === '') { $errores[] = 'Fila ' . $fila . ' («' . $nombre . '»): la sección «' . ($x['seccion'] ?? '') . '» no se reconoce.'; continue; }
            if ($nombre === '') { $errores[] = 'Fila ' . $fila . ': falta el nombre del producto.'; continue; }
            $ck = $cod !== '' && $cod[0] !== '?' ? cod_plan($cod) : '';
            if ($ck !== '' && $ck[0] === '0' && $ck[1] === ':' && !isset($porNom[clave_inv($nombre)])) { $errores[] = 'Fila ' . $fila . ' («' . $nombre . '»): el código ' . $cod . ' empieza con ceros y no se puede agregar al inventario. Márcalo como «No va».'; continue; }
            if ($ck !== '') { if (isset($cods[$ck])) { $errores[] = 'El código ' . $cod . ' está repetido (filas ' . $cods[$ck] . ' y ' . $fila . ').'; continue; } $cods[$ck] = $fila; }
            $nk = $sec . '|' . clave_inv($nombre); if (isset($noms[$nk])) { $errores[] = '«' . $nombre . '» está repetido en la misma sección (filas ' . $noms[$nk] . ' y ' . $fila . ').'; continue; } $noms[$nk] = $fila;
            $uni = strtoupper(trim((string)($x['unidad'] ?? ''))); $uni = in_array($uni, ['KG', 'UN'], true) ? $uni : '';
            $lista[] = ['sec' => $sec, 'cod' => $ck, 'codOrig' => $cod, 'nombre' => $nombre, 'unidad' => $uni]; $secIncl[$sec] = 1;
        }
        if ($errores) return ['ok' => false, 'errores' => $errores];
        if (!$lista && !$sinSec) falla('La planilla no trae productos.');
        $visibles = []; foreach (productos_inv(false) as $p) $visibles[$p['codigo']] = $p;
        // v422: fotos posteriores a «desde» (días entre «desde» y hoy) donde cada producto todavía no existe
        $fotosPost = []; if ($desde < hoy()) foreach (pdo()->query("SELECT clave FROM _config WHERE clave LIKE 'NH:%'")->fetchAll(PDO::FETCH_COLUMN) as $c) { $d = substr($c, 3); if ($d <= $desde) continue;
            $m = []; foreach ((array)json_decode((string)config_leer($c), true) as $x) $m[(string)$x[0]] = 1; $fotosPost[$d] = $m; }
        $retro = [];
                $nuevos = $mover = $mostrar = $renombres = []; $igual = 0; $fin = [];
        $ordMax = function (string $sec) use ($prods) { $m = 0; foreach ($prods as $p) if ($p['seccion'] === $sec && $p['orden_inv'] !== '') $m = max($m, num($p['orden_inv'])); return $m; }; $tocados = []; $seq = []; $plan = [];
        foreach ($lista as $it) {
            $c = $it['cod'] !== '' ? ($porCod[$it['cod']] ?? null) : null; if (!$c) $c = $porNom[clave_inv($it['nombre'])] ?? null;
            $seq[$it['sec']] = ($seq[$it['sec']] ?? 0) + 1; $ord = $seq[$it['sec']] * 10;
            if ($dte) { $fin[$it['sec']] = ($fin[$it['sec']] ?? $ordMax($it['sec'])) + 10; $ord = $fin[$it['sec']]; }
            if ($c) { $p = $elegir($c, $it['sec']); $ck = code_key($p['codigo']); $tocados[$ck] = 1;
                $vis = isset($visibles[$ck]); $nomAct = nombre_inv_de($p);
                if (clave_inv($nomAct) !== clave_inv($it['nombre'])) $renombres[] = ['codigo' => (string)$ck, 'actual' => $nomAct, 'planilla' => $it['nombre']];
                if (!$vis) $mostrar[] = ['codigo' => (string)$ck, 'nombre' => $nomAct, 'seccion' => $it['sec']];
                elseif ($p['seccion'] !== $it['sec']) $mover[] = ['codigo' => (string)$ck, 'nombre' => $nomAct, 'de' => $p['seccion'], 'a' => $it['sec']];
                else $igual++;
                if ($vis && $fotosPost) { $falta = []; foreach ($fotosPost as $d => $m) if (!isset($m[(string)$ck])) $falta[] = $d; if ($falta) $retro[] = ['codigo' => (string)$ck, 'nombre' => $nomAct, 'seccion' => $it['sec'], 'desde' => min($falta)]; }
                $plan[] = ['tipo' => $vis ? ($p['seccion'] !== $it['sec'] ? 'mover' : 'igual') : 'mostrar', 'p' => $p, 'sec' => $it['sec'], 'ord' => $ord];
            } else {
                $nuevos[] = ['codigo' => $it['codOrig'], 'nombre' => $it['nombre'], 'seccion' => $it['sec']];
                $plan[] = ['tipo' => 'nuevo', 'it' => $it, 'sec' => $it['sec'], 'ord' => $ord];
            }
        }
        // los que están en la lista vigente, en una sección que la planilla trae, y no vienen: se quitan (se ocultan; el historial queda)
        $quitar = []; $stock = [];
        foreach (inventario_dia(hoy())['filas'] as $f) $stock[$f['codigo']] = $f['final'];
        foreach ($visibles as $ck => $p) if (isset($secIncl[$p['seccion']]) && !isset($tocados[$ck]) && (!$dte || ((string)$p['codigo'] !== '' && $p['codigo'][0] !== '?'))) $quitar[] = ['codigo' => (string)$ck, 'nombre' => $p['nombre'], 'seccion' => $p['seccion'], 'stock' => $stock[(string)$ck] ?? 0];
        $adv = [];
        if (count($quitar) > 0 && count($quitar) * 2 > count($visibles)) $adv[] = 'Se van a quitar ' . count($quitar) . ' de ' . count($visibles) . ' productos. Revisa que la planilla sea la lista completa.';
        foreach ($quitar as $q) if (abs((float)$q['stock']) > 0.0001) $adv[] = '«' . $q['nombre'] . '» tiene stock ' . $q['stock'] . ' y se va a quitar de la lista.';
        $secNo = []; foreach (negocio()['SECCIONES_INV'] as $s) if (!isset($secIncl[$s[0]])) $secNo[] = $s[1];
        $res = ['ok' => true, 'desde' => $desde, 'total' => count($lista), 'iguales' => $igual, 'nuevos' => $nuevos, 'movidos' => $mover, 'mostrar' => $mostrar, 'quitar' => $quitar, 'retro' => $retro,
            'sinSeccion' => $sinSec, 'nombresDistintos' => $renombres, 'seccionesSinTocar' => $secNo, 'advertencias' => array_values(array_unique($adv)), 'aplicado' => false];
        if (!$aplicar) return $res;
        if ($sinSec) falla('Falta elegir la sección de ' . count($sinSec) . ' producto(s) nuevo(s).');
        if ($ignNuevos) { config_guardar('NOMINA_IGNORAR', json_encode(array_values(array_unique(array_merge($ignorar, $ignNuevos))))); }
        if (!$nuevos && !$mover && !$mostrar && !$quitar && !$retro) { $res['sinCambios'] = true; return $res; }
        nomina_foto_antes($desde);
        $usados = []; foreach ($prods as $p) $usados[code_key($p['codigo'])] = 1;
        $crear = [];
        foreach ($plan as $x) {
            if ($x['tipo'] === 'nuevo') { $it = $x['it']; $cod = $it['codOrig'] !== '' ? $it['codOrig'] : (($it['sec'] === 'CAMARA' ? '?CAM-' : '?') . substr(clave_inv($it['nombre']), 0, 18));
                $b0 = $cod; $n = 2; while (isset($usados[code_key($cod)])) $cod = $b0 . $n++; $usados[code_key($cod)] = 1;
                $crear[] = ['codigo' => $cod, 'nombre' => $it['nombre'], 'categoria' => $it['sec'] === 'CAMARA' ? 'MATERIA PRIMA' : $it['sec'], 'unidad' => $it['unidad'] ?: $secUni[$it['sec']], 'precio' => '', 'orden' => 900,
                    'activo' => 'TRUE', 'seccion' => $it['sec'], 'nombre_inv' => $it['nombre'], 'orden_inv' => $x['ord'], 'inv_oculto' => '']; continue; }
            $p = $x['p']; $cambio = [];
            if ($x['tipo'] === 'mostrar') $cambio = ['activo' => 'TRUE', 'seccion' => $x['sec'], 'inv_oculto' => '', 'orden_inv' => $x['ord']];
            elseif ($p['seccion'] !== $x['sec'] || (!$dte && (string)$p['orden_inv'] !== (string)$x['ord'])) $cambio = ['seccion' => $x['sec'], 'orden_inv' => $x['ord']];
            if ($cambio) cambiar('PRODUCTOS', $p['_row'], $cambio);
        }
        foreach ($quitar as $q) foreach ($prods as $p) if (code_key($p['codigo']) === $q['codigo'] && $p['seccion'] === $q['seccion']) { cambiar('PRODUCTOS', $p['_row'], ['inv_oculto' => 'TRUE']); break; }
        if ($crear) agregar('PRODUCTOS', $crear);
        nomina_reset_memo();
        if ($desde < hoy()) { $tc = []; foreach ($crear as $c) $tc[(string)code_key($c['codigo'])] = 1; foreach ($plan as $x) { if ($x['tipo'] !== 'nuevo' && isset($x['p'])) $tc[(string)code_key($x['p']['codigo'])] = 1; } foreach ($quitar as $q) $tc[(string)$q['codigo']] = 1; foreach ($retro as $r) $tc[(string)$r['codigo']] = 1; nomina_parchar_fotos($desde, $tc); nomina_reset_memo(); }
        config_guardar('NOMINA_ULTIMA', json_encode(['fecha' => $desde, 'por' => $u['nombre'] ?: $u['usuario'], 'tipo' => 'planilla', 'nuevos' => count($nuevos), 'movidos' => count($mover), 'mostrar' => count($mostrar), 'quitados' => count($quitar)]));
        $res['aplicado'] = true; return $res;
    };
    return $aplicar ? con_candado($hacer) : $hacer();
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
