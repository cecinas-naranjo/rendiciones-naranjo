# Servidor nuevo (PHP + MySQL) — instalación

Reemplaza al Apps Script. La app (GitHub Pages) no cambia: solo cambia la dirección a la que llama.

## 1. Subir los archivos
En cPanel → Administrador de archivos → carpeta del subdominio (`/public_html/naranjo.lst.cl`), subir el contenido de `servidor-php`:
`api.php`, `importar.php`, `config.sample.php`, `config_negocio.json`, `schema.sql`, `.htaccess` y la carpeta `lib/`.
(Activar «Mostrar archivos ocultos» para ver `.htaccess`.)

## 2. Crear las tablas
cPanel → phpMyAdmin → base `lstcl_naranjo` → pestaña **Importar** → elegir `schema.sql` → Continuar. Deben aparecer 31 tablas.

## 3. Configurar
Copiar `config.sample.php` como `config.php` (Administrador de archivos → Copiar) y editarlo:
- `db_clave`: la clave del usuario `lstcl_app`.
- `origenes_permitidos`: la dirección de la app en GitHub Pages (`https://USUARIO.github.io`).
- `migracion_clave`: inventar una clave larga (solo se usa para pasar los datos).
- `migracion_activa`: `true` solo mientras se pasan los datos.

## 4. Comprobar
Abrir `https://naranjo.lst.cl/api.php` en el navegador. Debe mostrar `{"ok":true,"app":"Rendiciones Naranjo","servidor":"php","base_de_datos":true}`.
Si `base_de_datos` sale `false`, revisar nombre, usuario y clave en `config.php`.

## 5. Pasar los datos desde la planilla
En el Apps Script de la planilla: Archivos → + → Secuencia de comandos → pegar `EXPORTAR.js`, completar `CLAVE_MIGRACION` (la misma de `config.php`) y ejecutar `exportarAMySQL`. Ver → Registros muestra el avance.
Al terminar: poner `migracion_activa` en `false` (o borrar `importar.php`).

## 6. Probar la app contra el servidor nuevo
Abrir la app con `?servidor=nuevo` al final de la dirección (solo ese equipo usa el servidor nuevo; abajo sale una franja morada). Para volver: `?servidor=antiguo`.
Etapa 1: solo funcionan el ingreso (login, claves, usuarios) y el catálogo. El resto de las pantallas se va portando por etapas.

## Pruebas automáticas (para quien desarrolla)
`node herramientas/generar.js` regenera `schema.sql` y `config_negocio.json` desde `APPS_SCRIPT.js`.
`node herramientas/datos_prueba.js /tmp/prueba` + `python3 herramientas/probar_servidor.py` prueban el servidor con SQLite y comparan el catálogo con el del Apps Script original.

## Plan B de la migración: por archivos (si Google no puede conectarse al servidor)
1. En el Apps Script de la planilla, agregar `EXPORTAR_ARCHIVOS.js` como archivo nuevo y ejecutar `exportarAArchivos`. Deja los datos en la carpeta «Migracion Naranjo» de tu Drive (un .json por tabla; las grandes en varias partes).
2. Descargar la carpeta desde Drive (se baja como ZIP) y descomprimirla en el computador.
3. Subir `cargar.html` a `naranjo.lst.cl` junto a `api.php`, abrir `https://naranjo.lst.cl/cargar.html`, escribir la clave de migración, elegir TODOS los .json y tocar Subir.
4. Al terminar: `migracion_activa` en false (o borrar `importar.php` y `cargar.html`).
