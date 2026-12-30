<?php
// Utilidades generales (equivalentes a las funciones auxiliares de APPS_SCRIPT.js).

/** Error pensado para mostrarse tal cual a la persona (como los `throw new Error` del servidor antiguo). */
class Falla extends Exception {}
function falla(string $msg): void { throw new Falla($msg); }

function cfg(string $k, $def = null) { global $CONFIG; return $CONFIG[$k] ?? $def; }
function negocio(): array { static $n = null; if ($n === null) $n = json_decode(file_get_contents(__DIR__ . '/../config_negocio.json'), true); return $n; }
function CFGN(string $k) { return negocio()['CFG'][$k] ?? null; }

function ahora(): string { return date('Y-m-d H:i:s'); }
function hoy(): string { return date('Y-m-d'); }
function iso_ahora(int $mas = 0): string { return gmdate('Y-m-d\TH:i:s', time() + $mas) . '.000Z'; }
function uid(): string { return substr(bin2hex(random_bytes(4)), 0, 8); }
function uuid(): string { $b = random_bytes(16); $b[6] = chr((ord($b[6]) & 0x0f) | 0x40); $b[8] = chr((ord($b[8]) & 0x3f) | 0x80); $h = bin2hex($b); return substr($h,0,8).'-'.substr($h,8,4).'-'.substr($h,12,4).'-'.substr($h,16,4).'-'.substr($h,20); }

/** Igual que num_() del servidor antiguo: "3.135" son kilos (3,135); "1.234.567" son miles. */
function num($v): float {
    if (is_int($v) || is_float($v)) return (float)$v;
    $s = preg_replace('/[^\d.,-]/', '', (string)($v ?? ''));
    if (preg_match('/^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$/', $s) || preg_match('/^-?\d{1,3}(\.\d{3})+,\d+$/', $s)) $s = str_replace(',', '.', str_replace('.', '', $s));
    else $s = str_replace(',', '.', $s);
    return is_numeric($s) ? (float)$s : 0.0;
}
/** "1.0" → "1", "1.1" → "1.1", "abc" → "ABC" */
function code_key($c): string {
    $s = trim((string)($c ?? ''));
    $t = str_replace(',', '.', $s);
    if ($s !== '' && is_numeric($t)) { $n = (float)$t; return rtrim(rtrim(sprintf('%.10F', $n), '0'), '.') ?: '0'; }
    return strtoupper($s);
}
function norm_txt($t): string {
    static $mapa = ['á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ü'=>'u','ñ'=>'n','Á'=>'A','É'=>'E','Í'=>'I','Ó'=>'O','Ú'=>'U','Ü'=>'U','Ñ'=>'N','à'=>'a','è'=>'e','ì'=>'i','ò'=>'o','ù'=>'u','â'=>'a','ê'=>'e','î'=>'i','ô'=>'o','û'=>'u','ä'=>'a','ë'=>'e','ï'=>'i','ö'=>'o','ç'=>'c','Ç'=>'C'];
    $s = strtoupper(strtr((string)($t ?? ''), $mapa));
    return trim(preg_replace('/\s+/u', ' ', $s));
}
function clave_inv($t): string { $s = preg_replace('/[^A-Z0-9]/', '', norm_txt($t)); $s = preg_replace('/^PILPA/', 'PULPA', $s); return preg_replace('/^PULKPA/', 'PULPA', $s); }
function rut_norm($r): string { return strtoupper(preg_replace('/[^0-9kK]/', '', (string)($r ?? ''))); }
/** Número del RUT sin dígito verificador: Mi DTE a veces lo trae con dígito (8964353-8) y a veces sin él (8964353); así ambos son el mismo cliente. */
function rut_base($r): string { $n = rut_norm($r); return rut_valido($n) ? substr($n, 0, -1) : $n; }
function rut_fmt($r): string { $n = rut_norm($r); if (strlen($n) < 2) return $n; return preg_replace('/\B(?=(\d{3})+(?!\d))/', '.', substr($n, 0, -1)) . '-' . substr($n, -1); }
function rut_valido($r): bool {
    $n = rut_norm($r); if (strlen($n) < 8 || strlen($n) > 9) return false;
    $cuerpo = substr($n, 0, -1); $dv = substr($n, -1); $s = 0; $m = 2;
    for ($i = strlen($cuerpo) - 1; $i >= 0; $i--) { $s += (int)$cuerpo[$i] * $m; $m = $m === 7 ? 2 : $m + 1; }
    $e = 11 - ($s % 11); $esp = $e === 11 ? '0' : ($e === 10 ? 'K' : (string)$e);
    return $esp === $dv;
}
function largo($s): int { return (int)preg_match_all('/./su', (string)$s); }
function es_si($v): bool { return $v === true || strtoupper((string)$v) === 'TRUE'; }
function activo_u(array $u): bool { return strtoupper((string)($u['activo'] ?? '')) !== 'FALSE'; }
function parse_dias_ra($v): array {
    $dias = negocio()['DIAS_RA_']; $out = [];
    foreach (explode(',', preg_replace('/[^A-Z,]/', '', strtoupper((string)($v ?? '')))) as $t) { $i = array_search($t, $dias, true); if ($i !== false && !in_array($i, $out, true)) $out[] = $i; }
    return $out;
}
function dias_ra_texto($v): string { $d = negocio()['DIAS_RA_']; return implode(',', array_map(fn($i) => $d[$i], parse_dias_ra($v))); }

/** Respuesta JSON y fin. */
function responder(array $x): void {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($x, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR);
}
