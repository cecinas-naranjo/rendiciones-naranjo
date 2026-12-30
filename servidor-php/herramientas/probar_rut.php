<?php // RUT con y sin dígito verificador = mismo cliente (v483)
require __DIR__ . '/../lib/util.php';
$ok = true;
foreach ([['8964353', '8.964.353-8'], ['896.435-3', '8.964.353-8'], ['15651662', '15.651.662-7'], ['1.565.166-2', '15.651.662-7']] as [$a, $b])
    if (rut_base($a) !== rut_base($b)) { echo "FALLA rut_base($a) != rut_base($b)\n"; $ok = false; }
if (rut_base('8.964.353-8') === rut_base('15.651.662-7')) { echo "FALLA clientes distintos juntados\n"; $ok = false; }
echo $ok ? "OK rut_base\n" : "";
