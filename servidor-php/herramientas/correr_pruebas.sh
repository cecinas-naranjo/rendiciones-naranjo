#!/bin/bash
# Arma una base SQLite limpia, levanta php -S y corre las pruebas. Uso: bash herramientas/correr_pruebas.sh
cd "$(dirname "$0")/.."; pkill -f "php -S 127.0.0.1:8099" 2>/dev/null; rm -rf /tmp/prueba; mkdir -p /tmp/prueba
node herramientas/datos_prueba.js /tmp/prueba >/dev/null
cat > config.php <<'X'
<?php return ['driver'=>'sqlite','sqlite_archivo'=>'/tmp/prueba/naranjo.sqlite','migracion_activa'=>true,'migracion_clave'=>'clave-de-prueba','origenes_permitidos'=>['https://ejemplo.github.io'],'depurar'=>true,'archivos_dir'=>'/tmp/prueba/archivos','url_publica'=>'http://127.0.0.1:8099'];
X
python3 -c "import sqlite3;sqlite3.connect('/tmp/prueba/naranjo.sqlite').executescript(open('herramientas/schema_sqlite.sql').read())"
(php -S 127.0.0.1:8099 >/tmp/prueba/php.log 2>&1 &); sleep 1
python3 herramientas/probar_servidor.py | grep -v "^OK" ; python3 herramientas/probar_bloque1.py | grep -v "^OK"; python3 herramientas/probar_bloque2.py | grep -v "^OK"; python3 herramientas/probar_bloque3.py | grep -v "^OK"; python3 herramientas/probar_bloque4.py | grep -v "^OK"; [ -f herramientas/probar_bloque5.py ] && python3 herramientas/probar_bloque5.py | grep -v "^OK"
python3 herramientas/probar_bloque6.py | grep -v "^OK"
python3 herramientas/probar_bloque7.py | grep -v "^OK"
python3 herramientas/probar_kilosmes.py | grep -v "^OK"
python3 herramientas/probar_nomina.py | grep -v "^OK"
python3 herramientas/probar_bloque8.py | grep -v "^OK"
python3 herramientas/probar_bloque9a.py | grep -v "^OK"
python3 herramientas/probar_bloque9b.py | grep -v "^OK"
python3 herramientas/probar_bloque9c.py | grep -v "^OK"
python3 herramientas/probar_distdias.py | grep -v "^OK"
python3 herramientas/probar_bloque9d.py | grep -v "^OK"
python3 herramientas/probar_bloque9e.py | grep -v "^OK"
python3 herramientas/probar_bloque9f.py | grep -v "^OK"
python3 herramientas/probar_registro.py | grep -v "^OK"
python3 herramientas/probar_clihel.py | grep -v "^OK"
python3 herramientas/probar_mismodia.py | grep -v "^OK"
python3 herramientas/probar_papelera.py | grep -v "^OK"
python3 herramientas/probar_nc_fin_mes.py | grep -v "^OK"
python3 herramientas/probar_cheques_ra.py
[ -f herramientas/probar_archivo.py ] && python3 herramientas/probar_archivo.py | grep -v "^OK"
pkill -f "php -S 127.0.0.1:8099"; rm -f config.php
php herramientas/probar_rut.php | grep -v "^OK"
