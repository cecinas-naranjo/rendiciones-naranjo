<?php
// Catálogo de productos y vendedores (lo primero que pide la app al abrir). Port de catalogo() y sus ayudantes.

/** Lectura de PRODUCTOS con las mismas correcciones que hacía read_() en el servidor antiguo. */
function leer_productos(): array {
    global $MEMO;
    if (isset($MEMO['__prod'])) return $MEMO['__prod'];
    $out = [];
    foreach (leer('PRODUCTOS') as $o) {
        $n = norm_txt($o['nombre']); $fuerza = false;
        foreach ((array)CFGN('VENTA_EN_KILOS') as $k) if (strpos($n, $k) !== false) $fuerza = true;
        foreach ((array)CFGN('KILOS_EXACTO') as $k) if ($n === $k) $fuerza = true;
        if ($fuerza) $o['unidad'] = 'KG';
        $cu = cfg_un($o);
        if ($cu && ($cu['pack'] ?? 0) > 0 && in_array($cu['modo'] ?? '', ['PACK_ANOTA','PACK_VENTA','CAJA'], true)) $o['unidad'] = 'UN';
        $out[] = $o;
    }
    return $MEMO['__prod'] = $out;
}
function nombre_inv_de(array $p): string { return $p['nombre_inv'] !== '' ? $p['nombre_inv'] : $p['nombre']; }
function cfg_un(array $p): ?array {
    static $m = null; if ($m === null) { $m = []; foreach ((array)CFGN('UNIDADES') as $k => $v) $m[clave_inv($k)] = $v; }
    return $m[clave_inv(nombre_inv_de($p))] ?? null;
}
function en_lista(array $lista, array $p): bool { $k = clave_inv(nombre_inv_de($p)); foreach ($lista as $n) if (clave_inv($n) === $k) return true; return false; }
function inv_oculto(array $p): bool { return $p['inv_oculto'] === true || strtoupper((string)$p['inv_oculto']) === 'TRUE'; }
function vigente(array $p): bool {
    if ($p['seccion'] === 'CAMARA' && en_lista((array)CFGN('CAMARA_EN_DESPACHO'), $p)) return !inv_oculto($p);
    if ($p['seccion'] === '' || $p['seccion'] === 'CAMARA' || inv_oculto($p)) return false;
    return !en_lista((array)CFGN('NO_VIGENTES'), $p);
}
function categoria_de(array $p): string {
    $carn = en_lista((array)CFGN('CARNICOS'), $p) && ($p['seccion'] !== 'CAMARA' || en_lista((array)CFGN('CAMARA_EN_DESPACHO'), $p));
    return $carn ? 'CARNICOS' : $p['categoria'];
}
function nombre_vis(string $t): string { $k = clave_inv($t); foreach ((array)CFGN('RENOMBRAR') as $n => $v) if (clave_inv($n) === $k) return $v; return $t; }
function pack_de(array $p): int { $c = cfg_un($p); return $c && !empty($c['pack']) ? (int)$c['pack'] : 0; }
/** Mapa código → [modo, pack] de los productos con pack/caja (v395). */
function mapa_pack(): array {
    global $MEMO; if (isset($MEMO['__mpack'])) return $MEMO['__mpack'];
    $m = []; foreach (leer_productos() as $p) { $md = modo_de($p); if ($md !== '') $m[code_key($p['codigo'])] = [$md, pack_de($p)]; }
    return $MEMO['__mpack'] = $m;
}
/** Por cuánto hay que dividir lo anotado en Despacho (unidades) para dejarlo en la unidad en que Mi DTE vende (packs). Cajas y el resto: 1. */
function factor_venta(string $codigo): float { $x = mapa_pack()[code_key($codigo)] ?? null; return ($x && in_array($x[0], ['PACK_ANOTA', 'PACK_VENTA'], true) && $x[1] > 0) ? (float)$x[1] : 1.0; }
function es_pack(string $codigo): bool { return isset(mapa_pack()[code_key($codigo)]); }
function modo_de(array $p): string { $c = cfg_un($p); return $c && !empty($c['modo']) ? $c['modo'] : ''; }
function orden_nomina(array $p): float {
    $r = ['TERMINADOS' => 0, 'CONGELADOS' => 1, 'LAMINADOS' => 2][$p['seccion']] ?? null;
    return $r !== null && $p['orden_inv'] !== '' ? $r * 10000 + num($p['orden_inv']) : 90000 + (num($p['orden']) ?: 999);
}
function desp_pos(array $p): array {
    static $m = null, $plan = null;
    if ($m === null) { $plan = CFGN('DESPACHO_PLANILLA'); $m = []; foreach ($plan as $gi => [$t, $l]) foreach ($l as $i => $n) $m[clave_inv($n)] = ['gi' => $gi, 'o' => $gi * 1000 + $i]; }
    $x = $m[clave_inv(nombre_inv_de($p))] ?? null;
    if ($x) return ['g' => $plan[$x['gi']][0], 'o' => $x['o']];
    $gi = ['TERMINADOS' => 0, 'CONGELADOS' => 2, 'LAMINADOS' => 3][$p['seccion']] ?? 0;
    return ['g' => $plan[$gi][0], 'o' => $gi * 1000 + 500 + fmod(orden_nomina($p), 500)];
}
function unidad_inv(array $p): string {
    $enKilos = en_lista((array)CFGN('INV_EN_KILOS'), $p);
    if ($p['seccion'] === 'TERMINADOS') return $enKilos ? 'KG' : 'UN';
    if ($p['seccion'] === 'CONGELADOS' && $enKilos) return 'KG';
    if ($p['seccion'] === 'CAMARA') return 'UN';
    foreach (negocio()['SECCIONES_INV'] as $s) if ($s[0] === $p['seccion']) return $s[2] ?: ($p['unidad'] ?: 'UN');
    return $p['unidad'] ?: 'UN';
}
function kg_unidad(array $p): float {
    $cu = cfg_un($p); if ($cu && !empty($cu['kgUn'])) return (float)$cu['kgUn'];
    if ($p['seccion'] === 'TERMINADOS' && unidad_inv($p) === 'KG') return 0;
    if (strtoupper($p['categoria']) !== 'PROPIOS' || strtoupper($p['unidad']) === 'UN') return 0;
    $c = CFGN('KG_POR_UNIDAD'); $k = code_key($p['codigo']);
    if (in_array($k, (array)CFGN('SOLO_KILOS'), true) || preg_match('/LONGANIZA|PATE/i', $p['nombre'])) return 0;
    if (isset($c['porCodigo'][$k])) return (float)$c['porCodigo'][$k];
    return preg_match('/CERVECERO/i', $p['nombre']) ? 1.8 : (float)$c['porDefecto'];
}
function vendedores_activos(): array { return array_values(array_filter(leer('USUARIOS'), fn($u) => $u['rol'] === 'VENDEDOR' && activo_u($u))); }

function catalogo($token = null) {
    auth($token); asegurar_nomina_extra();
    $conDeposito = []; foreach (consultar('DEPOSITOS') as $d) $conDeposito[$d['vendedor']] = 1;   // quien ya depositó antes sigue viendo el botón
    $prods = array_values(array_filter(leer_productos(), fn($p) => strtoupper($p['activo']) !== 'FALSE' && vigente($p)));
    $pos = []; foreach ($prods as $i => $p) $pos[$i] = desp_pos($p);
    $idx = array_keys($prods); usort($idx, fn($a, $b) => $pos[$a]['o'] <=> $pos[$b]['o']);
    $productos = array_map(function ($i) use ($prods, $pos) {
        $p = $prods[$i];
        return ['codigo' => code_key($p['codigo']), 'grupo' => $pos[$i]['g'], 'nombre' => $p['nombre_vis'] !== '' ? $p['nombre_vis'] : nombre_vis($p['nombre']), 'categoria' => categoria_de($p),
            'unidad' => $p['unidad'], 'precio' => num($p['precio']), 'inv' => $p['seccion'] !== '' ? unidad_inv($p) : '', 'kgUn' => kg_unidad($p), 'pack' => pack_de($p), 'modo' => modo_de($p)];
    }, $idx);
    $todos = []; foreach (leer_productos() as $p) if ($p['seccion'] !== 'CAMARA') $todos[] = ['codigo' => code_key($p['codigo']), 'nombre' => $p['nombre'], 'categoria' => categoria_de($p)];
    $vend = array_map(fn($v) => ['usuario' => $v['usuario'], 'nombre' => $v['nombre'], 'terminales' => $v['terminales'], 'rindeAntes' => dias_ra_texto($v['emite_antes']),
        'deposita' => es_si($v['deposita']) || isset($conDeposito[$v['usuario']])], vendedores_activos());
    $n = negocio();
    return ['hoy' => hoy(), 'heladosOn' => hel_activo(), 'distribuidores' => CFGN('DISTRIBUIDORES'), 'productos' => $productos, 'todosProductos' => $todos, 'vendedores' => $vend,
        'formas' => $n['FORMAS_APP'], 'bancos' => $n['BANCOS'], 'bancosCheque' => $n['BANCOS_CHEQUE']];
}
