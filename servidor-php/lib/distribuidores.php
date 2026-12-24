<?php
// Distribuidores: resumen de ventas por día / rango y detalle de la forma de pago folio por folio.
// El detalle es solo un REGISTRO (cómo pagó): la deuda del distribuidor sigue siendo todo lo facturado hasta que se cobre en Cobranza (ver saldos_clientes).

/** Facturas, boletas y notas de crédito de distribuidores entre dos días, con sus pagos ya detallados y el resumen por día y por distribuidor. */
function getDistDias($token, $desde = '', $hasta = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
    $iso = fn($s) => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$s);
    $hasta = $iso($hasta) ? (string)$hasta : hoy(); $desde = $iso($desde) ? (string)$desde : suma_dias($hasta, -29);
    if ($desde > $hasta) { $t = $desde; $desde = $hasta; $hasta = $t; }
    if (dias_entre($hasta, $desde) > 400) falla('Elige un período de hasta 13 meses.');
    $pagos = []; foreach (leer('PAGOS') as $p) $pagos[$p['folio_key']][] = $p;
    $docs = []; $dias = []; $dists = [];
    foreach (leer('DOCUMENTOS') as $d) {
        if ($d['fecha'] < $desde || $d['fecha'] > $hasta || es_guia($d['tipo']) || canal_de_doc($d) !== 'DISTRIBUIDORES') continue;
        $e = tipo_cliente($d); $tarjeta = $e ? (($e[2] ?? '') ?: $e[1]) : 'OTROS';
        $nc = es_nc($d['tipo']); $total = num($d['total']); $sg = $nc ? -abs($total) : $total;
        $ps = array_map(fn($x) => ['forma' => $x['forma'], 'banco' => $x['banco'], 'monto' => num($x['monto'])], $pagos[$d['folio_key']] ?? []);
        $docs[] = ['folio_key' => $d['folio_key'], 'fecha' => $d['fecha'], 'tipo' => str_replace(' Electrónica', '', (string)$d['tipo']), 'folio' => (string)$d['folio'], 'cliente' => $d['cliente'], 'rut' => $d['rut'],
            'tarjeta' => $tarjeta, 'total' => $sg, 'nc' => $nc, 'estado' => $d['estado'], 'condicion_dte' => $d['condicion_dte'] ?? '', 'pagos' => $ps];
        if (!isset($dias[$d['fecha']])) $dias[$d['fecha']] = ['fecha' => $d['fecha'], 'docs' => 0, 'bruto' => 0, 'nc' => 0, 'neto' => 0, 'por' => []];
        if (!isset($dists[$tarjeta])) $dists[$tarjeta] = ['tarjeta' => $tarjeta, 'docs' => 0, 'bruto' => 0, 'nc' => 0, 'neto' => 0];
        foreach ([&$dias[$d['fecha']], &$dists[$tarjeta]] as &$o) { if ($nc) $o['nc'] += abs($total); else { $o['docs']++; $o['bruto'] += $total; } $o['neto'] += $sg; } unset($o);
        $dias[$d['fecha']]['por'][$tarjeta] = ($dias[$d['fecha']]['por'][$tarjeta] ?? 0) + $sg;
    }
    usort($docs, fn($a, $b) => [$a['fecha'], (int)$a['folio']] <=> [$b['fecha'], (int)$b['folio']]);
    ksort($dias); $dias = array_values($dias); $dists = array_values($dists); usort($dists, fn($a, $b) => $b['neto'] <=> $a['neto']);
    $tot = ['docs' => 0, 'bruto' => 0, 'nc' => 0, 'neto' => 0]; foreach ($dias as $x) foreach ($tot as $k => $_) $tot[$k] += $x[$k];
    $porDetallar = count(array_filter($docs, fn($x) => !$x['nc'] && $x['estado'] !== 'DETALLADO'));
    return ['desde' => $desde, 'hasta' => $hasta, 'dias' => $dias, 'distribuidores' => $dists, 'docs' => $docs, 'total' => $tot, 'porDetallar' => $porDetallar];
}

/** Guarda la forma de pago de folios de distribuidores (solo registro). items = [{fecha, folio_key, pagos:[{forma, banco, monto, cheque_*}]}] */
function guardarDetalleDist($token, $items = []) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
    $items = array_slice((array)$items, 0, 100);
    foreach ($items as $it) {
        $d = doc_por_key((string)($it['folio_key'] ?? ''));
        if (!$d || canal_de_doc($d) !== 'DISTRIBUIDORES') falla('Uno de los folios no es de un distribuidor.');
        if (es_nc($d['tipo'])) falla('Las notas de crédito no se detallan.');
        foreach ((array)($it['pagos'] ?? []) as $p) if (!in_array($p['forma'] ?? '', ['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'CREDITO'], true)) falla('Forma de pago no válida para distribuidores.');
    }
    return guardarDetalleVarios($token, $items);
}
