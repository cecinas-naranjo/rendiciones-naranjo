<?php
// Lectura por día y reglas de clasificación de clientes (port de byFecha_/ventanaRA_/tipoCliente_/vendedorRend_ de APPS_SCRIPT.js).

function es_guia($tipo): bool { return (bool)preg_match('/gu[ií]a/iu', (string)$tipo); }
function es_guia_flag($v): bool { return $v === true || strtoupper((string)$v) === 'TRUE'; }
function es_nc($tipo): bool { return (bool)preg_match('/cr[eé]dito/iu', (string)$tipo); }
function folio_key($tipo, $folio): string {
    $s = preg_replace('/[^A-Za-z]/', '', strtr(norm_txt_acentos((string)$tipo), []));
    return strtoupper(substr($s, 0, 3)) . '-' . trim((string)$folio);
}
/** Quita tildes (NFD + sacar marcas) conservando mayúsculas/minúsculas. */
function norm_txt_acentos(string $t): string {
    static $m = ['á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ü'=>'u','ñ'=>'n','Á'=>'A','É'=>'E','Í'=>'I','Ó'=>'O','Ú'=>'U','Ü'=>'U','Ñ'=>'N'];
    return strtr($t, $m);
}
function norm_fecha($v): string {
    $s = trim((string)($v ?? ''));
    if (preg_match('/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/', $s, $m)) return $m[3] . '-' . str_pad($m[2], 2, '0', STR_PAD_LEFT) . '-' . str_pad($m[1], 2, '0', STR_PAD_LEFT);
    if (preg_match('/^\d{4}-\d{2}-\d{2}/', $s, $m)) return $m[0];
    return $s;
}
function suma_dias(string $iso, int $n): string { return date('Y-m-d', strtotime($iso . ' 12:00:00 ' . ($n >= 0 ? '+' : '') . $n . ' days')); }
function dia_sem(string $iso): int { return (int)date('w', strtotime($iso . ' 12:00:00')); }

function vendedores(): array { return array_values(array_filter(leer('USUARIOS'), fn($u) => $u['rol'] === 'VENDEDOR' && activo_u($u))); }
function mapa_terminales(): array {
    $t = [];
    foreach (vendedores() as $v) foreach (explode(',', (string)$v['terminales']) as $x) { $x = strtoupper(trim($x)); if ($x !== '') $t[$x] = $v['usuario']; }
    return $t;
}
function estado_dia(string $fecha): string {
    foreach (consultar('RENDICIONES', ['fecha' => $fecha]) as $r) return $r['estado'];
    return 'ABIERTA';
}
/** Día en que se rinde un registro: para quien «rinde con el día anterior» es el día siguiente (v394). */
function dia_rinde(string $fecha, string $vend = ''): string {
    if ($vend === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha)) return $fecha;
    return !empty(ventana_ra($fecha)['ocultas'][$vend]) ? suma_dias($fecha, 1) : $fecha;
}
function asegurar_abierta(string $fecha, string $vend = ''): void {
    $fecha = dia_rinde($fecha, $vend);
    if (estado_dia($fecha) === 'CERRADA') falla('La rendición del ' . $fecha . ' ya está cerrada. Pide a la encargada de rendición o a un administrador que la reabra.');
}

/* ---- "rinde con el día anterior" (v110) ---- */
/** Feriados sin trabajo (v454): el día anterior se rinde el mismo día y ese día no trae nada. Sumar fechas aquí. */
const FERIADOS_RA = ['2026-12-25', '2027-01-01'];
function ventana_ra(string $fecha): array {
    global $MEMO;
    if (!isset($MEMO['__ra'])) {
        $map = []; foreach (leer('USUARIOS') as $u) if ($u['rol'] === 'VENDEDOR') { $d = parse_dias_ra($u['emite_antes']); if ($d) $map[$u['usuario']] = $d; }
        $MEMO['__ra'] = $map;
    }
    $map = $MEMO['__ra']; $oc = []; $tr = [];
    if ($map) { $dm = dia_sem(suma_dias($fecha, 1)); $dh = dia_sem($fecha);
        $mananaFeriado = in_array(suma_dias($fecha, 1), FERIADOS_RA, true); $hoyFeriado = in_array($fecha, FERIADOS_RA, true);
        foreach ($map as $v => $dias) { if (!$mananaFeriado && in_array($dm, $dias, true)) $oc[$v] = 1; if (!$hoyFeriado && in_array($dh, $dias, true)) $tr[$v] = 1; } }
    return ['ocultas' => $oc, 'trae' => $tr, 'hay' => (bool)($oc || $tr)];
}
const REMAP_COL = ['DOCUMENTOS' => 'vendedor', 'PAGOS' => 'vendedor', 'DESCUENTOS' => 'vendedor', 'VENTAS_DETALLE' => 'vendedor', 'COBRANZA' => 'vendedor', 'DEPOSITOS' => 'vendedor', 'GASTOS' => 'responsable', 'DESPACHO' => 'vendedor'];
function suma_vacia($a, $b) { return ($a === '' || $a === null) && ($b === '' || $b === null) ? '' : num($a) + num($b); }
function mezclar_desp(array $own, array $prev): array {
    $m = []; $ord = [];
    foreach (array_merge($own, $prev) as $r) { $k = $r['vendedor'] . '|' . code_key($r['codigo']);
        if (!isset($m[$k])) { $m[$k] = $r; $ord[] = $k; continue; }
        foreach (['salida','retorno','salida_un','retorno_un'] as $c) $m[$k][$c] = suma_vacia($m[$k][$c] ?? '', $r[$c] ?? ''); }
    return array_map(fn($k) => $m[$k], $ord);
}
function por_fecha_raw(string $t, string $fecha): array { return consultar($t, ['fecha' => $fecha]); }
function por_fecha(string $t, string $fecha): array {
    $col = REMAP_COL[$t] ?? null; if (!$col) return por_fecha_raw($t, $fecha);
    $w = ventana_ra($fecha); if (!$w['hay']) return por_fecha_raw($t, $fecha);
    $f = array_values(array_filter(por_fecha_raw($t, $fecha), fn($r) => empty($w['ocultas'][$r[$col]])));
    if ($w['trae']) {
        $prev = array_values(array_filter(por_fecha_raw($t, suma_dias($fecha, -1)), fn($r) => !empty($w['trae'][$r[$col]])));
        if ($t === 'DESPACHO') { $own = array_values(array_filter($f, fn($r) => !empty($w['trae'][$r['vendedor']]))); $f = array_merge(array_values(array_filter($f, fn($r) => empty($w['trae'][$r['vendedor']]))), mezclar_desp($own, $prev)); }
        else $f = array_merge($f, $prev);
    }
    return $f;
}
function anulaciones_de(string $fecha = ''): array {
    $todas = $fecha === '' ? leer('ANULACIONES') : consultar('ANULACIONES', ['fecha' => $fecha]);
    if ($fecha === '') return $todas;
    $w = ventana_ra($fecha); if (!$w['hay']) return $todas;
    $ayer = suma_dias($fecha, -1);
    $out = array_values(array_filter($todas, fn($a) => empty($w['ocultas'][$a['vendedor']])));
    foreach (consultar('ANULACIONES', ['fecha' => $ayer]) as $a) if (!empty($w['trae'][$a['vendedor']])) $out[] = $a;
    return $out;
}
function nc_aprob_de(string $fecha): array {
    $m = []; foreach (anulaciones_de($fecha) as $a) if ($a['estado'] === 'APROBADA') $m[$a['folio_key']] = ($m[$a['folio_key']] ?? 0) + round(num($a['monto']));
    return $m;
}

/* ---- clasificación de clientes (lista de la empresa) ---- */
function cli_tipo(): array { return negocio()['CLI_TIPO'] ?? []; }
function tipo_cliente(array $d): ?array {
    static $porNombre = null; $lista = cli_tipo();
    if ($porNombre === null) { $porNombre = []; foreach ($lista as $k => $v) $porNombre[norm_txt($v[1])] = $k; }
    $rut = preg_replace('/^0+/', '', preg_replace('/[0-9K]$/', '', rut_norm($d['rut'] ?? '')));
    if (isset($lista[$rut])) return $lista[$rut];
    $k = $porNombre[norm_txt($d['cliente'] ?? '')] ?? null;
    return $k !== null ? $lista[$k] : null;
}
function es_oficina(array $d): bool { $t = strtoupper(trim((string)($d['terminal'] ?? ''))); return $t === '' || $t === 'SUPERMERCADO' || $t === 'BODEGA' || (bool)preg_match('/^(DESKTOP|LAPTOP|PC-|OFICINA)/', $t); }
function es_boleta_generica(array $d): bool { return (bool)preg_match('/^66666666/', preg_replace('/[^0-9kK]/', '', (string)($d['rut'] ?? ''))) || norm_txt($d['cliente'] ?? '') === 'CLIENTE BOLETA'; }
function canal_de_doc(array $d): string {
    if (!es_oficina($d)) return '';
    $e = tipo_cliente($d);
    if ($e) return $e[0] === 'S' ? 'SUPERMERCADOS' : ($e[0] === 'D' ? 'DISTRIBUIDORES' : '');
    return strtoupper(trim((string)($d['terminal'] ?? ''))) === 'SUPERMERCADO' ? 'SUPERMERCADOS' : '';
}
const HELADOS_USR = 'HELADOS';
function no_rend(string $u): bool { return $u === 'SUPERMERCADOS' || $u === 'DISTRIBUIDOR' || strpos($u, 'DIST:') === 0; }
/** Destino elegido a mano por la encargada para un folio: {folio_key: [destino, vendedor_original]}. Manda sobre toda regla automática. */
function folio_destino_mapa(bool $recargar = false): array {
    static $m = null; if ($m === null || $recargar) $m = json_decode((string)config_leer('FOLIO_DESTINO'), true) ?: [];
    return $m;
}
function vendedor_rend(array $d): string {
    $fd = folio_destino_mapa()[(string)($d['folio_key'] ?? '')] ?? null;
    if ($fd && !empty($fd[0])) return $fd[0];
    /* Cambio manual «solo ese día» (Importar → Terminales): manda sobre la clasificación por cliente. */
    $t = strtoupper(trim((string)($d['terminal'] ?? '')));
    if ($t !== '' && ($d['vendedor'] ?? '') !== '' && isset(terminal_dia_mapa()[(string)($d['fecha'] ?? '') . '|' . $t])) return $d['vendedor'];
    $c = canal_de_doc($d);
    if ($c === 'DISTRIBUIDORES') { $e = tipo_cliente($d); return 'DIST:' . (($e[2] ?? '') ?: 'OTROS'); }
    if ($c === 'SUPERMERCADOS') return 'SUPERMERCADOS';
    /* Cliente de la base de helados (por RUT): rinde como «Helados» solo si salió de oficina/bodega.
       Un terminal NARANJOT# es siempre de un vendedor de ruta y no se reclasifica. */
    if (es_oficina($d) && !es_guia($d['tipo'] ?? '') && !es_boleta_generica($d)) { $r = rut_norm($d['rut'] ?? ''); if ($r !== '' && isset(hel_ruts()[$r])) return HELADOS_USR; }
    if (es_oficina($d) && !tipo_cliente($d) && !es_boleta_generica($d) && !es_guia($d['tipo'] ?? '')) return 'SIN_CLASIFICAR';
    return $d['vendedor'];
}
