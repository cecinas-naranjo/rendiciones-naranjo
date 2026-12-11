<?php
// Acceso: claves, sesiones y administración de usuarios. Compatible con las claves ya guardadas en la planilla
// (mismo método: SHA-256 repetido 1000 veces con sal), así nadie tiene que cambiar su clave al migrar.

const SESION_DIAS = 365, CLAVE_MIN = 4, MAX_INTENTOS = 5, BLOQUEO_MIN = 15;
const ROLES_VALIDOS = ['ADMIN','SUPERVISOR','RENDICION','BODEGA','VENDEDOR','GERENCIA','REEMPLAZO','STOCK'];
const ROLES_AUTORIZAN = ['ADMIN','SUPERVISOR'];

function hash_clave($clave, $sal): string {
    $h = hash('sha256', $sal . '|' . $clave, true);
    for ($i = 0; $i < 999; $i++) $h = hash('sha256', $h, true);
    return bin2hex($h);
}
function aleatorio(int $n): string { return bin2hex(random_bytes(20)) . substr(bin2hex(random_bytes(8)), 0, $n); }
function clave_temporal(): string { $al = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; $s = ''; for ($i = 0; $i < 6; $i++) $s .= $al[random_int(0, strlen($al) - 1)]; return $s; }

function buscar_usuario($ident): ?array {
    $t = trim((string)($ident ?? '')); if ($t === '') return null;
    $sin = preg_replace('/[.\-\s]/', '', $t); $esRut = (bool)preg_match('/^[0-9]{7,9}[0-9kK]$/', $sin); $arroba = strpos($t, '@') !== false;
    foreach (leer('USUARIOS') as $u) {
        if (($esRut && rut_norm($u['rut']) === rut_norm($t)) || ($arroba && strtolower(trim($u['correo'])) === strtolower($t)) || strtoupper($u['usuario']) === strtoupper($t)) return $u;
    }
    return null;
}
function clave_nueva_valida($clave, $actual = null): void {
    $clave = (string)($clave ?? '');
    if (largo($clave) < CLAVE_MIN) falla('La clave debe tener al menos ' . CLAVE_MIN . ' caracteres.');
    if ($actual !== null && (string)$actual === $clave) falla('La clave nueva debe ser distinta de la actual.');
}

/** Tope de intentos por identificador (equivale al contador en CacheService del servidor antiguo). */
function intentos_ident(string $ident): array {
    $k = substr('lg_' . preg_replace('/[^a-z0-9@]/', '', strtolower($ident)), 0, 40);
    $st = pdo()->prepare('SELECT n, hasta FROM _intentos WHERE clave = ?'); $st->execute([$k]); $r = $st->fetch();
    if ($r && (int)$r['hasta'] < time()) { pdo()->prepare('DELETE FROM _intentos WHERE clave = ?')->execute([$k]); $r = false; }
    return [$k, $r ? (int)$r['n'] : 0];
}
function sumar_intento(string $k, int $n): void {
    pdo()->prepare('DELETE FROM _intentos WHERE clave = ?')->execute([$k]);
    pdo()->prepare('INSERT INTO _intentos (clave, n, hasta) VALUES (?,?,?)')->execute([$k, $n + 1, time() + 900]);
}

/** Comprueba la clave de una persona con control de intentos. Devuelve ['u' => usuario, 'antiguo' => bool] o lanza el error. */
function verificar_credenciales($ident, $clave): array {
    [$kk, $n] = intentos_ident((string)$ident);
    if ($n >= 10) falla('Demasiados intentos. Espera ' . BLOQUEO_MIN . ' minutos e intenta de nuevo.');
    $malo = function () use ($kk, $n) { sumar_intento($kk, $n); usleep(700000); falla('RUT, correo o clave incorrectos.'); };
    $u = buscar_usuario($ident);
    if (!$u || !activo_u($u)) $malo();
    if ($u['bloqueado_hasta'] !== '' && strtotime($u['bloqueado_hasta']) > time()) falla('Cuenta bloqueada por intentos fallidos. Prueba en unos minutos o pide a la administración que restablezca tu clave.');
    $antiguo = true; foreach (leer('USUARIOS') as $x) if ((string)$x['clave_hash'] !== '') { $antiguo = false; break; }   // antes de migrar las claves se acepta el PIN antiguo
    if ($antiguo) $ok = (string)$u['pin'] !== '' && (string)$u['pin'] === (string)$clave;
    elseif ($u['clave_hash'] === '') { falla('Tu usuario aún no tiene clave. Pide a la administración que te la asigne.'); }
    else {
        $temporal = strtoupper($u['cambiar_clave']) === 'TRUE';
        $ok = hash_equals($u['clave_hash'], hash_clave($clave, $u['sal'])) || ($temporal && hash_equals($u['clave_hash'], hash_clave(strtoupper(trim((string)$clave)), $u['sal'])));
    }
    if (!$ok) {
        con_candado(function () use ($u) {
            foreach (leer('USUARIOS') as $f) if ($f['usuario'] === $u['usuario']) {
                $int = (int)num($f['intentos']) + 1; $c = ['intentos' => $int];
                if ($int >= MAX_INTENTOS) { $c['bloqueado_hasta'] = iso_ahora(BLOQUEO_MIN * 60); $c['intentos'] = 0; }
                cambiar('USUARIOS', $f['_row'], $c);
            }
        });
        $malo();
    }
    if (num($u['intentos']) || $u['bloqueado_hasta'] !== '') con_candado(fn() => cambiar('USUARIOS', $u['_row'], ['intentos' => 0, 'bloqueado_hasta' => '']));
    pdo()->prepare('DELETE FROM _intentos WHERE clave = ?')->execute([$kk]);
    return ['u' => $u, 'antiguo' => $antiguo];
}
/** Cierra todas las sesiones abiertas de una persona. */
function cerrar_sesiones_de(string $usuario): void {
    pdo()->prepare('DELETE FROM SESIONES WHERE usuario = ?')->execute([$usuario]); olvidar('SESIONES');
}
function aplicar_clave(string $usuario, $clave, bool $temporal): void {   // dentro de con_candado
    $f = null; foreach (leer('USUARIOS') as $x) if ($x['usuario'] === $usuario) $f = $x;
    if (!$f) falla('Usuario no encontrado.');
    $sal = aleatorio(8);
    cambiar('USUARIOS', $f['_row'], ['sal' => $sal, 'clave_hash' => hash_clave($clave, $sal), 'cambiar_clave' => $temporal ? 'TRUE' : 'FALSE', 'pin' => '', 'intentos' => 0, 'bloqueado_hasta' => '']);
    if ($temporal) cerrar_sesiones_de($usuario);
}
function fijar_clave(string $usuario, $clave, bool $temporal): void { con_candado(fn() => aplicar_clave($usuario, $clave, $temporal)); }

/** Primera entrada (o clave restablecida): valida la clave temporal y fija la clave personal. */
function cambiarClaveInicial($ident, $temporal, $nueva) {
    $c = verificar_credenciales($ident, $temporal);
    clave_nueva_valida($nueva, $temporal);
    fijar_clave($c['u']['usuario'], $nueva, false);
    return true;
}
function cambiarMiClave($token, $actual, $nueva) {
    $u = auth($token);
    if ($u['clave_hash'] === '' || !hash_equals($u['clave_hash'], hash_clave($actual, $u['sal']))) { usleep(700000); falla('La clave actual no es correcta.'); }
    clave_nueva_valida($nueva, $actual);
    fijar_clave($u['usuario'], $nueva, false);
    return true;
}

function login($ident = '', $clave = '', $fecha = null) {
    $c = verificar_credenciales($ident, $clave); $u = $c['u'];
    if (!$c['antiguo'] && strtoupper($u['cambiar_clave']) === 'TRUE') return ['cambiarClave' => true, 'nombre' => $u['nombre']];
    return sesion_de($u, $fecha);
}
/** Crea la sesión de un usuario ya verificado y devuelve lo que la app necesita para abrir. */
function sesion_de(array $u, $fecha = null): array {
    global $API;
    $token = uuid();
    con_candado(function () use ($token, $u) {
        pdo()->prepare('DELETE FROM SESIONES WHERE creado < ?')->execute([iso_ahora(-SESION_DIAS * 86400)]);
        agregar('SESIONES', [['token' => $token, 'usuario' => $u['usuario'], 'creado' => iso_ahora()]]);
    });
    $sesion = ['token' => $token, 'usuario' => $u['usuario'], 'nombre' => $u['nombre'], 'rol' => $u['rol'], 'puedeAutorizar' => in_array($u['rol'], ROLES_AUTORIZAN, true)];
    // Para que la app abra de una vez: catálogo + datos de la primera pantalla (si esa función ya está disponible en este servidor).
    try {
        $f = $fecha ?: hoy(); $cat = catalogo($token);
        $lote = [['catalogo', [$token], $cat]];
        $primera = null;
        if ($u['rol'] === 'VENDEDOR') $primera = ['misDocumentos', [$token, $f, '']];
        elseif ($u['rol'] === 'BODEGA') $primera = ['getDespacho', [$token, $f, $cat['vendedores'][0]['usuario'] ?? '']];
        elseif ($u['rol'] === 'STOCK') $primera = ['getInventario', [$token, $f]];
        elseif ($u['rol'] !== 'REEMPLAZO') $primera = ['getResumen', [$token, $f]];
        if ($primera && isset($API[$primera[0]])) $lote[] = [$primera[0], $primera[1], call_user_func_array($API[$primera[0]], $primera[1])];
        $sesion['lote'] = array_map(fn($l) => ['fn' => $l[0], 'args' => $l[1], 'data' => $l[2]], $lote);
    } catch (Throwable $e) { /* si algo falla, la app pide cada cosa por separado */ }
    return $sesion;
}
/** El ADMIN entra como otro usuario para ver su pantalla (botón "Ver como…"). */
function entrarComo($token, $usuario, $fecha = null) {
    $adm = auth($token, ['ADMIN']);
    if ($adm['rol'] !== 'ADMIN') falla('Solo la administración puede ver la app como otro usuario.');
    $u = null; foreach (leer('USUARIOS') as $x) if ($x['usuario'] === (string)$usuario) $u = $x;
    if (!$u || !activo_u($u)) falla('Ese usuario no existe o está desactivado.');
    error_log('VER COMO: ' . $adm['usuario'] . ' entró como ' . $u['usuario']);
    return sesion_de($u, $fecha);
}
function logout($token) {
    con_candado(function () use ($token) { pdo()->prepare('DELETE FROM SESIONES WHERE token = ?')->execute([(string)$token]); olvidar('SESIONES'); });
    return true;
}

/** Devuelve el usuario dueño del token o lanza el error de sesión. $roles: roles permitidos (ADMIN siempre puede). */
function auth($token, ?array $roles = null): array {
    $usuario = null;
    if ($token) {
        $st = pdo()->prepare('SELECT usuario, creado FROM SESIONES WHERE token = ?'); $st->execute([(string)$token]); $s = $st->fetch();
        if ($s && strtotime($s['creado']) > time() - SESION_DIAS * 86400) $usuario = $s['usuario'];
    }
    if (!$usuario) falla('SESION: Tu sesión expiró. Vuelve a ingresar.');
    $u = null; foreach (leer('USUARIOS') as $x) if ($x['usuario'] === $usuario) $u = $x;
    if (!$u || strtoupper($u['activo']) === 'FALSE') falla('SESION: Usuario desactivado.');
    if ($roles !== null && !in_array($u['rol'], $roles, true) && $u['rol'] !== 'ADMIN') falla('No tienes permiso para esta acción.');
    return $u;
}

/* ---------- administración de usuarios (solo ADMIN) ---------- */
function listarUsuariosAdmin($token) {
    auth($token, ['ADMIN']);
    return array_map(fn($u) => [
        'usuario' => $u['usuario'], 'nombre' => $u['nombre'], 'rol' => $u['rol'], 'rut' => $u['rut'] !== '' ? rut_fmt($u['rut']) : '', 'correo' => $u['correo'],
        'terminales' => $u['terminales'], 'rindeAntes' => dias_ra_texto($u['emite_antes']), 'deposita' => es_si($u['deposita']),
        'activo' => activo_u($u), 'tieneClave' => (string)$u['clave_hash'] !== '', 'debeCambiar' => strtoupper($u['cambiar_clave']) === 'TRUE',
        'bloqueado' => $u['bloqueado_hasta'] !== '' && strtotime($u['bloqueado_hasta']) > time(),
    ], leer('USUARIOS'));
}
function guardarUsuario($token, $o = []) {
    $yo = auth($token, ['ADMIN']);
    $nombre = trim((string)($o['nombre'] ?? '')); $rol = strtoupper((string)($o['rol'] ?? ''));
    $rut = trim((string)($o['rut'] ?? '')); $correo = strtolower(trim((string)($o['correo'] ?? '')));
    if ($nombre === '') falla('Escribe el nombre.');
    if (!in_array($rol, ROLES_VALIDOS, true)) falla('Elige el rol.');
    if ($rut === '' && $correo === '') falla('Indica el RUT o el correo con el que va a entrar.');
    if ($rut !== '' && !rut_valido($rut)) falla('El RUT no es válido. Revisa el dígito verificador.');
    if ($correo !== '' && !preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/', $correo)) falla('El correo no es válido.');
    return con_candado(function () use ($o, $yo, $nombre, $rol, $rut, $correo) {
        $us = leer('USUARIOS'); $codigo = strtoupper(preg_replace('/\s+/', '', trim((string)($o['usuario'] ?? ''))));
        $ex = null; if ($codigo !== '') foreach ($us as $u) if ($u['usuario'] === $codigo) $ex = $u;
        if (!$ex) {
            if ($codigo === '') { $p = preg_split('/\s+/', $nombre); $codigo = strtoupper(preg_replace('/[^A-ZÑÁÉÍÓÚ0-9]/u', '', strtoupper(end($p)))); }
            if ($codigo === '') falla('Indica un código para el usuario.');
            foreach ($us as $u) if ($u['usuario'] === $codigo) falla('Ya existe un usuario con el código ' . $codigo . '. Escribe otro.');
        }
        foreach ($us as $u) {
            if ($rut !== '' && $u['usuario'] !== $codigo && rut_norm($u['rut']) === rut_norm($rut)) falla('Ese RUT ya está asignado a otra persona.');
            if ($correo !== '' && $u['usuario'] !== $codigo && strtolower($u['correo']) === $correo) falla('Ese correo ya está asignado a otra persona.');
        }
        $activo = !(($o['activo'] ?? true) === false || strtoupper((string)($o['activo'] ?? '')) === 'FALSE');
        if ($ex && $ex['usuario'] === $yo['usuario'] && ($rol !== 'ADMIN' || !$activo)) falla('No puedes quitarte a ti mismo el rol de administrador ni desactivarte.');
        if ($ex && $ex['rol'] === 'ADMIN' && ($rol !== 'ADMIN' || !$activo)) {
            $otro = false; foreach ($us as $u) if ($u['usuario'] !== $ex['usuario'] && $u['rol'] === 'ADMIN' && activo_u($u)) $otro = true;
            if (!$otro) falla('Debe quedar al menos un administrador activo.');
        }
        $ra = $o['rindeAntes'] ?? '';
        $fila = array_merge($ex ?: ['usuario' => $codigo, 'pin' => '', 'clave_hash' => '', 'sal' => '', 'cambiar_clave' => 'TRUE', 'intentos' => 0, 'bloqueado_hasta' => ''], [
            'nombre' => $nombre, 'rol' => $rol, 'rut' => $rut !== '' ? rut_fmt($rut) : '', 'correo' => $correo,
            'terminales' => $rol === 'VENDEDOR' ? trim((string)($o['terminales'] ?? '')) : ($ex ? $ex['terminales'] : ''), 'activo' => $activo ? 'TRUE' : 'FALSE',
            'emite_antes' => $rol === 'VENDEDOR' ? dias_ra_texto(is_array($ra) ? implode(',', $ra) : $ra) : '',
            'deposita' => $rol === 'VENDEDOR' && es_si($o['deposita'] ?? '') ? 'TRUE' : '']);
        $temporal = '';
        if ($ex) { actualizar('USUARIOS', $ex['_row'], $fila); if (!$activo) cerrar_sesiones_de($ex['usuario']); }
        else agregar('USUARIOS', [$fila]);
        if (!$ex || $fila['clave_hash'] === '') { $temporal = clave_temporal(); aplicar_clave($fila['usuario'], $temporal, true); }
        return ['usuario' => $fila['usuario'], 'temporal' => $temporal];
    });
}
function restablecerClave($token, $usuario = '') {
    auth($token, ['ADMIN']);
    $u = null; foreach (leer('USUARIOS') as $x) if ($x['usuario'] === $usuario) $u = $x;
    if (!$u) falla('Usuario no encontrado.');
    $t = clave_temporal(); fijar_clave($usuario, $t, true);
    return ['usuario' => $usuario, 'nombre' => $u['nombre'], 'temporal' => $t];
}

/* ---------- Usuario de reemplazo ---------- */
function vendedoresReemplazo($token) {
    auth($token, ['REEMPLAZO']);
    $dv = negocio()['CFG']['DESTINO_DE_VENDEDOR']; $out = [];
    foreach (leer('USUARIOS') as $u) if ($u['rol'] === 'VENDEDOR' && activo_u($u) && !isset($dv[$u['usuario']])) $out[] = ['usuario' => $u['usuario'], 'nombre' => $u['nombre'], 'terminales' => $u['terminales']];
    usort($out, fn($a, $b) => strcmp($a['nombre'], $b['nombre']));
    return $out;
}
function reemplazarA($token, $usuario = '', $fecha = null) {
    $yo = auth($token, ['REEMPLAZO']); $dv = negocio()['CFG']['DESTINO_DE_VENDEDOR']; $v = null;
    foreach (leer('USUARIOS') as $x) if ($x['usuario'] === (string)$usuario && $x['rol'] === 'VENDEDOR' && !isset($dv[$x['usuario']])) $v = $x;
    if (!$v || !activo_u($v)) falla('Ese vendedor no existe o está desactivado.');
    con_candado(function () use ($yo, $v) {
        $f = hoy(); $hay = false;
        foreach (leer('REEMPLAZOS') as $r) if ($r['fecha'] === $f && $r['reemplazo'] === $yo['usuario'] && $r['vendedor'] === $v['usuario']) $hay = true;
        if (!$hay) agregar('REEMPLAZOS', [['id' => uid(), 'fecha' => $f, 'reemplazo' => $yo['usuario'], 'vendedor' => $v['usuario'], 'inicio' => ahora()]]);
    });
    error_log('REEMPLAZO: ' . $yo['usuario'] . ' trabaja como ' . $v['usuario']);
    $s = sesion_de($v, $fecha); $s['reemplazo'] = ['usuario' => $yo['usuario'], 'nombre' => $yo['nombre']];
    return $s;
}
