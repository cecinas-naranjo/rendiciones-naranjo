<?php
// Bloque 5: Resumen del día, inspección por vendedor, conteo de efectivo, avance y cierre/reapertura.
// Port de resumen_/getResumen/getInspeccion/kilosDe_/getConteoEfectivo/guardarConteoEfectivo/getAvance/cerrarRendicion/reabrirRendicion de APPS_SCRIPT.js.
// El Excel de la rendición (Drive) NO se genera aquí todavía: cerrarRendicion deja url vacía.

const RES_ROLES = ['RENDICION', 'SUPERVISOR', 'GERENCIA'];
const BILLETES = [20000, 10000, 5000, 2000, 1000];
const MONEDAS = [500, 100, 50, 10];
const DIST_COB = 'DIST_COBRANZA', DIST_COB_NOMBRE = 'Cobranza de distribuidores (efectivo)';
const BANCOS_RES = ['BICE', 'ESTADO', 'SANTANDER', 'ITAU'];

function plata($n): string { return number_format(abs((float)$n), 0, ',', '.'); }
function r0($n): int { return (int)round((float)$n); }

/* ---- nombres y quién rinde ---- */
function nombre_rend(string $u): string {
    if ($u === 'SIN_CLASIFICAR') return 'Sin clasificar';
    if ($u === HELADOS_USR) return 'Helados';
    if (strpos($u, 'DIST:') === 0) {
        $n = substr($u, 5);
        if ($n === 'OTROS') return 'Otros distribuidores';
        if ($n === 'AAMF') return 'Distribuidor AAMF';
        return 'Distribuidor ' . mb_convert_case(mb_strtolower($n), MB_CASE_TITLE);
    }
    foreach (vendedores() as $v) if ($v['usuario'] === $u) return $v['nombre'];
    return $u;
}
function rendidores(array $docs): array {
    $base = []; $vistos = [];
    foreach (vendedores() as $v) { if (no_rend($v['usuario'])) continue; $base[] = ['usuario' => $v['usuario'], 'nombre' => $v['nombre']]; $vistos[$v['usuario']] = 1; }
    if (hel_activo() && empty($vistos[HELADOS_USR])) { $vistos[HELADOS_USR] = 1; $base[] = ['usuario' => HELADOS_USR, 'nombre' => 'Helados', 'virtual' => true]; }
    foreach ($docs as $d) { $u = $d['vendedor']; if ($u && !no_rend($u) && empty($vistos[$u])) { $vistos[$u] = 1; $base[] = ['usuario' => $u, 'nombre' => nombre_rend($u), 'virtual' => true]; } }
    return $base;
}
function remap_det_v(array $detV, array $docs): array {
    $m = []; foreach ($docs as $d) if ($d['vendedor']) $m[$d['folio_key']] = $d['vendedor'];
    return array_map(function ($r) use ($m) { if (!empty($m[$r['folio_key']]) && $m[$r['folio_key']] !== $r['vendedor']) $r['vendedor'] = $m[$r['folio_key']]; return $r; }, $detV);
}
function sin_guias(array $det): array { return array_values(array_filter($det, fn($r) => !es_guia_flag($r['es_guia']))); }

/* ---- caja chica (solo lectura de lo que usa la rendición) ---- */
function repos_de(string $fecha, string $v): int {
    $fs = [$fecha]; $w = ventana_ra($fecha); if (!empty($w['trae'][$v])) $fs[] = suma_dias($fecha, -1);
    $corte = []; foreach ($fs as $f) { $r = consultar('RENDICIONES', ['fecha' => $f]); $r = $r[0] ?? null; $corte[$f] = ($r && $r['estado'] === 'CERRADA') ? norm_fecha($r['cerrado']) : ''; }
    $t = 0;
    foreach ($fs as $f) foreach (consultar('CAJA_CHICA', ['fecha_gasto' => $f]) as $x) {
        if ($x['tipo'] === 'REPOSICION' && $x['vendedor'] === $v && ($corte[$f] === '' || norm_fecha($x['fecha']) <= $corte[$f])) $t += r0(num($x['monto']));
    }
    return $t;
}
/** Billetes sacados para la caja chica ese día (la parte en monedas no se cuenta: sale del pozo de monedas, no del depósito). */
function cc_dia(string $fecha): int { $t = 0; foreach (consultar('CAJA_CHICA', ['fecha' => $fecha]) as $x) if ($x['tipo'] === 'INGRESO') { $mm = 0; foreach (MONEDAS as $m) $mm += r0(num($x['m' . $m] ?? 0)) * $m; $t += r0(num($x['monto'])) - $mm; } return $t; }
function cc_billetes_dia(string $fecha): array {
    $o = []; foreach (BILLETES as $b) $o[(string)$b] = 0;
    foreach (consultar('CAJA_CHICA', ['fecha' => $fecha]) as $x) if ($x['tipo'] === 'INGRESO') foreach (BILLETES as $b) $o[(string)$b] += r0(num($x['b' . $b] ?? 0));
    return $o;
}
function cc_monedas_dia(string $fecha): array {
    $o = []; foreach (MONEDAS as $m) $o[(string)$m] = 0;
    foreach (consultar('CAJA_CHICA', ['fecha' => $fecha]) as $x) if ($x['tipo'] === 'INGRESO') foreach (MONEDAS as $m) $o[(string)$m] += r0(num($x['m' . $m] ?? 0));
    return $o;
}
/** v445: monedas con que se repusieron los gastos de ese día (monto − billetes entregados); se descuentan del efectivo a depositar. */
function repos_monedas_dia(string $fecha): int {
    $t = 0;
    foreach (consultar('CAJA_CHICA', ['fecha_gasto' => $fecha]) as $x) { if ($x['tipo'] !== 'REPOSICION') continue;
        $mo = 0; foreach (MONEDAS as $d) $mo += r0(num($x['m' . $d] ?? 0)) * $d;
        if ($mo > 0) { $t += $mo; continue; }
        $b = 0; foreach (BILLETES as $d) $b += r0(num($x['b' . $d] ?? 0)) * $d; $t += max(0, r0(num($x['monto'])) - $b); }
    return $t;
}

/* ---- kilos ---- */
function kilos_de(string $v, array $desp, array $detV, array $unidad, array $precios, array $anul): array {
    $m = [];
    $it = function ($c, $nombre) use (&$m) { if (!isset($m[$c])) $m[$c] = ['codigo' => $c, 'producto' => $nombre, 'salida' => 0, 'retorno' => 0, 'facturado' => 0]; return $c; };
    foreach ($desp as $x) if ($x['vendedor'] === $v && ($x['unidad'] !== 'UN' || es_pack($x['codigo']))) { $c = $it(code_key($x['codigo']), $x['producto']); $f = factor_venta($x['codigo']); $m[$c]['salida'] += num($x['salida']) / $f; $m[$c]['retorno'] += num($x['retorno']) / $f; }
    foreach ($detV as $x) if ($x['vendedor'] === $v && (($unidad[code_key($x['codigo'])] ?? '') !== 'UN' || es_pack($x['codigo']))) { $c = $it(code_key($x['codigo']), $x['producto']); $m[$c]['facturado'] += num($x['cantidad']); }
    foreach ($anul as $x) if ($x['vendedor'] === $v) { $c = $it($x['codigo'], $x['producto']); $m[$c]['facturado'] -= $x['kg']; }
    $r2 = fn($n) => round($n * 100) / 100;
    $detalle = []; $salida = $retorno = $fact = 0;
    foreach ($m as $o) {
        $dif = $o['salida'] - $o['retorno'] - $o['facturado']; $pr = $precios[$v . '|' . $o['codigo']] ?? $precios[$o['codigo']] ?? 0;
        $detalle[] = ['codigo' => $o['codigo'], 'producto' => $o['producto'], 'salida' => $r2($o['salida']), 'retorno' => $r2($o['retorno']), 'facturado' => $r2($o['facturado']), 'diferencia' => $r2($dif), 'precio' => r0($pr), 'monto' => r0($dif * $pr)];
        $salida += $o['salida']; $retorno += $o['retorno']; $fact += $o['facturado'];
    }
    /* venta valorizada según mercadería: (salida − retorno) de TODOS los productos (kilos, unidades, packs, cajas) al precio de Mi DTE */
    $valorizada = 0; $sinPrecio = [];
    foreach ($desp as $x) {
        if ($x['vendedor'] !== $v) continue;
        $net = (num($x['salida']) - num($x['retorno'])) / factor_venta($x['codigo']); if (abs($net) < 0.0001) continue;
        $c = code_key($x['codigo']); $pr = $precios[$v . '|' . $c] ?? $precios[$c] ?? 0;
        if ($pr <= 0) { $sinPrecio[$x['producto']] = true; continue; }
        $valorizada += $net * $pr;
    }
    return ['valorizada' => r0($valorizada), 'sinPrecio' => array_keys($sinPrecio),
        'salida' => $r2($salida), 'retorno' => $r2($retorno), 'vendido' => $r2($salida - $retorno), 'facturado' => $r2($fact), 'diferencia' => $r2($salida - $retorno - $fact),
        'diferenciaPesos' => array_sum(array_column($detalle, 'monto')), 'detalle' => array_values(array_filter($detalle, fn($d) => abs($d['diferencia']) >= 0.005))];
}

/** Descuentos hechos en Mi DTE (v480): cada producto vale su precio del día (`$precios`, el que más se repite); lo que se cobró de menos es descuento.
 *  Viene de dos lados: el precio de la propia línea del Informe de ventas (exacto por producto) y, si el total del documento (Ventas Diarias) es menor que
 *  la suma de sus líneas, esa rebaja del total, que se reparte en proporción al valor de cada línea. Sin `$precios` solo cuenta la rebaja del total. */
function descuentos_dte(array $ds, array $detV, ?array $precios = null): array {
    $lin = []; $items = [];
    foreach ($detV as $x) { $lin[$x['folio_key']] = ($lin[$x['folio_key']] ?? 0) + num($x['total']); $items[$x['folio_key']][] = $x; }
    $tot = 0; $lista = [];
    foreach ($ds as $d) {
        if (es_guia($d['tipo']) || preg_match('/cr[eé]dito/iu', (string)$d['tipo']) || !isset($lin[$d['folio_key']])) continue;
        $fk = $d['folio_key']; $n = count($items[$fk]);
        $docDesc = r0($lin[$fk] - num($d['total'])); if ($docDesc <= 5) $docDesc = 0;
        $filas = []; $baseTot = 0; $lineDesc = 0;
        foreach ($items[$fk] as $x) {
            $cant = num($x['cantidad']); $lt = r0(num($x['total'])); $base = $precios[code_key($x['codigo'])] ?? 0; $unit = $cant > 0 ? $lt / $cant : 0;
            $bv = ($precios !== null && $base > 0 && $cant > 0 && abs($unit - $base) >= 1.5) ? r0($cant * $base) : $lt;
            $filas[] = [$x, $lt, $bv]; $baseTot += $bv; $lineDesc += $bv - $lt;
        }
        $dif = $docDesc + $lineDesc; if (abs($dif) <= 5) continue;
        $prods = []; $resto = $docDesc; $i = 0;
        foreach ($filas as [$x, $lt, $bv]) {
            $i++; $dp = $i === $n ? $resto : ($lin[$fk] > 0 ? r0($docDesc * $lt / $lin[$fk]) : 0); $resto -= $dp; $dtot = ($bv - $lt) + $dp;
            $prods[] = ['producto' => $x['producto'], 'cantidad' => num($x['cantidad']), 'precio' => r0(num($x["cantidad"]) > 0 ? $bv / num($x["cantidad"]) : num($x["precio"])), 'valor' => $bv, 'descuento' => $dtot, 'final' => $bv - $dtot];
        }
        $tot += $dif;
        $lista[] = ['folio' => $d['folio'], 'tipo' => $d['tipo'], 'cliente' => $d['cliente'], 'lineas' => $baseTot, 'total' => r0(num($d['total'])), 'descuento' => $dif, 'exacto' => $docDesc === 0 || $n === 1, 'productos' => $prods];
    }
    return ['total' => $tot, 'lista' => $lista];
}

/* ---- efectivo contado ---- */
function contado_por_vendedor(string $fecha): array {
    $m = [];
    foreach (por_fecha('CONTEO_EFECTIVO', $fecha) as $x) {
        if (!$x['vendedor'] || $x['vendedor'] === 'GENERAL') continue;
        $t = num($x['monedas']); foreach (BILLETES as $b) $t += $b * num($x['b' . $b]); $m[$x['vendedor']] = $t;
    }
    return $m;
}
function efectivo_cob_dist(string $fecha): int {
    $rutFolio = []; foreach (por_fecha('DOCUMENTOS', $fecha) as $d) if ($d['rut']) $rutFolio[preg_replace('/\D/', '', (string)$d['folio'])] = $d['rut'];
    $t = 0;
    foreach (por_fecha('COBRANZA', $fecha) as $c) {
        if ($c['forma'] !== 'EFECTIVO') continue;
        $e = tipo_cliente(['rut' => $c['rut'] ?: ($rutFolio[preg_replace('/\D/', '', (string)$c['folio'])] ?? ''), 'cliente' => $c['cliente']]);
        if ($e && $e[0] === 'D') $t += r0(num($c['monto']));
    }
    return $t;
}
function alerta_conteo_dist(string $fecha): array {
    $esp = efectivo_cob_dist($fecha); if ($esp <= 0) return [];
    $x = null; foreach (por_fecha('CONTEO_EFECTIVO', $fecha) as $c) if ($c['vendedor'] === DIST_COB) { $x = $c; break; }
    if (!$x) return [DIST_COB_NOMBRE . ': falta detallar el conteo de billetes ($' . plata($esp) . ')'];
    $tot = r0(num($x['monedas'])); foreach (BILLETES as $b) $tot += $b * r0(num($x['b' . $b]));
    $d = $tot - $esp;
    return $d ? [DIST_COB_NOMBRE . ': efectivo ' . ($d < 0 ? 'FALTA' : 'SOBRA') . ' $' . plata($d)] : [];
}

/* ---- resumen del día ---- */
function resumen(string $fecha): array {
    $docs = docs_del_dia($fecha);
    $devs = por_fecha('DEVOLUCIONES', $fecha);
    $desp = por_fecha('DESPACHO', $fecha);
    $detV = remap_det_v(sin_guias(por_fecha('VENTAS_DETALLE', $fecha)), $docs);
    $unidad = []; foreach (leer_productos() as $p) $unidad[code_key($p['codigo'])] = $p['unidad'];
    $hayDetalle = count($detV) > 0;
    $precios = precios_kg($detV);
    $cob = por_fecha('COBRANZA', $fecha); $gas = por_fecha('GASTOS', $fecha); $deps = por_fecha('DEPOSITOS', $fecha);
    $prov = por_fecha('PROVEEDORES', $fecha); $cons = por_fecha('CONSUMO', $fecha);
    $vend = array_column(rendidores($docs), 'usuario');
    $contados = contado_por_vendedor($fecha); $anul = anul_kg($fecha);

    $porVendedor = [];
    foreach ($vend as $v) {
        $ds = array_values(array_filter($docs, fn($d) => $d['vendedor'] === $v));
        $tot = ['vendedor' => $v, 'nombre' => nombre_rend($v), 'documentos' => count($ds), 'pendientes' => count(array_filter($ds, fn($d) => $d['estado'] !== 'DETALLADO')),
            'venta' => 0, 'contado' => 0, 'credito' => 0, 'descuentos' => 0, 'descPendientes' => 0];
        foreach (FORMAS as $f) $tot[$f] = 0;
        foreach ($ds as $d) {
            $tot['venta'] += $d['total']; $tot['descuentos'] += $d['descAprob'];
            foreach ($d['descuentos'] as $x) if ($x['estado'] === 'PENDIENTE') $tot['descPendientes'] += $x['monto'];
            foreach ($d['pagos'] as $p) $tot[$p['forma']] += $p['monto'];
        }
        $tot['bancos'] = []; foreach (BANCOS_RES as $b) $tot['bancos'][$b] = 0;
        foreach ($ds as $d) foreach ($d['pagos'] as $p) if ($p['forma'] === 'TRANSFERENCIA' || $p['forma'] === 'DEP_EFECTIVO') { $b = in_array($p['banco'], BANCOS_RES, true) ? $p['banco'] : 'BICE'; $tot['bancos'][$b] += $p['monto']; }
        $dvv = array_values(array_filter($devs, fn($x) => $x['origen'] === $v));
        $tot['devoluciones'] = array_sum(array_map(fn($x) => dev_resta($x), $dvv)); $tot['devolucionesN'] = count($dvv);
        $tot['devSinCliente'] = count(array_filter($dvv, fn($x) => trim((string)$x['cliente']) === ''));
        $tot['nc'] = $tot['NOTA_CREDITO']; $tot['ventaDocs'] = $tot['venta']; $tot['venta'] = $tot['venta'] - $tot['nc'] - $tot['devoluciones'];
        $tot['creditoVenta'] = $tot['CREDITO']; $tot['creditoCheque'] = $tot['CHEQUE']; $tot['credito'] = $tot['creditoVenta'] + $tot['creditoCheque'];
        $tot['contado'] = $tot['venta'] - $tot['credito'] - $tot['descuentos'];
        $c = array_values(array_filter($cob, fn($x) => $x['vendedor'] === $v));
        $tot['cobranza'] = array_sum(array_map(fn($x) => num($x['monto']), $c));
        $tot['cobranzaEfectivo'] = array_sum(array_map(fn($x) => num($x['monto']), array_filter($c, fn($x) => $x['forma'] === 'EFECTIVO')));
        $tot['gastos'] = array_sum(array_map(fn($x) => num($x['monto']), array_filter($gas, fn($x) => $x['responsable'] === $v)));
        $dv = array_values(array_filter($deps, fn($x) => $x['vendedor'] === $v));
        $tot['depositos'] = array_sum(array_map(fn($x) => num($x['monto']), $dv));
        $dvF = array_values(array_filter($dv, fn($x) => lista_ids($x['folios']) || lista_ids($x['cobranzas'])));
        $tot['depositoExceso'] = max(0, $tot['depositos'] - ($tot['EFECTIVO'] + $tot['cobranzaEfectivo'] - $tot['devoluciones'] - $tot['gastos']));
        if ($dvF) {
            $ef = []; foreach ($ds as $d) $ef[$d['folio_key']] = array_sum(array_map(fn($p) => $p['monto'], array_filter($d['pagos'], fn($p) => $p['forma'] === 'EFECTIVO')));
            $efc = []; foreach ($c as $x) if ($x['forma'] === 'EFECTIVO') $efc[$x['id']] = num($x['monto']);
            $incl = 0; foreach ($dvF as $d) { foreach (lista_ids($d['folios']) as $k) $incl += $ef[$k] ?? 0; foreach (lista_ids($d['cobranzas']) as $k) $incl += $efc[$k] ?? 0; }
            $tot['depositoDif'] = array_sum(array_map(fn($x) => num($x['monto']), $dvF)) - $incl;
        } else $tot['depositoDif'] = 0;
        $tot['efectivoEntregar'] = $tot['EFECTIVO'] + $tot['cobranzaEfectivo'] - $tot['devoluciones'] - $tot['gastos'] - $tot['depositos'];
        $tot['debeEntregar'] = $tot['efectivoEntregar'] + $tot['gastos'];
        $tot['reposicion'] = repos_de($fecha, $v);
        $tot['gastoPorReponer'] = max(0, $tot['gastos'] - $tot['reposicion']);
        $tot['efectivoContado'] = array_key_exists($v, $contados) ? $contados[$v] : null;
        $tot['efectivoDif'] = $tot['efectivoContado'] === null ? 0 : $tot['efectivoContado'] - $tot['efectivoEntregar'];
        $k = array_values(array_filter($desp, fn($x) => $x['vendedor'] === $v));
        $tot['kilos'] = kilos_de($v, $desp, $detV, $unidad, $precios, $anul);
        $tot['sinRetorno'] = count(array_filter($k, fn($x) => $x['salida'] !== '' && $x['retorno'] === ''));
        $tot['kilos']['alerta'] = $hayDetalle && $tot['kilos']['salida'] > 0 && $tot['sinRetorno'] === 0 && abs($tot['kilos']['diferencia']) > (float)CFGN('TOLERANCIA_KG');
        if ($tot['documentos'] || $tot['kilos']['salida'] || $tot['cobranza'] || $tot['gastos'] || $tot['depositos'] || $tot['devoluciones']) $porVendedor[] = $tot;
    }
    $sinAsignar = array_values(array_filter($docs, fn($d) => !$d['vendedor']));
    $sum = fn($arr) => array_sum(array_map(fn($x) => num($x['monto']), $arr));
    $col = fn($k) => array_sum(array_column($porVendedor, $k));
    $al = [];
    if ($sinAsignar) $al[] = count($sinAsignar) . ' documento(s) sin vendedor asignado';
    foreach ($porVendedor as $t) if ($t['pendientes']) $al[] = $t['vendedor'] . ': ' . $t['pendientes'] . ' folio(s) sin detallar';
    foreach ($porVendedor as $t) if ($t['descPendientes']) $al[] = $t['vendedor'] . ': descuentos por autorizar';
    foreach ($porVendedor as $t) if ($t['depositoDif']) $al[] = $t['vendedor'] . ': el depósito ' . ($t['depositoDif'] > 0 ? 'supera' : 'no alcanza') . ' el efectivo de los folios que incluye (diferencia $' . plata($t['depositoDif']) . ')';
    foreach ($porVendedor as $t) if ($t['depositoExceso']) $al[] = $t['vendedor'] . ': depositó $' . plata($t['depositoExceso']) . ' más que el efectivo del día';
    foreach ($porVendedor as $t) if ($t['efectivoContado'] !== null && $t['efectivoDif']) $al[] = $t['vendedor'] . ': efectivo ' . ($t['efectivoDif'] < 0 ? 'FALTA' : 'SOBRA') . ' $' . plata($t['efectivoDif']);
    foreach ($porVendedor as $t) if ($t['efectivoContado'] === null && !$t['pendientes'] && $t['efectivoEntregar'] > 0) $al[] = $t['vendedor'] . ': falta contar el efectivo';
    $al = array_merge($al, alerta_conteo_dist($fecha));
    foreach ($porVendedor as $t) if ($t['devSinCliente']) $al[] = $t['vendedor'] . ': ' . $t['devSinCliente'] . ' devolución(es) sin cliente asignado';
    foreach ($porVendedor as $t) if ($t['sinRetorno']) $al[] = $t['vendedor'] . ': falta registrar retorno de ' . $t['sinRetorno'] . ' producto(s)';
    foreach ($porVendedor as $t) if ($t['kilos']['alerta']) $al[] = $t['vendedor'] . ': ' . str_replace('.', ',', number_format(abs($t['kilos']['diferencia']), 2, '.', '')) . ' kg ($' . plata($t['kilos']['diferenciaPesos']) . ') ' .
        ($t['kilos']['diferencia'] > 0 ? 'salieron y no volvieron ni se facturaron' : 'facturados de más respecto a lo que salió');
    if (!$hayDetalle && $desp) $al[] = 'Falta importar el Informe de ventas (kilos por producto) para cruzar kilos';
    return [
        'fecha' => $fecha, 'estado' => estado_dia($fecha), 'porVendedor' => $porVendedor, 'hayDetalle' => $hayDetalle,
        'sinAsignar' => array_map(fn($d) => ['folio_key' => $d['folio_key'], 'tipo' => $d['tipo'], 'folio' => $d['folio'], 'cliente' => $d['cliente'], 'total' => $d['total'], 'terminal' => $d['terminal']], $sinAsignar),
        'totales' => ['venta' => $col('venta'), 'nc' => $col('nc'), 'credito' => $col('credito'), 'creditoVenta' => $col('creditoVenta'), 'creditoCheque' => $col('creditoCheque'), 'contado' => $col('contado'), 'efectivo' => $col('efectivoEntregar'), 'devoluciones' => count($devs),
            'cobranza' => $sum($cob), 'proveedores' => $sum($prov), 'consumo' => $sum($cons), 'gastos' => $sum($gas), 'depositos' => $sum($deps)],
        'alertas' => $al,
    ];
}
function getResumen($token, $fecha = null) { auth($token, RES_ROLES); return resumen($fecha ?: hoy()); }

/* ---- inspección ---- */
function por_dia(array $ds, array $cs, array $gs): array {
    $m = []; $o = function ($f) use (&$m) { if (!isset($m[$f])) $m[$f] = ['fecha' => $f, 'documentos' => 0, 'venta' => 0, 'efVentas' => 0, 'credito' => 0, 'efCob' => 0, 'gastos' => 0]; return $f; };
    foreach ($ds as $d) { $f = $o($d['fecha']); $m[$f]['documentos']++; $m[$f]['venta'] += num($d['total']) - num($d['descAprob']);
        foreach ($d['pagos'] as $p) { if ($p['forma'] === 'EFECTIVO') $m[$f]['efVentas'] += $p['monto']; elseif ($p['forma'] === 'CREDITO' || $p['forma'] === 'CHEQUE') $m[$f]['credito'] += $p['monto']; } }
    foreach ($cs as $c) { $f = $o($c['fecha']); if ($c['forma'] === 'EFECTIVO') $m[$f]['efCob'] += num($c['monto']); }
    foreach ($gs as $g) { $f = $o($g['fecha']); $m[$f]['gastos'] += num($g['monto']); }
    ksort($m); $l = array_values($m);
    return count($l) > 1 ? $l : [];
}
function getInspeccion($token, $fecha = null, $vendedor = '') {
    auth($token, RES_ROLES);
    $fecha = $fecha ?: hoy(); $vendedor = (string)$vendedor;
    $docs = docs_del_dia($fecha);
    $detV = remap_det_v(sin_guias(por_fecha('VENTAS_DETALLE', $fecha)), $docs);
    $unidadP = []; foreach (leer_productos() as $p) $unidadP[code_key($p['codigo'])] = $p['unidad'];
    $precios = precios_kg($detV); $anul = anul_kg($fecha);
    $cob = por_fecha('COBRANZA', $fecha); $gas = por_fecha('GASTOS', $fecha); $deps = por_fecha('DEPOSITOS', $fecha); $desp = por_fecha('DESPACHO', $fecha);
    $rutFolio = []; $rutNombre = [];
    foreach (leer('DOCUMENTOS') as $d) { if (!$d['rut']) continue; $rutFolio[preg_replace('/\D/', '', (string)$d['folio'])] = $d['rut']; $rutNombre[norm_txt($d['cliente'])] = $d['rut']; }
    $rutCob = fn($c) => $rutFolio[preg_replace('/\D/', '', (string)$c['folio'])] ?? $rutNombre[norm_txt($c['cliente'])] ?? '';
    $doc = fn($d) => str_replace(' Electrónica', '', $d['tipo']) . ' ' . $d['folio'];
    $bancoTr = fn($b) => in_array($b, BANCOS_RES, true) ? $b : 'BICE';
    $momentoCh = fn($f) => ($f && $f > $fecha) ? 'A fecha' : 'Al día';
    $contados = contado_por_vendedor($fecha); $devsDia = por_fecha('DEVOLUCIONES', $fecha);
    $lista = array_values(array_filter(rendidores($docs), fn($v) => $vendedor === '' || $v['usuario'] === $vendedor));
    $usuarios = []; foreach (leer('USUARIOS') as $u) $usuarios[$u['usuario']] = $u;
    $out = [];
    foreach ($lista as $v) {
        $u = $v['usuario'];
        $ds = array_values(array_filter($docs, fn($d) => $d['vendedor'] === $u)); $cs = array_values(array_filter($cob, fn($c) => $c['vendedor'] === $u));
        $gs = array_values(array_filter($gas, fn($g) => $g['responsable'] === $u)); $dps = array_values(array_filter($deps, fn($d) => $d['vendedor'] === $u));
        $tieneDesp = false; foreach ($desp as $x) if ($x['vendedor'] === $u) { $tieneDesp = true; break; }
        if (!$ds && !$cs && !$gs && !$dps && !$tieneDesp && $vendedor !== $u) continue;
        $transf = []; foreach (BANCOS_RES as $b) $transf[$b] = [];
        $cheques = []; $creditos = []; $cobranza = [];
        $venta = $credito = $nc = $desc = $efVentas = $chequesVenta = 0;
        foreach ($ds as $d) {
            $venta += num($d['total']); $desc += num($d['descAprob']);
            foreach ($d['pagos'] as $p) {
                $base = ['cliente' => $d['cliente'], 'rut' => $d['rut'] ?: '', 'origen' => $doc($d), 'tipo' => 'Venta', 'monto' => $p['monto']];
                if ($p['forma'] === 'EFECTIVO') $efVentas += $p['monto'];
                elseif ($p['forma'] === 'TRANSFERENCIA' || $p['forma'] === 'DEP_EFECTIVO') $transf[$bancoTr($p['banco'])][] = $base;
                elseif ($p['forma'] === 'CHEQUE') { $chequesVenta += $p['monto']; $cheques[] = $base + ['numero' => $p['cheque_numero'] ?: '', 'banco' => $p['banco'], 'fechaCheque' => $p['cheque_fecha'] ?: '', 'momento' => $momentoCh($p['cheque_fecha']), 'titular' => $p['cheque_titular'] ?: '']; }
                elseif ($p['forma'] === 'CREDITO') { $credito += $p['monto']; $creditos[] = $base; }
                elseif ($p['forma'] === 'NOTA_CREDITO') $nc += $p['monto'];
            }
        }
        $efCob = 0;
        foreach ($cs as $c) {
            $m = num($c['monto']); $rut = $rutCob($c); $origen = 'Cobranza' . ($c['folio'] ? ' folio ' . $c['folio'] : '');
            $cobranza[] = ['cliente' => $c['cliente'], 'rut' => $rut, 'folio' => $c['folio'] ?: '', 'forma' => $c['forma'], 'banco' => $c['banco'] ?: '', 'numero' => $c['cheque_numero'] ?: '', 'monto' => $m];
            if ($c['forma'] === 'EFECTIVO') $efCob += $m;
            elseif ($c['forma'] === 'TRANSFERENCIA' || $c['forma'] === 'DEP_EFECTIVO') $transf[$bancoTr($c['banco'])][] = ['cliente' => $c['cliente'], 'rut' => $rut, 'origen' => $origen, 'tipo' => 'COBRANZA', 'monto' => $m];
            elseif ($c['forma'] === 'CHEQUE') $cheques[] = ['cliente' => $c['cliente'], 'rut' => $rut, 'origen' => $origen, 'tipo' => 'COBRANZA', 'monto' => $m, 'numero' => $c['cheque_numero'] ?: '', 'banco' => $c['banco'], 'fechaCheque' => $c['cheque_fecha'] ?: '', 'momento' => $momentoCh($c['cheque_fecha']), 'titular' => $c['cheque_titular'] ?: ''];
        }
        $gastos = array_map(fn($g) => ['concepto' => $g['concepto'], 'respaldo' => $g['respaldo'] ?: '', 'monto' => num($g['monto'])], $gs);
        $depositos = array_map(fn($d) => ['banco' => $d['banco'], 'referencia' => $d['referencia'] ?: '', 'monto' => num($d['monto'])], $dps);
        $tGas = array_sum(array_column($gastos, 'monto')); $tDep = array_sum(array_column($depositos, 'monto'));
        $devoluciones = array_values(array_map(fn($x) => ['id' => $x['id'], 'tipo' => $x['tipo'], 'producto' => $x['producto'], 'cantidad' => num($x['cantidad']), 'unidad' => $x['unidad'], 'cliente' => $x['cliente'] ?: '', 'rut' => $x['rut'] ?: '', 'nota_credito' => $x['nota_credito'] ?: '', 'monto' => r0(num($x['monto'])), 'enFolio' => trim((string)$x['nota_credito']) === DEV_EN_FOLIO],
            array_filter($devsDia, fn($x) => $x['origen'] === $u)));
        $tDev = array_sum(array_map(fn($x) => $x['enFolio'] ? 0 : $x['monto'], $devoluciones));
        $repo = repos_de($fecha, $u);
        $out[] = [
            'usuario' => $u, 'nombre' => $v['nombre'], 'terminal' => $usuarios[$u]['terminales'] ?? '',
            'documentos' => count($ds), 'detallados' => count(array_filter($ds, fn($d) => $d['estado'] === 'DETALLADO')),
            'docsEfectivo' => count(array_filter($ds, fn($d) => array_filter($d['pagos'], fn($p) => $p['forma'] === 'EFECTIVO'))),
            'totales' => ['venta' => $venta - $nc - $tDev, 'ventaDocs' => $venta, 'credito' => $credito, 'chequesVenta' => $chequesVenta, 'creditoTotal' => $credito + $chequesVenta, 'nc' => $nc, 'devoluciones' => $tDev, 'devolucionesN' => count($devoluciones),
                'devSinCliente' => count(array_filter($devoluciones, fn($x) => !$x['cliente'])), 'descuentos' => $desc, 'contado' => $venta - $nc - $tDev - $credito - $chequesVenta - $desc, 'efVentas' => $efVentas, 'efCob' => $efCob, 'gastos' => $tGas, 'depositos' => $tDep,
                'efContado' => array_key_exists($u, $contados) ? $contados[$u] : null, 'entregar' => $efVentas + $efCob - $tDev - $tGas - $tDep, 'debeEntregar' => $efVentas + $efCob - $tDev - $tDep,
                'porReponer' => max(0, $tGas - $repo), 'reposicion' => $repo, 'cheques' => array_sum(array_column($cheques, 'monto'))],
            'transf' => $transf, 'cheques' => $cheques, 'cobranza' => $cobranza, 'gastos' => $gastos, 'depositos' => $depositos, 'devoluciones' => $devoluciones, 'creditos' => $creditos, 'porDia' => por_dia($ds, $cs, $gs),
            'kilos' => kilos_de($u, $desp, $detV, $unidadP, $precios, $anul), 'descuentoDTE' => descuentos_dte($ds, array_values(array_filter($detV, fn($x) => $x['vendedor'] === $u)), $precios),
            'sinRetorno' => count(array_filter($desp, fn($x) => $x['vendedor'] === $u && $x['salida'] !== '' && $x['retorno'] === '')),
            'folios' => array_map(fn($d) => ['folio_key' => $d['folio_key'], 'folio' => $d['folio'], 'tipo' => str_replace(' Electrónica', '', $d['tipo']), 'cliente' => $d['cliente'], 'rut' => $d['rut'] ?: '',
                'total' => num($d['total']), 'estado' => $d['estado'], 'descAprob' => num($d['descAprob']), 'detalladoPor' => $d['detalladoPor'] ?: '',
                'descPend' => (bool)array_filter($d['descuentos'], fn($x) => $x['estado'] === 'PENDIENTE'),
                'pagos' => array_map(fn($p) => ['forma' => $p['forma'], 'banco' => $p['banco'], 'monto' => $p['monto'], 'numero' => $p['cheque_numero'] ?: ''], $d['pagos'])], $ds),
        ];
    }
    return ['fecha' => $fecha, 'vendedores' => $out, 'generado' => date('d-m-Y H:i')];
}

/* ---- cierre y reapertura; el archivo Excel se guarda en el hosting (lib/archivo.php) ---- */
function cerrarRendicion($token, $fecha, $forzar = false) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']);
    $res = con_candado(function () use ($u, $fecha, $forzar) {
        $r = resumen($fecha);
        if ($r['estado'] === 'CERRADA') falla('Esta rendición ya está cerrada.');
        if ($r['alertas'] && !$forzar) return ['ok' => false, 'alertas' => $r['alertas']];
        $reg = consultar('RENDICIONES', ['fecha' => $fecha])[0] ?? null;
        $obj = ['fecha' => $fecha, 'estado' => 'CERRADA', 'cerrado_por' => $u['usuario'], 'cerrado' => ahora(), 'archivo_url' => $reg['archivo_url'] ?? '', 'resumen_json' => json_encode($r['totales'])];
        if ($reg) actualizar('RENDICIONES', $reg['_row'], $obj); else agregar('RENDICIONES', [$obj]);
        return ['ok' => true, 'url' => ''];
    });
    if (!empty($res['ok'])) {   // el Excel se arma fuera del candado (puede tardar un poco)
        try {
            generar_archivo($fecha, resumen($fecha), false);
            $reg = consultar('RENDICIONES', ['fecha' => $fecha])[0] ?? null;
            if ($reg) cambiar('RENDICIONES', $reg['_row'], ['archivo_url' => 'archivo']);
            $res['url'] = url_archivo($fecha, 'D');
        } catch (Throwable $e) { error_log('Excel de rendición ' . $fecha . ': ' . $e->getMessage()); $res['aviso'] = 'La rendición quedó cerrada, pero no se pudo armar el archivo Excel.'; }
    }
    return $res;
}
function reabrirRendicion($token, $fecha) {
    $u = auth($token, ['ADMIN', 'SUPERVISOR', 'RENDICION']);
    error_log('Reabre rendición ' . $fecha . ': ' . ($u['nombre'] ?? $u['usuario']));
    return con_candado(function () use ($fecha) {
        $reg = consultar('RENDICIONES', ['fecha' => $fecha])[0] ?? null;
        if ($reg) cambiar('RENDICIONES', $reg['_row'], ['estado' => 'REABIERTA']);
        return true;
    });
}
function archivoRendicion($token, $fecha) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
    $reg = consultar('RENDICIONES', ['fecha' => $fecha])[0] ?? null;
    $cerrada = $reg && $reg['estado'] === 'CERRADA';
    if ($cerrada && is_file(ruta_rendicion($fecha, false))) return ['url' => url_archivo($fecha, 'D'), 'cerrada' => true];
    if (is_file(ruta_rendicion($fecha, true))) return ['url' => url_archivo($fecha, 'B'), 'cerrada' => $cerrada];
    return ['url' => '', 'cerrada' => $cerrada];
}
function vistaPreviaRendicion($token, $fecha) {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    $reg = consultar('RENDICIONES', ['fecha' => $fecha])[0] ?? null;
    if ($reg && $reg['estado'] === 'CERRADA' && is_file(ruta_rendicion($fecha, false))) return ['url' => url_archivo($fecha, 'D'), 'cerrada' => true];
    generar_archivo($fecha, resumen($fecha), true);
    return ['url' => url_archivo($fecha, 'B'), 'cerrada' => false];
}

/** Excel de la rendición de UN vendedor con lo que lleva hasta ahora (borrador; no cierra nada). */
function vistaPreviaVendedor($token, $fecha, $vendedor) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
    $r = resumen($fecha); $vendedor = (string)$vendedor;
    if (!array_filter($r['porVendedor'], fn($t) => $t['vendedor'] === $vendedor)) falla('Ese vendedor no tiene movimientos en este día.');
    generar_archivo($fecha, $r, true, $vendedor);
    return ['url' => url_archivo($fecha, 'V', $vendedor)];
}

/* ---- conteo de efectivo ---- */
function getConteoEfectivo($token, $fecha) {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    $r = resumen($fecha);
    $nombres = []; foreach (leer('USUARIOS') as $u) $nombres[$u['usuario']] = $u['nombre'];
    $guardado = []; foreach (por_fecha('CONTEO_EFECTIVO', $fecha) as $x) $guardado[$x['vendedor']] = $x;
    $fila = function ($x) {
        $x = $x ?: []; $o = [];
        foreach (BILLETES as $b) $o['b' . $b] = r0(num($x['b' . $b] ?? 0));
        $o['monedas'] = r0(num($x['monedas'] ?? 0)); $cm = 0;
        foreach (MONEDAS as $m) { $o['m' . $m] = r0(num($x['m' . $m] ?? 0)); $cm += $o['m' . $m] * $m; }
        $o['monedasOtras'] = max(0, $o['monedas'] - $cm); return $o;
    };
    $g = $guardado['GENERAL'] ?? []; $efDist = efectivo_cob_dist($fecha);
    $vs = array_map(fn($t) => array_merge(['usuario' => $t['vendedor'], 'nombre' => $t['nombre'] ?: ($nombres[$t['vendedor']] ?? $t['vendedor']), 'esperado' => $t['efectivoEntregar'], 'aparte' => $t['vendedor'] === HELADOS_USR, 'guardado' => isset($guardado[$t['vendedor']])], $fila($guardado[$t['vendedor']] ?? null)), $r['porVendedor']);
    if ($efDist > 0 || isset($guardado[DIST_COB])) $vs[] = array_merge(['usuario' => DIST_COB, 'nombre' => DIST_COB_NOMBRE, 'esperado' => $efDist, 'guardado' => isset($guardado[DIST_COB])], $fila($guardado[DIST_COB] ?? null));
    $ccConteo = r0(num($g['caja_chica'] ?? 0)); $ccDia = cc_dia($fecha);
    return ['fecha' => $fecha, 'estado' => $r['estado'], 'vendedores' => $vs, 'cajaChicaConteo' => $ccConteo, 'cajaChicaBil' => cc_billetes_dia($fecha), 'cajaChicaMon' => cc_monedas_dia($fecha), 'reposMonedas' => repos_monedas_dia($fecha), 'cajaChicaDia' => $ccDia, 'cajaChica' => $ccConteo + $ccDia,
        'gastos' => array_sum(array_map(fn($t) => $t['vendedor'] === HELADOS_USR ? 0 : r0(num($t['gastos'])), $r['porVendedor'])), 'gastosHelados' => array_sum(array_map(fn($t) => $t['vendedor'] === HELADOS_USR ? r0(num($t['gastos'])) : 0, $r['porVendedor'])),
        'efectivoRecaudado' => array_sum(array_map(fn($t) => max(0, r0(num($t['efectivoEntregar']))), $r['porVendedor'])), 'obs' => $g['obs'] ?? ''];
}
function guardarConteoEfectivo($token, $fecha, $datos) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']);
    asegurar_abierta($fecha);
    $n = function ($x) { $v = r0(num($x)); if ($v < 0) falla('Las cantidades no pueden ser negativas.'); return $v; };
    $datos = (array)$datos;
    return con_candado(function () use ($u, $fecha, $datos, $n) {
        $previo = []; foreach (consultar('CONTEO_EFECTIVO', ['fecha' => $fecha]) as $x) $previo[$x['vendedor']] = $x;
        $nuevas = [];
        $poner = function ($o) use (&$previo, &$nuevas, $fecha, $u) {
            $o['key'] = $fecha . '|' . $o['vendedor']; $o['fecha'] = $fecha; $o['registrado_por'] = $u['usuario']; $o['registrado'] = ahora();
            $p = $previo[$o['vendedor']] ?? null;
            if ($p) actualizar('CONTEO_EFECTIVO', $p['_row'], $o); else $nuevas[] = $o;
        };
        foreach (($datos['filas'] ?? []) as $f) {
            $o = ['vendedor' => (string)$f['vendedor'], 'caja_chica' => '', 'obs' => ''];
            foreach (BILLETES as $b) $o['b' . $b] = $n($f['b' . $b] ?? 0);
            $mt = $n($f['monedasOtras'] ?? 0);
            foreach (MONEDAS as $m) { $o['m' . $m] = $n($f['m' . $m] ?? 0); $mt += $o['m' . $m] * $m; }
            $o['monedas'] = $mt; $poner($o);
        }
        $g = ['vendedor' => 'GENERAL', 'monedas' => 0, 'm500' => 0, 'm100' => 0, 'm50' => 0, 'm10' => 0, 'caja_chica' => $n($datos['cajaChica'] ?? 0), 'obs' => trim((string)($datos['obs'] ?? ''))];
        foreach (BILLETES as $b) $g['b' . $b] = 0;
        $poner($g);
        if ($nuevas) agregar('CONTEO_EFECTIVO', $nuevas);
        return true;
    });
}

/* ---- avance de vendedores ---- */
function getAvance($token, $fecha = null) {
    auth($token, RES_ROLES);
    $fecha = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$fecha) ? (string)$fecha : hoy();
    $por = [];
    foreach (vendedores() as $v) { if (isset(CFGN('DESTINO_DE_VENDEDOR')[$v['usuario']])) continue;
        $por[$v['usuario']] = ['usuario' => $v['usuario'], 'nombre' => $v['nombre'], 'documentos' => 0, 'detallados' => 0, 'pendientes' => 0, 'adelantos' => ['esperando' => 0, 'aplicado' => 0, 'revisar' => 0], 'cobranza' => 0, 'gastos' => 0, 'depositos' => 0, 'ultima' => '']; }
    $ult = function (&$o, $t) { if (!$t) return; $x = (string)$t; if ($x > $o['ultima']) $o['ultima'] = $x; };
    foreach (por_fecha('DOCUMENTOS', $fecha) as $d) { $d['vendedor'] = vendedor_rend($d); if (!isset($por[$d['vendedor']]) || preg_match('/nota de cr/i', $d['tipo'])) continue; $por[$d['vendedor']]['documentos']++; if ($d['estado'] === 'DETALLADO') $por[$d['vendedor']]['detallados']++; else $por[$d['vendedor']]['pendientes']++; }
    foreach (por_fecha('PAGOS', $fecha) as $x) if (isset($por[$x['vendedor']]) && $x['registrado_por'] === $x['vendedor']) $ult($por[$x['vendedor']], $x['registrado']);
    foreach (por_fecha('COBRANZA', $fecha) as $x) { if (!isset($por[$x['vendedor']])) continue; $por[$x['vendedor']]['cobranza']++; if ($x['registrado_por'] === $x['vendedor']) $ult($por[$x['vendedor']], $x['registrado']); }
    foreach (por_fecha('GASTOS', $fecha) as $x) { if (!isset($por[$x['responsable']])) continue; $por[$x['responsable']]['gastos']++; if ($x['registrado_por'] === $x['responsable']) $ult($por[$x['responsable']], $x['registrado']); }
    foreach (por_fecha('DEPOSITOS', $fecha) as $x) { if (!isset($por[$x['vendedor']])) continue; $por[$x['vendedor']]['depositos']++; if ($x['registrado_por'] === $x['vendedor']) $ult($por[$x['vendedor']], $x['registrado']); }
    $ad = array_merge(consultar('ADELANTOS', ['fecha' => $fecha]), consultar('ADELANTOS', ['fecha' => suma_dias($fecha, -1)]));
    foreach ($ad as $a) { if (!en_dia_adel($a, $fecha) || !isset($por[$a['vendedor']])) continue;
        $k = $a['estado'] === 'APLICADO' ? 'aplicado' : ($a['estado'] === 'REVISAR' ? 'revisar' : 'esperando'); $por[$a['vendedor']]['adelantos'][$k]++; $ult($por[$a['vendedor']], $a['registrado']); }
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'];
    $reemp = []; foreach (consultar('REEMPLAZOS', ['fecha' => $fecha]) as $r) { $n = $nom[$r['reemplazo']] ?? $r['reemplazo']; if (!in_array($n, $reemp[$r['vendedor']] ?? [], true)) $reemp[$r['vendedor']][] = $n; }
    foreach ($por as $k => &$o) $o['reemplazo'] = implode(', ', $reemp[$k] ?? []);
    unset($o);
    $l = array_values($por); usort($l, fn($a, $b) => strcmp($a['nombre'], $b['nombre']));
    return ['fecha' => $fecha, 'vendedores' => $l];
}
