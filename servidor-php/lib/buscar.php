<?php
/* v485: buscador global de facturas/boletas/notas de crédito: ¿es venta?, ¿quién la rinde?, ¿está detallada?, ¿cómo pagó?, ¿tiene abonos?, ¿cuánto debe? */

const BUSCAR_MAX = 60;

function buscarFolio($token, $q = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
    $q = trim((string)$q); if (mb_strlen($q) < 2) falla('Escribe al menos 2 letras o números.');
    $n = norm_txt($q); $d = preg_replace('/\D/', '', $q); $soloNum = $d !== '' && preg_match('/^[\d.\-\s kK]+$/', $q);
    $porRut = $soloNum && strlen($d) >= 6;
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'];
    $coincide = function (array $x) use ($n, $d, $soloNum, $porRut) {
        if ($n !== '' && !$soloNum && strpos(norm_txt((string)($x['cliente'] ?? '')), $n) !== false) return true;
        if ($soloNum) {
            if (ltrim(preg_replace('/\D/', '', (string)($x['folio'] ?? '')), '0') === ltrim($d, '0')) return true;
            if ((string)(int)round(num($x['total'] ?? $x['monto'] ?? 0)) === $d) return true;
            if ($porRut && strpos(rut_base($x['rut'] ?? ''), ltrim($d, '0')) !== false) return true;
        }
        return false;
    };
    $docs = []; $vistos = [];
    foreach (leer('DOCUMENTOS') as $x) if ($coincide($x)) { $docs[] = $x; $vistos[$x['folio_key']] = 1; }
    usort($docs, fn($a, $b) => strcmp((string)$b['fecha'], (string)$a['fecha']) ?: ((int)$b['folio'] <=> (int)$a['folio']));
    $total = count($docs); $docs = array_slice($docs, 0, BUSCAR_MAX);

    $sal = saldos_clientes(); $fac = []; $canalSal = [];
    foreach (['clientes' => 'Cliente', 'supermercados' => 'Supermercado', 'distribuidores' => 'Distribuidor'] as $k => $rot)
        foreach ((array)($sal[$k] ?? []) as $c) foreach ($c['facturas'] as $f) { $fac[$f['folio_key']] = (array)$f; $canalSal[$f['folio_key']] = $rot; }
    $plan = []; foreach (leer('CREDITOS_CARGA') as $x) $plan[$x['folio_key']] = $x;
    $cob = []; foreach (leer('COBRANZA') as $c) { $fk = (string)($c['folio_key'] ?? ''); if ($fk !== '') $cob[$fk][] = $c; }
    $cobSinKey = []; foreach (leer('COBRANZA') as $c) if ((string)($c['folio_key'] ?? '') === '') $cobSinKey[] = $c;
    $ades = []; foreach (leer('ADELANTOS') as $a) $ades[$a['folio_key']][] = $a;
    $anus = []; foreach (leer('ANULACIONES') as $a) $anus[$a['folio_key']][] = $a;

    $etqCanal = ['SUPERMERCADOS' => 'Supermercado', 'DISTRIBUIDORES' => 'Distribuidor'];
    $out = [];
    foreach ($docs as $x) {
        $fk = (string)$x['folio_key']; $guia = es_guia($x['tipo']); $nc = es_nc($x['tipo']);
        $rend = vendedor_rend($x);
        $canal = $etqCanal[canal_de_doc($x)] ?? ($rend === HELADOS_USR ? 'Helados' : ($rend === 'SIN_CLASIFICAR' ? 'Sin clasificar' : (es_oficina($x) ? 'Venta en bodega' : 'Ruta')));
        $pagos = array_map(fn($p) => ['forma' => $p['forma'], 'banco' => $p['banco'], 'monto' => (int)round(num($p['monto'])), 'cheque' => $p['cheque_numero'], 'por' => $nom[$p['registrado_por']] ?? $p['registrado_por'], 'cuando' => (string)$p['registrado'], 'nota' => $p['forma'] === 'NOTA_CREDITO' ? (string)$p['referencia'] : ''], consultar('PAGOS', ['folio_key' => $fk]));
        $abonos = [];
        foreach (($cob[$fk] ?? []) as $c) $abonos[] = $c;
        $fl = ltrim(preg_replace('/\D/', '', (string)$x['folio']), '0'); $rb = rut_base($x['rut'] ?? '');
        foreach ($cobSinKey as $c) if (ltrim(preg_replace('/\D/', '', (string)$c['folio']), '0') === $fl && $fl !== '' && ($rb === '' || rut_base($c['rut'] ?? '') === '' || rut_base($c['rut']) === $rb)) $abonos[] = $c;
        $abonos = array_map(fn($c) => ['fecha' => $c['fecha'], 'monto' => (int)round(num($c['monto'])), 'forma' => $c['forma'], 'banco' => $c['banco'], 'vendedor' => $nom[$c['vendedor']] ?? $c['vendedor'], 'por' => $nom[$c['registrado_por']] ?? $c['registrado_por'], 'cheque' => $c['cheque_numero']], $abonos);
        usort($abonos, fn($a, $b) => strcmp((string)$a['fecha'], (string)$b['fecha']));
        $f = $fac[$fk] ?? null; $px = $plan[$fk] ?? null;
        $out[] = ['folio_key' => $fk, 'fecha' => $x['fecha'], 'tipo' => $x['tipo'], 'folio' => (string)$x['folio'], 'cliente' => $x['cliente'], 'rut' => $x['rut'], 'total' => (int)round(num($x['total'])),
            'clase' => $guia ? 'GUIA' : ($nc ? 'NC' : 'VENTA'), 'esVenta' => !$guia && !$nc, 'condicionDte' => $x['condicion_dte'], 'terminal' => $x['terminal'],
            'vendedor' => $nom[$x['vendedor']] ?? $x['vendedor'], 'rinde' => nombre_rend($rend), 'canal' => $canal, 'estado' => $x['estado'], 'importado' => (string)$x['importado'],
            'diaCerrado' => estado_dia((string)$x['fecha']) === 'CERRADA', 'pagos' => $pagos,
            'credito' => $f ? ['monto' => (int)round($f['credito']), 'pagado' => (int)round($f['pagado']), 'saldo' => (int)round($f['saldo']), 'cheque' => !empty($f['cheque']), 'dias' => $f['dias'] ?? null, 'tipoCliente' => $canalSal[$fk]] : null,
            'planilla' => $px ? ['estado' => (string)$px['estado'], 'monto' => (int)round(num($px['monto'])), 'obs' => (string)$px['obs']] : null,
            'abonos' => $abonos,
            'adelantos' => array_map(fn($a) => ['estado' => $a['estado'], 'monto' => (int)round(num($a['monto'])), 'nota' => (string)$a['nota'], 'fecha' => $a['fecha'], 'vendedor' => $nom[$a['vendedor']] ?? $a['vendedor']], $ades[$fk] ?? []),
            'anulaciones' => array_map(fn($a) => ['estado' => $a['estado'], 'modo' => $a['modo'], 'monto' => (int)round(num($a['monto'])), 'motivo' => (string)$a['motivo'], 'ncFolio' => (string)$a['nc_folio']], $anus[$fk] ?? [])];
    }
    /* folios anotados por un vendedor que todavía no llegan de Mi DTE */
    $anotados = [];
    foreach ($ades as $fk => $l) { if (isset($vistos[$fk])) continue; foreach ($l as $a) if ($coincide(['folio' => $a['folio'], 'total' => $a['monto'], 'cliente' => $a['cliente'] ?? '', 'rut' => $a['rut'] ?? ''])) $anotados[] = ['fecha' => $a['fecha'], 'tipo' => $a['tipo'], 'folio' => (string)$a['folio'], 'monto' => (int)round(num($a['monto'])), 'estado' => $a['estado'], 'nota' => (string)$a['nota'], 'vendedor' => $nom[$a['vendedor']] ?? $a['vendedor'], 'cliente' => (string)($a['cliente'] ?? '')]; }
    /* créditos que solo están en la planilla de la encargada */
    $soloPlan = [];
    foreach ($plan as $fk => $x) { if (isset($vistos[$fk])) continue;
        if ($coincide(['folio' => $x['folio'], 'total' => $x['monto'], 'cliente' => $x['cliente_excel'], 'rut' => $x['rut']])) $soloPlan[] = ['fecha' => (string)$x['fecha'], 'tipo' => $x['tipo'], 'folio' => (string)$x['folio'], 'cliente' => (string)$x['cliente_excel'], 'rut' => (string)$x['rut'], 'monto' => (int)round(num($x['monto'])), 'estado' => (string)$x['estado'], 'obs' => (string)$x['obs'], 'saldo' => isset($fac[$fk]) ? (int)round($fac[$fk]['saldo']) : null]; }
    usort($soloPlan, fn($a, $b) => strcmp($b['fecha'], $a['fecha']));
    return ['total' => $total, 'docs' => $out, 'anotados' => array_slice($anotados, 0, 30), 'soloPlanilla' => array_slice($soloPlan, 0, 30)];
}
