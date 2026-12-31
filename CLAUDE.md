# Cecinas Naranjo — Rendiciones

App interna para el proceso de venta diario de una fábrica de cecinas (Cecinas Naranjo, Chile).
La usan en el celular el bodeguero, los vendedores de ruta, la encargada de rendición y la administración.
Cualquier bug se nota en producción. Idioma de la interfaz: español de Chile. Montos en CLP sin decimales.

## Arquitectura
- PWA estática, vanilla JS, sin build: `index.html`, `style.css`, `app.js`, `config.js`, `sw.js`, `manifest.json`.
  Publicada en GitHub Pages.
- **Todo** acceso a datos pasa por Apps Script (`APPS_SCRIPT.js`), desplegado como Web App vinculado a la
  Google Sheet "BD Rendiciones Naranjo". El navegador nunca lee ni escribe la Sheet directo. Esto es deliberado
  (lección de la app de flota LST): una sola vía de escritura, permisos validados en el servidor, sin OAuth.
- Llamada: `POST APPS_SCRIPT_URL` con cuerpo `{"fn": "...", "args": [...]}` como `text/plain` (sin preflight CORS).
  Respuesta `{ok, data}` o `{ok:false, error}`. Solo se aceptan funciones listadas en el objeto `API`.
  **Al agregar una función nueva al backend, agregarla también a `API`.**
- `APPS_SCRIPT.js` NO se autodespliega: tras editarlo hay que pegarlo en Apps Script e implementar
  **Nueva versión** en la implementación existente (así la URL no cambia).
- Login: RUT o correo + clave personal (ver sección Acceso y claves). Token guardado en hoja SESIONES, válido 30 días (no pedir login cada hora).
  Errores de sesión empiezan con `SESION:` y el cliente vuelve al login.

## Proceso de negocio
1. Mañana: bodeguero registra por vendedor la salida (kg o unidades) por producto → hoja DESPACHO.
2. Encargada importa el Excel "Ventas Diarias" de Mi DTE (columnas RUT, Documento, Folio, Fecha, Total,
   Condicion, Nombre Cliente, Emitido en). El vendedor se deduce del terminal "Emitido en" (columna
   `terminales` de USUARIOS). Guías de despacho se omiten (son internas). Clave única: `folio_key` = tipo+folio.
   Además se importa el "Informe de ventas" de Mi DTE (una fila por producto: Codigo, Descripcion, Cantidad, Precio,
   Nombre=tipo doc, Folio, Pago, Equipo=terminal, Fecha, TOTAL, NETO, PRODUCTOS=categoría) → hoja VENTAS_DETALLE.
   Las líneas de guías de despacho se guardan con es_guia=TRUE: la guía emitida desde el terminal de un vendedor es la
   carga que sale con él (hipótesis confirmada con los datos del 22-09-2026) y sirve para precargar la salida en Despacho.
   Kilos: vendido (salida − retorno) vs facturado (VENTAS_DETALLE sin guías, solo productos unidad KG).
   Alerta si |diferencia| > CFG.TOLERANCIA_KG y ya está registrado todo el retorno.
   Códigos de producto: se comparan con codeKey_() ("5.0" == "5"). Códigos "?XXX" = desconocidos, se completan por nombre.
3. Vendedor detalla cada folio: una o más líneas {forma, banco, monto} que deben sumar exactamente el total
   (menos descuento). Formas: EFECTIVO, TRANSFERENCIA, DEP_EFECTIVO, CHEQUE, CREDITO, NOTA_CREDITO.
   Bancos: BICE, ESTADO, SANTANDER, OTRO. Reemplaza el texto libre histórico ("ESTADO Y EF 20000"...).
4. Descuentos: el vendedor los solicita; solo ADMIN/SUPERVISOR los aprueban. Rechazado → folio vuelve a PENDIENTE.
5. Tarde: bodeguero anota retorno en la misma fila de DESPACHO.
6. Cobranza (pagos de créditos anteriores), proveedores, consumo (venta en bodega), gastos.
7. Cierre: genera una Google Sheet en la carpeta "Resumen Rendición/AAAA/MM" con hojas RESUMEN,
   VENTA Y CREDITO y COBRANZA (mismas columnas que la planilla manual histórica), KILOS, PROVEEDORES,
   CONSUMO, GASTOS, DESCUENTOS. Día cerrado = bloqueado; reabren ADMIN, SUPERVISOR y RENDICION (v340).
   Botón "Ver cómo quedaría" (vistaPreviaRendicion) genera el mismo archivo como BORRADOR en Resumen Rendición/Borradores
   sin cerrar el día; se reemplaza el borrador anterior de esa fecha. RESUMEN lleva fila TOTAL con fórmulas SUM.
   Efectivo a entregar por vendedor = efectivo de ventas + cobranza en efectivo − gastos.

## Depósitos de efectivo (hoja DEPOSITOS)
Algunos vendedores (ej. Iván Aguilera) depositan/transfieren a la empresa el efectivo antes de rendir. En cada folio igual
marcan EFECTIVO; luego registran el depósito (banco, monto, N° operación) marcando qué folios y cobranzas incluye.
Efectivo a entregar = efectivo ventas + efectivo cobranza − gastos − depósitos. Alerta si el depósito ≠ efectivo incluido.
En el detalle de folio ya no se ofrece DEP_EFECTIVO (FORMAS_APP); se sigue aceptando por compatibilidad.
Bancos: BICE, ESTADO, SANTANDER.

## Fotos y archivos de respaldo
GASTOS, COBRANZA, PROVEEDORES y DEPOSITOS tienen columna `adjuntos` (IDs de Drive separados por coma).
subirAdjunto recibe base64 (el cliente achica fotos a 1600 px JPEG antes de subir; máx. 15 MB).
Drive: Respaldos/<nombre de la persona dueña del registro>/<AAAA-MM>/"<fecha> <Tipo> <detalle> $<monto> - <persona>.ext".
Dueño = responsable (gastos) o vendedor (cobranza/depósitos), no quien sube; GENERAL → "General planta"; proveedores → "Proveedores".
Respaldos se crea junto a la carpeta de rendiciones (o CFG.RESPALDOS_FOLDER_ID). Archivos compartidos "cualquiera con el enlace: ver"
para que se abran desde la app. En el archivo de rendición aparecen como =HYPERLINK(...,"Ver").

## Archivo de rendición
Una hoja por vendedor (cuadratura con fórmulas arriba, casilla amarilla "Efectivo recibido" + diferencia, firmas; luego
KILOS, VENTAS DEL DÍA con transferencias por banco, COBRANZA, GASTOS, DEPÓSITOS), después RESUMEN, PROVEEDORES,
CONSUMO, GASTOS y al final VENTA Y CREDITO y COBRANZA con las columnas exactas del RESUMEN RENDICION histórico
(los folios depositados van como "DEP. EFECTIVO <banco>" en la columna TRANSFERENCIA, como se hacía a mano).
Se arma con la clase Hoja_ (grilla en memoria + lista de operaciones de formato, una sola escritura).
Fuente Calibri como la planilla actual; encabezados gris #D9D9D9.

## Inventario de bodega (hoja INVENTARIO_MOV)
Mismo esquema que la planilla "INVENTARIO <MES>": inicial − salidas (vendedores + destinos + distribuidores) + ingreso fábrica + retornos (+ ajuste por conteo) = final. Cámara: inicial − salida fábrica − salida vendedores + ingreso = final.
- Movimientos: SALDO_INICIAL, INGRESO, SALIDA (destino), CONTEO. Salidas/retornos de vendedores se leen de DESPACHO. `CFG.DESTINO_DE_VENDEDOR` manda DISTRIBUIDOR → SUPERMERCADO y SALA → CONSUMO EXTERNO.
- Secciones en PRODUCTOS.seccion (TERMINADOS, CAMARA, CONGELADOS, LAMINADOS) y nombre de planilla en PRODUCTOS.nombre_inv. `INV_ITEMS` define orden y equivalencias; `prepararProductosInventario_()` (desde setup) completa lo que falte. Productos CAMARA no salen en Despacho.
- `CFG.DESTINOS` (otros destinos) y `CFG.DISTRIBUIDORES` (Patricio, César, Juan Carlos, Amir, Oscar, Chiloé: distribuidores que retiran en bodega, facturados desde el terminal BODEGA = usuario SALA).
- `generarPlanillaInventario` crea la hoja DD-MM en "INVENTARIO <MES> <AÑO>" (carpeta Inventario). El inicial se enlaza con fórmula al final de la hoja del día anterior del mismo archivo (`mapaFinales_`), y si existe un día posterior se re-enlaza (`reenlazarInicial_`). El primer día del mes va como valor. `cargarSaldoDesdePlanilla(id, hoja, fecha)` es la carga única de saldos desde la planilla antigua.

## Saldos de clientes
`getSaldosClientes`: facturas con líneas CREDITO en PAGOS menos pagos de COBRANZA. Pago con folio → esa factura; sin folio o sobrante → facturas más antiguas del cliente (nombre normalizado o RUT); lo que no calza queda como abono sin factura. Pantalla "Saldos clientes" para RENDICION/SUPERVISOR/ADMIN.

## Detalle de folios del vendedor
- `abrirDetalle`: modo rápido. El vendedor toca la forma (Efectivo/Transferencia/Crédito/Cheque); transferencia y cheque piden banco con 3 botones (se recuerda el último banco por usuario). Al tocar, marca el folio al instante y abre el siguiente; el guardado va por detrás en una cola en orden (`encolarGuardado`/`procesarCola`); si falla, el folio vuelve a pendiente con aviso, y `beforeunload` avisa si se cierra con guardados pendientes. Sugiere Crédito si Mi DTE dice crédito.
- Pago mixto, abono o descuento → `abrirDetalleCompleto` (el editor de líneas de siempre). Folios con varias líneas, descuento pendiente o día cerrado abren directo el completo.
- Encargada, supervisión y administración también detallan (Ventas → Detallar ventas, o "Detallar ›" en cada vendedor de la Rendición). PAGOS.registrado_por guarda quién fue; `docsDelDia_` devuelve `detalladoPor` y el chip dice "Detallado por …". En oficina, "Marcar varios" pide elegir vendedor.
- "Detallar varios de una vez" (`marcarVarios` → API `guardarVarios`): lista de pendientes con efectivo/crédito según Mi DTE; tocando la forma se elige efectivo, crédito, transferencia o cheque con banco; se puede excluir cada uno; un solo guardado. Salta folios ya detallados o con descuento pendiente.

## Cheques
- Al elegir cheque (detalle rápido, detallar varios, detalle completo y Cobranza) se piden: banco emisor (`BANCOS_CHEQUE`, bancos chilenos + Otro), N° de cheque y fecha del cheque, es decir desde cuándo se puede cobrar, no cuándo se cobra (obligatorios) y titular/RUT (opcional). Helpers en app: `camposCheque`, `leerCheque`, `avisoTipoCheque` (al día / a fecha).
- Servidor: `datosCheque_` valida; columnas `cheque_numero`, `cheque_fecha`, `cheque_titular` en PAGOS y COBRANZA (el banco del cheque va en `banco`; referencia = "Cheque N° …"). El archivo de rendición agrega por vendedor la tabla CHEQUES RECIBIDOS (ventas y cobranza, al día / a fecha).

## Kilos con 2 decimales y diferencia en plata
- `kilosDe_` (servidor) calcula por vendedor y producto: salida − retorno − facturado, a 2 decimales. `preciosKg_`: precio por kilo del día = total facturado / kilos facturados (VENTAS_DETALLE, sin guías); si no hubo ventas de ese producto, el precio de PRODUCTOS. `diferenciaPesos` > 0 = salió y no volvió ni se facturó → se descuenta de la liquidación del vendedor; < 0 = a favor.
- Se muestra en la tarjeta del vendedor, en el detalle (`abrirVendedor`, con el cálculo por producto), en la inspección impresa (bloque informativo, no entra al Total) y en el archivo de rendición (hoja del vendedor KILOS con PRECIO KG y DIFERENCIA $, y columna DIF. KILOS $ en RESUMEN).

## Efectivo del día (conteo y depósito)
- Pestaña "Efectivo" en Rendición. Por vendedor: cantidad de billetes de $20.000/$10.000/$5.000/$2.000/$1.000 y monedas (un solo total). Esperado = efectivo a entregar (ventas + cobranza − gastos − depositado). Muestra "Cuadra / Falta / Sobra".
- Resumen del día: billetes contados (con el desglose), monedas (NO se depositan), diferencia, caja chica (opcional, con motivo) y **Efectivo a depositar = billetes − caja chica**.
- Hoja CONTEO_EFECTIVO (`key = fecha|vendedor`; fila `GENERAL` guarda la caja chica). API `getConteoEfectivo` (lectura) y `guardarConteoEfectivo`. El archivo de rendición agrega la hoja "EFECTIVO A DEPOSITAR" si hay conteo.

## Devoluciones (mermas y reprocesos)
- Producto que vuelve a la bodega y no se puede vender: **MERMA** (se descarta) o **REPROCESO** (vuelve a producción). Se justifica con una **nota de crédito**: el **N° y el monto son obligatorios**; la foto de la NC es opcional (columna `monto` en DEVOLUCIONES; el archivo de rendición trae MONTO NC).
- Hoja DEVOLUCIONES (`id, fecha, tipo, origen, cliente, codigo, producto, unidad, cantidad, nota_credito, motivo, obs, registrado_por, registrado, adjuntos`). API `listarDevoluciones` (lectura), `guardarDevolucion`, `borrarDevolucion`; roles BODEGA, RENDICION, SUPERVISOR, ADMIN. Pantalla `vDevoluciones` (pestaña "Devoluciones" en Bodega); `origen` = vendedor de la ruta o '' (cliente/otro).
- Fotos: tabla de adjuntos `DEVOLUCIONES` (Drive: Respaldos/Devoluciones/<AAAA-MM>/"<fecha> Devolución <tipo> NC <n> <producto> <cantidad>"). BODEGA ya puede subir adjuntos.
- Archivo de rendición: hoja DEVOLUCIONES (solo si hubo). El resumen cuenta `totales.devoluciones`.
- NO toca el inventario (la merma/reproceso ya sale como destino MERMA/REPROCESO en INVENTARIO_MOV); evita doble descuento. Pendiente: cruzar con inventario si se quiere.

## Inspección por vendedor (Rendición)
- API `getInspeccion(token, fecha, vendedor)` (vendedor '' = todos con movimiento): totales con las mismas cuentas que la hoja del vendedor, transferencias por banco (ventas + cobranza), cheques, cobranza, gastos, depósitos, créditos y folios con sus pagos.
- En Rendición, cada tarjeta de vendedor se puede tocar (hover + "Ver detalle ›") y abre `abrirVendedor`: efectivo a entregar, resumen, folios (por detallar / detallados / todos, con forma de pago y quién detalló) y el detalle por sección.
- `imprimirInspeccion(usuario|'')`: arma `#imprimir` y llama a `window.print()`; CSS `@media print` oculta la app. Una hoja por vendedor (sigue en otra página si hay muchos movimientos), poca tinta, cuadrado gris a la derecha de cada línea, firmas de vendedor y encargada.
  - **RESUMEN** (por forma de pago): Efectivo total (ventas + cobranza) → (−) Gastos → (−) Depositado (si hay) → **Efectivo a entregar** → Depósitos de efectivo (si hay) → Transferencias BICE/ESTADO/SANTANDER → Cheques → **Subtotal** → Crédito → **Total rendición**.
  - **DETALLE** (por origen): Venta en efectivo (lista de cada folio pagado en efectivo: cliente, RUT, documento, monto), transferencias de cada banco con cliente, RUT, documento y tipo (Venta / **COBRANZA**), cheques (N°, banco, fecha, al día/a fecha), Cobranza (todas las formas de pago, con desglose efectivo/transferencia/cheque), Depósitos de efectivo (si hay), suma de gastos, Crédito (lista de cada documento a crédito), y la composición del **Total detalle**.
  - **Invariante: Total rendición = Total detalle** (efectivo de ventas + efectivo de cobranza − gastos + transferencias + cheques + crédito). La cobranza aparece dos veces (en su banco y en Cobranza) pero al total solo entra su efectivo. Los gastos van dentro del efectivo, por eso se restan en ambos. Los depósitos de efectivo no cambian el total: bajan "Efectivo a entregar" y suben "Depósitos de efectivo".
  - Servidor: `getInspeccion` marca cada transferencia/cheque con `tipo` ('Venta' | 'COBRANZA') y cada cheque con `momento` ('Al día' | 'A fecha'); `docsEfectivo` cuenta los folios pagados en efectivo.
- RUT del cliente en el archivo de rendición: hoja del vendedor (ventas, cobranza, cheques) y como última columna en VENTA Y CREDITO y COBRANZA.

## Velocidad y cargas
**Servidor (APPS_SCRIPT.js)**
- `MEMO_`: cada hoja se lee una sola vez por petición. USUARIOS y PRODUCTOS además en CacheService (10 min).
- **Caché por día** (`byFecha_`, `cargarDia_`, `POR_DIA_`): las tablas con movimientos (DOCUMENTOS, PAGOS, DESCUENTOS, DESPACHO, COBRANZA, GASTOS, DEPOSITOS, PROVEEDORES, CONSUMO, VENTAS_DETALLE) se guardan por día en CacheService con clave `d|TABLA|versión|fecha` (5 min). Cada tabla tiene una versión (`v_TABLA`); toda escritura (`append_`/`updateRow_`/`deleteRows_` → `tocar_`) la cambia al final de la petición (`cerrarPeticion_`: flush + nueva versión), así la caché vieja deja de usarse. `onEdit` la cambia si alguien edita la hoja a mano; `invalidarTodo_()` en `setup` y cargas del editor.
- **Regla de seguridad**: solo las acciones de `LECTURAS_` (consultas) usan la caché por día; toda acción que escribe (`FRESCO_`) y todo lo que va dentro de `withLock_` lee siempre la planilla, para que los `_row` de las escrituras nunca vengan de la caché. Borrar filas a mano en la planilla puede tardar hasta 5 min en verse en las pantallas (editar celdas se ve al tiro por `onEdit`).
- `conCache_(clave, tablas, fn)`: resultado de consultas caras (Saldos de clientes, Inventario) ligado a las versiones de sus tablas.
- `batch([[fn,args],…])`: varias consultas en una sola petición (solo lecturas); comparten lecturas. `login(usuario, pin, fecha)` devuelve además `lote` = catálogo + datos de la primera pantalla según el rol.
- `guardarDetalle(..., minimo)`: con `minimo` responde corto y no relee el día. `deleteRows_` borra bloques seguidos de una vez.

**App (app.js)**
- Consultas (`LECTURA`) en localStorage (`rn_cache`): se muestran al instante; se piden de nuevo solo si tienen más de 20 s (`FRESCURA`) o fueron marcadas `viejo` tras un guardado (`olvidarCache(false)` ya no borra, marca). Si lo nuevo es distinto, `ir(tab, true)` re-dibuja sin animación, salvo que el usuario esté escribiendo (`S.tocado`) o haya una hoja abierta.
- `pedirLote` + `precargar`: la precarga de las pestañas vecinas (las de la misma sección y la primera de cada otra sección) es UNA sola llamada `batch`. El login siembra la caché con `lote`, así la primera pantalla sale con una sola llamada.
- Detalle rápido de folios: se marca al instante y se guarda por detrás en cola (`encolarGuardado`), con respuesta mínima.
- Indicadores: barra superior + aviso abajo (`trabajando()`, `MSG`), botón con spinner. Lector de Excel solo al importar. Service worker: cache-first con actualización por detrás; aviso "Hay una versión nueva".
- Compatibilidad: un cliente nuevo con servidor viejo funciona (cae a llamadas sueltas); uno viejo con servidor nuevo también.
- Medido en simulación (400 ms por llamada): primera pantalla 1.350 → 860 ms; llamadas al ingresar 4–6 → 2; cambio de sección/pestaña ~440 ms → ~40 ms.

## Roles
ADMIN (todo, reabre días), SUPERVISOR (rendición + autoriza descuentos), RENDICION, BODEGA, VENDEDOR
(solo ve sus folios, su cobranza, sus depósitos y sus gastos). BODEGA solo ve Despacho y retorno; Consumo lo registra la encargada de rendición.

## Hojas (nombres exactos, definidos en SCHEMA)
USUARIOS, PRODUCTOS, DESPACHO, DOCUMENTOS, VENTAS_DETALLE, PAGOS, DESCUENTOS, COBRANZA, PROVEEDORES, CONSUMO, GASTOS,
RENDICIONES, SESIONES. Las filas se leen por encabezado; no depender de números de fila guardados en el cliente.

## Pendientes
- Fotos/archivos sin conexión: no se encolan (el registro sí); se adjuntan después con "Adjuntar".
- Decidir si los 8 documentos "NO" con fecha de pago y los 5 PRÉSTAMO de la planilla de control cuentan como pagados (hoy quedan como crédito abierto).
- Cheque protestado de la app (venta/cobranza): solo se marca; no vuelve a sumar deuda (sí en los de la planilla de control).
- Ajuste de kilos/hojas por vendedor de la planilla manual, etc. (ver abajo).
- Confirmar unidades de Cárnicos (se asumió UN salvo Chuleta vetada en KG).
- Confirmar si SUPERMERCADO (distribuidor) y BODEGA (venta en bodega = consumo) deben rendirse como vendedores.
- Módulo de gastos definitivo.
- Reportes de recaudación y ventas a partir de las rendiciones.
- Hojas por vendedor de la planilla manual (el usuario debe compartirlas).
- Logo: los íconos se hicieron recortando el logo del PDF de precios (baja resolución); reemplazar con el original.

## Diseño
Tipografía Atkinson Hyperlegible Next (legibilidad en celular al aire libre). Colores: café ahumado #2A1F1A,
cobre #C2571A (acción principal), fondo #F2F1EF. Roles de terreno (vendedor, bodega) usan barra inferior; oficina usa
pestañas superiores. Animaciones cortas (≤260 ms) y se desactivan con prefers-reduced-motion.

## Cómo probar
Sin tests automáticos. Probar en el celular real; pedir al usuario que confirme antes de dar algo por resuelto.
Tras cambiar archivos del frontend, subir la versión de `CACHE_NAME` en `sw.js`.

## Impresión: reglas que no hay que romper
- `th,td{white-space:nowrap}` es global para las tablas de la app; en `.ins` se anula (`white-space:normal`) para que los nombres largos salten de línea. RUT y montos van en `nowrap`.
- Al imprimir `html,body` quedan sin altura fija ni scroll; los modales usan `overflow-x:hidden` y `::-webkit-scrollbar-corner` transparente (evita el cuadrado gris de las barras de desplazamiento en Windows).
- El modal del vendedor muestra el RUT bajo/junto al cliente en folios, transferencias, cheques y cobranza.

## Clientes por RUT, lista de créditos y cobranza
- **El RUT une todo; el nombre que vale es el del DTE.** Hoja CLIENTES (`rut, razon_social, condicion, vendedor, alias, actualizado`): `importarDTE` llama a `actualizarClientes_` y deja la razón social más reciente de cada RUT. Los nombres que usa la planilla de control quedan como `alias` (separados por `|`).
- **Lista de créditos** (planilla "CONTROL CREDITO VENDEDORES", hoja CREDITOS): se sube en Importar Mi DTE (`leerCreditos` en el cliente: solo filas con ¿PAGÓ? distinto de SI → ~620). `cargarCreditos` guarda en CREDITOS_CARGA (`folio_key` = tipo+folio; si el folio no es un número —"P", "182-183"— la clave incluye al cliente). Estado `CREDITO` o `CHEQUE` (cheque en cartera, sigue siendo crédito hasta cobrarse). "PRÉSTAMO"/"PENDIENTE" quedan en `obs`. Recargar actualiza por clave y no duplica.
- **RUT de cada crédito** (`resolverRut_`): 1) por folio en DOCUMENTOS (por eso conviene importar antes las Ventas Diarias históricas del DTE), 2) por nombre vía razón social/alias. Lo que no se resuelve queda "sin RUT" y se completa a mano (`vincularRut`, pantalla `abrirSinRut`, también desde Saldos); el vínculo queda como alias y se aplica a todos sus documentos. `reintentarRut` vuelve a buscar.
- `saldosClientes_` junta los créditos de la app (PAGOS CREDITO) y los cargados (los que ya están en la app no se duplican), agrupa por RUT con la razón social del DTE y aplica los pagos de COBRANZA (por `folio_key`, si no por folio/nombre/alias).
- **Cobranza**: COBRANZA ahora tiene `rut` y `folio_key`. Pantalla "Cobrar a un cliente" (`cobrarDesdeLista`, API `porCobrar`, el vendedor ve solo sus facturas): buscar por nombre/RUT, marcar facturas, monto editable (abonos), forma de pago (efectivo / transferencia con banco / cheque con sus datos) y `guardarCobro` (una fila de COBRANZA por factura). El registro manual sigue abajo.
- **Planilla por cobrar** (`generarPlanillaPorCobrar`, botón en Saldos clientes): Google Sheet "Por cobrar DD-MM-AAAA" en `Cuentas por cobrar/` con POR CLIENTE, DETALLE y CHEQUES EN CARTERA (cheques de la planilla + los recibidos en la app los últimos 60 días).
- Cheques: ver sección Cheques en cartera.

## Importar Mi DTE (reglas)
- `cargarXLSX()` baja el lector de Excel (cdnjs, XLSX 0.18.5) la primera vez; si falla, mensaje claro y reintenta.
- Son obligatorios los DOS informes: Ventas Diarias (tipo 'dte') e Informe de ventas (tipo 'detalle', kilos), de las mismas fechas. Sin ambos no aparece el botón Importar. Control de crédito se puede subir solo.
- Se puede subir varias veces el mismo día: solo se agregan folios nuevos (clave `folio_key`); lo existente y lo ya detallado no se toca. Se informa por vendedor cuántos documentos nuevos entraron.
- Las llamadas van en tandas (1200 documentos / 2000 líneas) para evitar timeouts.

## Política de crédito (montos NETOS, sin IVA) y folio en Cobranza
- 7 días: $15.000–$60.000 · 14 días: $60.001–$120.000 · 21 días: $120.001–$300.000 · 28 días: más de $300.000. Constante `POLITICA` en app.js; neto = total/1,19. Se muestra en Saldos y en Cobranza (y el plazo por factura en "Cobrar a un cliente").
- El folio es OBLIGATORIO en todo pago de Cobranza (app y `guardarMov`). Ya no se ofrece descontar de la factura más antigua; solo los registros viejos sin folio conservan ese cálculo.

## Cheques en cartera (pestaña Cheques, RENDICION/SUPERVISOR/ADMIN)
- Un cheque es crédito hasta que se cobra. `chequesTodos_()` junta los cheques de PAGOS (clave `V|id`), COBRANZA (`C|id`) y CREDITOS_CARGA estado CHEQUE (`P|folio_key`). Su estado vive en la hoja CHEQUES_ESTADO (`clave, estado, fecha, registrado_por, registrado, obs`): sin fila = CARTERA; COBRADO; PROTESTADO.
- API `listarCheques` (lectura; cobrados solo los últimos 45 días) y `marcarCheque(token, claves[], estado, fecha, obs)` (estado CARTERA devuelve a la cartera).
- Efecto en saldos: un cheque de la planilla de control marcado COBRADO deja de ser deuda; PROTESTADO vuelve a ser crédito normal. La planilla por cobrar usa solo los cheques en CARTERA.
- Pantalla `vCheques`: KPIs (en cartera, cobrables hoy, a fecha próximos 7 días), filtros (para cobrar hoy / a fecha / toda la cartera / cobrados / protestados), buscador y selección múltiple con fecha de cobro.

## Acceso y claves (hoja USUARIOS)
- Columnas nuevas: `rut, correo, clave_hash, sal, cambiar_clave, intentos, bloqueado_hasta`. La clave se guarda con sal y SHA-256 repetido 1000 veces; nunca en texto. La columna `pin` queda vacía.
- Se entra con RUT o correo (también acepta el código interno) + clave. No hay lista de usuarios en el login (`listaUsuarios` ya no existe). El rol lo asigna solo ADMIN; la persona no lo elige.
- Clave temporal (usuario nuevo o restablecida): `login` devuelve `{cambiarClave:true}` y la app pide crear la clave personal (`cambiarClaveInicial`, mínimo 4 caracteres,). Restablecer o desactivar cierra todas sus sesiones (`cerrarSesionesDe_`). "Clave" en la cabecera → `cambiarMiClave`.
- 5 intentos fallidos bloquean la cuenta 15 minutos; además hay un tope por identificador en CacheService.
- Pantalla Usuarios (solo ADMIN): crear/editar (nombre, rol, RUT con dígito verificador, correo, terminales si es vendedor, activo), restablecer clave (muestra la temporal una vez). No permite quitarse el rol de ADMIN ni dejar el sistema sin administrador activo. APIs `listarUsuariosAdmin`, `guardarUsuario`, `restablecerClave`.
- Migración: `migrarUsuarios()` (la llama `setup`) da una clave temporal a quien no tenga y las escribe en el registro de ejecución del editor de Apps Script (Logger). Mientras NADIE tenga clave todavía, el login acepta el PIN antiguo (solo para no dejar la app bloqueada antes de migrar).

## Modo sin conexión
- Guardados que se encolan (`COLA_FN`): guardarDetalle, guardarVarios, guardarMov, borrarMov, guardarCobro, guardarDevolucion, saveDespacho, guardarDeposito, guardarConteoEfectivo. Sin internet (o si se corta a mitad) quedan en localStorage `rn_cola` y `sincronizar()` los envía en orden al volver la conexión (evento online, cada 20 s, al volver a la app). Los args se guardan sin token; al enviar se usa el token vigente. Cada elemento queda ligado a su usuario.
- Si el servidor rechaza uno (día cerrado, etc.), queda con error y se abre el panel "Cambios por enviar" (Reintentar / Descartar). Si es un error de red se reintenta más tarde.
- Sin duplicados: cada envío lleva `op`; si es un reenvío (`rep`), el servidor revisa la hoja OPERACIONES (funciones que agregan filas: `NO_REPETIR_`) y responde `{duplicado:true}`. Los demás guardados son idempotentes (reemplazan o fijan valores).
- Lecturas: `superponer(fn,args,data)` aplica lo pendiente sobre lo que se muestra (folios, movimientos, devoluciones, por cobrar). Sin conexión se acepta la caché de cualquier edad. Vendedor y bodeguero precargan todas sus pantallas al ingresar para poder trabajar sin internet. Registros pendientes tienen id `pend_<op>`: se pueden borrar (se cancelan) pero no adjuntar.
- Barra `#redbar` bajo la cabecera: "Sin conexión · N cambios por enviar" / "Enviando…" / errores. Al salir con pendientes se pide confirmación.
- Arranque sin internet: la sesión y la caché permiten abrir; si falla la carga inicial se muestra "Sin conexión / Reintentar" (ya no cierra la sesión).
- Pruebas: Playwright con `context.set_offline` y rutas a script.google.com (ver /tmp/claude-0/t/t10.py durante el desarrollo).
- Recuperar acceso: `recuperarAcceso()` (editor de Apps Script) pone una clave temporal nueva al usuario indicado dentro de la función (ADMIN por defecto) y la escribe en el registro. Las claves temporales se aceptan también en minúsculas o con espacios.

## Navegación de oficina (ADMIN/SUPERVISOR/RENDICION)
- Computador (≥900 px): barra lateral oscura con las pantallas agrupadas por tarea (Hoy, Ventas, Bodega, Cobranza, Caja, Más), cada una con ícono; arriba a la derecha fecha, Clave y Salir (no quedan pegadas). Celular: barra inferior con los 6 grupos y las pantallas del grupo como píldoras bajo la barra superior (que se va con el scroll). `GRUPOS` = [id, nombre, pantallas, ícono]; `TABS[rol]` = [id, nombre, ícono].
- Vendedor y bodeguero mantienen su cabecera simple y barra inferior propia.
- En Cobranza, el registro manual de un pago va plegado (`details.manual`): el flujo principal es "Cobrar a un cliente".

## Importar: avance y transiciones (v31)
- Al elegir archivos se muestra "Leyendo…"; al importar, panel `.impp` con barra de avance por tandas y estado por archivo (espera/guardando/listo/error). `lotesDe(l)` define las tandas.
- Transiciones: entrada escalonada en `.enter>*`, hover de botones/tarjetas, blur en `.ov`, conteo animado de montos `.kpis b` (`animarMontos`). Respeta `prefers-reduced-motion`.

## Ordenar informes de Mi DTE (v32)
- Los informes crudos de Mi DTE ya no hay que arreglarlos a mano: `ordenarInformes(leidos)` (app.js, bloque "ORDENAR LOS INFORMES") corre al leer los archivos y es idempotente (un archivo ya ordenado queda igual).
- Regla (explicada por la encargada): Factura/Boleta emitida en equipo de oficina (`DESKTOP*`, `PC-*`, `OFICINA`) se separa por cliente. Supermercados (siempre): Amar Hermanos, Kuncar, Único, Super Oferta, Distribuidora Moreno, Operadora de Comercio → `SUPERMERCADO`. Distribuidores (Patricio Montes, Juan Carlos Silva, Oscar Lagos, César Campos, Anba, AAMF, Pichihuillinco, Amir) y todo el resto → `BODEGA` en la app. Guías y NC conservan su equipo.
- En el archivo "Ventas Diarias" que se guarda en el Drive los distribuidores se rotulan `DISTRIBUIDORA` (como la planilla manual); lo que se importa a la app va como BODEGA en ambos informes para que folios y kilos cuadren por vendedor. Boleta de oficina sin nombre de cliente → distribuidor (supuesto, se avisa).
- Informe de ventas: se completan TOTAL (=Cantidad×Precio), NETO (=TOTAL/1,19) y PRODUCTOS (GUIA para guías y NC; si no, PROPIOS/CARNICOS/CONGELADO/LACTEO/OTROS según el catálogo de PRODUCTOS y reglas de respaldo).
- Al importar se generan los Excel ordenados (`libroOrdenado`) y se suben con `guardarInformeOrdenado` a Drive: "Informes Mi DTE"/año/mes junto a la carpeta de rendiciones (o `CFG.INFORMES_FOLDER_ID`). Nombres: `Ventas Diarias d-m-aaaa.xlsx` e `Informe de ventas dd-mm-aaaa.xlsx`; si ya existe el del día se reemplaza. Siempre hay botón Descargar.
- Verificado contra los archivos manuales del 30-09: 102 documentos y 347 líneas coinciden exactamente (equipo, TOTAL, NETO, PRODUCTOS).
- Guías de despacho: solo traslado, no son venta; se conservan igual porque sirven para el inventario de carnes, degustaciones y muestras.
- Notas de crédito: suelen emitirse otro día y la encargada les cambia la fecha a la de la factura que corrigen. En la vista previa hay una tarjeta "Notas de crédito" con un selector de fecha por NC; al cambiarlo se mueve en Ventas Diarias y en el informe de kilos (`moverNC`). Un día que solo traiga NC movidas NO genera archivo en el Drive (reemplazaría el informe completo de ese día); para actualizar ese Excel hay que subir ese día de nuevo.

## Rediseño del vendedor (v34)
- Pregunta del dueño: la gente no sabe por dónde empezar y las pantallas se ven cargadas. Cambios para VENDEDOR (celular):
  - Nueva pestaña inicial **Hoy** (`vHoy`): saludo, tarjeta principal "Cuéntanos cómo te pagó cada cliente" con progreso y botón que abre directo el primer folio pendiente (`S.autoempezar`), lista de 4 pasos (Mis folios, Cobranza, Gastos, Depósito) con estado, y "Cómo va tu día" (vendido, efectivo, transferencias, cheques, crédito; solo folios ya detallados).
  - Cabecera de terreno (VENDEDOR y BODEGA) en una sola fila: "Naranjo / nombre", fecha corta ("Hoy" o "vie 16 oct") con flechas y el selector nativo invisible encima, y un menú ⋯ con "Cambiar mi clave" y "Salir". Antes la fecha tapaba el nombre.
  - Mis folios: primero progreso y botón principal "Empezar a detallar", "Marcar varios de una vez" como botón secundario; filtros con contadores; el buscador solo aparece con más de 8 folios (o en oficina).
  - Gastos: a la vista solo Concepto, Monto y "Foto de la boleta"; N° de boleta y observación plegados ("+ Agregar…").
- Vendedor y bodeguero siempre usan barra inferior (`abajo` ya no depende de la cantidad de pestañas).
- Clases nuevas: `.hero`, `.hpasos/.hpaso`, `.hday`, `.menu`, `.acciones.col`, `details.mas`. OJO: `.pasos` ya existe (stepper de Resumen), por eso las de Hoy son `.hpaso*`.
- Pendiente: revisar con el mismo criterio las pantallas de oficina (Resumen, Cobranza, Saldos) y Bodega.

## Dejar la app en blanco para entregarla (limpiarPruebas)
- Solo desde el editor de Apps Script (no está en `API`). `vistaPreviaLimpieza()` muestra en el registro cuántas filas se borrarían; `limpiarPruebas()` exige cambiar `CONFIRMO = false` a `true` dentro de la función (y volver a dejarlo en false).
- Conserva `LIMPIEZA_CONSERVAR` = USUARIOS y PRODUCTOS; vacía todas las demás hojas del SCHEMA (folios, pagos, cobranza, gastos, depósitos, inventario, conteos, créditos cargados, clientes, cheques, operaciones, rendiciones, sesiones). Limpia también las sesiones de la caché (todos deben volver a entrar) e invalida las cachés.
- No toca Drive (rendiciones, informes, respaldos, planillas): se borran a mano.
- Antes de entregar: limpiarPruebas → nueva versión de la implementación. (El modo prueba y los datos demo ya no existen desde v59.)

## Depósitos: claridad de estado (v37)
- Problema: tras depositar, aparecían folios "nuevos" en la lista y no se sabía si estaban depositados. Ahora la pantalla muestra KPIs "Por depositar" / "Ya depositado" (suma y cantidad), el título "Por depositar (N)" con aviso de que los folios nuevos aún no están depositados, cada depósito registrado trae "Ver qué incluye" (folio/cobranza, cliente, monto), y al guardar el aviso dice cuánto queda por depositar.
- Solo frontend (sin cambios en el servidor).
- v38 (causa real): la lista de Depósitos salía de la copia guardada en el teléfono (caché `rn_cache`, hasta 20 s y luego se actualizaba por detrás) y no esperaba los folios en cola de guardado (`COLA`/`PEND`), por eso "aparecían más facturas" después. Ahora `frescoDep` espera a que terminen los guardados pendientes y pide la lista fresca al servidor; al registrar el depósito vuelve a pedirla y, si cambió, no guarda y avisa. Con guardados aún pendientes, bloquea el depósito.

## Cambio de día sin datos cruzados (v40)
- Bug: al retroceder muchos días seguidos, una respuesta lenta de un día anterior podía dibujarse después y quedaba la fecha de un día con los datos de otro. Ahora `ir()` crea un contenedor `.vm` por carga con `_vid = S.vistaId`; `render()` lanza error si la carga ya no es la vigente (la respuesta tardía se descarta antes de dibujar o activar botones).
- `cambiarFecha`: sube `S.vistaId` al tiro, muestra "cargando" y espera 200 ms antes de pedir (varios toques seguidos = una sola carga). El selector de calendario (input date) ya existía; en el celular se agregó el ícono de calendario junto a la fecha y `showPicker()` al tocarla.
- Prueba: con respuesta artificialmente lenta del 14-oct y 3 toques seguidos en ‹, la pantalla final muestra el 13-oct con datos del 13-oct.

## Transiciones en toda la app (v41)
- Cambio de pestaña (`ir`): la pantalla actual se desvanece 130 ms (`.vm.sale`) y la nueva entra deslizándose según la dirección (derecha si la pestaña está más a la derecha: `data-dir` r/l, keyframes `enterR/enterL`); sube al inicio sin salto. Un cambio de fecha o una recarga de la misma pestaña no hace la salida (solo entrada). Si llega un refresco silencioso mientras sale la pantalla anterior, `ir` lo ignora (para no perder el cambio de pestaña).
- Listas (`.folio`, `.vcard`, `.hpaso`) entran escalonadas; hojas/ventanas suben con leve rebote (`subir`/`aparecer`); `details` abren con fundido; barras `.meter` crecen; íconos activos de la barra suben un poco; presionar un botón/tarjeta la achica suavemente; toasts y login con entrada suave.
- v42: con `prefers-reduced-motion` (en PC con Windows con "Efectos de animación" apagados se activa solo y por eso en el computador no se veían las transiciones) ya NO se apaga todo: se quitan desplazamientos/rebotes/escalas y quedan fundidos suaves (`solofade`).
- Bloque de CSS al final de style.css: "Transiciones v41". Tiempos cortos (≤380 ms) para que no se sienta lento.

## Contadores de folios que no retroceden (v43)
- Bug: al detallar muchos folios seguidos (guardado rápido en cola), una actualización de fondo traía del servidor datos que aún no incluían los folios en cola y el contador "faltan N" mostraba un número mayor (6) y luego bajaba (3).
- Ahora `LOCAL` (Map `fecha␁folio_key` → líneas) recuerda cada folio detallado en esta sesión; `superponerLocal` (dentro de `superponer`, para `misDocumentos`) lo aplica sobre lo que llegue, y solo lo olvida cuando el servidor ya lo trae DETALLADO con las mismas líneas y no está en `COLA`. Si el guardado falla, se olvida y el folio vuelve a "Por detallar". `salir()` lo limpia.
- Prueba: 3 de 5 marcados localmente se ven 3 aunque el servidor traiga 0; tras confirmar 2, quedan 1 pendiente de confirmación y se siguen viendo 3.

## Supermercados aparte de los distribuidores (v44, requiere pegar APPS_SCRIPT.js)
- Los supermercados (Amar Hermanos, Kuncar, Único, Super Oferta, Operadora de Comercio, Distribuidora Moreno) se importan con el terminal `SUPERMERCADO`; los distribuidores y la venta de bodega siguen en el terminal `BODEGA` (usuario SALA).
- `asegurarSupermercados_()` (al importar Ventas Diarias o Informe de ventas): si nadie tiene el terminal SUPERMERCADO crea el usuario **SUPERMERCADOS** ("Supermercados", VENDEDOR, sin clave: no es una persona que ingrese); si lo tiene el antiguo "Distribuidor" del arranque, solo le cambia el nombre. `asignarSupermercadosAntiguos_()` pasa a ese usuario los documentos/líneas ya importados del terminal SUPERMERCADO que quedaron "sin vendedor".
- `CFG.DESTINO_DE_VENDEDOR` incluye SUPERMERCADOS → destino SUPERMERCADO del inventario (igual que DISTRIBUIDOR).

## Terminales de Mi DTE por día (v44, requiere pegar APPS_SCRIPT.js)
- `listarTerminales(token, fechas)`: cuenta los documentos de los días indicados, una columna por día (`porFecha`); sin fechas cuenta todo el historial. Antes mostraba el total de todos los días mezclados. En Importar, la tabla muestra el día elegido y, tras importar, los días recién importados (`S.diasTerm`).
- Probado en simulación con importación de 2 fechas (un archivo con 2 días y 4 archivos, uno por día): la vista previa, el import, los Excel ordenados y la tabla de terminales funcionan. El error al subir 2 fechas que reportó el usuario NO se pudo reproducir: falta el texto exacto del mensaje (posible causa: el control de que Ventas Diarias e Informe de ventas traigan las mismas fechas).

## v45 (requiere pegar APPS_SCRIPT.js COMPLETO; incluye lo pendiente de v43/v44)
- **Depósitos sin folios**: `guardarDeposito` ya no exige folios/cobranzas. `efectivoParaDepositar` devuelve `resumen` (efectivo ventas + cobranza − gastos = disponible; depositado; saldo). `getResumen`: `depositoExceso` y alerta "depositó $X más que el efectivo". La Rendición muestra "Depósito general (no se asocia a folios)".
- **Cobranza**: el buscador también busca por folio y deja marcadas las facturas (`cobrarDesdeLista`, `.cfac.buscada`).
- **Botón recargar** (`#refr`, cabecera vendedor y oficina): `actualizarTodo()` limpia caché y vuelve a cargar. Compactación de cabecera ≤420 px.
- **Importar por partes** (`vImportar`): `leidos` acumula lo subido (el mismo nombre de archivo reemplaza); botón "+ Agregar informe" (`#fi2`) siempre visible; Importar solo aparece con Ventas Diarias + Informe de ventas de las mismas fechas; `S.impPendiente` hace que `ir()` pida confirmación antes de salir. Mensaje final claro (nuevos / ya estaban / cambiaron de día / errores / "nada nuevo"); se refrescan caché y catálogo.
- **Emite el día antes (José y Javier)**: columna USUARIOS `emite_antes` (checkbox en Usuarios; `catalogo().vendedores[].emiteAntes`). En la vista previa `aplicarAntes()` pasa +1 día los documentos de esos terminales con fecha anterior a la más reciente del archivo (tarjeta con interruptor por vendedor; los de la fecha más reciente y las NC no se mueven). Servidor: `importarDTE`/`importarDetalle` corrigen la fecha de documentos ya cargados que no estén DETALLADOS (devuelven `corregidos`/`corregidas`), así se arreglan subidas anteriores volviendo a subir los mismos archivos. Después de pegar el script, ejecutar `setup()` o agregar a mano la columna `emite_antes` en USUARIOS.
- Pruebas: t22.py (importar por partes + traspaso), t23.js (corrección de fecha en servidor).

## Una sola carpeta en el Drive (v45b, solo APPS_SCRIPT.js)
- Todo lo que guarda la app queda dentro de `CFG.RENDICIONES_FOLDER_ID`: rendiciones por año/mes, `Borradores`, `Cuentas por cobrar`, y ahora también `Informes Mi DTE`, `Respaldos` (fotos/comprobantes) e `Inventario` como subcarpetas (antes se creaban al lado, en la carpeta madre). Se puede seguir forzando otra ubicación con `INFORMES_FOLDER_ID`, `RESPALDOS_FOLDER_ID`, `INVENTARIO_FOLDER_ID`.

## Informes en dos carpetas + planilla única de créditos (v46, requiere pegar APPS_SCRIPT.js)
- Drive: `Informes Mi DTE/Ventas Diarias/AAAA/MM` e `Informes Mi DTE/Informe de ventas (kilos)/AAAA/MM` (`carpetaInformes_(fecha, tipo)`).
- Planilla única "Cuentas por cobrar (planilla única)" en `Cuentas por cobrar/`; id en propiedad del script `PLANILLA_CREDITOS_ID`. Hojas: POR COBRAR (editable), PAGOS REGISTRADOS, LEEME. Columnas en `PLANILLA_COLS_`; la HUELLA (oculta) es un hash de los campos editables al exportar: al importar solo se toman las filas cuya huella cambió. Filas ORIGEN=CARGA (CREDITOS_CARGA) se editan y vuelven a la app; ORIGEN=APP (ventas a crédito de la app) son de solo lectura; filas nuevas sin CLAVE se agregan como créditos.
- `sincronizarPlanillaCreditos(token)` (botón "Abrir planilla única de créditos" en Saldos y al terminar de subir la planilla de crédito): importa y luego exporta. Disparadores: `alEditarPlanillaCreditos` (onEdit de la planilla, importa al tiro) y `planillaCreditosCadaHora` (si `PLANILLA_SUCIA`, la deja al día). Se crean solos al primer uso; requieren aceptar el permiso de disparadores al pegar el script (ejecutar `sincronizarPlanillaCreditos` no sirve desde el editor sin token: abrir el botón en la app).

## Entrega solo de lo que cambia (desde v47)
- El usuario pidió que el ZIP traiga SOLO los archivos modificados (sube más rápido a GitHub). Usar `/home/claude/entrega.sh --cerrar`: compara `/home/claude/rn` con la línea base `/home/claude/rn_entregado`, arma `/mnt/user-data/outputs/rendiciones-naranjo-cambios.zip` con los archivos distintos y actualiza la línea base. Siempre incluye sw.js (subir `CACHE_NAME`). APPS_SCRIPT.js, si cambió, se entrega aparte y COMPLETO (no va dentro del ZIP de GitHub si el usuario lo pega en Apps Script; igual se envía con SendUserFile).
- Si el usuario dice que no subió una entrega, volver a armar el ZIP con la línea base anterior (o entregar completo).

## Arranque rápido para demos (v48, requiere pegar APPS_SCRIPT.js COMPLETO y ejecutar setup())
- Cliente: `calentar()` manda un `ping` a Apps Script apenas se abre la app (mientras se escribe la clave), al volver a ella y cada 4 min (el servidor se "duerme" y el primer pedido tarda varios segundos). Oficina: el lector de Excel (`cargarXLSX(true)`, silencioso) se baja 3 s después de entrar, así la primera importación no espera su descarga.
- Servidor: `calentar()` (disparador cada 5 min, de 6:00 a 23:00) deja en CacheService USUARIOS/PRODUCTOS, las tablas por día de hoy y ayer, saldos e inventario de hoy. `activarPrecalentamiento()` crea el disparador (lo llama `setup()`). `TTL_DIA_` subió de 300 a 600 s (las caché están versionadas, así que solo afecta a borrados/ediciones hechos a mano en la planilla: hasta 10 min en verse).
- Para una demo: abrir la app 1–2 minutos antes e ingresar con la cuenta de la demo (deja todo en caché), y tener datos del día ya importados.

## Indicadores de gestión (v49, solo ADMIN; requiere pegar APPS_SCRIPT.js COMPLETO)
- Pestaña "Indicadores de gestión" (grupo Más, solo ADMIN). Servidor: `getKpis(token, desde, hasta)` → `kpis_(desde, hasta)` (en `LECTURAS_`, caché por versiones de `TABLAS_KPI_`, 10 min). Cliente: `vDatos` (app.js, al final) y bloque "Indicadores de gestión" al final de style.css.
- Contenido: **alertas automáticas** ("Para tu atención") + Ventas (total con delta vs. período anterior del mismo largo, ticket, venta por día, por vendedor, forma de pago, % contado), Crédito y cobranza (deuda total, vencida, antigüedad en tramos 0-7/8-14/15-30/31-60/+60, días reales de cobro, cobrado, top deudores/atrasados, deuda por vendedor, cheques en cartera), Kilos y mermas (kilos facturados, precio/kg, faltante en plata con `kilosDe_` por día y vendedor cuando ya hay todo el retorno, devoluciones), Control (folios sin detallar de días anteriores, días sin cerrar, descuentos por estado, efectivo contado vs. esperado con `resumen_` en los últimos 31 días con conteo, gastos).
- Reglas: notas de crédito restan de la venta; vencido = antigüedad mayor al plazo del cliente (`CLIENTES.condicion`) o, si no tiene, plazo por política (monto neto: 7/14/21/28 días); deuda y antigüedad son "a hoy", el resto del período. Períodos: 7/30/90 días, este mes, mes pasado y rango libre (máx. 13 meses). Sin exportación a Excel (no se pidió).
- Pruebas: /tmp/claude-0/t/t25.js, t26.js (servidor con datos de ejemplo) y t27.py (pantalla PC y celular).

## v50 — "Indicadores de gestión" (rediseño didáctico)
- Mismo `getKpis` (servidor sin cambios). `vDatos` rehecha: resumen en 30 segundos (4 semáforos clicables), por sección: "En simple" (frase con las cifras), KPIs con explicación, gráficos con rótulos, "Qué podrías hacer" y "¿Cómo leer esta sección?". Paleta propia (azul/violeta/verde azulado/ámbar), CSS `.dk*`.
- Semáforos (cliente): ventas Δ; vencida <15% ok, <30% atención; faltante kilos ≥0,5%/2% y mermas ≥2%/4%; control = días sin cerrar, folios sin detallar, efectivo faltante.

## v51 — "Indicadores de gestión"
- Título formal. El resumen inicial son 4 tarjetas neutras solo con cifras (sin semáforo ni opiniones); se quitaron las etiquetas Bien/Atención/Crítico de los encabezados de sección. Se corrigió el fondo oscuro heredado del `header` global en `.dksec>header`.
- Sigue habiendo en cada sección "En simple", "Qué podrías hacer" y "¿Cómo leer…?" (texto orientativo).

## v52 — Lista de clientes para clasificar ventas de oficina
- Archivo de la empresa "CLIENTES Y QUÉ SON" (643 clientes con RUT): 8 supermercados, 7 distribuidores, 23 "venta en bodega", 605 clientes de ruta (traen su terminal NARANJOT#). Se incrusta en app.js como `CLIENTES_TIPO` (RUT sin DV → [S|D|B, nombre normalizado]); solo los 38 que no son de ruta.
- `clasificarVenta(tipo, cliente, equipo, rut)`: para documentos de oficina busca primero por RUT (Mi DTE trae RUT; Informe de ventas solo razón social → nombre exacto), luego las reglas por nombre de antes. Corrige que "SUPERUNICO" no calzaba con `\bUNICO\b`. Amir (distribuidor) no está en la lista y sigue por regla.
- Para actualizar: cambiar `CLIENTES_TIPO` (hay un Excel `Clientes_clasificados.xlsx` generado). Ventas de oficina a clientes de ruta siguen yendo a BODEGA.

## v53 — Carga sugerida por vendedor (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pantalla Despacho: tarjeta "Carga sugerida para <vendedor>" + línea "Sugerido N un ≈ X kg" bajo cada producto + botón "Usar como salida" (solo rellena salidas vacías).
- Servidor `getSugerido(token, fecha, vendedor)` (lectura, caché con `conCache_`, roles BODEGA/RENDICION/SUPERVISOR): promedio por DÍA DE VENTA del vendedor (días con facturas, sin guías ni NC) del mes calendario anterior a `fecha`; si ese mes tiene <3 días de venta usa las últimas 4 semanas; sin datos → `sinHistoria`.
- Unidades: productos PROPIOS por kilo → `round(promedio / kgUnidad)`, `CFG.KG_POR_UNIDAD = {porDefecto: 3, porCodigo: {'7': 1.8}}` (cervecero 1,8 kg). Productos UN → unidades directas. Otros por kilo (chuleta, etc.) → kg redondeado a 0,5. Productos CAMARA no se sugieren.
- Cliente: se pide aparte después de pintar Despacho (no demora la pantalla). Probado con datos simulados (guías y mes en curso no cuentan).

## v54 — La carga sugerida se rige por el día de venta
- `sugerido_` ya no promedia el mes anterior: mira los MISMOS días de la semana (p. ej. viernes) de las últimas 12 semanas en que el vendedor facturó, con peso 0,6^k (más reciente = más peso), por lo que se ajusta sola con cada venta. Si ese día tiene <2 ventas usa sus días de venta de las últimas 8 semanas (`base: 'general'`). Devuelve `ult` (cantidad la última vez) por producto; la pantalla lo muestra "· última vez N".
- Pendiente posible: colchón % sobre lo sugerido y usar retornos reales (DESPACHO) para afinar.

## v55 — Corrección: `getSugerido` faltaba en el objeto `API` (daba "Acción desconocida"). Ahora está registrado.

## v56 — Patés y longanizas se sugieren por kilo
- `CFG.SOLO_KILOS = ['1','1.1','3']` (longaniza, longaniza larga, paté de cerdo; también por nombre LONGANIZA/PATE): la carga sugerida los da en kg (redondeo 0,5), no en unidades. El resto de cecinas sigue en unidades de 3 kg (cervecero 1,8). Congelados/otros: sin cambios.

## v58 — Texto de la carga sugerida: plural correcto del día (lunes/martes no llevan 's'; antes decía 'luness').

## v59 — Listo para uso real
- Se quitaron el modo prueba (botón "Probar como…", `entrarComo`, `CFG.MODO_PRUEBA`) y el generador de datos demo (`cargarDatosDemo`, `demo_`, `prepararDemo`). La app ya no tiene nada temporal.
- Para empezar de cero: ejecutar `limpiarPruebas` una sola vez desde el editor (CONFIRMO = true y luego false). Conserva USUARIOS y PRODUCTOS. **Cuando ya haya datos reales, `limpiarPruebas` y `limpiarTodo_` borran todo: conviene quitarlas del script o dejar CONFIRMO siempre en false.**
- Los archivos de Drive (rendiciones, informes, respaldos, planillas) no se borran con la limpieza.

## v60 — Despacho del bodeguero rehecho (solo frontend: app.js, style.css, sw.js)
- Pensado para tablet y PC, un vendedor y un paso a la vez. Arriba: tarjetas de vendedores con su estado (Sin salida / Salida lista / Retorno N de M / Completo ✓, calculado con `pedirLote` de getDespacho de todos). Luego dos pasos: **1 · Salida (mañana)** y **2 · Retorno (tarde)**; abre según la hora (antes de las 13:00 = Salida) y recuerda el último paso elegido (`S.dmod`).
- Solo se ven los productos que importan: en Salida los que tienen salida, sugerido o guía; en Retorno los que salieron. "Agregar otro producto (N más)" muestra el resto por categoría. Cada producto es una tarjeta con − / + (0,5 kg, 1 si es unidad) y un número grande; Enter pasa al siguiente. Los dos campos (salida y retorno) siguen en el DOM y se guardan juntos con `saveDespacho` (sin cambios en el servidor).
- Retorno: muestra "Salió X"; solo avisa cuando el retorno es mayor que la salida o la diferencia con lo facturado supera 0,2 kg. Salida: carga sugerida en una línea con "Usar como salida" (la explicación va en "¿Cómo se calcula?") y "Sugerido N" en cada producto.
- Pie fijo: avance y "Guardar" / "Guardar y seguir con <siguiente vendedor>". Cambiar de vendedor con cambios sin guardar pide confirmación.

## v61 — Distribuidores, consumo y venta en bodega en Despacho
- Despacho (bodeguero) ahora tiene tarjetas extra: **Venta en bodega** (SALA), **Consumo** y **Distribuidores** (sub‑selector PATRICIO, CESAR, JUAN CARLOS, AMIR, OSCAR, CHILOE, desde `CFG.DISTRIBUIDORES` vía `catalogo().distribuidores`). Cada uno tiene salida y retorno como un vendedor.
- Se guarda en DESPACHO con `vendedor` = `DIST:NOMBRE` | `CONSUMO` | `SALA` (sin cambio de esquema). `destinoDesp_()` lleva (salida − retorno) a la columna del inventario: distribuidor → su columna, CONSUMO → CONSUMO, SALA → CONSUMO EXTERNO. Supermercados sigue como un solo total (SUPERMERCADOS/DISTRIBUIDOR → SUPERMERCADO), sin separar por razón social.
- KPI de kilos (falta/sobra) ignora estos destinos; no piden sugerido.
- Requiere pegar APPS_SCRIPT.js nuevo (nueva versión de implementación).

## v62 — Carga sugerida con el método de la planilla
- `sugerido_`: últimos 8 mismos días de la semana en que el vendedor facturó (`CFG.SUG_DIAS`); por producto se descarta el día más bajo (los días sin venta cuentan 0), se promedia el resto y se suma 20 % (`CFG.SUG_COLCHON`). Con menos de 3 días no se descarta ninguno. Si ese día tiene <2 ventas, usa sus últimos 8 días de venta. Reemplaza el promedio ponderado 0,6 de v53. Textos "¿Cómo se calcula?" actualizados.

## v63 — "Ver como…" (solo ADMIN)
- Botón morado flotante `#probar` ("Ver como…") visible solo para ADMIN: lista los usuarios activos por rol y entra como esa persona sin pedir clave (`entrarComo` en APPS_SCRIPT.js, exige rol ADMIN, queda en Logger). Al estar viendo como otro, el botón muestra "Viendo como X"; para volver se elige el propio usuario ADMIN. `S_ADMIN` guarda la sesión original (`rn_admin`). Lo que se registre queda a nombre del usuario visto. Sin interruptor MODO_PRUEBA: es permanente y solo para ADMIN.

## v64 — Sugerido discreto
- Despacho ya no muestra la barra azul "Carga sugerida…" ni el botón "Usar como salida". El sugerido queda solo como la línea "Sugerido X" en cada producto (y esos productos siguen apareciendo en la lista de Salida).

## v65
- El "Sugerido X" de cada producto queda visible aunque el bodeguero ya haya escrito la salida (antes se ocultaba al digitar).

## v66
- Despacho: los pasos se llaman solo "Salida" y "Retorno" (sin "1 ·", "2 ·" ni "en la mañana/tarde").

## v67 — Inventario más simple (solo frontend)
- Cada producto: nombre, "Quedan" grande, resumen en una línea ("Empezó con X · salió Y · volvió Z"), solo dos campos a la vista (Entra de fábrica, Conteo físico) y "+ Otras salidas" como enlace que abre la hoja de siempre. "Con cuánto empezó" solo aparece cuando el inicial es editable. Buscador y filtro Todos / Con movimiento (`S.invQ`, `S.invF`); 2 columnas en PC; borde cobre en lo modificado. Cálculos y guardado no cambian.

## v68 — Folios adelantados (requiere pegar APPS_SCRIPT.js COMPLETO)
- Para ir avanzando el detalle sin esperar el Mi DTE: el vendedor anota en Mis folios ("Adelantar folios › Anotar folio") tipo (Boleta/Factura), N°, monto total y forma de pago (Efectivo, Transferencia + banco, Crédito; cheque y pago mixto se detallan normal cuando llegue el folio). La oficina puede hacerlo a nombre del vendedor elegido.
- Hoja ADELANTOS (se crea sola: `asegurarAdelantos_`): `id, fecha, vendedor, tipo, folio, folio_key, monto, forma, banco, estado, nota, registrado, resuelto`. Estados: ESPERANDO, APLICADO, REVISAR. API: `adelantarFolio(token, fecha, tipo, folio, monto, forma, banco, vendedor)`, `listarAdelantos(token, fecha, vendedor)` (lectura), `borrarAdelanto(token, id)` (no si ya está APLICADO).
- `cruzarAdelantos_()` corre al final de cada `importarDTE` (y al anotar un folio que ya llegó): si tipo+folio (`folio_key`) existe, es del mismo vendedor, el monto calza con el total del documento y no hay descuento pendiente → crea el pago (una línea, monto menos descuento aprobado) y deja el documento DETALLADO. Si no calza queda REVISAR con la nota (monto distinto, otro vendedor/terminal, descuento pendiente) y el folio sigue por detallar normal. Si el folio ya estaba detallado, el adelanto se marca APLICADO sin tocar nada.
- `importarDTE` devuelve `adelantos: {aplicados, revisar}`; la pantalla de Importar lo informa. Subir los informes 2–3 veces al día sigue funcionando (solo se agregan folios nuevos y se cruzan los adelantos).

## v69 — Folios adelantados: cheque, pago mixto y sin conexión (requiere pegar APPS_SCRIPT.js COMPLETO)
- La hoja de "Anotar folio" admite Efectivo, Transferencia (banco), Crédito y **Cheque** (banco, N°, fecha, titular), y **pago mixto** (hasta 4 líneas con monto cada una; muestra "Cuadra ✓ / Faltan $"). ADELANTOS tiene la columna nueva `pagos` (JSON con las líneas; `asegurarAdelantos_` la agrega si la hoja era de v68). `adelantarFolio(token, fecha, tipo, folio, monto, pagos[], vendedor)` valida cada línea (`datosCheque_` para cheques) y que sumen el monto; sigue aceptando el formato v68 (forma, banco, vendedor). Al cruzar, `aplicarAdelanto_` escribe una fila de PAGOS por línea. Si el folio tiene descuento (pendiente o aprobado) queda REVISAR.
- **Sin conexión**: `adelantarFolio` y `borrarAdelanto` están en `COLA_FN` (se guardan en el teléfono y se envían solos al volver internet, igual que el resto). `superponer('listarAdelantos')` muestra lo pendiente como "Guardado en el teléfono"; quitar un pendiente solo lo cancela. Si el folio ya estaba APLICADO al reenviar, el servidor responde sin error.

## v70 — Arreglo de los botones de filtro y tarjeta de adelantos
- Bug de v60: las reglas del selector Salida/Retorno de Despacho estaban en `.seg` global y deformaban todos los demás selectores (filtros de Mis folios, buscador/filtro de Inventario, hojas). Ahora son `.seg.dseg` (solo Despacho). Los `.seg` normales vuelven a ser una fila compacta. **No definir reglas globales de `.seg`.**
- Tarjeta "Anotar folios por adelantado" con ícono y fondo cobre claro; en celular el botón ocupa el ancho.

## v71 — Se quitó "emite el día antes" (solo frontend)
- Por pedido del usuario: la app ya no cambia la fecha de los folios al importar. `aplicarAntes()` devuelve vacío (no hay tarjeta "Folios emitidos el día antes") y se quitó la casilla de Usuarios (`emiteAntes` se guarda en false). El servidor y la columna `emite_antes` quedan sin tocar (inofensivos); la corrección de fecha de documentos ya cargados en `importarDTE` sigue existiendo. Las fechas de las notas de crédito sí se pueden seguir moviendo a mano.

## v72 — Anular folio / nota de crédito (requiere pegar APPS_SCRIPT.js COMPLETO)
- Origen: la encargada explicó que el vendedor emite una factura, se equivoca y emite otra al mismo cliente (más la NC en Mi DTE); hoy ella decide al rendir cuál vale. Ahora el vendedor avisa desde la app (sin conexión también).
- Hoja ANULACIONES (se crea sola: `asegurarAnulaciones_`): `id, fecha, vendedor, tipo, folio, folio_key, cliente, modo (COMPLETO|PARCIAL), lineas (JSON [{codigo,producto,unidad,cantidad,monto}]), monto, motivo, reemplazo, vuelve (SI|NO), estado (PENDIENTE|APROBADA|RECHAZADA), nc_folio, nota, registrado_por, registrado, resuelto_por, resuelto`.
- API: `solicitarAnulacion(token, fecha, tipo, folio, modo, lineas, monto, motivo, reemplazo, vuelve, vendedor)` (en `NO_REPETIR_` y `COLA_FN`), `listarAnulaciones(token, fecha, vendedor)` y `anulacionesPendientes(token)` (lecturas), `resolverAnulacion(token, id, aprobar, ncFolio, nota)` (solo ADMIN/SUPERVISOR; también permite pasar de aprobada a rechazada), `borrarAnulacion` (solo PENDIENTE; en cola).
- Efecto al APROBAR: el monto anulado se trata como un descuento aprobado: `docsDelDia_` lo agrega a `descuentos` con `nc:true` y suma a `descAprob` (así resumen, inspección y archivo de rendición siguen cuadrando; aparece en la columna DESCUENTO). Anulación completa (restante ≤ 0): el folio queda DETALLADO sin pagos (se borran sus PAGOS) y chip "Anulado". Parcial: si lo detallado ya no cuadra, el folio vuelve a PENDIENTE para que el vendedor lo corrija; `guardarDetalle`/`guardarVarios` descuentan lo anulado (`ncAprobDe_`).
- Kilos: `anulKg_(fecha)` resta de lo facturado los kilos anulados aprobados (productos por kilo; en anulación completa sin líneas usa las de VENTAS_DETALLE por `folio_key`) en `kilosDe_`, `getDespacho.facturado` y los KPI. `vuelve = SI` solo avisa al bodeguero (`getDespacho().vuelven`, línea en Retorno): el inventario sigue saliendo del retorno que anota el bodeguero (no se suma dos veces).
- NC de Mi DTE: si al aprobar se escribe el N° de la nota de crédito (`nc_folio`), esa NC se oculta de los folios del día para no contarla dos veces. Si no se escribe, la NC importada sigue su camino de siempre.
- Cliente: tarjeta "Anular folio o pedir nota de crédito" en Mis folios (`abrirAnulacion`); aprobación en la pestaña "Por autorizar" (antes "Descuentos por autorizar", `vDescuentos`). Un adelanto de folio con anulación queda REVISAR.
- No hay anulación para vendedores de otro vendedor; la oficina puede registrarla a nombre del vendedor elegido.

## v73 — Clave de 4 dígitos
- `CLAVE_MIN` = 4 (servidor) y el cliente pide mínimo 4 caracteres. No se rechaza ninguna clave por ser fácil (1111, 1234, el RUT…): solo el largo mínimo y que sea distinta de la actual. El bloqueo de 5 intentos/15 min sigue protegiendo. Requiere pegar APPS_SCRIPT.js COMPLETO.

## v74 — Cobranza: la forma de pago va primero
- En "Cobrar a un cliente" (`cobrarDesdeLista`) el selector "¿Cómo pagó?" (con banco o datos del cheque) ahora está ARRIBA de la lista de facturas (paso 1) y luego se marcan las facturas (paso 2). Antes estaba al final y no se veía sin bajar. Solo frontend.

## v75 — Limpiar solo la lista de créditos (requiere pegar APPS_SCRIPT.js COMPLETO)
- Desde el editor (no está en `API`): `vistaPreviaLimpiezaCreditos()` cuenta; `limpiarCreditos()` (CONFIRMO = true y luego false) borra CREDITOS_CARGA y los cheques `P|…` de CHEQUES_ESTADO, y suelta la planilla única (`PLANILLA_CREDITOS_ID`; el archivo viejo queda en Drive). No toca ventas, pagos, cobranza, clientes ni usuarios. Motivo: `cargarCreditos` actualiza por folio pero no borra los créditos de cargas anteriores que ya no vienen en la planilla, y las cargas de prueba dejaban deudas que no calzaban. Después se vuelve a subir la planilla en Importar Mi DTE.

## v76 — Rol GERENCIA (solo lectura) y "Registró" visible (requiere pegar APPS_SCRIPT.js COMPLETO)
- Rol `GERENCIA` (se crea en Usuarios; en `ROLES_VALIDOS`). Ve: Indicadores de gestión (`getKpis` ahora ADMIN + GERENCIA), Resumen del día, Saldos de clientes, Cheques en cartera, Inventario, Historial (más `getInspeccion`). Toda otra función lo rechaza ("No tienes permiso"), así que no puede escribir. Cliente: `TABS.GERENCIA` y `body.solo-leer` (CSS al final de style.css) oculta botones de escritura (cerrar, reabrir, detallar, marcar cheques, guardar inventario, planilla).
- "Registró": `listarMov` devuelve `por` (nombre de `registrado_por`) y las tablas de Cobranza/Gastos/Proveedores/Consumo tienen columna "Registró"; los depósitos muestran "Registró <nombre>". Despacho sigue sin guardar quién anota.
- `limpiarTodo_` también suelta `PLANILLA_CREDITOS_ID`/`PLANILLA_SUCIA`.
- Nota Acceso: desde v73 no se rechazan claves triviales (solo largo mínimo 4 y distinta de la actual).

## v77 — Unidades en Despacho e inventario en kilos o unidades según el producto (requiere pegar APPS_SCRIPT.js COMPLETO)
- Problema: el bodeguero cuenta el inventario por unidad (o bandeja) porque pesar todo de vuelta es lento, pero Despacho solo guardaba kilos. Ahora, en productos que se pesan (unidad KG) pero que el inventario lleva en unidades, Despacho agrega una segunda fila "Unidades · para el inventario" con salida y retorno en unidades (los kilos se siguen pesando y alimentan la comparación de kilos vs facturado, sin cambios).
- DESPACHO tiene columnas nuevas `salida_un`, `retorno_un` (`asegurarColsDespacho_()` las agrega sola al guardar; setup las crea en hojas nuevas). `saveDespacho` acepta `salidaUn`/`retornoUn` (si el cliente no las manda, conserva lo guardado). `getDespacho.filas` las devuelve.
- Unidad del inventario por producto: `unidadInv_(p)` — terminados en UNIDADES salvo `CFG.INV_EN_KILOS` (longaniza corta/larga, paté de cerdo, costillar; se puede agregar nombres), cámara en KG, congelados/laminados en UN. `catalogo().productos[].inv` y `kgUn`; `productosInv_` devuelve `unidad` (la del inventario) y `unidadVenta`.
- `inventarioDia_`: para productos con inventario en UN y despacho en KG usa `salida_un`/`retorno_un`; si no se anotaron, estima kilos ÷ `kgUnidad_` (3 kg, cervecero 1,8). Distribuidores/consumo/sala usan la misma regla. La pantalla Inventario muestra "un."/"kg" en Quedan, resumen y campos.
- Pendiente: confirmar con el bodeguero si hay más productos que se cuenten en kilos (agregarlos a `CFG.INV_EN_KILOS`) y el peso por bandeja si se quisiera convertir.

## v78 — Avance de vendedores en el Resumen del día (requiere pegar APPS_SCRIPT.js COMPLETO)
- API `getAvance(token, fecha)` (lectura en `LECTURAS_`; RENDICION/SUPERVISOR/GERENCIA/ADMIN): por vendedor, folios detallados / por detallar, adelantos (esperando / aplicados / por revisar), cantidad de cobranza, gastos y depósitos, y `ultima` = hora en que el SERVIDOR recibió el último registro hecho por el propio vendedor (PAGOS, COBRANZA, GASTOS, DEPOSITOS, ADELANTOS; lo detallado por la oficina no cuenta). Si anotó sin internet, es la hora en que recuperó la señal. No hay "última conexión" real (no se guarda).
- Cliente: tarjeta "Avance de vendedores" (`#avc`) sobre "Por vendedor" en `vResumen`; chip "hace N min · HH:MM" (ámbar si pasaron >2 h hoy), "Sin actividad" si no hay registros. Se pide aparte para no demorar el Resumen.

## v79 — Avance de vendedores plegable (solo frontend)
- La tarjeta del Resumen es un `details.avd` cerrado por defecto con resumen "N de M con actividad hoy"; recuerda si se abrió (`localStorage rn_avc`).

## v80 — Tamaño de letra (solo frontend)
- Toda la UI está en px, así que el tamaño se cambia con `zoom` en `<html>` (`LETRAS`: Normal 1, Grande 1.15, Muy grande 1.3; `aplicarLetra`/`cambiarLetra`, `localStorage rn_letra`). En tablets (táctil y lado menor ≥ 600 px) el valor por defecto es "Grande"; en PC y celular, "Normal". Botón "Aa" en la cabecera de oficina y "Tamaño de letra" en el menú ⋯ del vendedor/bodeguero; cada toque cambia al siguiente tamaño.

## v81 — Trazabilidad de folios adelantados (requiere pegar APPS_SCRIPT.js COMPLETO)
- Problema: de 23 folios anotados solo ~18 se aplicaban y los demás quedaban "Esperando" sin explicación. Causas cubiertas: folio de Mi DTE con ceros o ".0" (ahora `keyNorm_` compara sin ceros), tipo equivocado (Boleta/Factura: avisa "Mi DTE lo trae como Factura"), monto/vendedor distinto (ya existía), y folio que nunca llegó.
- `cruzarAdelantos_`: si se importó Mi DTE de ese día DESPUÉS de anotarlo y el folio no aparece → REVISAR con el motivo; si aún no hay importación posterior → ESPERANDO. Devuelve `{aplicados, revisar, sinLlegar}`. Nueva API `reintentarAdelantos(token)` (botón "Volver a cruzar con Mi DTE").
- `listarAdelantos` devuelve `anotado`, `resuelto`, `llego`, `docCliente`, `docTotal`: cada folio muestra su línea ① Anotado hh:mm · ② Llegó/Aún no llega de Mi DTE · ③ Detallado ✓/No se pudo/Pendiente. Cabecera "Anotados: N · detallados · esperando · para revisar" (suma siempre N) y la tarjeta de Mis folios usa lo mismo.

## v82 — Rapidez, toques repetidos y Hoy del vendedor (solo frontend)
- Transiciones: en PC (≥900 px) ya no hay fundido de salida antes de cargar la pantalla; en celular 60 ms. Entradas escalonadas más cortas (≤60 ms de retraso, 180 ms), precarga de pestañas vecinas a los 250 ms.
- Toques repetidos: (1) `escribir` ignora una escritura idéntica (misma función, usuario y argumentos) repetida en 4 s y devuelve la misma promesa (`RECIEN`); (2) listener global en captura ignora un 2.º clic al mismo botón en <900 ms (excepto + / − y `data-rep`).
- Botón recargar (`actualizarTodo`): si la app cree que no hay internet, hace el intento (ping, ~1 s con giro y botón bloqueado) antes de decir que no hay conexión.
- Hoy del vendedor: tarjeta principal "Anota cada folio que emitas en ruta" (abre `abrirAdelanto`, con contador anotados/detallados) y segunda tarjeta "Detallar folios que ya subieron" con avance y botón.

## v83 — Animaciones livianas (solo frontend)
- Queja: en el computador de la oficina las animaciones se "pegaban". Bloque final de style.css: sin `backdrop-filter`, sin transiciones de `box-shadow`/`transform` en tarjetas, botones y filas, sin `scroll-behavior:smooth`, entradas solo con fundido de 160 ms, listas (`.folio`, `.vcard`, `.hpaso`) sin animación por fila, hojas y avisos con fundido. `animarMontos` (conteo animado) desactivado. Para volver a animaciones ricas hay que quitar ese bloque; no reintroducir sombras/blur animados.

## v84 — Despacho en tabla compacta (solo frontend)
- Salida y Retorno usan una tabla: una fila por producto con columnas Producto | Sugerido (en Salida) o Salió (en Retorno) | Kilos | Unidades. Sin botones − y +; se escribe y Enter pasa al siguiente campo. Productos por unidad (UN) solo usan la columna Unidades; los de kilos sin conteo por unidad, solo Kilos; los pesados con inventario en unidades usan ambas (`salida`/`retorno` = kilos, `salidaUn`/`retornoUn` = unidades). Los avisos (más de lo que salió, diferencia vs. facturado) siguen debajo de la fila (`.st`). En celular la fila pasa a 2 columnas.
- El pie solo tiene "Guardar" (se quitó "Guardar y seguir con <vendedor>": el bodeguero no siempre sigue el mismo orden).

## v85 — Inventario en tabla: "Ver stock" y "Contar y anotar" (solo frontend)
- `vInventario` ya no usa tarjetas: es una tabla por sección (en celular cada fila pasa a lista con etiquetas). Interruptor `S.invM`: **Contar y anotar** (por defecto para BODEGA): Empezó | Debería haber (= calc.t, sin conteo) | Entra de fábrica | Conteo físico | Diferencia ("calza" / "faltan N" / "sobran N", en vivo) | Otras salidas ›; Cámara agrega Sale a fábrica y Sale a vendedores. **Ver stock** (por defecto para el resto; GERENCIA solo ve este): Empezó | Entró | Salió (vendedores) | Volvió | Otras salidas | Quedan | Estado ("conteo ±N", "negativo"). Filtros: Todos / Con movimiento / Con diferencia (`S.invF` = todos|mov|dif). Enter pasa al siguiente campo. El pie Guardar y "¿Falta un producto?" solo salen en Contar. Cálculo, guardado y hoja "Otras salidas" no cambian.
- Sin filtro "Poco stock": no existe un mínimo por producto (queda como posible mejora).

## v86 — Costillar de cerdo en kilos (requiere pegar APPS_SCRIPT.js COMPLETO)
- El costillar salía con columna Unidades en Despacho porque PRODUCTOS.unidad decía UN. `CFG.VENTA_EN_KILOS = ['COSTILLAR']`: `read_('PRODUCTOS')` fuerza unidad KG a los productos cuyo nombre contenga ese texto (Despacho, inventario, kilos facturados). Para otro producto igual, agregar parte de su nombre a la lista.

## v87 — Cobranza sin foto y cliente elegido de la lista (requiere pegar APPS_SCRIPT.js COMPLETO)
- Cobranza (registro a mano) ya no pide ni muestra "Foto o archivo de respaldo": se puede registrar sin internet y la foto no se subiría. Los adjuntos antiguos quedan en Drive.
- El cliente de una cobranza se elige de la lista de razones sociales del DTE (hoja CLIENTES) con un buscador (nombre o RUT); no se escribe. API `listarClientes` (lectura, caché por versión de CLIENTES, roles VENDEDOR/RENDICION/SUPERVISOR/ADMIN; el vendedor la precarga para el modo sin conexión). Se guardan `cliente` (nombre del DTE) y `rut`; `guardarMov` pisa el nombre con el del DTE si llega el RUT. Si la lista está vacía o no hay caché, queda el campo de texto libre.

## v88 — Hoy del vendedor en botones y Depósito opcional (requiere pegar APPS_SCRIPT.js COMPLETO)
- `vHoy`: botón grande "Anotar folio" (con "N anotados hoy") y cuadrícula de botones Mis folios / Cobranza / Gastos / Depósito con un globito corto (por detallar en ámbar, "Listo"/cantidad en verde). Sin frases explicativas; desaparece la tarjeta "Folios que ya subió la encargada" (Mis folios la reemplaza). Debajo "Vendido hoy" y "Ver desglose" (solo con folios detallados). No son pasos obligatorios.
- Depósito: se probó hacerlo opcional por vendedor, pero el dueño pidió que lo tengan TODOS (por emergencia). v89 lo deja siempre visible; la columna `deposita` de USUARIOS y su soporte en el servidor quedan sin uso (inofensivos).
- Pendiente: mismo estilo de menos texto en Mis folios, Cobranza, Gastos y Depósito.

## v90 — Botones de Hoy que se notan como botones (solo frontend)
- `.bigbtn`/`.htile`: sombra inferior fija, flecha ›, cambio de color al pasar el cursor, se hunden 2 px al tocar y borde cobre en foco. Solo transición de color (sin animar sombras ni transform, por v83).

## v91 — Mis folios más simple (solo frontend)
- Vendedor: sin frase de ayuda ni tarjeta "Anotar folios por adelantado" (anotar vive en Hoy; la oficina que detalla a nombre de un vendedor sí la conserva). La tarjeta de anulación pasó a un enlace discreto "Anular un folio" al final de la lista (con "N por aprobar…" si hay). Queda: progreso, botón "Seguir/Empezar a detallar (N)", "Marcar varios", filtros con contadores y la lista (sin el rótulo "Mi DTE:").

## v92 — Cobranza del vendedor en dos pasos (solo frontend)
- `cobrarDesdeLista`: sin "política de crédito" ni RUT en la lista; buscador "Nombre, RUT o folio"; al elegir cliente: "¿Cómo pagó?" con botones grandes (Efectivo/Transferencia/Cheque; banco también en botones; datos del cheque como siempre), "¿Qué facturas pagó?" (folio, "Hace N días", saldo; el monto editable para abonos aparece al marcar) y un botón grande "Registrar cobro $X". `forma`/`bancoSel` son objetos `{value}` (ya no selects).
- `vMov('COBRANZA')` para VENDEDOR (`simple`): sin frase de ayuda; "Cobrado hoy · total" en filas cortas con ×; el registro a mano queda plegado como enlace "Registrar un pago sin la lista". Oficina conserva la tabla.

## v93 — Cobranza: factura que se despliega y botones limpios (solo frontend)
- `cobrarDesdeLista`: cliente → lista de sus facturas; al tocar una se despliega debajo su formulario (¿Cómo pagó? en chips compactos, banco en un select, datos del cheque, monto editable, "Registrar cobro"). Una factura por cobro, una abierta a la vez; si se buscó por folio, se abre sola. Ya no hay casillas ni "Marcar todas".
- `.bigbtn`/`.gobtn` con `border:0` (se veía el borde gris por defecto del botón).

## v94 — Clientes y facturas de Cobranza se ven tocables (solo frontend)
- `.cli` (lista de clientes) con borde marcado, sombra inferior fija, flecha › cobre y hover/active; cada factura de `#cfacs` es una tarjeta con borde y flecha (gira al abrirse, queda en cobre claro).

## v95 — Cobranza: botón naranjo en cada fila y facturas con sangría (solo frontend)
- Opción A elegida por el dueño: cada cliente lleva el botón "Elegir" y cada factura el botón "Cobrar" (pasa a "Cerrar" cuando está abierta). Las facturas van sangradas 22 px con una línea naranja a la izquierda para notar que pertenecen al cliente abierto. `.bt` es el botón; la flecha › queda solo en el selector de cliente del registro a mano (`.cpl`).

## v96 — Cobranza: transición al elegir cliente (solo frontend)
- Al tocar "Elegir" el cliente queda marcado (`.cli.sel`) y los demás se desvanecen 200 ms (`.apag`) antes de mostrar sus facturas con fundido (`.enter2`). Arriba de las facturas: botón grande "‹ Ver otros clientes" (`.volver`) y una tarjeta con el cliente elegido (`.cselc`). Solo opacidad (v83).

## v97 — Cobranza menos cargada (solo CSS)
- Pedido del dueño: "se ve muy cargado". Bordes de 1 px grises (naranja solo al pasar el cursor o en la factura abierta), sin sombras, botones `.bt` en píldora más chicos y sin sombra, "‹ Ver otros clientes" como enlace de texto, tarjeta del cliente elegido sin borde, línea guía gris (no naranja) en las facturas, chips de forma de pago seleccionados en cobre claro (no sólidos). Mantiene la idea de v95/v96 con menos peso visual.

## v98 — Fotos y comprobantes se adjuntan después (solo frontend)
- Pedido del dueño: subir fotos al registrar vuelve lento y tedioso el trabajo apurado. Gastos, Proveedores, Consumo y Depósitos ya NO piden foto en el formulario: se registra al instante y la foto se agrega después con el chip de cada fila (`chipsAdj`): "Falta foto · Adjuntar" (ámbar) si no tiene, "Agregar" si ya tiene archivos. Se quitó el upload bloqueante tras guardar. Devoluciones (bodega) conserva la foto opcional de la NC. Sin conexión: un registro pendiente (`pend_`) no se puede adjuntar hasta que se envíe (las fotos no se encolan, ver Pendientes).

## v99 — Folios adelantados: sincronización en una sola llamada (requiere pegar APPS_SCRIPT.js COMPLETO)
- Problema: al volver el internet, cada folio anotado sin conexión se enviaba como una petición aparte (bloqueo + lectura de ADELANTOS + cruce completo con Mi DTE por cada uno): con muchos folios tardaba minutos.
- Servidor: `adelantarVarios(token, items)` (en `API`; items = `[fecha,tipo,folio,monto,pagos,vendedor]`): valida cada uno (`validarAdelanto_`, compartido con `adelantarFolio`), un solo `withLock_`, una lectura, alta/actualización en bloque y UN `cruzarAdelantos_()`. Devuelve `resultados[]` en el mismo orden (`{ok,estado,nota}` o `{ok:false,error}`); idempotente por `folio_key`, máx. 200.
- Cliente: `sincronizar()` junta los `adelantarFolio` pendientes (hasta 100) en una llamada; los rechazados quedan con error en "Cambios por enviar", los demás se quitan de la cola. Si el servidor responde "Acción desconocida" cae a uno por uno (`ADEL_UNO`).
- Pendiente posible: agrupar también `guardarDetalle` de la cola y optimizar el cruce de `importarDTE` con muchos adelantos.

## v100 — Selector de día, Gastos y Depósito del vendedor (solo frontend)
- **Día**: ya no hay flechas ‹ ›. Una píldora «📅 Hoy ▾» (`#dpill`, vendedor/bodega y oficina) abre una hoja (`abrirFecha`) con Hoy / Ayer / Anteayer y «Otro día» (calendario con máximo hoy y aviso «hace N días»). Si se mira otro día la píldora se pone ámbar (`.otro`) y sigue el aviso «Estás viendo… Volver a hoy». `pintarDia()` actualiza texto y estado; `#fecha` quedó como input oculto (lo usa Importar).
- **Gastos (VENDEDOR)** `vGastosV`: tarjeta «Gastado hoy», conceptos en botones (Combustible, Peaje, Almuerzo, Estacionamiento, Otro con texto), monto grande, «Registrar gasto»; boleta y nota plegadas; lista con chip de foto. Oficina conserva la tabla.
- **Depósito**: tarjeta «Te falta depositar $X» (+ efectivo del día / depositado), banco en 3 botones (`#dbs`, input oculto `#db`), monto relleno, N° de operación opcional; «Cómo se calcula» plegado.

## v101 — Calendario desplegable bajo la píldora del día (solo frontend)
- Reemplaza la hoja de v100: al tocar «Hoy ▾» (`#dpill`) se abre `#fpop` (`abrirFecha`, anclado a `.dwrap`) con atajos **Hoy / Ayer / Anteayer** y un calendario del mes (L–D, sin días futuros, hoy con anillo, día elegido relleno, ‹ › solo cambian de MES). Un toque en un día cambia y cierra; se cierra al tocar fuera o con Esc. Sin flechas de día en día.

## v102 — Calendario sin atajos (solo frontend)
- Se quitaron Hoy/Ayer/Anteayer del cuadro del día: queda solo el calendario del mes. Al mirar otro día sigue el aviso «Estás viendo… Volver a hoy» y la píldora ámbar.

## v103 — Sin aviso de «guardar contraseña» de Chrome (solo frontend)
- Los campos de clave (login, clave inicial, cambiar mi clave) ya no son `type="password"`: son `type="text"` con clase `.pw` (`-webkit-text-security:disc`), `autocomplete="off"` y nombres propios. Chrome solo ofrece guardar/autocompletar cuando ve un campo password, así que no sale la ventana ni el aviso de filtración. «Ver/Ocultar» alterna `.pw.ver`. Si algún día se quiere volver al gestor de claves, restaurar `type="password"` + `autocomplete="current-password"/"new-password"`.

## v104 — Depósito opcional para el vendedor (solo frontend)
- Pocos vendedores depositan: la pantalla ya no dice «Te falta depositar». Para VENDEDOR: texto «Solo si depositaste efectivo antes de rendir», tarjeta «Depositado hoy $X» (con «Efectivo del día» como dato), monto SIN rellenar, sin aviso «Faltarían», sin confirmación de exceso ni «Faltan $X» al guardar. La oficina conserva el saldo (rotulado «Sin depositar»).

## v105 — Efectivo del día vendedor por vendedor (solo frontend)
- `vEfectivo`: cada vendedor/supermercado es un acordeón (`.efh` con nombre, «Debe entregar» y chip Por contar / Cuadra / Falta / Sobra); solo uno abierto a la vez (`abrirEf`), parte abierto el primero sin contar, y «Listo, siguiente ›» cierra y abre el siguiente (el último lleva al resumen). Los cálculos, el resumen y el guardado no cambian.

## v106 — Efectivo del día sin «Listo, siguiente» (solo frontend)
- Se quitó el botón que empujaba al siguiente vendedor y la apertura automática del primero: todos parten cerrados y se abre el que se toca (uno a la vez), en el orden que quiera la encargada.

## v107 — Planilla única, refresco automático, cheque = crédito, cobro mixto (requiere pegar APPS_SCRIPT.js COMPLETO)
- **Una sola planilla de rendición por día**: `generarArchivo_` guarda el id en la propiedad del script `ARCH_<fecha>` y lo reutiliza (misma URL): borra las hojas y las rearma; el "Efectivo recibido" anotado a mano en cada hoja de vendedor se rescata y se vuelve a poner. "Ver cómo quedaría" (`vistaPreviaRendicion`) actualiza ese archivo (carpeta Borradores) y al cerrar el día el MISMO archivo pasa a AAAA/MM y se renombra (sin "BORRADOR"). Día cerrado: la vista previa devuelve el archivo definitivo sin regenerar.
- **Se actualiza solo**: `cerrarPeticion_` marca `arch_sucio` (caché) cuando se escribe una tabla de `ARCH_TABLAS_`; `calentar()` (disparador de 5 min) llama a `actualizarArchivosAbiertos_()` que rearma los archivos (máx. 2, los más recientes) de los días no cerrados. Hasta 5 min de retraso; el botón la actualiza al tiro.
- **Refresco automático en la app** (`refrescoAuto`, cada 15 s): vuelve a pedir en UNA llamada `batch` lo que lee la pantalla actual (`S.leidas`) y si cambió algo la redibuja (`ir(tab,true)`). No actúa si hay texto escrito (`S.tocado`), un campo en foco, una ventana abierta, cambios sin enviar o en Importar.
- **Cheque = crédito**: `resumen_` → `credito` = crédito + cheques de ventas (`creditoVenta`, `creditoCheque`), `contado` = venta − crédito total − descuentos; `totales` trae `creditoVenta`, `creditoCheque`, `contado`. `getInspeccion.totales` trae `creditoTotal` y `chequesVenta` (los cheques de cobranza no son venta: quedan en el subtotal). Impresión: Subtotal (contado) → Crédito → Cheques de ventas → **Crédito total del día** → Total (el total no cambia). Archivo de rendición: cuadratura con Venta contado y Crédito total del día; RESUMEN con VENTA CONTADO / CRÉDITO TOTAL / · A CRÉDITO / · EN CHEQUE (sin columna CHEQUE aparte); VENTA Y CREDITO: CONTADO = total − crédito − cheque. `saldosClientes_` ahora cuenta como deuda los cheques de ventas hasta marcarlos COBRADO (PROTESTADO sigue siendo deuda); la factura trae `cheque:true`.
- **Cobranza**: el efectivo no lleva banco (registro a mano oculta el banco salvo transferencia; `guardarMov` lo vacía). "Cobrar a un cliente": hasta 4 formas de pago por factura (botón "+ Pagó una parte de otra forma"), cada una con su monto/banco/cheque y aviso "cuadra / queda debiendo / son más". `guardarCobro(token, fecha, cli, pago, items)`: `pago` puede ser una lista de líneas `{forma, monto, banco?, cheque…}` (suma = suma de facturas); una fila de COBRANZA por factura y por forma. Formato antiguo (un objeto) sigue valiendo. Arreglo: `superponer('porCobrar')` leía `args[2]` en vez de `args[3]` (los cobros sin enviar no bajaban el saldo).

## v108 — Aviso de descuadre de efectivo (solo aviso; requiere pegar APPS_SCRIPT.js COMPLETO)
- `contadoPorVendedor_(fecha)` (billetes + monedas de CONTEO_EFECTIVO). `resumen_` por vendedor: `efectivoContado` (null si no se ha contado) y `efectivoDif` (contado − efectivo a entregar; <0 falta, >0 sobra). Nuevas alertas en `alertas` (salen en "Antes de cerrar", se puede cerrar igual): "<vendedor>: efectivo FALTA/SOBRA $X" y "falta contar el efectivo" (solo si ya no tiene folios por detallar y debe entregar >0). No descuenta nada de la liquidación (se evaluó y se dejó solo como aviso).
- Cliente: tarjeta del vendedor en Rendición muestra "Efectivo contado" + chip Cuadra/Falta/Sobra; `abrirVendedor` agrega "Cuenta del efectivo": venta contado − transferencias de ventas = efectivo de ventas (avisa si no calza con lo anotado) + cobranza efectivo − gastos − depositado = debe entregar, contra lo contado. `getInspeccion.totales.efContado`.

## v109 — El refresco automático ya no te lleva al inicio (solo frontend)
- `refrescoAuto` solo actúa si la persona no tocó/escribió/scrolleó en los últimos 5 s (`ULTIMO_USO`). Si hubo cambios, `redibujarQuieto()`: fija el alto de `#main` (la página no se achica), redibuja, devuelve el scroll a donde estaba (varios intentos durante ~2 s, porque algunas pantallas completan contenido después) y reabre los `details` que estaban abiertos.

## v110 — Vendedores que rinden con el día anterior (Javier, José) (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: Javier carga el jueves, vende jueves y viernes y devuelve el viernes; se rinde el viernes con los folios del jueves + viernes (salida del jueves, retorno del viernes). José igual, pero otros días → es configurable por vendedor.
- Config: Usuarios → vendedor → «Rinde con el día anterior» (casillas Lun…Dom). Se guarda en `USUARIOS.emite_antes` (columna que ya existía; ahora texto de días `VI` o `MA,JU`; los `TRUE` antiguos se ignoran). `parseDiasRA_`, `rindeAntes_()`.
- Servidor: `byFecha_` ahora aplica la regla al LEER (`byFechaRaw_` es la lectura sin regla). Para DOCUMENTOS, PAGOS, DESCUENTOS, VENTAS_DETALLE, COBRANZA, DEPOSITOS, GASTOS y DESPACHO: en un día marcado se suman las filas del vendedor del día anterior, y el día anterior ese vendedor no aparece (no se cuenta dos veces). DESPACHO se suma por producto (`mezclarDesp_`). `anulacionesDe_` igual. Lo guardado conserva su fecha real; inventario lee DESPACHO por su día real (la salida sale el jueves, el retorno entra el viernes).
- Despacho (bodeguero): el jueves ve y anota la salida normal; el viernes ve salida (jueves) + retorno y `saveDespacho` guarda solo lo de ese día (resta lo del jueves, `ventanaRA_().trae`).
- Efecto para el vendedor: sus folios del jueves se detallan el viernes (el jueves su lista sale vacía). Efectivo contado/CONTEO_EFECTIVO queda por fecha de rendición (viernes).
- Sin probar en teléfono; solo verificada la sintaxis.

## v111 — Desglose por día en la rendición que junta varios días (requiere pegar APPS_SCRIPT.js COMPLETO)
- Para vendedores con «Rinde con el día anterior» (v110): todo sigue yendo a la rendición del día de rendir y los totales son los de los dos días juntos; ahora además se distingue cuánto fue cada día. `porDia_(ds, cs, gs)` agrupa por fecha real (documentos, venta, efectivo de ventas, crédito+cheques, cobranza en efectivo, gastos); devuelve [] si es un solo día. `docsDelDia_` ahora trae `fecha` en cada documento.
- `getInspeccion` → `vendedores[].porDia`. Pantalla `abrirVendedor`: bloque «Por día» con total. Impresión: tabla corta con cada día y «Total de los días» sobre el RESUMEN. Archivo de rendición: tabla «DESGLOSE POR DÍA» en la hoja del vendedor (antes de KILOS). El formato del resto no cambia.
- Sin probar en teléfono; solo verificada la sintaxis.

## v112 — El día elegido se nota y no se pierde al recargar (solo frontend)
- La píldora del día muestra siempre qué día es («Hoy · lun 9 nov» o «jue 5 nov», ámbar si no es hoy) y el aviso naranjo pasó a «⚠ Estás viendo otro día: <fecha>» en letra más grande (con «Volver a hoy»).
- El día mirado se guarda en `localStorage rn_fecha` ({u: usuario, f: fecha}) desde `pintarDia()` (`guardarFecha`); al abrir la app `iniciar` usa `fechaGuardada()` (solo del mismo usuario y anterior a hoy; hoy = se borra la clave). «Volver a hoy» o cambiar a hoy lo olvida; «Salir» (cerrar sesión a propósito) también; una sesión expirada lo conserva. Un día pasado recordado nunca avanza solo: queda así hasta que la persona lo cambie.
- Sin probar en teléfono; solo verificada la sintaxis.

## v113 — Aviso del día sin alerta (solo frontend)
- El aviso naranjo dice «Estás viendo viernes 6 de noviembre» (sin «⚠ otro día»).

## v114 — El retorno del día antes de rendir queda bloqueado (requiere pegar APPS_SCRIPT.js COMPLETO)
- Para vendedores que rinden con el día siguiente (v110): el jueves solo se anota la salida; el retorno se anota el viernes. `getDespacho` devuelve `retornoBloqueado` (= día «víspera», `ventanaRA_().ocultas`); en Despacho, paso Retorno, se muestra «El retorno de X se anota el viernes…» con botón «Ir a la salida» y no hay campos. `saveDespacho` también lo impone en el servidor: ese día conserva el retorno que ya hubiera (no lo cambia aunque llegue uno).
- Sin probar en teléfono; solo verificada la sintaxis.

## v115 — Importar Mi DTE reconoce más variantes de encabezado (solo frontend)
- `leerLibro` ya no exige nombres exactos: `encabezado()` acepta "N° Folio", "Tipo documento", "Monto total", "Detalle/Producto", "Cant"… Si el archivo no se reconoce, el error ahora lista los encabezados que encontró en cada hoja (para ver qué trae el archivo). Sin probar con el archivo real; solo sintaxis.

## v116 — Ventas Diarias en el formato nuevo de Mi DTE (solo frontend)
- Mi DTE entrega ahora "Ventas Diarias" con otros encabezados: Tributario (= Documento), Nombre (= Nombre Cliente), Pago (= Condicion), RUT y Digito en columnas separadas, más Domicilio, Comuna, Neto, Exento, Iva, Total, Caja. `leerLibro` lo detecta por la columna Tributario y lo traduce al formato de siempre (RUT queda "77161028-5"). Verificado leyendo los archivos reales del 5 y 6 de noviembre (Ventas Diarias y Informe de ventas) con Node; no probado en el teléfono.

## v117 — Aviso claro al terminar de importar (solo frontend)
- Al terminar la importación el panel `.impp` muestra una franja verde «Listo: ya puedes cambiar de pantalla y seguir trabajando» (los datos ya están guardados; los Excel ordenados siguen subiendo al Drive y no hay que esperarlos) y un aviso emergente. Con errores, franja ámbar «Terminó, pero hubo errores». Antes solo cambiaba el título y no era claro cuándo se podía salir.

## v118 — Registro de cobranza a mano: clientes con deuda y «Usar otro nombre» (solo frontend)
- El selector de cliente del registro a mano (`vMov('COBRANZA')`) ahora suma a la lista de razones sociales del DTE (`listarClientes`) los clientes con deuda de `porCobrar` (p. ej. cargados desde la planilla de crédito y que aún no salen en ninguna Ventas Diarias), sin duplicar por nombre. Si lo escrito no está, aparece la opción «Usar «<texto>» — cliente que no está en la lista» (guarda el nombre en mayúsculas sin RUT). Sin probar en teléfono; solo sintaxis.

## v119 — Lista de clientes de Cobranza ya no se corta en la tablet (solo frontend)
- `.cpick .cpl` pasó de `position:absolute` a dentro del flujo de la página (alto máx. 52 vh): antes quedaba tapada por la barra inferior y no se podía ver más allá de 2–3 clientes. Al enfocar el buscador la página sube para dejarlo arriba (`scroll-margin-top`). Sin probar en la tablet; solo sintaxis.

## v120 — Hoja KILOS del vendedor incluye productos facturados sin salida (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso Javier 06-11: RESUMEN mostraba DIF. KILOS $ −13.263 y su hoja 11.836. `kilosDe_` (RESUMEN) cuenta lo facturado aunque el producto no tenga fila en DESPACHO (P.LAM-ARROLLADO 150G, 2 kg, el bodeguero no anotó la salida), pero la tabla KILOS de la hoja salía solo de DESPACHO. Ahora la hoja agrega esas filas como "<producto> (sin salida anotada)" con salida 0.
- Comparación con la planilla manual de Javier: venta, crédito, cobranza y efectivo cuadran; diferencias solo de $3 en transferencias (la manual anotó 45.260 y 45.000, Mi DTE trae 45.264 y 44.999), y la manual valoriza kilos a precio de lista (costillar 7.000, app promedio facturado 7.500).

## v121 — Liquidación como la planilla manual (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: que la app dé los mismos valores que la planilla manual. `preciosKg_` ahora usa el precio de LISTA (PRODUCTOS.precio; si no tiene, el promedio facturado) → DIFERENCIA $ de kilos igual que la manual (costillar 7.000, no 7.500). Hay que revisar que PRODUCTOS.precio tenga los precios vigentes.
- Hoja del vendedor: bloque «LIQUIDACIÓN (como la planilla manual)» bajo KILOS: venta por kilos (salida−retorno × precio de lista) + cobranza = TOTAL ESPERADO; efectivo contado (CONTEO_EFECTIVO, billetes+monedas) + transferencias (ventas+cobranza) + cheques de cobranza + crédito total = RECIBIDO; DIFERENCIA = recibido − esperado (negativo = falta). Equivale a «DIF. LIQ.» de la manual. Sin conteo dice «sin contar».
- Nota: CLAUDE.md describía v108 (`contadoPorVendedor_`, alertas de descuadre) pero ese código no está en APPS_SCRIPT.js; no se tocó.

## v122 — Pantalla Precios (ADMIN y SUPERVISOR; requiere pegar APPS_SCRIPT.js COMPLETO)
- Grupo Más → «Precios» (`vPrecios`). Precio de lista de cada producto = PRODUCTOS.precio (el mismo que usa `preciosKg_` desde v121 para la diferencia de kilos en plata; NO cambia lo facturado). Se edita en la lista (por kilo / por unidad, buscador; lo cambiado se marca y sale «Guardar cambios») o se sube un Excel/CSV con columna Precio + Código o Nombre (no guarda solo: carga los precios en la lista marcados y se confirma con Guardar). «Bajar planilla para editar» descarga el listado actual.
- API `listarPrecios` / `guardarPrecios(token, [{codigo, precio}])` (ADMIN/SUPERVISOR; el cambio queda en el registro de Apps Script con quién y cuándo). Excluye cámara (materia prima), inactivos y «REVISAR».

## v123 — Un mismo producto con dos nombres (Mi DTE vs bodega) (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso Javier 06-11: Mi DTE factura «pack envasado arrollado huaso 150g» (2 un a $12.600) y la bodega/inventario lo llama «P.LAM-ARROLLADO 150G» (laminado, UN). La importación creó un producto aparte (KG, REVISAR), así que la salida anotada en Despacho nunca se cruzaba con lo facturado y la diferencia de kilos salía −$25.200 («sin salida anotada»).
- `CFG.ALIAS_PRODUCTOS = [[nombre en Mi DTE, nombre en la app], …]`. `read_('VENTAS_DETALLE')` cambia código y nombre de esas líneas por los del producto de la app (`aliasProductos_()`, compara con `claveInv_`), así kilos, hoja del vendedor y liquidación los ven como uno solo y, al ser UN, quedan fuera de la comparación de kilos (como packs). Para otro producto con nombre distinto, agregar un par a la lista.
- v123b: `ALIAS_PRODUCTOS` ya incluye los 5 «pack envasado … 150g» de la lista del DTE (arrollado huaso, arrollado con ají, mortadela jamonada, mortadela lisa, queso cabeza → P.LAM-…). Falta P.LAM-CERVECERO (no aparece en la lista del DTE) y los laminados de lácteos/verduras (nombres del DTE distintos a los de inventario, sin confirmar).

## v124 — «Efectivo recibido» de la cuadratura se llena con el conteo (requiere pegar APPS_SCRIPT.js COMPLETO)
- En la hoja de cada vendedor, `Efectivo recibido` = billetes + monedas de CONTEO_EFECTIVO (antes quedaba vacío); DIFERENCIA se calcula sola (recibido − efectivo a entregar). Sin conteo sigue vacío y amarillo para anotarlo a mano.

## v125 — Se quitó «a descontar de la liquidación» (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Por pedido del dueño ya no se habla de descontar del sueldo. Excel: columna «DIF. KILOS $». App: «faltante / sobrante» en lugar de «a descontar / a favor». Los cálculos no cambian.

## v126 — Carpeta madre en el Drive de la cuenta de Naranjo (requiere pegar APPS_SCRIPT.js COMPLETO)
- `CFG.RENDICIONES_FOLDER_ID` queda vacío: `carpetaBase_()` busca o crea «Resumen Rendición» en la raíz del Drive de la cuenta que publica el Web App y guarda su id en la propiedad `RENDICIONES_ID`. Si se pone un ID válido en CFG, se usa ese. Antes el ID fijo (de otra cuenta/inexistente) hacía caer a la raíz sin avisar. Archivos ya creados en otro lugar no se mueven.
- v126b: estructura en Drive: `Cecinas Naranjo/Rendiciones/AAAA/MM nombre-del-mes/Rendición dd-mm-aaaa` y borradores en `Cecinas Naranjo/Rendiciones/Borradores`; al lado `Informes Mi DTE`, `Respaldos`, `Cuentas por cobrar`, `Inventario`.

## v127 — Notas de crédito por emitir (resumen de fin de mes) (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Contexto: las NC por devoluciones (ej. 2 kg de longaniza) se anotan a mano y recién se emiten en Mi DTE a fin de mes. NO son descuentos (los descuentos siguen aparte, con aprobación). Se anotan solo por el monto: en el detalle del folio, línea «Nota de crédito» (forma NOTA_CREDITO; el texto del enlace del detalle rápido ahora lo menciona). Esa línea ya baja la venta contado en la rendición ("(−) Notas de crédito").
- Pantalla «Notas de crédito» (`vNotasCredito`, grupo Cobranza; RENDICION/SUPERVISOR/ADMIN, GERENCIA solo mira): elegir mes; KPIs por emitir / emitidas; agrupadas por razón social (RUT) con documento, folio, fecha, vendedor y monto; marcar varias y escribir el N° de la NC emitida en Mi DTE; «Descargar Excel» del mes.
- Servidor: `listarNotasCredito(token, desde, hasta)` junta las líneas NOTA_CREDITO de PAGOS con DOCUMENTOS (cliente, RUT, folio); `marcarNotaEmitida(token, claves, ncFolio, fecha)` (ncFolio vacío = devolver a «por emitir») guarda en la hoja NC_EMITIDAS (`clave, nc_folio, fecha, registrado_por, registrado`; se crea sola: `asegurarNcEmitidas_`). La clave `NC|folio_key|monto|n` es estable aunque el folio se vuelva a detallar.
- Pendiente: si la NC de fin de mes se importa desde Mi DTE (como documento) además de la línea del folio, podría descontar dos veces en el día; hay que decidir cómo cruzarlas.

## v128 — Folio adelantado con nota de crédito pendiente (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Caso folio 57443: el vendedor anotó $323.982 porque había una NC por hacer y Mi DTE trae $337.162 → quedaba REVISAR. Ahora, si el monto anotado es MENOR al de Mi DTE (mismo vendedor, folio sin detallar, sin descuento), el adelanto muestra el botón «Registrar $X como nota de crédito» (API `aplicarAdelantoConNC(token, id)`): aplica las líneas anotadas + una línea NOTA_CREDITO por la diferencia, deja el folio DETALLADO y el adelanto APLICADO. La diferencia aparece en «Notas de crédito» (v127). No es automático a propósito: un error de tipeo no debe convertirse solo en NC.

## v129 — Detalle completo: botón «Dejar la diferencia como nota de crédito» (solo frontend: app.js, sw.js)
- En `abrirDetalleCompleto`, si faltan montos por asignar aparece ese botón: agrega una línea NOTA_CREDITO por la diferencia. Se llega al editor completo desde el enlace «Pagó de dos formas, abonó una parte, hubo descuento o nota de crédito» del detalle rápido (un folio con una sola línea, p. ej. cheque por el total, abre el rápido).

## v130 — La venta documentada ya viene sin las notas de crédito (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido: restar enseguida la NC a la venta documentada para no confundir. `resumen_` y `getInspeccion`: `venta` = suma de documentos − líneas NOTA_CREDITO; `ventaDocs` = suma bruta; `nc` = notas de crédito; `contado` = venta − crédito − descuentos (mismo valor de antes en la inspección; en `resumen_` antes no restaba la NC y ahora sí). Pantallas (Resumen, tarjeta del vendedor, abrirVendedor) muestran «ya sin notas de crédito por $X». Excel: en la cuadratura la línea «(−) Notas de crédito» va justo bajo «Venta documentada» (la hoja VENTA Y CREDITO y la columna NC no cambian); la columna VENTA del RESUMEN pasa a ser neta.

## v131 — Venta con nota de crédito, en tres líneas (solo frontend: app.js, sw.js)
- «Venta (N docs)» bruta → «− Notas de crédito» → «Venta neta» (antes mostraba solo el neto con «ya sin notas de crédito», que confundía). Sin NC queda la línea única. El KPI del Resumen del día se llama «Venta neta» y aclara «bruta − NC».

## v132 — Billetes y monedas por denominación en Efectivo del día (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Cada billete ($20.000…$1.000) muestra su monto ("= $200.000") y las monedas se cuentan por tipo ($500, $100, $50, $10), también con su monto. CONTEO_EFECTIVO agrega columnas `m500,m100,m50,m10` (cantidades; `asegurarColsConteo_` las crea sola al guardar). `monedas` sigue siendo el TOTAL en $ (Σ cantidad × valor), así resumen, Excel y KPI no cambian. Conteos antiguos con solo `monedas` salen como "Monedas (conteo anterior)" (`monedasOtras`) y se conservan. Las monedas siguen sin depositarse. El Excel "EFECTIVO A DEPOSITAR" sigue con la columna MONEDAS total.

## v133 — Efectivo del día: se anota el MONTO de cada billete/moneda (solo frontend: app.js, sw.js)
- Como en la rendición manual: en cada recuadro se escribe cuánto suma ese tipo (p. ej. $200.000 en billetes de $20.000; monedas de $500/$100/$50/$10 igual). El cliente lo convierte a cantidad al guardar (monto ÷ valor) y avisa si no es múltiplo; el servidor y la hoja no cambian (siguen guardando cantidades).

## v134 — Puntos de miles al escribir montos, en toda la app (solo frontend: app.js, sw.js)
- Listener global (captura) en `input` + MutationObserver: los `input.in.n[inputmode=numeric]` muestran 123.456 mientras se escribe y al dibujarse con valor. Excluidos folios (#adF, #anF), N° de NC (`data-nc`) y N° de cheque (`data-c`); los decimales (kilos, cantidades) no se tocan. Todo el código lee con `soloDigitos`, así que los puntos no afectan. Si se agrega un campo de monto nuevo: `class="in n" inputmode="numeric"`; si es un N° (no plata), excluirlo en `MONTO_SEL`.

## v135 — Cobro visible al tiro, cobro mixto en el servidor y sin fotos en Gastos (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Bug reportado: un cobro hecho con «Cobrar a un cliente» no salía al tiro en «Cobrado hoy» y al registrar otro aparecía el anterior. Causa: `superponer('listarMov')` solo conocía `guardarMov`; ahora también pinta los `guardarCobro` pendientes (una fila por factura y forma, con id `pend_<op>_k_j`).
- Servidor: `guardarCobro` aceptaba solo UN objeto de pago (el cliente de v107 manda una lista) → ahora acepta lista o objeto, valida que sumen lo cobrado y reparte cada factura entre las formas en orden (una fila de COBRANZA por factura y forma).
- **ATENCIÓN:** el commit v107 solo subió app.js/style.css/CLAUDE.md. El código de servidor descrito en v107 (planilla única de rendición `ARCH_<fecha>`, `actualizarArchivosAbiertos_`, `creditoVenta/creditoCheque/creditoTotal`, cheque = crédito en saldos) y en v108 (`contadoPorVendedor_`, alertas de efectivo) NO está en APPS_SCRIPT.js. Falta reconstruirlo.
- Gastos: se quitó la foto/«Adjuntar» de Gastos (vendedor y oficina); la columna `adjuntos` queda sin uso.
- v135 (causa real del bug «no sale al tiro»): tras guardar online, la lista se leía de la copia guardada (marcada `viejo`, que no traía lo nuevo) y recién se actualizaba por detrás sin redibujar. Ahora `escribir1` borra de `CACHE` las listas relacionadas (`purgarListas`: listarMov, porCobrar, depósitos, devoluciones, adelantos, anulaciones, conteo) cuando se guarda/borra algo, y la siguiente lectura va al servidor. Probado con servidor lento: gasto y cobro aparecen al tiro y el segundo no «trae» el primero.

## v136 — Los gastos ya no afectan la rendición (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: el vendedor que debe entregar 100 y tuvo un gasto de 5 entrega 100 (no 95). Los gastos se siguen registrando (hoja GASTOS, pantalla Gastos, hoja GASTOS del archivo) como concepto aparte, porque es lo que luego se rinde/reembolsa. El proceso de caja chica queda fuera por ahora.
- `efectivoEntregar` = efectivo ventas + efectivo cobranza − depósitos (`resumen_`, `getInspeccion.totales.entregar`, `efectivoParaDepositar`, `depositoExceso`). Inspección impresa: el total y el total detalle ya no restan gastos (invariante intacto); los gastos salen como línea informativa «Gastos del día (aparte)». Excel: la cuadratura muestra «Gastos del día (aparte, no se descuentan)» fuera de la cuenta; la columna GASTOS del RESUMEN es informativa. Textos de Gastos/Depósito/abrirVendedor actualizados. Solo sintaxis verificada.

## v137 — Reconstruido en APPS_SCRIPT.js lo de v107 y v108 que faltaba (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- v107 servidor: `resumen_` → `creditoVenta`, `creditoCheque`, `credito` (= ambos), `contado` = venta − crédito total − descuentos. `getInspeccion.totales` → `chequesVenta`, `creditoTotal`, `contado` sin cheques, `efContado`. `saldosClientes_`: un cheque de venta es deuda hasta marcarlo COBRADO en CHEQUES_ESTADO (`V|id`); la factura trae `cheque:true`. Excel: cuadratura «(−) Crédito y cheques de ventas», VENTA Y CREDITO con CONTADO = total − crédito − cheque, RESUMEN con «CRÉDITO TOTAL (incl. cheques)» y «· EN CHEQUE».
- v107 planilla única: `generarArchivo_` guarda el id en la propiedad `ARCH_<fecha>` y reutiliza el archivo (borra hojas y rearma; rescata el «Efectivo recibido» escrito a mano). Al cerrar el MISMO archivo pasa a AAAA/MM y se renombra. `vistaPreviaRendicion` con día cerrado devuelve el definitivo. `cerrarPeticion_` marca `arch_sucio` al escribir tablas de `ARCH_TABLAS_`; `calentar()` llama `actualizarArchivosAbiertos_()` (máx. 2 días no cerrados con planilla ya generada). `limpiarTodo_` borra las propiedades ARCH_*.
- v108: `contadoPorVendedor_(fecha)`; `resumen_` por vendedor `efectivoContado` (null si no hay conteo) y `efectivoDif`; alertas «efectivo FALTA/SOBRA $X» y «falta contar el efectivo». Solo aviso.
- Solo sintaxis verificada; nada probado en Apps Script real.

## v138 — Mermas y devoluciones del vendedor junto al Retorno (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: al recibir el retorno de un vendedor se ve al lado qué mermas/devoluciones trajo, para no confundir de quién son. En Despacho → Retorno (solo vendedores reales; no SALA/CONSUMO/distribuidores, ni si el retorno está bloqueado) aparece la tarjeta `#bdev` «Mermas y devoluciones de <vendedor>» (`bloqueDev`): contador, lista del día con chip Merma/Reproceso, producto, cantidad, NC y motivo, y botón «+ Registrar» con el mismo formulario compacto (tipo, producto, cantidad, motivo, N° y monto de NC obligatorios, observación). Usa las mismas APIs (`listarDevoluciones`/`guardarDevolucion`/`borrarDevolucion`) con `origen` = el vendedor, así sigue apareciendo también en la pestaña Devoluciones. La foto de la NC se agrega después con «Adjuntar». Sin cambios en el servidor. Solo sintaxis verificada.

## v139 — Devoluciones y mermas con botón en Despacho (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Reemplaza el formulario de v138. En Despacho → Retorno cada producto tiene el botón «Devolución / merma» (`abrirDevolucionBodega`): el bodeguero elige Merma o Reproceso, cantidad y motivo (opcional). No anota NC ni monto: el servidor valora `cantidad × PRODUCTOS.precio` (`valorDevolucion_`; la encargada puede corregir el monto y agregar el N° de NC en la pantalla Devoluciones, `completarDevolucion`). La tarjeta `#bdev` (`bloqueDev`) solo lista lo del vendedor y marca en cada producto lo ya registrado.
- Se descuenta de la rendición del DÍA EN QUE SE REGISTRA (el día del retorno), no de la venta original: `resumen_`/`getInspeccion`: `venta` = docs − NC − devoluciones, `contado` baja igual y `efectivoEntregar` = efectivo ventas + cobranza − devoluciones − depósitos. Limitación: si el cliente había pagado por transferencia/crédito igual baja el efectivo esperado (como en la planilla manual). Impresión: línea «(−) Devoluciones» y bloque con producto/cliente; invariante Total rendición = Total detalle se mantiene. Excel: fila «(−) Devoluciones» en la cuadratura.
- El vendedor ve en Hoy el botón «Devoluciones» (solo si hay) con «N sin cliente» y elige el cliente de cada una (`abrirDevolucionesVendedor` → `asignarDevolucionCliente`, solo en línea; guarda `cliente` y `rut` del DTE). Alerta en la rendición si quedan sin cliente. DEVOLUCIONES agrega columna `rut` (`asegurarColsDevoluciones_`).
- Sigue sin tocar el inventario (ver sección Devoluciones). Solo sintaxis verificada.

## v140 — El botón de devolución/merma pasa a ser un ícono junto a la columna Unidades de Despacho (Retorno), con el texto «Devolución / merma» al pasar el cursor (solo frontend: app.js, style.css, sw.js).

## v141 — Se quitó el texto explicativo al pie de la ventana de devolución/merma (solo frontend: app.js, sw.js).

## v142 — El ícono de devolución/merma va en su propia columna al borde derecho de la tabla de Despacho (alineado en todas las filas); en celular, arriba a la derecha de cada tarjeta (solo frontend: app.js, style.css, sw.js).

## v143 — Arreglo: la columna del ícono de devolución usaba la clase `.dvc` (ya existe: tarjeta de vendedor en Despacho) y salía con borde; ahora es `.dvx` (solo frontend: app.js, style.css, sw.js).

## v144 — «No se encontró la devolución» al elegir cliente (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- La ventana del vendedor leía la lista de la copia guardada: podía mostrar una devolución pendiente (`pend_…`, aún sin enviar) o una ya borrada, y el servidor no la encontraba. Ahora la lista se pide siempre al servidor (`pedir`), una devolución `pend_` avisa «aún no se envía» en vez de llamar al servidor, y si el servidor no la encuentra la lista se recarga. Servidor: `asignarDevolucionCliente`, `completarDevolucion` y `borrarDevolucion` comparan el id como texto (`String(x.id) === String(id)`; ids como «12345678» o «1e234567» la hoja los vuelve número). Solo sintaxis verificada.

## v145 — El cliente asignado a una devolución se ve al tiro en todas las listas (solo frontend: app.js, sw.js)
- Tras «Cliente indicado», la lista (al cerrar y volver a abrir, Hoy, Despacho) seguía mostrando la copia guardada sin cliente. Ahora `asignarDevolucionCliente` purga las listas guardadas (`purgarListas`) y la siguiente lectura va al servidor. Solo sintaxis verificada.

## v146 — Aviso de «Registrando cobro…» (solo frontend: app.js, style.css, sw.js)
- Al registrar un cobro («Cobrar a un cliente») o un pago a mano, el botón muestra giro y «Registrando cobro…» / «Guardando…» hasta que termina TODO (guardado y recarga de la lista), y el formulario queda apagado (`.guardando`). Antes el botón volvía a la normalidad apenas respondía el servidor y la lista tardaba en actualizarse sin indicador. Helper `botonOcupado(b, texto)`. Solo sintaxis verificada.

## v147 — Chuleta: Mi DTE la factura como «CHULETA VETADA» y la bodega la despacha como «CHULETA AHUMADA» (requiere pegar APPS_SCRIPT.js COMPLETO)
- Los kilos facturados de chuleta (código 25, «CHULETA VETADA», verificado en el Informe de ventas del 30-09) no se cruzaban con la salida de «CHULETA AHUMADA» de Despacho, y salían como faltante. `CFG.ALIAS_PRODUCTOS` suma `['CHULETA VETADA','CHULETA AHUMADA']` y `CFG.VENTA_EN_KILOS` suma `'CHULETA'` (siempre por kilo). Las ventas de días ya importados se corrigen solas al leer (el alias se aplica en `read_('VENTAS_DETALLE')`). La chuleta vetada de CÁMARA (materia prima) sigue como producto aparte. Solo sintaxis verificada.

## v148 — Gastos se restan otra vez y Caja chica con saldo (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- **Reemplaza v136.** Proceso real: el gasto del día SE DESCUENTA de lo que entrega el vendedor (debe entregar 100, gasto 5 → entrega 95 y cuadra); al otro día la caja chica lo repone y esa reposición se suma a la rendición DEL DÍA DEL GASTO.
- `efectivoEntregar` = efectivo ventas + cobranza − devoluciones − gastos − depósitos (`resumen_`, `getInspeccion.totales.entregar`, `efectivoParaDepositar`, `depositoExceso`). Impresión: línea «(−) Gastos del día» y, si hay, «(+) Repuesto desde caja chica» tras «Efectivo a entregar»; Total rendición = Total detalle (comp: − gastos, + repuesto). Excel: cuadratura «(−) Gastos del día» entra en EFECTIVO A ENTREGAR; línea informativa «Gastos repuestos desde caja chica» (CUAD = 19 filas).
- Hoja CAJA_CHICA (`id, fecha, tipo, fecha_gasto, vendedor, monto, obs, registrado_por, registrado`; `asegurarCajaChica_` la crea sola). Tipo INGRESO (plata que entra al fondo) o REPOSICION (sale hacia la rendición de `fecha_gasto` del `vendedor` responsable del gasto). Saldo = ingresos − reposiciones. `reposDe_(fecha, v)` suma las reposiciones de ese día (si el vendedor rinde con el día anterior suma también la víspera); `totales.reposicion` es informativo y NO cambia lo que entrega el vendedor.
- API `getCajaChica` (lectura; saldo, ingresos, repuesto, `pendientes` = gastos de los últimos 60 días aún no repuestos, movimientos), `guardarCajaChica(token, tipo, {fecha|fechaGasto, vendedor, monto, obs})` (no deja reponer más de lo gastado; avisa si el día del gasto ya está cerrado: la rendición cerrada no cambia salvo que ADMIN la reabra), `borrarCajaChica`. Solo en línea (no van a la cola sin conexión).
- Pantalla `vCajaChica` (grupo Caja → «Caja chica»): saldo, «Anotar plata que entra», «Gastos por reponer» con botón Reponer y movimientos con ×. El conteo de efectivo mantiene su «caja chica» opcional (resta del efectivo a depositar), independiente de este saldo.
- **sw.js estaba vacío desde v133** (el commit daa2bab lo dejó en 0 bytes: no había service worker). Restaurado desde v132 y subido a v148.
- Solo sintaxis verificada; nada probado en Apps Script real ni en el teléfono.

## v149 — Nómina del bodeguero y planilla de inventario editable (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Origen: planilla de inventario del bodeguero (hoja 10/2/2026). `INV_ITEMS` quedó igual a su nómina (16 terminados, 12 cámara, 12 congelados, 18 laminados). Las dos «CARNE MOLIDA» de su planilla son `CARNE MOLIDA 10` y `CARNE MOLIDA 5` (supuesto: 10 % y 5 % de grasa). Productos nuevos se crean con código `?…` (ej. P.LAM de queso crema/mantequilla/untable TONADITA, PECHUGA y FILETILLO SADIA, PULPA ESTRELLA, EMPANADA QUESO CAMARON).
- Migración sola: la primera vez que alguien (no GERENCIA) abre Inventario, `getInventario` trae `nominaPendiente` y el cliente llama `aplicarNominaInventario` (propiedad `NOMINA_INV`=v1): crea los que faltan, ordena y OCULTA (no borra) los que ya no están en la nómina (cámara: pulpa paleta/aurora/seara/ecofrigo, cazuela, carne longa; terminados: arrollado con cuero; congelados: empanada queso 14X24; laminados: gauda/mantecoso/queso crema/mantequilla Huilco). Se vuelven a mostrar desde «Editar planilla».
- PRODUCTOS agrega columnas `orden_inv` y `inv_oculto` (`asegurarColsProductos_`, se corre sola en `valores_`). `productosInv_(conOcultos)` ordena por `orden_inv`.
- Columnas de salida por sección (como su planilla): TERMINADOS = REPROCESO, CONSUMO, CONSUMO EXTERNO, LAMINADO, PATRICIO, OSCAR, AMIR; CONGELADOS y LAMINADOS = OTRAS SALIDAS CON GUIA, CONSUMO, REPROCESO, LAMINADO, PATRICIO, CESAR, JUAN CARLOS; SUPERMERCADO siempre al final (`CFG.DEST_SECCION`, editable: propiedad `INV_DEST`; `invDestinos_()`). `escribirHojaInventario_` arma el encabezado y las fórmulas por sección (`layout(sec)`) y agrega lo usado ese día que no esté en la lista. Los retornos siguen siendo una columna por vendedor y las salidas de vendedores salen de Despacho. `inventarioDia_` devuelve `destinosSec`; la hoja «Otras salidas» de la app muestra las columnas de la sección.
- «Editar planilla» (botón en Inventario; BODEGA/RENDICION/SUPERVISOR/ADMIN; `abrirEditorPlanilla`, API `getConfigInventario` / `guardarConfigInventario`): por sección, ▲▼ para ordenar, renombrar, mover de sección, ocultar/mostrar, agregar producto (`agregarProductoInv`, queda al final) y editar/ordenar/agregar/quitar columnas de salida. Renombrar rompe el enlace del inicial con la hoja anterior solo de ese producto.
- NO se cargaron los saldos de la hoja (eran del 2-oct). Si se quiere partir con esos saldos: `cargarSaldoDesdePlanilla`. Los vendedores de las columnas vienen de USUARIOS (falta crear a MARIO GUTIERREZ si no existe).
- Solo sintaxis verificada; nada probado en Apps Script real ni en el teléfono.

## v150 — La caja chica se saca del efectivo de un día cualquiera (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: la caja chica se elige un día al azar y se toma un monto de todo lo recaudado en efectivo ese día. Ya no es «plata que entra» sin origen: `guardarCajaChica` tipo INGRESO usa `fecha` = el día del que se saca y valida que el monto no supere el efectivo disponible de ese día (`efectivoDiaCC_` = suma de `efectivoEntregar` de los vendedores − lo ya sacado; API `efectivoCajaChica(token, fecha)`). Día cerrado: se permite con aviso.
- El INGRESO de ese día se descuenta de «Efectivo a depositar» (Efectivo del día y hoja EFECTIVO A DEPOSITAR del Excel): `getConteoEfectivo.cajaChica` = `cajaChicaConteo` (valor antiguo del conteo, se conserva) + `cajaChicaDia`. El campo de caja chica del conteo ya no se escribe a mano: es de solo lectura con el botón «Sacar caja chica de este día» (`sacarCajaChica`, el mismo de Caja → Caja chica). Reposiciones de gastos y saldo siguen igual (v148). Solo sintaxis verificada.

## v151 — Fórmulas del archivo de rendición daban #ERROR! (requiere pegar APPS_SCRIPT.js COMPLETO)
- Causa: `Hoja_.escribir` usa `setValues`, que interpreta las fórmulas según el idioma de la planilla creada. En es_CL (coma decimal) el separador de argumentos es «;», así que `=ROUND(B27-C27,2)` (VENDIDO, DIFERENCIA, DIFERENCIA $ de KILOS) y `=IF(D20="","",D20-D19)` (DIFERENCIA de la cuadratura) y los totales que dependen de ellas salían #ERROR!. Las fórmulas sin coma (SUM, sumas y restas) funcionaban.
- Arreglo: `comaDecimal_(ss)` mira `getSpreadsheetLocale()` y, si el idioma usa coma decimal, `formulaLocal_` cambia `,` por `;` (y decimales `1.19` por `1,19`) fuera de comillas antes de escribir. En idiomas con punto decimal no cambia nada. Solo sintaxis verificada; probar abriendo «Ver cómo quedaría».
- Comparación con la planilla manual de Javier Robles del 11-11 (ver respuesta al dueño): faltaba la cobranza de $20.000 (Marcelo Méndez, folio 57449) en la app, la salida de chuleta (21,65 kg) y cazuela (15 kg) en Despacho, el descuento de $27.292 a Gustavo Berrios, y cuenta distinta del precio del costillar (lista 7.000 vs 7.500 manual).

## v152 — Los kilos y devoluciones se valorizan al precio de Mi DTE (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: ayer hubo un descuento y los productos se facturaron a otro precio; la app debe tomar el precio con que se calculó en Mi DTE, no el de lista. **Reemplaza la parte de v121 que usaba el precio de lista.**
- `preciosKg_(detV)` = total facturado / kilos facturados del día (Informe de ventas, sin guías). Devuelve `codigo` (promedio del día) y `vendedor|codigo` (promedio de ese vendedor, porque sus clientes pueden tener otro precio). `kilosDe_` y la hoja KILOS/LIQUIDACIÓN del archivo usan primero `vendedor|codigo`, luego `codigo`. Si ese día no se facturó el producto, queda PRODUCTOS.precio (precio de referencia). `valorDevolucion_(p, cantidad, fecha, origen)` también usa el precio de Mi DTE de ese día (vendedor de la ruta si se sabe).
- La pantalla Precios pasa a ser «precio de referencia» (solo cuando no hubo facturación del producto ese día). Pendiente posible: actualizar PRODUCTOS.precio con la lista de productos de Mi DTE (el dueño debe pasar el archivo). Solo sintaxis verificada.

## v153 — Se quitó la pantalla Precios (solo frontend: app.js, sw.js)
- Pedido del dueño: los precios salen de Mi DTE (v152), así que la pantalla de precios de lista sobra. Se eliminó `vPrecios` y su entrada en el menú (grupo Más). PRODUCTOS.precio queda solo como respaldo cuando un producto no se facturó ese día. Las APIs `listarPrecios`/`guardarPrecios` siguen en el servidor sin uso (inofensivas). Solo sintaxis verificada.

## v154 — Inventario y Despacho muestran todos los productos (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: que se vean TODOS los productos del bodeguero. Inventario: pestaña nueva «Todos» (por defecto) que dibuja una tabla por sección una bajo otra, con título y cantidad de productos; las pestañas por sección siguen. Los filtros y el buscador valen para todas. «Agregar producto» ahora pide la sección (`#npS`). Despacho (Salida y Retorno): la lista parte con todos los productos (`.dt.todos`); el botón «Mostrar solo los productos del día» vuelve a la vista corta. Solo sintaxis verificada.

## v155 — Los productos de Despacho siguen la nómina del bodeguero (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: ajustar los productos a lo que tiene hoy el bodeguero y sacar los Huilco que ya no están. `catalogo()` ya no entrega los productos ocultos de la nómina (`inv_oculto`, los que dejó fuera `aplicarNominaInventario`: Huilco gauda/mantecoso 3X500/4X400/6X200, queso crema y mantequilla Huilco, entre otros) y los ordena como la planilla (`ordenNomina_`: terminados, congelados, laminados por `orden_inv`; lo demás al final). Se mantiene «GAUDA LAM. RIG. 24X500G HUILCO», que sí está en su nómina. Para que valga hay que abrir Inventario una vez (corre la nómina) con el script nuevo pegado. Si falta o sobra otro producto, se oculta/muestra desde Inventario → «Editar planilla». Solo sintaxis verificada.

## v156 — Despacho: buscador y categorías para encontrar los productos (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: que al bodeguero le sea más fácil encontrar los productos en Despacho (Salida/Retorno). Barra fija arriba de la tabla (`#dtool`): buscador «Buscar producto…» (sin tildes, `S.dq`) y chips por categoría (`#dchips`, `S.dcat`: Todos, Productos propios, Cárnicos, Congelados, Lácteos, Laminados…). Al buscar o elegir una categoría se muestran todos los que coinciden (aunque no tengan salida) y se esconden el resto y los títulos vacíos (`.fx`). Enter pasa solo entre los visibles (antes saltaba los «otros productos» en la vista «Todos»). Sin cambios en el servidor.

## v157 — Despacho más delgado (solo frontend: style.css, sw.js)
- Pedido del dueño: filas de producto más delgadas como en Inventario. Bloque final de style.css «Despacho más delgado v157»: campos de 32 px (antes 46–50), letra 15,5, padding vertical 2 px, ícono de devolución de 30 px. Móvil mantiene 2 columnas. Sin cambios en el servidor. Solo CSS.

## v158 — Se quitó «Cargar salida desde la guía» de Despacho (solo frontend: app.js, sw.js)
- Pedido del dueño: la salida se anota a mano. Ya no aparece el botón; el servidor sigue devolviendo `guias` (sin uso).

## v159 — «El tiempo de espera para obtener el candado ha expirado» al registrar un cobro (requiere pegar APPS_SCRIPT.js COMPLETO)
- Causa: `actualizarArchivosAbiertos_` (disparador `calentar`, cada 5 min tras cualquier escritura) y `vistaPreviaRendicion` armaban la planilla de rendición DENTRO de `withLock_`. Generar una Google Sheet tarda decenas de segundos y, con el candado tomado, los guardados de los vendedores esperaban 20 s y fallaban. Ahora ambos arman la planilla SIN candado (solo leen la app y escriben en Drive). `withLock_` espera 30 s. `cerrarRendicion` sigue con candado (necesita ser atómico). **Regla: nada lento (Drive/Sheets) dentro de `withLock_`.**
- Solo sintaxis verificada.

## v160 — Botón «Actualizar borrador» y sin rearmado automático (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: en vez de rearmar el borrador solo, un botón. «Ver cómo quedaría» se llama ahora «Actualizar borrador» (mismo `vistaPreviaRendicion`, mismo archivo). `calentar()` ya no llama `actualizarArchivosAbiertos_` (queda definida, sin uso). Reemplaza la parte «Se actualiza solo» de v107.

## v161 — Despacho: borrar una salida ahora sí la borra (requiere pegar APPS_SCRIPT.js COMPLETO)
- Bug: si el bodeguero anotaba una salida por error y después la vaciaba, `saveDespacho` ignoraba la fila vacía y la salida vieja quedaba guardada; el vendedor figuraba «Retorno 11 de 12» porque el producto fantasma nunca tenía retorno. Ahora, si salida, retorno y unidades quedan todos vacíos, la fila de DESPACHO se elimina (`deleteRows_`). Para arreglar un día ya afectado: abrir ese vendedor, dejar vacío el producto equivocado y Guardar. Solo sintaxis verificada.

## v162 — Informe de ventas con notas de crédito de otro día (solo frontend: app.js, sw.js)
- Caso 11-11: el Informe de ventas del 11 traía NC emitidas el 12 (folios 1425–1427) y Ventas Diarias solo el 11, por lo que «las mismas fechas» fallaba y no aparecía Importar. Ahora `requisitos` ignora las notas de crédito al comparar fechas; las NC con fecha posterior a los días del informe pasan solas al último día (`autoNC`, como hace la encargada) y la tarjeta «Notas de crédito» también lista las que solo vienen en el Informe de ventas (se puede cambiar la fecha de cada una). Solo sintaxis verificada.

## v163 — Salida adicional del vendedor (retiro en fábrica durante el día) (solo frontend: app.js, style.css, sw.js)
- Caso: el vendedor pasa a la fábrica durante el día y avisan por WhatsApp lo que sacó; el bodeguero lo anota como salida del vendedor. Despacho (vendedores reales, no SALA/CONSUMO/distribuidores ni retorno bloqueado) tiene el botón «+ Salida adicional (retiro de fábrica)» (`abrirSalidaExtra`): se busca el producto, se anotan kilos y/o unidades y la hora; se SUMA al campo de salida y se guarda al tiro con `saveDespacho` (sin cambios en el servidor).
- El detalle queda en `DESPACHO.obs` de ese producto como `EXTRA hh:mm +N kg · +N un` (varias separadas por « | »). El cliente ahora envía `obs` en cada guardado (antes el servidor lo vaciaba). La tarjeta «Salidas adicionales de hoy» (`#dxl`) lista lo anotado. Inventario, kilos y liquidación leen el total de `salida`, así que no cambian. Si el bodeguero corrige a mano el total, la lista de EXTRA no se ajusta (es solo informativa). Solo sintaxis verificada.

## v164 — Listado vigente de productos y unidades/packs/cajas (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Origen: planilla «Unidades de venta y conteo» llenada con el bodeguero. Solo se ven los 46 productos vigentes (terminados, congelados, laminados de la nómina); `vigente_(p)` filtra `catalogo()` (Despacho, sugerido) y `productosInv_`. Cámara sigue solo en Inventario. `CFG.NO_VIGENTES` = P.LAM-CERVECERO (no existe). `catalogo().todosProductos` (todo el catálogo) solo sirve para clasificar por categoría al ordenar los informes de Mi DTE.
- `CFG.UNIDADES` (clave = nombre del inventario): `kgUn` (kilos por unidad: arrollados/q. cabeza/jamón sándwich 3, s. cerveza 1,5, mortadelas 2,8, jamón acaramelado/ahumado 2,5; `kgUnidad_` lo usa primero); `modo`: **PACK_ANOTA** (empanadas ×8, sopaipillas ×5, empanada 3X3 ×3: el bodeguero anota PACKS, la app guarda UNIDADES; Despacho e Inventario muestran packs y «= N un»), **PACK_VENTA** (gauda ×3, queso crema ×10, mantequilla 250 ×6 / 125 ×12: Mi DTE vende packs, el bodeguero cuenta unidades; solo la carga sugerida se multiplica por pack), **CAJA** (papas fritas, laminados 150G, verduras M.V: solo rótulo «cajas»). Tapabarriga, chuleta ahumada y cazuela pasan a kilos (`INV_EN_KILOS`).
- Cliente: `catalogo().productos[].pack/modo`; Despacho (`nin`, `aUn` al guardar, `data-pk`, `data-w`), Inventario (`inpt(...,pk)`, `fqU` fuera de `pintar`). El estado y lo guardado siguen en unidades. Salida adicional dice Packs/Cajas según el producto.
- Pendiente: UNTABLE TONADITA sin tamaño de pack; alias del gauda 3X500 de Mi DTE (H01) con GAUDA LAM. RIG. 24X500G HUILCO sin confirmar. Solo sintaxis verificada.

## v165 — Despacho: packs/cajas y unidades lado a lado (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Como los terminados (kilos + unidades), los productos con pack/caja (`conPk`) muestran DOS campos: columna 1 = Packs (o Cajas), columna 2 = Unidades. Uno se guarda (`salida`/`retorno`) y el otro se calcula al escribir (`salidaX`/`retornoX`, no se guarda): PACK_ANOTA/PACK_VENTA guardan UNIDADES (el campo de packs es derivado); CAJA guarda CAJAS (el de unidades es derivado). Escribir en cualquiera actualiza el otro. Se revierte la conversión al guardar de v164 (`aUn` ahora no convierte). Sugerido de PACK_ANOTA también ×pack (queda en unidades). Inventario sigue como v164. Solo sintaxis verificada.

## v166 — Despacho: filas del mismo alto (solo frontend: style.css, sw.js)
- La nota «pack de N un» (`.pkn`) ocupaba una segunda línea y las filas quedaban de distinto alto. Ahora va en la misma línea del nombre y todas las `.dt .pr` miden al menos 44 px. Solo CSS.

## v167 — Cárnicos en su categoría (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Tapabarriga, chuleta ahumada, cazuela, costillar, carne molida 10/5 y mechadas (campestre, cerdo BBQ) salían en Productos propios o Congelados porque PRODUCTOS.categoria no los tenía como CARNICOS. `CFG.CARNICOS` + `categoriaDe_(p)` fuerzan «Cárnicos» en `catalogo()` (Despacho y categorías del orden de informes). No cambia la hoja PRODUCTOS. Para mover otro producto, agregar su nombre del inventario a la lista. Solo sintaxis verificada.

## v168 — «Chuleta ahumada» se muestra como «Chuleta» (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- `CFG.RENOMBRAR` + `nombreVis_()`: Despacho e Inventario muestran «CHULETA»; el nombre interno («CHULETA AHUMADA», alias de «CHULETA VETADA» de Mi DTE) no cambia para no perder lo guardado. Pendiente: el dueño dijo que hay dos tipos de cazuela (faltan los nombres). Solo sintaxis verificada.

## v169 — Despacho en el orden de las planillas de papel (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño con fotos de las planillas de despacho/retorno del bodeguero. `CFG.DESPACHO_PLANILLA` = 3 bloques en el orden del papel: «Productos terminados y cárnicos» (longaniza… jamón ahumado, chuleta, costillar, cazuela), «Congelados y verduras» (choclo, arveja, primavera, poroto verde, sofrito, choclo trozito, empanadas, sopaipillas, pasta choclo, emp. queso 3x3) y «Mechadas, molida, quesos y otros». `despPos_(p)` da bloque y posición; `catalogo().productos[]` sale ordenado y con `grupo`. Lo que no está en la lista va al final de su bloque (tapabarriga, cazuela ahumada, P.LAM-… 150G).
- Cliente: Despacho agrupa por `grupo` (títulos de bloque); los chips de categoría siguen filtrando por `data-cat`. Con servidor viejo (sin `grupo`) agrupa por categoría como antes.
- En el papel hay productos que la app no tiene en Despacho: EMP RAVIOLERA, FILETILLO POLLO, DESHUESADA DE POLLO (y «mantequilla 150gr» se asumió = mantequilla 125gr). Solo sintaxis verificada.

## v170 — Cárnicos en su propio bloque de Despacho (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Pedido del dueño (captura): chuleta, costillar, cazuela, cazuela ahumada y tapabarriga salían al final de «Productos terminados». `CFG.DESPACHO_PLANILLA` ahora tiene 4 bloques: «Productos terminados», «Cárnicos» (chuleta, costillar, cazuela, cazuela ahumada, tapabarriga, mechadas, carne molida 10/5), «Congelados y verduras» y «Quesos y otros». Reemplaza el orden de 3 bloques de v169 (las mechadas y la molida salen en Cárnicos, no con los quesos). Solo sintaxis verificada.

## v171 — Pozo de monedas y caja chica con detalle y gastos propios (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- **Pozo de monedas** (Caja → «Pozo de monedas», RENDICION/SUPERVISOR/ADMIN): las monedas contadas en «Efectivo del día» (suma de `CONTEO_EFECTIVO.monedas` de todos los días, sin la fila GENERAL) entran al pozo; un depósito de monedas lo baja. Hoja POZO_MONEDAS (`id, fecha, tipo (DEPOSITO), monto, banco, operacion, obs, registrado_por, registrado`; `asegurarPozo_` la crea sola). Pozo = monedas contadas − depósitos. API `getPozoMonedas` (lectura, GERENCIA también), `guardarDepositoMonedas(token, {fecha, monto, banco, operacion, obs})` (no deja depositar más de lo que hay) y `borrarDepositoMonedas`. Solo en línea. Pantalla `vPozo`; en Efectivo del día la fila dice «Monedas (van al pozo de monedas)».
- **Caja chica**: «Gastos por reponer» y cada «Reposición de gastos» muestran el detalle de los gastos (concepto, monto, nota) con `gastosDetalle_(fecha, responsable)`. Movimiento nuevo tipo **GASTO** («Anotar un gasto de la caja chica»: en qué se gastó, monto y día; se guarda en CAJA_CHICA con `fecha_gasto` = día del gasto y `obs` = concepto, sin vendedor): baja el saldo. Saldo = ingresos − reposiciones − gastos de la caja (`getCajaChica` devuelve `gastosCaja`). No cambia lo que entrega ningún vendedor.
- Cliente: helper `hojaForm(...)` (hoja con campos) y `detalleGastos`. Solo sintaxis verificada; nada probado en Apps Script real ni en el teléfono.

## v172 — Caja chica con días cerrados y aviso «Guardado ✓» (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Regla: un día cerrado no se mueve. **Caja chica (INGRESO) no se puede sacar del efectivo de un día cerrado** (ya se contó y depositó): error con el mensaje de elegir un día abierto o pedir al ADMIN que reabra. **Reposición de un gasto de día cerrado**: se permite, queda con la fecha en que se hizo y baja el saldo; `reposDe_` ignora las reposiciones hechas después del cierre (`RENDICIONES.cerrado`), así la rendición cerrada y su planilla no cambian.
- Cliente: `listo(txt)` muestra una píldora verde «Guardado ✓ · ya puedes cambiar de pestaña» al terminar cualquier escritura (`escribir1`), «Guardado en el teléfono ✓» si quedó en cola y «Enviado ✓ · todo al día» al sincronizar. Solo sintaxis verificada.

## v173 — Caja chica más pareja y «Ver como…» en burbuja (solo frontend: app.js, style.css, sw.js)
- «Gastos por reponer» en grilla (detalle | monto | botón Reponer, mismo ancho en todas las filas; en celular el botón baja). El botón morado `#probar` es una burbuja de 40 px con ojo (con nombre corto cuando se está viendo como otra persona), semitransparente, para no tapar datos.

## v174 — La burbuja «Ver como…» lleva una letra (A, o la inicial de la persona vista) en vez del emoji (solo frontend: app.js, style.css, sw.js)

## v175 — Aviso «Estás viendo…» más fino y con la fecha bien escrita: «Viernes, 13 de noviembre» (antes «De Noviembre») (solo CSS + sw.js)

## v176 — Otro día: toda la parte de arriba en naranjo (solo frontend: app.js, style.css, sw.js)
- Se revirtió el CSS de v175 (aviso más fino). Queja: arriba del aviso naranjo quedaba una franja blanca (la `.topbar` del computador es transparente). `pintarDia()` alterna `body.otro-dia` cuando el día mirado no es hoy y el CSS pinta la cabecera (`.topbar` en oficina, `#app>header` en vendedor/bodega) en cobre, continua con el aviso «Estás viendo…». Al volver a hoy vuelve a los colores normales.

## v177 — El naranjo de «otro día» queda solo en oficina (solo CSS + sw.js)
- Pedido del dueño: en vendedor/bodega (cabecera café) se veía feo con la cabecera naranja; vuelve a la cabecera café de antes. Solo la `.topbar` de oficina se pinta en cobre con `body.otro-dia` (corrige la franja blanca del computador).

## v178 — Despacho: el pie (kg + Guardar) ya no queda tapado por el buscador (solo CSS + sw.js)
- La barra fija del buscador/categorías (`.dtool`, z-index 6) tapaba parte del pie `.sticky-foot` al coincidir en pantalla. El pie ahora tiene `z-index:9` y fondo blanco opaco.

## v179 — Oficina, otro día: cabecera café con el aviso naranjo debajo (solo CSS + sw.js)
- Pedido del dueño: que se vea como vendedor/bodega. Reemplaza v176/v177: con `body.otro-dia` la `.topbar` de oficina es café (`--ink`) en vez de transparente/naranja; el aviso «Estás viendo…» sigue naranjo justo debajo.

## v180 — Botón para abrir la planilla de rendición que ya existe (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Interpretación de «si ya existe un board hecho, que se pueda ver un botón»: la planilla (borrador o definitiva) del día. API `archivoRendicion(token, fecha)` (sin caché, no genera nada): devuelve `{url, cerrada}` desde RENDICIONES.archivo_url o la propiedad `ARCH_<fecha>`. En Rendición, al abrir la pantalla, si hay archivo aparece la franja con «Abrir archivo» (`enlace(..., quieto)` sin scroll). «Actualizar borrador» sigue siendo lo que regenera.

## v181 — Guardado de detalles y cruce de adelantos en bloque; documentos sin vendedor se asignan solos (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- **Detalle rápido en bloque**: API `guardarDetalleVarios(token, items=[{fecha, folio_key, pagos}])` (máx. 100): un solo `withLock_`, una lectura de DOCUMENTOS/PAGOS/DESCUENTOS, y UNA escritura por tabla (`escribirCols_` para el estado). Misma validación que `guardarDetalle` (sin descuentos); devuelve `resultados[]` en orden, un folio con error no frena a los demás. Cliente: `procesarCola` manda hasta 50 folios por llamada (antes uno por uno) y `sincronizar` agrupa los `guardarDetalle` pendientes sin descuento. Si el servidor responde «desconocida» cae a uno por uno (`COLA_UNO`); si se corta internet, cada folio vuelve a la cola del teléfono.
- **Cruce de adelantos**: `cruzarAdelantos_` indexa descuentos y anulaciones una vez (antes `anulacionesDe_` por cada adelanto) y aplica todos juntos con `aplicarAdelantos_` (borrar/agregar PAGOS y marcar DOCUMENTOS en una escritura) y actualiza ADELANTOS con `escribirCols_`. `aplicarAdelanto_` (uno solo) queda para `aplicarAdelantoConNC`.
- **Terminal cambiado a mano**: si se edita `USUARIOS.terminales` en la planilla (p. ej. NARANJOT11 → Mario Gutierrez), los documentos ya importados seguían «sin vendedor». `reasignarSinVendedor_()` asigna los documentos y líneas de días NO cerrados sin vendedor cuyo terminal ya tiene dueño; corre en cada `importarDTE`, con la API `reasignarSinVendedor` y sola al abrir Rendición si hay «Documentos sin vendedor» (una vez por minuto). Días cerrados no se tocan.
- Solo sintaxis verificada; nada probado en Apps Script real.

## v182 — Módulos Supermercados y Distribuidores (solo lectura; requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pantallas «Supermercados» y «Distribuidores» (grupo Ventas; RENDICION/SUPERVISOR/ADMIN y GERENCIA). Versión 1 de mirar, no registran nada. Período: 7/30/90 días, este mes, mes pasado. Muestran: venta neta (NC restan), documentos, clientes, ticket, deuda de hoy y vencida (de `saldosClientes_`), kilos facturados contra lo despachado, forma de pago de lo ya detallado, tabla por cliente (con sus documentos desplegables y chip Al día / Debe / Vencido), productos comprados y salidas de Despacho.
- API `getCanal(token, canal, desde, hasta)` (canal `SUPERMERCADOS` | `DISTRIBUIDORES`; en `LECTURAS_`, caché por versiones de `TABLAS_KPI_`). `canalDeDoc_`: supermercados = terminal `SUPERMERCADO`; distribuidores = terminal `BODEGA` y RUT en `CANAL_DIST_RUTS_` (Pichihuillinco, Patricio Montes, Juan Carlos Silva, César Campos, Oscar Lagos, Anba, AAMF) o nombre en `CANAL_DIST_NOMBRES_` (incluye Amir). Para sumar un distribuidor nuevo, agregar su RUT (sin DV) o parte del nombre. Despacho: supermercados = vendedor SUPERMERCADOS/DISTRIBUIDOR; distribuidores = `DIST:<nombre>`.
- Cliente: `vCanal(m, canal)` (app.js, al final). Pendiente según lo que pida el dueño: metas/pedidos, precios especiales, estado de cuenta imprimible, cobranza desde aquí.
- Solo sintaxis verificada; nada probado con datos reales.

## v183 — Distribuidores se rinden como un vendedor cada uno (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: en Resumen solo salían vendedores; supermercados y distribuidores deben rendirse igual. Supermercados ya era el usuario SUPERMERCADOS (aparece si tiene movimiento). Los distribuidores iban dentro de SALA: ahora `docsDelDia_` reasigna (en memoria, sin tocar la hoja) los documentos del terminal BODEGA cuyo cliente es distribuidor (`canalDeDoc_`) al usuario virtual `DIST:<NOMBRE>` (`vendedorRend_`/`distNombre_`, por `CFG.DISTRIBUIDORES`; si no calza, `DIST:OTROS`). Es la misma clave que usa Despacho, así salida/retorno y kilos cuadran.
- `rendidores_(docs)` = vendedores + usuarios virtuales; lo usan `resumen_` (cada fila trae `nombre`), `getInspeccion` y el archivo de rendición (hoja con el nombre «Distribuidor X»; kilos con `remapDetV_`, que pasa a las líneas del Informe de ventas el vendedor del documento). Cliente: `nomR(v)` muestra el nombre en las tarjetas del Resumen; «Detallar ›» abre Mis folios con ese distribuidor.
- Las pantallas de solo lectura de v182 (Supermercados / Distribuidores) se mantienen como análisis. Pendiente: Cobranza/Efectivo/Depósito registrados a nombre de un distribuidor (hoy se registran con el vendedor que entra); solo sintaxis verificada.

## v184 — Resumen por categoría y tarjetas simples (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: el Resumen se veía muy cargado. Ahora `vResumen` separa en secciones (`GRUPOS_RES`): Vendedores, Supermercados, Distribuidores y Venta en bodega y consumo. Cada tarjeta (`cardRes`, `details.vcard.rs`) muestra solo nombre, Venta, Efectivo a entregar, Crédito y chips de estado (por detallar / falta-sobra / kilos). Al abrirla sale el detalle de siempre y el botón «Ver detalle completo ›» (`abrirVendedor`). `difCls` pasó a `difClsR(v, r)`.

## v185 — Tarjetas del Resumen más parejas (solo frontend: app.js, style.css, sw.js)
- La etiqueta «Efectivo a entregar» saltaba de línea y desalineaba las tres cifras; ahora dice «A entregar» y las etiquetas/cifras van en una sola línea (`.rs3`).

## v186 — Tarjeta del Resumen: simple y abre el detalle de siempre (solo frontend: app.js, style.css, sw.js)
- Reemplaza la parte «se abre en la misma tarjeta» de v184: la tarjeta (`cardRes`) ya no se despliega; muestra nombre, Venta, A entregar, Crédito y chips, y al tocarla abre `abrirVendedor` (el detalle completo, con kilos, efectivo contado, etc.) como antes. El detalle grande queda en esa ventana, en la inspección impresa y en el archivo de rendición.

## v187 — Resumen: cada categoría es un bloque con color propio (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: se veía saturado y las categorías se enredaban. `GRUPOS_RES` = [título, filtro, clase `g1..g4`, ícono]; cada grupo es `section.gsec` con cabecera (ícono, nombre, N rendiciones, folios por detallar, «Venta del grupo») y fondo propio (cobre vendedores, azul supermercados, verde distribuidores, violeta bodega); las tarjetas son blancas con franja de color a la izquierda. Solo CSS/HTML, sin animaciones (v83).

## v188 — Resumen: encabezados de categoría livianos (solo frontend: app.js, style.css, sw.js)
- Reemplaza el estilo de v187: el `<header>` de cada `section.gsec` heredaba el fondo café del `header` global (bloque oscuro). Ahora es `header.gh` con `position:static`, sin fondo, punto de color (`.gdot`), título, cantidad y «Venta del grupo» a la derecha, y una línea del color del grupo debajo. Sin emojis ni fondos de color; las tarjetas siguen blancas con franja de color. Lección: no usar la etiqueta `header` sin resetear fondo/sticky (ver también `.dksec>header`).

## v189 — Resumen: el total del grupo se veía en un cuadro café (solo frontend: app.js, style.css, sw.js)
- La clase `.gtot` ya existía (tarjeta café de totales); el total de cada categoría pasó a `.gsum`. Antes de nombrar una clase nueva, buscarla con grep en style.css (pasó también con `.dvc`, `.seg`, `.pasos`).

## v190 — Ficha del vendedor (`abrirVendedor`) simple y compacta (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: «no tanto detalle, más simple y más compacto». Arriba solo: Efectivo a entregar (una línea de cuenta), Venta, Crédito, Transferencias (total), cheques de cobranza y Efectivo contado (cuadra/falta/sobra). Todo lo demás son `details.dpl` plegados con resumen en una línea (`plg(k, titulo, resumen, inner)`): Por día, Cuenta del efectivo, Folios (abierto solo si hay por detallar), Diferencia de kilos, Transferencias por banco, Cheques, Cobranza, Gastos y Depósitos. El estado abierto/cerrado se conserva al cambiar el filtro de folios (`ab`). La inspección impresa y el Excel no cambian.

## v191 — Resumen: «Por categoría» y títulos de categoría más notorios (solo frontend: app.js, style.css, sw.js)
- El título de la pantalla pasa de «Por vendedor» a «Por categoría». Títulos de grupo 23 px en negrita, punto de 16 px, línea de 3 px y más aire entre categorías (40 px).

## v192 — Clasificación solo por cliente; supermercados no se rinden (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- La lista de la empresa (`Clientes_no_de_ruta.xlsx`, 38 clientes que NO son de ruta: 8 supermercados, 7 distribuidores, 23 venta en bodega) manda. Servidor: `CLI_TIPO_` (RUT sin DV → [S|D|B, nombre, tarjeta]) y `tipoCliente_(d)` (por RUT, luego razón social exacta); cliente: `CLIENTES_TIPO` (misma lista). Se quitaron las reglas por nombre (`CANAL_DIST_*`, `SUPERMERCADOS`, `DISTRIBUIDORES`) y el supuesto "boleta de oficina = distribuidor": lo que no está en la lista y sale de oficina es venta en bodega (Amir ya no es distribuidor). Para sumar o mover un cliente hay que editar `CLI_TIPO_` (servidor) y `CLIENTES_TIPO` (app.js).
- Terminales reales: los NARANJOT# son siempre de vendedores (T1 Parada, T2 Aguilera, T7 Muñoz, T10 Javier Robles, T11 Mario Gutiérrez; T6 y T9 ya no existen: hay que dejar cada terminal en su usuario desde Usuarios). Mi DTE NUNCA emite con terminal SUPERMERCADO ni BODEGA: esos los pone la app al importar según el cliente.
- `canalDeDoc_` solo mira documentos de oficina/bodega (terminal vacío, BODEGA, SUPERMERCADO, DESKTOP*, PC-*, OFICINA); un NARANJOT# nunca cambia de dueño. `vendedorRend_`: distribuidor → `DIST:<tarjeta>`; supermercado → SUPERMERCADOS.
- Distribuidores con tarjeta propia: ANBA, CESAR, AAMF, PATRICIO, JUAN CARLOS, OSCAR, PICHIHUILLINCO (agregados ANBA/AAMF/PICHIHUILLINCO a `CFG.DISTRIBUIDORES`, por eso salen también en Despacho). AMIR y CHILOE siguen en Despacho/inventario. "Otros distribuidores" solo queda para un distribuidor de la lista sin tarjeta.
- Supermercados NO se rinden: `NO_REND_`; `rendidores_` y `docsDelDia_` los excluyen (ya no hay grupo Supermercados en el Resumen ni folios por detallar). Despacho y las pantallas Supermercados/Distribuidores (`getCanal`) siguen igual.
- Crédito de supermercados: `saldosClientes_` toma todo lo facturado a un supermercado como crédito (factura/boleta = deuda; nota de crédito = abono) y lo devuelve aparte (`supermercados`, `totalSuper`); NO entra en `clientes` ni en `total`. Saldos clientes tiene dos botones (Clientes / Créditos de supermercados, `S.salSup`). Se cobran con Cobranza como cualquier cliente (`porCobrar` los incluye para oficina con `supermercado:true`). Sin probar en Apps Script ni en el teléfono; solo sintaxis.

## v193 — Clientes fuera de la lista quedan «Sin clasificar» (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Pedido del dueño: los clientes de oficina que no están en la lista (p. ej. Supermercado Ibacache, Doble-V, Catricheo, Newen Tour…) no se categorizan todavía: antes caían en venta en bodega. Ahora `vendedorRend_` los manda al usuario virtual `SIN_CLASIFICAR` («Sin clasificar», grupo gris propio en el Resumen, `GRUPOS_RES` g5). Excepción: la boleta al público (RUT 66666666 / «CLIENTE BOLETA») sin terminal NARANJOT# SÍ es venta en bodega (`esBoletaGenerica_`). Guías no se tocan. Los NARANJOT# nunca se reclasifican (`esOficina_`).
- Pendiente (decidir con el dueño): qué hacer con esos clientes (agregarlos a `CLI_TIPO_`/`CLIENTES_TIPO`) o una pantalla para clasificarlos desde la app. Solo sintaxis verificada.

## v194 — «Debe entregar» no cambia con los gastos; «Falta reponer gastos» (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Circuito explicado por el dueño: debe entregar $230.000, gasto $30.000 cubierto con la plata de la ruta → entrega en mano $200.000 (cuadra con el conteo). Al otro día la caja chica repone los $30.000 y se suman a la rendición del día del gasto (entregado 230.000).
- Servidor: `efectivoEntregar` sigue siendo lo que se entrega en mano (después de gastos; lo usan conteo, depósitos y caja chica). Nuevos: `debeEntregar` = efectivoEntregar + gastos (resumen_ y getInspeccion.totales), `gastoPorReponer`/`porReponer` = gastos − reposición (≥0). Excel: cuadratura rotulada «(−) Gastos (cubiertos con la plata de la ruta)», «EFECTIVO A ENTREGAR (en mano, después de gastos)» y «Falta reponer gastos desde caja chica (repuesto: $X)». Sin cambio de filas.
- App: tarjeta del Resumen «Debe entregar» + chip ámbar «Falta reponer gastos $X»; ficha del vendedor y cuenta del efectivo: Debe entregar → − Gastos → = Entrega en mano; impresión: «Debe entregar», «(−) Gastos», «Entrega en mano», «(+) Repuesto», «Falta reponer gastos» (el Total rendición no cambia). Solo sintaxis verificada.

## v195 — La caja chica se saca con el detalle de billetes y el efectivo a depositar queda por billete (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- Pedido del dueño: la caja chica saca billetes concretos del efectivo contado; «Efectivo a depositar» debe verse con ese detalle. CAJA_CHICA agrega columnas `b20000,b10000,b5000,b2000,b1000` (cantidades; `asegurarCajaChica_` las crea sola en la hoja existente). `guardarCajaChica(token,'INGRESO',{fecha, billetes:{20000:n,…}, obs})`: el monto es la suma de billetes×valor; exige que ese día haya conteo guardado y que lo sacado no supere, por tipo, lo contado menos lo ya sacado (`efectivoDiaCC_` devuelve `billetes` disponibles, `contados`, `contado`; `ccBilletesDia_`, `billetesContadosDia_`). Ya no se acepta un INGRESO solo por monto; los antiguos se conservan (la caja chica sin detalle se resta del total y sale aparte).
- App: «Sacar caja chica» (`sacarCajaChica`) pide el monto por tipo de billete (como el conteo) con lo disponible; Efectivo del día muestra la tabla Billete | Contados | Caja chica | A depositar (`getConteoEfectivo.cajaChicaBil`); hay que guardar el conteo antes de sacar. Caja chica → Movimientos muestra los billetes de cada retiro. Excel: hoja EFECTIVO A DEPOSITAR trae «BILLETES A DEPOSITAR (contados − caja chica)» por tipo. Solo sintaxis verificada.

## v196 — «Anotar un folio»: sin tipo elegido y con nota de crédito (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: una vez anotó una factura como boleta. Boleta/Factura ya NO vienen marcadas (ni se recuerda el último tipo): hay que elegir cada vez («Elige si es Boleta o Factura.»). La forma de pago tampoco viene elegida.
- Nuevo «+ Lleva nota de crédito»: se anota el monto de la NC al tiro; los pagos deben sumar total − NC (si la NC es el total, no hay pago). Se guarda como una línea `NOTA_CREDITO` en `pagos` del adelanto (`FORMAS_ADELANTO_` la acepta, máx. una; sin banco), así al cruzar con Mi DTE (`aplicarAdelantos_`) queda en PAGOS y aparece en «Notas de crédito» por emitir (v127). `formaAdel_(ls)` saca forma/banco del pago principal; `listarAdelantos` devuelve `nc`; la lista y los pendientes sin conexión muestran «con nota de crédito $X». Sin cambios de firma ni de cola.
- «Anular folio» (`abrirAnulacion`) mantiene su propio valor por defecto. Solo sintaxis verificada.

## v197 — «Anotar un folio» en 3 pasos (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: más didáctico. Hoja con tres tarjetas numeradas (1 ¿Qué documento emitiste? · 2 Número y monto, con «+ Lleva nota de crédito» · 3 ¿Cómo pagó el cliente?), botones grandes tipo ficha (`.adt`, `.adp`, `.adh`) y cada paso se marca con ✓ verde al completarse (`pasos()`). Mismos ids y lógica de v196; el banco de la transferencia pregunta «¿A qué banco?». Solo sintaxis verificada.

## v198 — «Anotar un folio» más visual (solo frontend: app.js, style.css, sw.js)
- Mismo diseño de 3 pasos de v197 (el dueño lo aprobó); cada botón de documento y de forma de pago lleva un ícono grande arriba del texto (`ICO_AD`, SVG de línea) y el elegido se pinta cobre sólido con texto e ícono blancos. Los bancos de la transferencia quedan como botones bajos en fila. Solo sintaxis verificada.

## v199 — «Anotar un folio» más compacto (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: la hoja era muy alta. Botones de 44 px con el ícono a la izquierda del texto (antes 84 px con el ícono arriba), tarjetas de paso con menos relleno, textos más chicos y una sola línea de introducción. Mismo diseño de 3 pasos. Solo sintaxis verificada.

## v200 — «Anotar un folio» con letra más grande (solo frontend: style.css, sw.js)
- Pedido del dueño: mismo tamaño de hoja pero letra mayor (títulos de paso 17 px, botones 17 px, campos 17 px). Solo CSS.

## v201 — Retorno vacío = 0 (solo frontend: app.js, sw.js)
- El bodeguero no anota los ceros; el producto con salida y retorno vacío figuraba «sin retorno registrado» (y bloqueaba la alerta de kilos). Ahora, al Guardar en el paso Retorno (y si el retorno no está bloqueado), todo producto con salida > 0 y retorno vacío se guarda con retorno 0 (y unidades 0 si usa unidades). Solo sintaxis verificada.

## v202 — Cobranza: filtro por vendedor (solo frontend: app.js, sw.js)
- En «Cobrar a un cliente» (oficina: RENDICION/SUPERVISOR/ADMIN; el vendedor ya ve solo lo suyo) hay un selector «Todos los vendedores» sobre el buscador (aparece si hay más de un vendedor con deuda). Al elegir uno quedan solo los clientes con facturas de ese vendedor, con sus facturas y deuda recalculadas; el buscador sigue funcionando sobre eso. El vendedor de cada factura viene de `porCobrar` (`facturas[].vendedor`, nombre). Solo sintaxis verificada.

## v203 — Usuario de reemplazo (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Rol `REEMPLAZO` (se crea en Usuarios con su RUT/correo y clave propia; no lleva terminales). Al entrar elige «¿A quién reemplazas hoy?» (`pantallaReemplazo`, API `vendedoresReemplazo`) y `reemplazarA(token, vendedor, fecha)` le abre una sesión COMO ese vendedor: ve y registra con sus datos y todo queda a nombre del vendedor (cuenta en su rendición, `registrado_por` = vendedor).
- Constancia de quién lo hizo: hoja REEMPLAZOS (`id, fecha, reemplazo, vendedor, inicio`; `asegurarReemplazos_` la crea sola) y Logger. «Avance de vendedores» (`getAvance`) muestra el chip «Reemplazo: <nombre>» en el vendedor reemplazado ese día. No cambia los «Registró» de cada fila (siguen mostrando al vendedor).
- Para cambiar de vendedor o volver a su propio usuario: burbuja `#probar` (mismo mecanismo de «Ver como…», guarda la sesión original en `rn_admin`). Sin pruebas en teléfono; solo sintaxis verificada.

## v204 — El reemplazo solo elige vendedores de ruta (requiere pegar APPS_SCRIPT.js COMPLETO)
- `vendedoresReemplazo` y `reemplazarA` excluyen los usuarios de `CFG.DESTINO_DE_VENDEDOR` (SUPERMERCADOS, SALA/«Venta en bodega», DISTRIBUIDOR, CONSUMO). Solo servidor.

## v205 — La limpieza conserva también CLIENTES (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: los clientes («la conciencia de la app») no se borran. `LIMPIEZA_CONSERVAR` = USUARIOS, PRODUCTOS y CLIENTES (razón social por RUT y alias). `limpiarPruebas` sigue vaciando todo lo demás, incluido CREDITOS_CARGA (el control de créditos se vuelve a subir). Solo servidor; sintaxis verificada.

## v206 — Aviso «Listo» de Importar se veía flotando encima de la pantalla (solo frontend: app.js, style.css, sw.js)
- Bug: el aviso verde del panel de importación (v117) usaba la clase `.listo`, que desde v172 es la píldora flotante «Guardado ✓» (`position:fixed`), y quedaba montado sobre la tabla de terminales. Ahora el del panel es `.implisto`. Otra vez el mismo error de nombre de clase repetido: antes de crear una clase, `grep` en style.css.

## v207 — Cliente de la boleta (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Mi DTE trae las boletas genéricas («CLIENTE BOLETA», RUT 66666666). Ahora se puede indicar a quién corresponde, opcional y solo en boletas:
  - **Anotar un folio** (`abrirAdelanto`): al elegir Boleta aparece «+ Indicar a quién corresponde la boleta (opcional)»; `elegirClienteBoleta` abre un buscador sobre `listarClientes` (nombre o RUT, o «Usar «…»» si no está). `adelantarFolio(token, fecha, tipo, folio, monto, pagos, vendedor, cliente, rut)` y `adelantarVarios` (items con cliente y rut en las posiciones 6 y 7) lo guardan en ADELANTOS (columnas nuevas `cliente`, `rut`; `asegurarAdelantos_` las agrega sola). Al cruzar con Mi DTE (`aplicarAdelantos_`/`aplicarAdelanto_` → `ponerClienteBoleta_`) el documento queda con ese cliente/RUT si es boleta genérica.
  - **Detalle del folio** (rápido y completo): si el documento es boleta genérica (`esBoletaGen`) sale «+ Indicar a quién corresponde la boleta»; llama a `asignarClienteDoc(token, folio_key, cliente, rut)` (VENDEDOR solo las suyas, oficina todas; solo boletas; día cerrado no). Escribe cliente/RUT en DOCUMENTOS, así Saldos, Cobranza, impresión y archivo de rendición lo muestran; importar de nuevo no lo pisa (solo agrega folios nuevos). Solo en línea (no va a la cola sin conexión; el de «Anotar un folio» sí).
- Una boleta a crédito con cliente real queda en Saldos de ese cliente (por RUT si lo trae la lista). Sin probar en Apps Script ni en el teléfono; solo sintaxis verificada.

## v208 — Cobranza: ver todos los clientes (solo frontend: app.js, sw.js)
- «Cobrar a un cliente» mostraba solo los 8 con más deuda (el resto solo salía buscando). Ahora, bajo esos 8, el botón «Ver todos los clientes (N)» muestra la lista completa (ordenada por deuda); respeta el filtro por vendedor y la búsqueda. Solo sintaxis verificada.

## v209 — «Indicar a quién corresponde la boleta» ya no dice «(opcional)» (solo frontend: app.js, sw.js)

## v210 — Pack de venta en la empanada de queso 3X3
- Empanada queso 3X3 (EMP MED LUNA QUESO GRANEL 3X3 9KG, pack de 3 un): pasa de PACK_ANOTA a PACK_VENTA: el bodeguero anota UNIDADES y al lado se ve «= N pack» (Despacho ya tenía la columna Packs; Inventario ahora muestra «= N pack» en vivo bajo cada campo y «(N packs)» en los totales). Requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js. Solo sintaxis verificada.

## v211 — Cámara sin decimales «,00» en Inventario (solo frontend: app.js, sw.js)
- Los kilos de cámara se muestran sin ceros de más (92 en vez de 92,00; 92,5 si hay decimales reales). Solo sintaxis verificada.

## v212 — Cámara de carnes en unidades (requiere pegar APPS_SCRIPT.js COMPLETO y subir sw.js)
- Pedido del dueño: cambiar kg por unidad en la cámara. Solo `unidadInv_` devuelve UN para CAMARA (rótulo «un.» en Inventario); `SECCIONES_INV` y PRODUCTOS.unidad siguen en KG, así que nada fuera del inventario cambia. Cámara no sale en Despacho, así que no hay conversión kg↔un; los valores ya guardados se leen igual. Solo sintaxis verificada.

## v213 — Empanada queso 3X3 sin conversión de pack (requiere pegar APPS_SCRIPT.js COMPLETO)
- Se quitó `EMPANADA QUESO 3X3` de `CFG.UNIDADES` (v210): el bodeguero cuenta cajas y lo que escribe es lo que queda (3 → 3, no 9). Vuelve a ser un producto UN normal, una sola columna Unidades, sin «pack de 3 un». Solo sintaxis verificada.

## v214 — Pestaña «Helados» en Bodega (solo frontend: app.js, sw.js)
- Pestaña provisoria `helados` (`vHelados`) en la barra de BODEGA con el texto «Inventario helados»; el listado de productos lo entregará el dueño. Solo sintaxis verificada.

## v215 — Inventario de helados (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Helados Kreems/Maca (27 productos, cajas) desde la planilla INVENTARIO_HELADOS.xlsx. **No tiene relación con el DTE ni con Despacho**: todo se anota a mano. Pestaña «Helados» (BODEGA) / «Inventario helados» (oficina, grupo Bodega; GERENCIA solo mira). `vHelados` + `formHelados` en app.js.
- Hoja HELADOS_MOV (`id, lote, fecha, tipo INICIAL|INGRESO|SALIDA|AJUSTE, codigo, cantidad, documento, obs, registrado_por, registrado`; `asegurarHelados_` la crea sola y la siembra: stock inicial del 5-oct y un lote `HIST` con las ventas hasta el 25-nov, de modo que el stock queda igual al final de la planilla, 757 cajas). Catálogo fijo en `HELADOS_ITEMS_` (código, nombre, categoría, inicial, final): para agregar un producto hay que editarlo.
- Stock = inicial + ingresos + ajustes − salidas. API `getHelados` (BODEGA/RENDICION/SUPERVISOR/GERENCIA), `guardarHelados(token,{tipo,fecha,documento,obs,items:[{codigo,cantidad}]})` (un lote = una factura recibida, guía/venta o conteo; la salida no puede superar el stock; en AJUSTE la cantidad lleva signo y la app la calcula como conteo − stock) y `borrarHelados(token, lote)` (no borra INI/HIST). Solo en línea, sin cola.
- Indicadores: vendido, por semana (desde `HELADOS_DESDE_` = 5-oct), «Alcanza» = stock ÷ ritmo semanal, semáforo por % de venta (verde ≥5 %, amarillo ≥2 %, rojo), ranking y aviso «se acaban pronto» (≤3 semanas, no rojos). Probado el servidor con mocks (stock, salida, error por exceso, ajuste, borrado); frontend solo sintaxis.
- Diferencia menor: la planilla da 1.255 cajas vendidas y la app 1.273 porque la planilla resta las NC de la venta y aquí quedan como salida neta del stock.

## v216 — Helados: solo stock (solo frontend: app.js, sw.js)
- Pedido del dueño: nada de ventas, ritmo, semáforo ni ranking. `vHelados` muestra solo el stock por producto (cajas), con filtro por categoría, buscador, los 3 botones (Entró / Salió / Contar stock) y los movimientos anotados. El servidor (`getHelados`) sigue devolviendo vendido, semáforo, etc. sin uso.

## v217 — Rol STOCK: consulta de stock de producto terminado y cámara de carnes (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Rol `STOCK` («Consulta de stock», se crea en Usuarios; en `ROLES_VALIDOS`). Solo lectura: ve únicamente la pantalla Inventario en «Ver stock» y solo las secciones TERMINADOS y CAMARA (`getInventario` filtra `secciones` y `filas` en el servidor; las demás funciones lo rechazan). Sin «Editar planilla», sin «Planilla del día», sin migración de nómina; usa `body.solo-leer`. `login` le precarga `getInventario`. Helper `LEE_INV()` (GERENCIA o STOCK). Solo sintaxis verificada.

## v218 — Helados: entradas, salidas y conteo en la tabla, como el inventario (solo frontend: app.js, sw.js)
- Pedido del dueño: anotar como en las otras planillas. `vHelados` es una tabla con Producto | Hay | Entra | Sale | Conteo físico | Quedará (en vivo); arriba Día y N° de factura/guía (opcional; si falta se guarda «Sin documento»). Un solo Guardar manda hasta tres lotes (`INGRESO`, `SALIDA`, `AJUSTE` = conteo − (hay + entra − sale)) con `guardarHelados`. Se quitaron los 3 botones y `formHelados`. Servidor sin cambios. Solo sintaxis verificada.

## v219 — Helados: casilla «Entrada de fábrica» (solo frontend: app.js, sw.js)
- Columna nueva aparte de «Entra»: se guarda como un INGRESO propio con documento «Entrada de fábrica» (así se distingue en Movimientos). Suma al «Quedará». Servidor sin cambios.

## v220 — Segunda casilla «Entrada de fábrica» en el Inventario (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: otra casilla «Entrada de fábrica» aparte de «Entra de fábrica» en Contar y anotar (la v219 de helados fue un malentendido; esa columna queda sin uso importante). Se guarda como INGRESO en INVENTARIO_MOV con `destino = 'FAB2'` (clave distinta). `inventarioDia_` devuelve `ingreso2` y lo suma al teórico/final; `guardarInventario` acepta `ingreso2`. «Ver stock» y la planilla Excel muestran «Entró» = ingreso + ingreso2. Solo sintaxis verificada.

## v220 — Segunda casilla «Entrada de fábrica» en el Inventario (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: otra casilla «Entrada de fábrica» aparte de «Entra de fábrica» en Contar y anotar (la v219 de helados fue un malentendido). Se guarda como INGRESO en INVENTARIO_MOV con `destino = 'FAB2'` (clave distinta). `inventarioDia_` devuelve `ingreso2` y lo suma al teórico/final; `guardarInventario` acepta `ingreso2`. «Ver stock» y la planilla Excel muestran «Entró» = ingreso + ingreso2. Solo sintaxis verificada.

## v221 — Botón «Ver borrador» arriba en Rendición (solo frontend: app.js, sw.js)
- Si ya existe la planilla del día, el aviso con el botón «Ver borrador» (o «Abrir archivo» si está cerrada) sale arriba, bajo el título, en vez de al final de la pantalla. Solo sintaxis verificada.

## v222 — Folios anotados: vista aparte, edición, cruce por N° de folio y margen de $500 (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, style.css, sw.js)
- La lista de anotados salió de la hoja «Anotar un folio» (ahora solo muestra un resumen y «Ver anotados ›»): pantalla `abrirAnotados` (Hoy → «Anotados», Mis folios → «Ver anotados»), con filtro (todos / para revisar / esperando / detallados), «Volver a cruzar con Mi DTE», Editar, Quitar y «Registrar $X como nota de crédito».
- **Editar** un anotado (no APLICADO): `abrirAdelanto(vend, alCerrar, edit)` precarga tipo, folio, monto, NC, pagos y cliente; guarda con API `editarAdelanto(token, id, tipo, folio, monto, pagos, cliente, rut)` (conserva id/fecha/vendedor, vuelve a ESPERANDO y recruza). Solo en línea.
- **El cruce se rige por el N° de folio**: `docDeAdelanto_` busca primero tipo+folio y si no, el mismo folio con otro tipo (prefiere el mismo vendedor; ignora NC y guías). Si el tipo difiere se detalla igual y el adelanto toma el tipo de Mi DTE (nota informativa). `listarAdelantos` y `aplicarAdelantoConNC` usan lo mismo; `listarAdelantos` devuelve también `pagos` y `rut`.
- **Margen de monto** `CFG.TOLERANCIA_ADELANTO` = 500: hasta $500 de diferencia se aplica sola con el monto de Mi DTE (la diferencia se ajusta en el pago más grande que no sea NC). Sobre $500 queda REVISAR; si lo anotado es MAYOR que Mi DTE la nota avisa «revisa si se cobró de más».
- Solo sintaxis verificada; nada probado en Apps Script ni en el teléfono.

## v223 — Avance de vendedores: la tarjeta se toca y abre la ficha (solo frontend: app.js, style.css, sw.js)
- En el Resumen, cada tarjeta de «Avance de vendedores» abre `abrirVendedor(usuario)` (folios detallados/por detallar, formas de pago, quién detalló, cobranza, gastos). Solo sintaxis verificada.

## v224 — Avance de vendedores: la tarjeta abre los folios anotados (solo frontend: app.js, sw.js)
- Corrige v223: al tocar la tarjeta de un vendedor en «Avance de vendedores» se abre `abrirAnotados(usuario)` (los folios que adelantó ese día: estado, Mi DTE, editar/quitar), no la ficha de rendición. Solo sintaxis verificada.

## v225 — Avance de vendedores: también se ve la cobranza, gastos y depósitos (solo frontend: app.js, sw.js)
- La hoja «Folios anotados» (`abrirAnotados`), que abre la tarjeta del vendedor en Avance, ahora muestra debajo de los folios la cobranza (cliente, RUT, folio, forma de pago, monto), los gastos y los depósitos de efectivo del día de ese vendedor, con su total (`getInspeccion`, sin cambios en el servidor). Solo sintaxis verificada.

## v226 — Costillar de cerdo ahumado env. sin hueso en Cárnicos (requiere pegar APPS_SCRIPT.js COMPLETO y subir sw.js)
- Producto nuevo «COSTILLAR DE CERDO AHUMADO ENV. SIN HUESO»: en `INV_ITEMS` (TERMINADOS), `CFG.CARNICOS`, bloque Cárnicos de `DESPACHO_PLANILLA` e `INV_EN_KILOS` (en kilos). `NOMINA_INV_` sube a 'v2' para que la migración lo cree (código `?…`) la próxima vez que se abra Inventario. Si Mi DTE lo factura con otro nombre, agregar un par a `ALIAS_PRODUCTOS`. Solo sintaxis verificada.

## v227 — El costillar sin hueso sale de Productos terminados (requiere pegar APPS_SCRIPT.js COMPLETO y subir sw.js)
- Regla del dueño: «Productos terminados» (inventario) es solo lo que fabrica la fábrica de cecinas. «COSTILLAR DE CERDO AHUMADO ENV. SIN HUESO» pasó de TERMINADOS a CONGELADOS («Congelados y cárnicos») en `INV_ITEMS`; `unidadInv_` lleva en KG los de CONGELADOS que estén en `INV_EN_KILOS`; `NOMINA_INV_` = 'v3' (al abrir Inventario se oculta el de terminados y se crea el de congelados). Sigue en el bloque Cárnicos de Despacho. Pendiente: tapabarriga, chuleta, cazuela y jamones siguen en TERMINADOS (por la nómina del bodeguero); preguntar si también deben salir. Solo sintaxis verificada.

## v228 — Filetillo y pechuga de pollo en Cárnicos (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Productos nuevos «FILETILLO DE POLLO» y «PECHUGA DE POLLO» (caja de 12 un = 3 packs de 4): en `INV_ITEMS` (CONGELADOS, «Congelados y cárnicos»), `CFG.CARNICOS` y el bloque Cárnicos de `DESPACHO_PLANILLA`. `CFG.UNIDADES`: `PACK_VENTA`, pack 4 (el bodeguero cuenta unidades; Despacho muestra también packs). Supuesto: Mi DTE los vende por pack; si se vende por caja, cambiar a pack: 12. `NOMINA_INV_` = 'v4'. No confundir con FILETILLO/PECHUGA SADIA de CAMARA (materia prima). Solo sintaxis verificada.

## v229 — Inventario: columnas «Laminados» y «Reproceso» en Contar y anotar (solo frontend: app.js, sw.js)
- Pedido del dueño: dos celdas a la vista junto a «Entrada de fábrica» (no en cámara). Son las salidas LAMINADO y REPROCESO de «Otras salidas» (`o:LAMINADO`, `o:REPROCESO` en `est.otras`), así que se guardan igual que antes y siguen apareciendo en la hoja «Otras salidas». Sin cambios en el servidor. Solo sintaxis verificada.

## v230 — «Recargar» sin internet ya no borra la copia guardada (solo frontend: app.js, sw.js)
- Caso: vendedor en ruta sin internet apretó recargar y quedó con «No se pudo cargar»: `actualizarTodo` llamaba `olvidarCache(true)` ANTES de pedir el catálogo; sin red fallaba y las pantallas quedaban sin copia. Ahora pide primero el catálogo y solo si responde borra la caché. Pendiente: `ir()` muestra «Revisa tu conexión» ante cualquier error (también del servidor). Solo sintaxis verificada.

## v231 — La sesión ya no se cierra sola (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Caso: vendedor en ruta, sin internet, quedó fuera de la app (el servidor respondió «SESION» —p. ej. tras limpiar sesiones— y el cliente cerraba y no podía volver a entrar sin conexión). Ahora un error `SESION` (salvo «Usuario desactivado») NO llama a `salir`: `sesionVencida()` deja la app abierta con lo guardado en el teléfono, las lecturas salen de la caché (de cualquier edad), lo que se anota va a la cola (`rn_cola`) y la barra roja «Tu sesión venció · toca aquí para ingresar de nuevo» abre `abrirReingreso` (RUT/correo + clave, debe ser la misma persona); al entrar cambia el token, se envía la cola y se refresca. Pantalla de arranque con «Ingresar de nuevo con mi clave». Solo Salir (o usuario desactivado) cierra la sesión.
- Servidor: `SESION_DIAS` 30 → 365.
- Limitación: ingresar de nuevo sí necesita internet; pegar el script y limpiar sesiones aún invalida los tokens, pero ya no deja a nadie fuera. Solo sintaxis verificada.

## v232 — Se sacan PECHUGA SADIA POLLO y FILETILLO SADIA POLLO de la cámara (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Salen de `INV_ITEMS` (CAMARA); `NOMINA_INV_` = 'v5': al abrir Inventario la migración los OCULTA (no borra; se pueden mostrar desde «Editar planilla»). Solo sintaxis verificada.

## v233 — PULPA ECOFRIGO en la cámara de carnes (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Agregado a `INV_ITEMS` (CAMARA, al final); `NOMINA_INV_` = 'v6': al abrir Inventario se crea (o se vuelve a mostrar si ya existía oculto desde v149). Solo sintaxis verificada.

## v234 — Editar la forma de pago de una cobranza (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: si se anotó efectivo y fue transferencia, poder corregirlo. Cada cobro de «Cobrado hoy» / tabla de Cobranza tiene el botón «Editar» (`editarCobranza(r, alGuardar)` en app.js): elegir Efectivo / Transferencia (banco) / Cheque (datos del cheque). Solo en línea; los pendientes `pend_` no se editan.
- Servidor: API `editarCobranza(token, id, {forma, banco, cheque_*})`: cambia solo forma, banco y cheque de esa fila de COBRANZA (monto, cliente y folio no cambian); día cerrado no (ADMIN reabre); el vendedor solo edita lo suyo. Queda en el Logger. Solo sintaxis verificada.

## v235 — Botones Editar / borrar de Cobranza alineados (solo frontend: app.js, style.css, sw.js)
- «Editar» y «×» quedaban de distinto tamaño y desalineados. Ahora van juntos en `.accx` (flex, 34 px de alto), «Editar» es `.cedb` (botón blanco con borde) y «×» cuadrado del mismo alto. Solo sintaxis verificada.

## v237 — Unidades estimadas del inventario se redondean (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: lo que se cuenta en unidades no lleva decimales. En `inventarioDia_`, cuando no se anotaron unidades en Despacho, las unidades estimadas (kilos ÷ `kgUnidad_`) se redondean al entero (antes 31,23). Solo sintaxis verificada.

## v238 — El inventario en unidades usa solo las unidades anotadas (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: Despacho ya permite anotar salida y retorno en kilos Y en unidades, así que el stock en unidades sale de esas unidades, sin dividir kilos. Reemplaza v237: en `inventarioDia_`, si no se anotó `salida_un`/`retorno_un`, cuenta 0 (antes estimaba kilos ÷ `kgUnidad_`). Los kilos siguen alimentando solo la comparación de kilos vs facturado. Si un día no se anotaron las unidades, ese movimiento no baja el stock. Solo sintaxis verificada.

## v239 — Rol STOCK: sin aviso de stock negativo ni «Contar y anotar» (solo frontend: app.js, style.css, sw.js)
- El interruptor `#invm` tenía el atributo `hidden` pero `.seg` lo mostraba igual; ahora `#invm[hidden]{display:none!important}`. El aviso «producto(s) con stock negativo» no se muestra al rol STOCK. Solo sintaxis verificada.

## v240 — Rol STOCK: solo el buscador (solo frontend: app.js, style.css, sw.js)
- Se oculta también el filtro Todos / Con movimiento / Con diferencia (`#invf`) para STOCK. Solo sintaxis verificada.

## v241 — Informe de venta diario del mes (paso 1; requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Objetivo del dueño: que la app arme sola el informe mensual que hoy se hace a mano (ej. NOVIEMBRE_2026.xlsx, «INFORME DE VENTA DIARIO»), que ocupa gran parte de la mañana. Se hace por pasos.
- Historial → tarjeta «Informe de venta diario» (elegir mes, «Generar informe»). API `informeVentaDiario(token, mes)` (RENDICION/SUPERVISOR/GERENCIA/ADMIN): crea o reescribe la Google Sheet «Informe de venta diario <MES> <AÑO>» en `Informe de venta diario/` (id en propiedad `INFVTA_<AAAA-MM>`, misma URL cada vez), hoja «BASE DE INGRESO VENDEDORES» con las MISMAS filas que la planilla manual (bloques en `INF_BLOQUES_`: venta, kilos, folios facturas/boletas, PROPIOS, TERCEROS = venta − propios, RUT facturas/boletas, y el mes pasado), una columna por día hábil (sábado/domingo solo si hubo venta), Acumulado (AD) y NOTA DE CREDITO (AF).
- Líneas: T1..Tn = vendedores con terminal NARANJOT# ordenados por número (`infLineas_`), Supermercado = terminal SUPERMERCADO, Distribuidor = terminal BODEGA (como la planilla; HELADOS no entra). Venta = total/1,19 sin guías ni NC (las NC van en AF); kilos y propios desde VENTAS_DETALLE (sin guías). Se lee por día con `byFecha_`, así quien rinde con el día anterior (Javier, José) cuenta los dos días en su día de rendir, como la planilla manual.
- Verificado con los archivos del 27-11 (Ventas Diarias + Informe de ventas): venta, kilos, folios, RUT y propios coinciden exactos con la columna del 27-11 de NOVIEMBRE_2026 en las 7 líneas.
- Pendiente (siguientes pasos): bloques Retorno, Retorno %, Crédito y Cobranza (hoy salen vacíos; vienen de DESPACHO, crédito+cheques y COBRANZA, solo si el vendedor rindió con la app; supermercados/distribuidores: la cobranza se anota a mano), hoja «Base de ingreso Resumen» y «Resumen» (avance, promedio, efectivo vs crédito, días de crédito, clientes), mes anterior desde la planilla antigua. Solo servidor probado con mocks; sin probar en Apps Script real.

## v242 — Apartado «Informes» (solo frontend: app.js, sw.js)
- Pedido del dueño: un apartado propio para los reportes que la app arma sola. Pestaña `informes` (`vInformes`, grupo Más; RENDICION/SUPERVISOR/ADMIN y GERENCIA) con una tarjeta por informe; hoy solo «Informe de venta diario» (v241, se movió desde Historial). Para agregar otro informe, sumar su tarjeta en `vInformes`.

## v243 — Informe de venta diario desde la planilla base (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- Pedido del dueño: el informe debe verse IGUAL al actual (11 hojas, logo, formato) y generar la hoja Resumen por día. Hoy se copia el archivo anterior, se completa y se cambia el día/fecha. La app hace lo mismo: Informes → «Planilla base» (pegar el enlace de la Google Sheet «NOVIEMBRE 2026», compartida con la cuenta que publica la app; `fijarPlantillaInforme`, propiedad `INFVTA_PLANTILLA`, `plantillaInforme` lee el estado).
- `informeVentaDiario(token, mes, fecha)` con fecha y base fijada → `informeDesdePlantilla_`: la primera vez del mes copia la base (`makeCopy`, carpeta «Informe de venta diario», id en `INFVTA_<AAAA-MM>`) y luego solo completa el día: BASE DE INGRESO VENDEDORES (venta, kilos, folios, RUT, propios del día + NC), BASE ACUMULADO POR KILOS (kilos por producto, `normTxt_` del nombre; P.LAM/pack envasado → LAMINADO; lo sin fila vuelve en `sinFila`) y Resumen (D4 fecha, D6 día en curso, D12/D13/D19/E49:E70 apuntan a la columna del día, E40:G41 facturación y clientes, C26/H26). Sin fecha o sin base fijada sigue el generador antiguo (v241).
- Pendiente: mes nuevo (la base debe tener las fechas del mes; hoy da error si es de otro mes), Retorno/Crédito/Cobranza, filas «mes anterior», créditos y días de crédito del Resumen, hoja Resumen vendedores (solo se cambian fecha y día). Solo sintaxis verificada; nada probado en Apps Script real.

## v244 — Trutro entero en Despacho (Cárnicos), descontado de la cámara (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Pedido del dueño: el «trutro entero» de pollo sale con los vendedores y debe bajar el stock de la cámara. `CFG.CAMARA_EN_DESPACHO = ['TRUTRO ENTERO POLLO']` (nombre del inventario): `vigente_` lo deja pasar aunque sea CAMARA, así `catalogo()` lo entrega a Despacho (bloque Cárnicos, `CARNICOS`/`DESPACHO_PLANILLA`). Como `inventarioDia_` ya suma las salidas de DESPACHO por código a CUALQUIER sección, baja solo «Sale a vendedores» de la cámara (y el retorno lo repone). La cámara se cuenta en unidades (v212): Despacho muestra kilos + unidades y el inventario usa las UNIDADES anotadas. Para otro producto de cámara igual, agregar su nombre a la lista. Solo sintaxis verificada.

## v245 — El bodeguero puede editar el nombre de un producto (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- PRODUCTOS agrega la columna `nombre_vis` (nombre visible). Al renombrar en «Editar planilla» (`guardarConfigInventario`) se guarda en `nombre_vis` y `nombre_inv`; `catalogo()` (Despacho) y `productosInv_` (Inventario) lo muestran primero. El nombre de venta (`nombre`, el de Mi DTE, alias y cruces) NO cambia. Botón «✎ Editar nombres» en Despacho abre el mismo editor (BODEGA/RENDICION/SUPERVISOR/ADMIN). Vaciar `nombre_vis` en la hoja vuelve al nombre anterior. Solo sintaxis verificada.

## v246 — Tarjeta de Depósito se veía como píldora verde flotante (solo frontend: app.js, style.css, sw.js)
- La tarjeta `.dsaldo` usaba la clase `.listo` (píldora fija «Guardado ✓», v172) y además `listo()` buscaba `.listo` y podía tomarla. Ahora es `.dsok`. Misma colisión de nombres que v206: SIEMPRE `grep` en style.css Y en app.js antes de nombrar una clase o reutilizar una existente.

## v247 — El informe de venta diario cambia de mes solo (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Si la planilla base es de un mes ANTERIOR al pedido (p. ej. base = NOVIEMBRE terminado, se pide diciembre), `informeDesdePlantilla_` ya no falla: copia la base y llama `infRodarMes_`: lo del mes cerrado pasa a los bloques «mes pasado» (venta y kilos, con su NC) y a «Mes anterior» de «Base de ingreso Resumen»; se borran los datos diarios (constantes y fórmulas sin referencias como `=925845/1.19`; las fórmulas con referencias quedan); se escriben días de la semana, fechas y N.º de los días hábiles (lunes a viernes) del mes nuevo en todas las hojas; las fórmulas de «Mes en curso» y los acumulados se rearman hasta el último día. En BASE ACUMULADO POR KILOS, si el mes tiene más de 22 días se insertan columnas antes de la de reserva W.
- Límites: sin sábados (si hay venta un sábado dará «no tiene columna»); feriados quedan como columna vacía; KREEMS, Resumen (crédito/días de crédito) y Resumen vendedores no se tocan más que fecha/día. Una base de mes posterior al pedido da error. Solo sintaxis verificada; nada probado en Apps Script real.

## v249 — «Día de venta» escrito por la encargada (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Informes → casilla «Día de venta» junto a la fecha: la encargada escribe el N.º del día en el informe (hoy martes 1 = 1; tras un feriado, el que corresponda). `informeVentaDiario(token, mes, fecha, diaVenta)`: si viene, la columna de ese número toma la fecha elegida (día de la semana, fecha y N.º) en todos los bloques, en BASE ACUMULADO POR KILOS y en Base de ingreso Resumen (con sus fórmulas), y el Resumen usa ese N.º como día en curso. Vacío = se busca la fecha entre las columnas de la planilla, como antes. (La grilla de días de v248 se descartó.) Solo sintaxis verificada.

## v250 — La planilla base del informe se busca sola (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Ya no hace falta pegar el enlace. `infBaseDe_(mes)`: 1) el informe de ese mes si existe (`INFVTA_<mes>`); 2) el del mes anterior que armó la app (hasta 12 meses atrás); 3) la planilla fijada a mano (`INFVTA_PLANTILLA`); 4) búsqueda en el Drive de una Google Sheet con el mes anterior y el año en el nombre (la más reciente; p. ej. «NOVIEMBRE 2026»). Debe ser accesible para la cuenta que publica la app. `plantillaInforme` usa lo mismo (mes de hoy). Si no encuentra nada, `informeVentaDiario` da un error claro y la pantalla deja pegar el enlace. Desde el segundo mes todo sale del informe que armó la app. Solo sintaxis verificada.

## v251 — La casilla «Día de venta» se veía cortada («Día de ven»): ahora más ancha (solo frontend: app.js, sw.js)

## v252 — «Antes de cerrar» va abajo en Rendición (solo frontend: app.js, sw.js)
- El cuadro de avisos (o «Todo cuadra») pasó de arriba a justo antes de los botones Actualizar borrador / Cerrar, para no confundir con el resumen. El paso 3 «Revisar avisos» sigue llevando a él (`#avisos`).

## v253 — «Cannot read properties of null (reading 'getRange')» al generar el informe (requiere pegar APPS_SCRIPT.js COMPLETO)
- Causa: la búsqueda en el Drive (v250) tomaba el archivo más reciente con el mes anterior y el año en el nombre, aunque no fuera el informe (sin la hoja BASE DE INGRESO VENDEDORES). Ahora `infBaseDe_` solo acepta una planilla que tenga las hojas del informe (`INF_HOJAS_`), prueba todas las coincidencias (más reciente primero) y busca el mes anterior y luego el mismo mes (p. ej. «NOVIEMBRE 2026» para generar días de noviembre). Si falta la hoja, el error nombra la planilla. Solo sintaxis verificada.

## v254 — El informe de venta diario usa el día elegido arriba (solo frontend: app.js, sw.js)
- Informes ya no tiene selector de fecha propio: el día del informe es `S.fecha` (la píldora del día de la cabecera), mostrado en texto («viernes, 27 de noviembre»), para no confundir fechas. Para otro día, cambiar el día arriba. Solo sintaxis verificada.

## v255 — «REPORTE DE VENTA» y el enlace no se pierde (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: se llama «REPORTE DE VENTA» (no «Informe de venta diario»): título en Informes, archivo «REPORTE DE VENTA <MES> <AÑO>» y carpeta «Reporte de venta» (los archivos ya creados conservan su nombre; el id sigue en `INFVTA_<mes>`).
- Bug: el botón «Abrir reporte» no aparecía (la pantalla se redibuja sola y borraba `#ivr`). Ahora el último enlace se guarda en localStorage `rn_rep` y se pinta siempre al abrir Informes (`pintarRep`).

## v256 — «getRange» de null al generar el reporte (requiere pegar APPS_SCRIPT.js COMPLETO)
- Causa probable: una hoja de la planilla base con nombre algo distinto (mayúsculas, tilde o espacio sobrante) → `getSheetByName` devolvía null. Ahora `hojaDe_`/`hojaReq_` buscan sin mayúsculas, tildes ni espacios sobrantes y, si falta una hoja, el error dice cuál y lista las que tiene la planilla. Solo servidor; sintaxis verificada.

## v257 — Supermercados: pantalla simple (solo frontend: app.js, sw.js)
- Pedido del dueño: lo facturado a supermercados solo se refleja («se facturó $X» del día), sirve para el Reporte de venta (línea Supermercado, ya sale del terminal SUPERMERCADO). La cobranza de supermercados es un número manual que irá en un futuro «Reporte de recaudación». Los folios se siguen guardando. `vSuper` (desde `vCanal`): tarjeta del día elegido arriba (con IVA y sin IVA, por cliente), total del mes y «Lo que deben» plegado, sin énfasis. Distribuidores sigue con la pantalla completa.
- PENDIENTE: la encargada de créditos de supermercados subirá cada cierto tiempo SU planilla de créditos (perfil RENDICION); la app mostrará cómo van esas facturas. Falta el archivo de ejemplo para leer su formato. Hoy la deuda sale de todo lo facturado a supermercados (v192) menos la cobranza registrada.

## v258 — Supermercados: Despacho sin retorno por defecto (solo frontend: app.js, sw.js)
- Pedido del dueño: el bodeguero sigue anotando la SALIDA de los supermercados, pero no el retorno. En Retorno, la tarjeta SUPERMERCADOS/DISTRIBUIDOR muestra «el retorno no se anota» y el botón «Registrar un retorno» (`S.retSup`, por día) que despliega los campos solo si hace falta; si ya había retorno guardado, se muestran. No se rellena retorno 0 al guardar (`ceroRet` los excluye) y la tarjeta dice «Salida lista», no «Retorno N de M». Solo sintaxis verificada.

## v259 — Cobranza de supermercados desde la planilla de la encargada (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Archivo de Teresa «COBRANZA SUPERMERCADOS.xlsx» (hojas VENTAS SUPERMERCADO con Estado PAGADA/PENDIENTE/NOTA DE CREDITO, CONCILIACION CORREOS, PENDIENTES SIN PAGO…). En Supermercados (`vSuper`) la tarjeta «Cobranza de supermercados» (`pintarSuperCred`) tiene «Subir planilla» (RENDICION/SUPERVISOR/ADMIN; GERENCIA solo mira). El navegador la lee (`leerCobranzaSuper`, hoja VENTAS SUPERMERCADO): manda las facturas con Estado PENDIENTE y por cliente cuántas pagó, el monto y los días promedio de pago.
- Servidor: hoja SUPER_CREDITOS (`tipo FACTURA|CLIENTE`, …; `asegurarSuperCreditos_`), `cargarSuperCreditos(token, {facturas, clientes, hasta})` reemplaza todo en cada carga, `getSuperCreditos(token)` calcula días desde la emisión y lo >60 días. Es solo para mirar: no toca Saldos ni Cobranza de la app. Con planilla cargada se oculta el «Lo que deben» antiguo (el que sale de lo facturado).
- Probado el lector con el archivo real: 242 pendientes, total $114.047.077 (igual al de la planilla). Servidor solo sintaxis.

## v260 — Distribuidores: no se rinden, crédito automático, boletas por asignar y cobranza (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Igual que los supermercados, los distribuidores ya NO se rinden: `noRend_(u)` (NO_REND_ o `DIST:`) los saca de `docsDelDia_` y `rendidores_` (Resumen, Inspección y archivo de rendición). Despacho sigue usando `DIST:<tarjeta>`.
- `saldosClientes_`: todo lo facturado/boleteado a un distribuidor (canal DISTRIBUIDORES) es crédito desde que se importa; las NC lo bajan. Devuelve `distribuidores` y `totalDist` (aparte de `clientes`). `porCobrar` los incluye para oficina con `distribuidor:true`: se cobran con «Cobrar a un cliente» (una factura por pago, con su folio). Saldos clientes tiene tercera vista «Distribuidores». Detalle: lo que un distribuidor ya tenía detallado como efectivo queda ahora como crédito hasta que se cobre.
- Boletas «CLIENTE BOLETA» de oficina/bodega (últimos 30 días): API `listarBoletasSinCliente` (RENDICION/SUPERVISOR/ADMIN/GERENCIA) devuelve boletas y distribuidores (nombre y RUT con DV calculado desde `CLI_TIPO_`). En Distribuidores aparece la tarjeta «N boletas sin cliente» → «Asignar» (`abrirBoletasSinCliente`) que usa `asignarClienteDoc`; al tener el RUT del distribuidor la boleta pasa a su crédito. Las que no son de distribuidor se dejan como venta en bodega.
- Despacho: los distribuidores no piden retorno (como los supermercados: «Registrar una devolución» abre la lista) y conservan el botón y la tarjeta de devoluciones/mermas.
- Pendiente: el efectivo de un pago de distribuidor queda en la Cobranza de quien lo registra (encargada). Solo sintaxis verificada.

## v261 — Cobranza (oficina): filtro por vendedor y buscador de folio/cliente en la tabla de pagos del día (solo frontend: app.js, sw.js)
- Sobre la tabla de pagos de `vMov('COBRANZA')` (oficina) hay un buscador «Buscar folio o cliente» y un selector «Todos los vendedores» (`#mf`, solo vendedores que tienen pagos ese día). El total del pie suma lo filtrado. El vendedor ve su lista simple sin cambios. Solo sintaxis verificada.

## v262 — «normTxt is not defined» al subir la planilla de supermercados (solo frontend: app.js, sw.js)
- `normTxt` era local de `vSaldos` y `leerCobranzaSuper` la usaba. Ahora es global (junto a `normBus`).

## v263 — Planilla de supermercados: lector más tolerante y error que dice qué columnas encontró (solo frontend: app.js, sw.js)
- «Faltan columnas en la hoja (Folio, Fecha, Nombre, Total, Estado)» con el archivo de la encargada (distinto del de ejemplo). `leerCobranzaSuper` ahora normaliza encabezados (sin tildes/puntos) y acepta variantes (N° folio, Razón social/Cliente, Monto total, Fecha emisión, Estado…). Si aún falta algo, el aviso nombra las columnas que faltan y los encabezados encontrados. Con el archivo de ejemplo sigue dando 242 pendientes / $114.047.077.

## v264 — App más simple para oficina (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: «se ve muy pesada». Menú lateral (v265: vuelve al café oscuro; v264 era blanco y «parecía hospital»; sin íconos por pantalla) con grupos plegables: `.nvg` > `button.sgh` + `.sgi`; solo el grupo activo parte abierto (`ir` marca `.act`/`.abierto`; lo abierto a mano queda con `data-man`). Cabecera de oficina: solo Actualizar y ⋯ (`#menub`, `#menu` con Tamaño de letra, Cambiar mi clave y Salir).
- Se quitaron o acortaron las frases de ayuda (`lead`/`muted`) de pantallas de oficina: Usuarios, Cheques, Saldos, Efectivo, Por autorizar, Rendiciones cerradas, Informes, Notas de crédito, Caja chica, Pozo, Supermercados, Distribuidores, Importar, Avance de vendedores, Cobranza/Gastos. NO se tocó Inventario, Despacho, Helados, Devoluciones ni nada del vendedor.

## v265 — Menú lateral vuelve a café oscuro (solo CSS + sw.js)
- El blanco de v264 se veía «de hospital»: mismos grupos plegables pero con fondo café, grupo activo en blanco y pantalla activa en cobre.

## v266 — «hace NaN h · 2026» en Avance de vendedores (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Causa: Sheets convierte la hora `registrado` en fecha y `getAvance` la mandaba como texto de Date («Wed Dec 02 2026…»). `ult` ahora la formatea `yyyy-MM-dd HH:mm:ss`; el cliente muestra «Sin actividad» si la hora no tiene ese formato.

## v267 — Menú lateral más limpio (solo CSS + sw.js)
- Sin línea guía ni bloque naranjo: grupos en gris cálido, pantalla activa con fondo suave y barra cobre a la izquierda, separador bajo el logo.

## v268 — Menú lateral: el grupo de la pantalla actual siempre queda abierto (solo frontend: app.js, sw.js)
- Tocar el título del grupo activo ya no lo cierra; siempre hay una sección desplegada.

## v269 — Menú lateral original restaurado (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: se veía mejor el original. Vuelve la barra lateral con títulos de grupo, íconos y todas las pantallas visibles (sin grupos plegables). Se mantiene la cabecera con Actualizar y ⋯ y los textos de ayuda acortados (v264). Reemplaza v265, v267 y v268.

## v270 — Rendición sin la fila de 4 pasos (solo frontend: app.js, sw.js)
- Pedido del dueño: se quitó el stepper «Importar ventas / Vendedores detallan / Revisar avisos / Cerrar el día» de la parte de arriba de Rendición. El resto de la pantalla no cambia (el cálculo `pasos` queda sin uso).

## v271 — Importar: «Terminales de Mi DTE» plegado (solo frontend: app.js, sw.js)
- Pedido del dueño: la tabla confundía. Ahora va dentro de un `details.mas` cerrado («Terminales de Mi DTE (solo si cambia un equipo)») con una línea de explicación; la tabla y su carga no cambian. El mismo vínculo se edita en Usuarios.

## v272 — Cabecera de oficina como antes (solo frontend: app.js, sw.js)
- Pedido del dueño: le gustaba la cabecera anterior. Vuelven Actualizar, Clave, Aa y Salir como botones a la vista (se quitó el menú ⋯ de oficina). Vendedor y bodeguero mantienen su menú ⋯. Se mantienen los textos de ayuda acortados y Terminales plegado.

## v273 — Detallar ventas y Mis folios: el selector solo lista vendedores de ruta (solo frontend: app.js, sw.js)
- Pedido del dueño: Supermercados, Distribuidores, Venta en bodega y Consumo no se rinden ni se detallan, así que no salen en el selector «Todos los vendedores» (`opcVend(sel, todos, soloRuta)`, `NO_RUTA`). Otros selectores (Usuarios, cobranza a mano) no cambian.

## v274 — Créditos de la planilla de control: distribuidores y supermercados van a su módulo (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: en la planilla de control de créditos también aparecen distribuidores, y la app debe llevarlos a Distribuidores. Antes `saldosClientes_` solo clasificaba por RUT o razón social exacta; los créditos cargados con el nombre escrito distinto o sin RUT quedaban entre los clientes normales. Ahora `tipoC` además compara por palabras (todas las del nombre de `CLI_TIPO_`, mín. 2, dentro del nombre de la planilla) y por el vendedor de la planilla («DISTRIBUIDOR», «SUPERMERCADO»). Resultado en Saldos clientes (vistas Distribuidores / Supermercados) y en «Cobrar a un cliente». Solo servidor; sintaxis verificada, sin probar en Apps Script real.

## v275 — Inventario: «Cuadratura de stock» (+/−) en Contar y anotar (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Pedido del dueño: el bodeguero necesita sumar o restar para cuadrar el stock (p. ej. las longanizas bajan de peso). Columna nueva «Cuadratura de stock» antes de «Conteo físico» (no en solo-lectura). Acepta negativos (campo de texto, no teclado numérico). Se guarda como INGRESO en INVENTARIO_MOV con `destino = 'CUAD'` y cantidad con signo; `inventarioDia_` devuelve `cuad` y lo suma al «Debería haber»/final; `guardarInventario` acepta `cuad`. «Ver stock» y el Excel lo incluyen en «Entró». Solo sintaxis verificada.

## v276 — Se quitó «Por autorizar» del menú de oficina (solo frontend: app.js, sw.js)
- Pedido del dueño: los vendedores no hacen descuentos a personas no autorizadas, así que el módulo sobra. Sale de `TABS.SUPERVISOR`/`ADMIN` y del grupo Hoy. `vDescuentos` y las APIs (`resolverDescuento`, `resolverAnulacion`, `descuentosPendientes`) quedan sin tocar, sin acceso desde el menú. Consecuencia: las solicitudes de anulación de folio (v72) ya no tienen pantalla para aprobarse.

## v277 — Se quitó el código de descuentos (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- Fuera: pantalla `vDescuentos`, formulario «Se aplicó un descuento» del detalle completo, APIs `descuentosPendientes`/`resolverDescuento` y la creación de solicitudes en `guardarDetalle` (el parámetro `descuento` quedó como `_sinUso` para no mover `minimo`). El flujo de descuentos de «Proceso de negocio» (punto 4) ya no existe.
- Se mantiene la LECTURA de la hoja DESCUENTOS (descuentos aprobados antiguos siguen restando en días pasados) y el tratamiento de anulaciones aprobadas como rebaja (`descAprob`, `nc:true`). Las anulaciones (v72) siguen sin pantalla de aprobación desde v276.

## v278 — Efectivo del día sin caja chica, resumen compacto y aviso de conteo pendiente; Cuadratura visible en Ver stock (solo frontend: app.js, style.css, sw.js)
- `vEfectivo`: se quitó el campo y el botón de caja chica y la tabla por billete (la caja chica se saca solo desde Caja → Caja chica; si ya hay, una línea chica lo avisa y «A depositar» la descuenta). Resumen en 5 líneas. Aviso ámbar arriba «Falta contar el efectivo de N vendedores» con enlaces que abren a cada uno, y borde ámbar en las tarjetas sin contar.
- Inventario → «Ver stock»: columna propia «Cuadratura» (antes iba sumada en «Entró»). La columna de v275 en «Contar y anotar» solo la ve quien abre en ese modo (el bodeguero por defecto; oficina debe tocar «Contar y anotar»).

## v279 — Cobranza (oficina): listado de pagos del día más corto (solo frontend: app.js, style.css, sw.js)
- Tabla de `vMov('COBRANZA')` para oficina: columnas Cliente | Folio | Monto | Forma de pago (con el banco debajo) | Vendedor (nombre; «Registró X» debajo solo si lo registró otra persona) | Editar/×. Antes eran 7+ columnas con el encabezado «Folio que paga (obligatorio)» y las acciones quedaban fuera de pantalla. Sobre la tabla, una línea con N pagos, total por forma de pago y total (respeta el filtro de vendedor y el buscador). Proveedores/Consumo/Gastos no cambian. Solo sintaxis verificada.

## v280 — Cobranza: título «Cobranza de hoy» y confirmación al borrar (solo frontend: app.js, sw.js)
- La lista de pagos de oficina lleva el título «Cobranza de hoy» (o «Cobranza del dd-mm-aaaa»). El × de `vMov` (Cobranza, Proveedores, Consumo) abre una hoja propia (`confirmarHoja`) que nombra cliente, folio y monto, con «Cancelar» / «Sí, borrar», en vez del `confirm()` nativo. Solo sintaxis verificada.

## v281 — Nombres del grupo de menú Cobranza (solo frontend: app.js, sw.js)
- El grupo `g-cobro` se llama «Créditos»; dentro: «Cobranza» (antes «Cobrar a clientes»), «Política de créditos» (antes «Saldos de clientes», también el título de la pantalla), «Cheques» (antes «Cheques en cartera») y «Notas de crédito». Solo rótulos; los ids de pestaña no cambian.

## v282 — Orden del menú de oficina (solo frontend: app.js, sw.js)
- Orden de `GRUPOS`: Hoy, Ventas, Créditos, Bodega, Caja, Más.

## v283 — Menú lateral compacto (solo frontend: style.css, sw.js)
- Pedido del dueño: «mejoremos esto para que se vea más fácil» (captura del menú lateral, que se cortaba con scroll). Botones y títulos de grupo con menos relleno y letra 14,5 px (14 px si la pantalla mide ≤760 px de alto) para que todas las pantallas quepan a la vista. Solo CSS; los rótulos y el orden no cambian.

## v284 — Gastos en oficina es solo para ver (solo frontend: app.js, sw.js)
- Pedido del dueño: la pantalla Gastos de oficina no registra, solo muestra lo que anotaron los vendedores. En `vMov('GASTOS')` para roles no VENDEDOR (`soloVer`) se oculta el formulario «Agregar» y el × de borrar; la tabla con quién registró queda igual. El vendedor sigue registrando en `vGastosV`. Solo servidor/permiso sin cambios (el API aún acepta guardarMov de oficina).

## v285 — Depósitos en oficina es solo para ver (solo frontend: app.js, sw.js)
- Igual que Gastos (v284): `vDepositos` para roles no VENDEDOR (`soloVer`) no muestra el formulario «Registrar depósito» ni el × de borrar; sí el selector de vendedor, el saldo, «Cómo se calcula» y los depósitos registrados. El vendedor sigue registrando. El servidor no cambia.

## v286 — Menú lateral con grupos que se abren (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño (opción B de las maquetas): «se ve muy cargado». Computador: cada grupo (`.nvg` > `button.sgh` + `.sgi`) se abre/cierra al tocar su título; sin íconos por pantalla; el grupo de la pantalla actual se abre solo (`ir` marca `.act`/`.abierto`) y los abiertos a mano quedan con `data-man`. Fondo café, pantalla activa en cobre. Celular: barra inferior y píldoras, sin cambios. Reemplaza v269 (todo visible) y complementa el CSS compacto de v283. Solo sintaxis verificada.

## v287 — Menú lateral más grande (solo frontend: style.css, sw.js)
- Pedido del dueño: con los grupos plegados sobraba espacio. Títulos de grupo 18 px y pantallas 16,5 px con más relleno (16,5 / 15,5 px si la pantalla mide ≤760 px de alto). Solo CSS; reemplaza los tamaños compactos de v283 en el menú.

## v288 — Logo más grande y «Cecinas Naranjo» en el menú lateral (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: aprovechar el espacio. `.brand.bside`: logo de 72 px arriba, «Cecinas Naranjo» (21 px) y el nombre de la persona debajo. En pantallas bajas (≤760 px) pasa a una fila con logo de 56 px.

## v289 — Menú lateral: logo de 84 px y «Cecinas / Naranjo» en dos líneas grandes (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: más grande, tipo «Cecinas» arriba y «Naranjo» abajo. Logo a la izquierda (64 px en pantallas ≤760 px de alto), texto de 27 px (22 px) y el nombre de la persona debajo. Reemplaza el apilado vertical de v288.

## v290 — Base del menú lateral: «Cambiar mi clave» y «Salir» (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: faltaba algo en la base de la barra. `.sbase` fijo al fondo del menú (computador), con línea separadora y los botones `#sbClv` / `#sbOut` (mismas acciones que Clave y Salir de la cabecera, que se mantienen).

## v291 — Clave y Salir salen de la cabecera en computador (solo frontend: style.css, sw.js)
- Pedido del dueño: ya están en la base del menú lateral. En ≥900 px se ocultan `#mclv` y `#out` de la `.topbar` (quedan Día, Actualizar y Aa); en celular siguen en la cabecera porque ahí no hay menú lateral. Reemplaza la parte de v272 que los dejaba a la vista en computador.

## v292 — El menú lateral ya no se encoge al abrir un grupo (solo CSS + sw.js)
- Al abrir un grupo el menú pasaba la altura de la pantalla: aparecía la barra de desplazamiento de `.side` (le quitaba ancho) y la base con Clave/Salir quedaba fuera de vista. Ahora `.side` no se desplaza; solo `nav#side` lo hace por dentro (barra oculta) y logo y base quedan fijos.

## v293 — «Antes de cerrar» desplegable (solo frontend: app.js, style.css, sw.js)
- En Rendición el cuadro de avisos es un `details.alert.avz#avisos` cerrado por defecto: título «Antes de cerrar» y a la derecha «N avisos»; al tocarlo muestra la lista. Solo sintaxis verificada.

## v294 — Orden del menú: Bodega después de Caja; «Más» pasa a «Informes» (solo frontend: app.js, sw.js)
- Orden de `GRUPOS`: Hoy, Ventas, Créditos, Caja, Bodega, Informes. Solo rótulos y orden (el id `g-mas` no cambia). Reemplaza el orden de v282.

## v295 — Íconos en los grupos del menú lateral (solo frontend: app.js, style.css, sw.js)
- Cada título de grupo lleva su ícono (`ICO_GRUPO`: Hoy casa, Ventas boleta, Créditos billete, Caja banco, Bodega caja, Informes gráfico). Las pantallas de dentro siguen sin ícono. Solo sintaxis verificada.

## v296 — Logo y nombre más grandes en el menú lateral (solo CSS + sw.js)
- Pedido del dueño: «eso más grande». Computador: logo 112 px y «Cecinas / Naranjo» a 36 px; en pantallas bajas (≤760 px) 84 px y 28 px. Reemplaza los tamaños de v289.

## v297 — Menú lateral con transiciones (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: animación fluida al pasar por las categorías. Los grupos se abren con alto animado (`.sgi` grid 0fr→1fr con `.sgw` interior, 260 ms) y fundido de las pantallas; hover suave de color en títulos y pantallas, ícono del grupo en cobre claro al pasar/abrir, barra cobre que aparece con fundido en la pantalla activa. Solo color/opacidad/alto (regla v83); `prefers-reduced-motion` sin transición de alto.

## v298 — Chuleta aparecía dos veces en la diferencia de kilos (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Caso (captura de kilos de un vendedor): «CHULETA AHUMADA» salía una vez con salida y $0 y otra con lo facturado y sin salida (−$47.895). El alias v147 (`aliasProductos_`) elegía entre productos de igual nombre el de código real aunque no fuera el que usa Despacho. Ahora prefiere el que tiene sección de inventario (no cámara) y luego el de código real.
- Pendiente de confirmar con el dueño: «LONGANIZA LARGA» sale facturada 44,98 kg sin salida anotada (−$280.707) mientras LONGANIZA cuadra; ver si la bodega anota la larga bajo «Longaniza» o si el Informe de ventas trae las líneas duplicadas. Solo sintaxis verificada.

## v299 — «Longaniza» se muestra como «Longaniza corta» (requiere pegar APPS_SCRIPT.js COMPLETO y subir sw.js, CLAUDE.md)
- `CFG.RENOMBRAR` suma `'LONGANIZA': 'LONGANIZA CORTA'` (Despacho, Inventario, editor) y `kilosDe_` muestra `nombreVis_(producto)` en la diferencia de kilos. Nombres internos sin cambio. LONGANIZA LARGA no se afecta (compara clave exacta). Solo sintaxis verificada.

## v300 — «Importar Mi DTE» pasa al grupo Hoy (solo frontend: app.js, sw.js)
- Pedido del dueño: Importar Mi DTE debe estar a la vista, no dentro de Ventas. `GRUPOS`: Hoy = Importar Mi DTE, Resumen, Efectivo; Ventas = Detallar ventas, Supermercados, Distribuidores. Solo sintaxis verificada.

## v301 — Importar: resultado más corto (solo frontend: app.js, sw.js)
- Pedido del dueño ("demasiada info"): al terminar la importación queda un solo mensaje corto («Listo. N documentos nuevos · N líneas de kilos»), sin el aviso verde duplicado ni textos de «ya estaban». Los Excel ordenados van en un `details.mas` cerrado («Excel ordenados (N) · guardados en Drive ✓»); los errores siguen visibles. Solo sintaxis verificada.

## v302 — Folios anotados de la víspera se ven el día de rendir (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Caso: un vendedor que rinde con el día anterior anotó folios el martes y el miércoles no los veía (`listarAdelantos` y `getAvance` filtraban por la fecha exacta). `enDiaAdel_(a, fecha)` suma los de la víspera cuando `ventanaRA_(fecha).trae` incluye al vendedor. El martes siguen viéndose. Solo sintaxis verificada.

## v303 — Corregir o quitar un folio anotado que ya se aplicó (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Caso: se corrigió el N° de un folio anotado que ya estaba APLICADO y salía «Ese folio ya quedó detallado». `deshacerAdelanto_(a)`: borra los PAGOS que creó el adelanto (mismo folio y `registrado_por` = vendedor) y deja el documento PENDIENTE (si el día está cerrado, error); no toca nada si el folio ya estaba detallado antes (nota «ya estaba detallado»). `editarAdelanto` y `borrarAdelanto` lo llaman en vez de rechazar; luego editar recruza. Solo sintaxis verificada.

## v304 — Folio anotado: máximo 5 números (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Los folios tienen hasta 5 dígitos; un dígito de más impedía vincular con Mi DTE. El campo «N° de folio» de Anotar un folio tiene `maxlength=5` y `validarAdelanto_` rechaza más de 5 («El folio tiene como máximo 5 números…»). Aplica a anotar y editar. Solo sintaxis verificada.

## v305 — Folios anotados: los pasos ①②③ quedan plegados (solo frontend: app.js, sw.js)
- Pedido del dueño: la línea chica «① Anotado · ② Llegó/Aún no llega · ③ Detallado/Pendiente» confundía. En `abrirAnotados` va dentro de un `details` cerrado con el enlace «Ver pasos»; el estado y la nota de cada folio siguen a la vista. Solo sintaxis verificada.

## v306 — Folios anotados: separación clara hacia Cobranza/Gastos/Depósitos (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: el salto de los folios a la cobranza era brusco. Ahora, bajo los folios, un separador «Además registró hoy» (línea y rótulo chico) y cada sección (`.anxs`, título `.anxh`) va en su propia caja de fondo suave. Solo sintaxis verificada.

## v307 — Chuleta duplicada en kilos (de verdad) (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- v298 no alcanzó: el alias v147 buscaba el producto «CHULETA AHUMADA» solo por `nombre`, pero en PRODUCTOS se llama «CHULETA VETADA» y «CHULETA AHUMADA» está solo en `nombre_inv`; el alias nunca calzaba y salían dos filas (salida $0 y facturado −$85.166). `aliasProductos_` ahora indexa por `nombre` y `nombre_inv` (manda el que tiene sección de inventario). Solo sintaxis verificada.

## v308 — Gastos en oficina vuelve a registrar y borrar (solo frontend: app.js, sw.js)
- Pedido del dueño ("vuelve atrás, estaba bien como estaba"; la encargada no veía cómo registrar gastos): se revierte v284. `vMov('GASTOS')` en oficina muestra otra vez el formulario «Agregar» y el × de borrar. Depósitos (v285) sigue solo para ver. Solo sintaxis verificada.

## v309 — Cobranza en efectivo de distribuidores se cuenta con billetes (requiere pegar APPS_SCRIPT.js COMPLETO y subir sw.js, CLAUDE.md)
- Pedido del dueño: cuando un distribuidor paga una factura o boleta antigua en efectivo, se cuenta por billetes como en Efectivo del día. `efectivoCobDist_(fecha)` suma la COBRANZA en EFECTIVO del día cuyo cliente es distribuidor (`tipoCliente_` por RUT, por el folio que paga o por nombre). `getConteoEfectivo` agrega una fila virtual `DIST_COBRANZA` («Cobranza de distribuidores (efectivo)», esperado = esa suma; solo aparece si hay efectivo o ya hay conteo) que se cuenta y guarda como cualquier vendedor (CONTEO_EFECTIVO, `vendedor = DIST_COBRANZA`). Por eso entra sola en billetes contados, efectivo a depositar, monedas del pozo, billetes disponibles de la caja chica y hoja EFECTIVO A DEPOSITAR del Excel. No cambia ninguna rendición de vendedor. Sin cambios en app.js. Solo sintaxis verificada.

## v310 — Alerta de conteo de efectivo de distribuidores (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Pedido del dueño: alerta si falta detallar el conteo de efectivo. `alertaConteoDist_(fecha)` (en `resumen_`, sale en «Antes de cerrar»): si hay cobranza en efectivo de distribuidores (v309) y no hay conteo de billetes → «falta detallar el conteo de billetes ($X)»; si hay conteo y no cuadra → FALTA/SOBRA. La alerta de vendedores («falta contar el efectivo») ya existía. Solo sintaxis verificada.

## v311 — «"undefined" is not valid JSON» al guardar un folio (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- Caso: factura de DON CHITO SPA (nota de crédito + crédito) en «Detallar ventas». `guardarDetalle` devolvía `docsDelDia_(...).find(...)`, que da `undefined` si el documento no aparece en la lista del día (p. ej. cliente que no se rinde: distribuidor/supermercado, `noRend_`); el cliente hacía `copia(undefined)` → JSON.parse(undefined). El pago SÍ se guardaba. Ahora el servidor devuelve `{folio_key, estado:'DETALLADO'}` en ese caso y `copia` tolera `undefined`. Pendiente: confirmar por qué ese folio no sale en la lista del día (posible clasificación de Don Chito). Solo sintaxis verificada.

## v312 — Deudores por vendedor (con impresión) y kilos de supermercado por producto (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- Pedido del dueño: que quede claro quién debe, útil para reemplazos. Pantalla `vDeudores` (oficina: Créditos → «Deudores», con selector de vendedor; vendedor/reemplazo: botón «Quién me debe» en Hoy, con «‹ Volver»). Usa `porCobrar` (sin cambios en servidor); `armarDeudores` agrupa por vendedor y cliente (sin supermercados ni distribuidores), prioridad: vencido primero (plazo = condición del cliente o política por monto neto), luego más atraso y más deuda. Cada cliente se despliega con sus facturas. «Imprimir listado» (`imprimirDeudores`, mismo `#imprimir`/`.ins`): una hoja por vendedor, un bloque por cliente con folio, fecha, días, VENCIDA y casilla. GERENCIA no lo ve (porCobrar no la admite).
- Supermercados: `canal_` devuelve `kilosProd` (por producto en KG: facturado, salida, retorno de Despacho); `vSuper` muestra la tabla «Kilos que salieron el <día>» (`tablaKilosSuper`).
- Pendiente: «arreglar el listado de productos» (el dueño no precisó qué). Solo sintaxis verificada.

## v313 — Inventario con los nombres y códigos de Mi DTE (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Pedido del dueño (archivo LISTA_DE_PRODUCTOS.xlsx de Mi DTE): para evitar cruces por nombres distintos, el inventario usa los nombres EXACTOS de Mi DTE. `INV_ITEMS` = [sección, nombre DTE, código DTE, nombre antiguo del inventario]. «Productos terminados» queda solo con productos propios (longaniza corta/larga, paté, arrollados, queso de cabeza, salchichón cervecero, mortadelas, jamones); los cárnicos (chuleta, costillar, cazuela, pollo, molida, mechadas) van en «Congelados y cárnicos».
- `prepararProductosInventario_` busca el producto por código DTE (si no, por nombre); si el producto antiguo era otro (p. ej. P.LAM-ARROLLADO 150G → PACK ENVASADO ARROLLADO HUASO 150G), `remapCodigo_` traspasa DESPACHO, INVENTARIO_MOV y DEVOLUCIONES al código DTE y oculta el antiguo. `NOMINA_INV_` = 'v7': corre al abrir Inventario. `ALIAS_PRODUCTOS` y `RENOMBRAR` quedan vacíos; `CARNICOS`, `DESPACHO_PLANILLA`, `UNIDADES` e `INV_EN_KILOS` usan los nombres DTE. Cámara no cambia. TAPABARRIGA y COSTILLAR SIN HUESO no están en Mi DTE (código «?»). Los renombres hechos con «Editar nombres» se reemplazan. Solo sintaxis verificada.

## v314 — Todos los productos de Mi DTE que faltaban se agregan al inventario (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Pedido del dueño: los productos de la lista de Mi DTE que no estaban en el inventario también se agregan. `INV_ITEMS` suma: ARROLLADO CON CUERO (5.1, terminados), EMP QUESO 1X24X25G ESTUCHE, EMP RAVIOLERA, 3 papas prefritas (SC11, PCT10001, 4000001) en congelados; PACK ENVASADO SALCHICHON CERVECERO 150G, CHEDDAR TONADITA FETAS, QUESO CREMA TONADITA TRIPA 10X200G, MANTEQUILLA PAN. HUILCO 5X250G y QUESO CREMA 190G HUILCO en laminados; en cámara (con código DTE) LENGUA, MANTECA, PULPA DE CERDO, TRIMING, T80/20, CARNE LONGANIZA y TRUTRO CUARTO. Los ítems de cámara ahora aceptan código DTE. NO se agregaron: helados (módulo propio), cartón, carbón y envases (compras/otros), ni los cueros/forro/gorgura/pana/tocino de cámara (ya existen con otro nombre). `NOMINA_INV_` = 'v8'. Solo sintaxis verificada.

## v315 — Cobranza (y otras listas) abren sin internet (solo frontend: app.js, sw.js)
- Caso: vendedor en ruta, sin señal, Cobranza decía «No se pudo cargar». Causa: `purgarListas()` (v135) borraba de la caché `porCobrar`/`listarMov`/etc. después de cada guardado; si la señal se perdía antes de que se volvieran a pedir, no quedaba copia. Ahora, sin internet solo se marcan viejas (se conservan y se les superpone lo pendiente); con internet se borran como antes y 1,5 s después `precargar` vuelve a dejar la copia (vendedor: Cobranza, Gastos, folios, depósitos, devoluciones). Solo sintaxis verificada.

## v316 — La app se quedaba cargando tras pegar el script (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Causa: la migración de la nómina (`aplicarNominaInventario` → `prepararProductosInventario_`, v313/v314) escribía PRODUCTOS fila por fila (`updateRow_` ×100+) y traspasaba cada código con su propia lectura/escritura, TODO dentro de `withLock_`. Tardaba minutos con el candado tomado: login y guardados esperaban 30 s y fallaban («Sigue trabajando…» sin terminar). Ahora `updateRows_` (una sola escritura) y `remapCodigos_` (un traspaso por tabla). Regla ya conocida: nada lento dentro de `withLock_`. Si la migración llegó a cortarse a medias, se vuelve a correr sola (es idempotente). Solo sintaxis verificada.

## v317 — La pantalla de arranque dice qué falló (solo frontend: app.js, sw.js)
- Caso: «Sin conexión – No se pudo abrir la app» con 5G. `llamar` trataba como falta de internet cualquier respuesta que no fuera JSON (p. ej. la página de error de Google por candado/«demasiadas invocaciones»). Ahora, si llega texto que no es JSON, el error dice «El servidor de Google respondió con un error (no es tu internet): <texto>» y la pantalla de arranque lo muestra (título «El servidor no responde bien»); otros errores muestran «Detalle: …». Solo sintaxis verificada.

## v318 — Función `diagnostico()` para el editor de Apps Script (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: la app no abre ni carga («horriblemente lento») tras las v313–v316 y no se pudo reproducir desde fuera. `diagnostico()` (solo editor, no está en `API`, no escribe): registra cuánto tarda abrir la planilla, leer USUARIOS/PRODUCTOS/SESIONES/DOCUMENTOS/PAGOS/DESPACHO/INVENTARIO_MOV, armar el catálogo, si el candado está tomado, la propiedad `NOMINA_INV` y los disparadores. Se ejecuta y se mira Ver → Registros. Solo sintaxis verificada.

## v319 — Lo automático se pausa si el servidor falla (solo frontend: app.js, sw.js)
- Caso: app que no abre ni carga en todos los teléfonos con el servidor vivo (doGet y ejecuciones del editor bien). Hipótesis: las peticiones que el teléfono corta a los 60 s siguen corriendo en Google; con refresco cada 15 s, precarga, ping y sincronizar en varios equipos se acumulan y el servidor no se recupera. `llamar` cuenta `FALLOS`/`FRIO`/`ENVUELO`: tras una falla, refresco automático, precarga, revalidación y pings se pausan 1→2→4→5 min, y nada automático sale mientras haya una petición en vuelo. Lo que la persona toca sigue saliendo. Solo sintaxis verificada; causa de fondo no confirmada.

## v320 — Control de carga del servidor (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- `doPost` lleva la lista de peticiones en curso en CacheService (`inflight`, id → hora; las de >3 min se descartan). Si ya hay `MAX_CONSULTAS_` (8) en curso, las CONSULTAS (`LECTURAS_`, salvo login) responden al tiro `OCUPADO: …` (sin leer la planilla); los guardados nunca se rechazan. Así, aunque tablets con la app vieja sigan pidiendo, el servidor se desatasca. El cliente trata `OCUPADO` como falla (pausa lo automático). Solo sintaxis verificada; el contador no es atómico (aproximado).

## v321 — Lecturas por día más livianas (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pantallas lentas («tarda un mundo») aunque el servidor responda: `read_(tabla)` armaba un objeto por CADA fila de la tabla (y formateaba cada fecha con `Utilities.formatDate`) cada vez que se llamaba, y `byFecha_` luego filtraba el día. Con meses de datos en DOCUMENTOS/VENTAS_DETALLE/PAGOS eso son decenas de miles de filas por consulta. Ahora `normFecha_` recuerda cada fecha ya formateada (`FECHAS_D_`) y `readDia_(tabla, fecha)` arma solo las filas de ese día (`byFechaRaw_` la usa). `read_` y los objetos que devuelve no cambian (`filaObj_`). Solo sintaxis verificada; no medido en Apps Script real.

## v322 — Menos llamadas a la planilla por petición (requiere pegar APPS_SCRIPT.js COMPLETO)
- `diagnostico()` mostró tablas chicas (14–655 filas) pero cada lectura de hoja tardaba 280–860 ms: el costo es la latencia de cada llamada a Sheets. Se reducen las llamadas: `sh_` lista las hojas UNA vez por petición (`HOJAS_`, antes `getSheetByName` por tabla) y las 12 funciones `asegurar*_` (encabezados/hojas; PRODUCTOS corría en CADA petición con ≥4 llamadas) pasan por `unaVez_`: se ejecutan una vez cada 6 h por versión del script (`BUILD_`, subirla al cambiar el SCHEMA; el original quedó como `asegurar*Raw_`). Solo sintaxis verificada. Subir `BUILD_` si se agregan columnas.

## v323 — El error de conexión dice por qué falló (solo frontend: app.js, sw.js)
- Caso: Ejecuciones del editor muestran doPost de 1–3 s todos «Completada», pero la app dice «Sin conexión». `llamar` guarda `ULTIMO_FALLO` («sin respuesta en N s» = abortó a los 60 s, o «el navegador no pudo conectar (mensaje) a los N s») y lo muestra en «No se pudo cargar» (Detalle: …) y en el aviso. Sirve para distinguir tiempo agotado de bloqueo de red/CORS. Solo sintaxis verificada.

## v324 — Consultas de a 3 como máximo (solo frontend: app.js, sw.js)
- `llamar` hace cola: máx. 3 consultas en vuelo (`SLOTS`/`ESPERA`); los guardados (con `op`) no esperan. Evita la ráfaga de ~10 pedidos al abrir una pantalla. Solo sintaxis verificada.

## v325 — «Sin conexión» al abrir Rendición: `archivoRendicion` se colgaba (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js)
- Causa (visto en DevTools del dueño: un `exec` quedó 55,8 s y se canceló): `archivoRendicion` hacía `SpreadsheetApp.openById(id).getUrl()` de la planilla del día. Ahora arma la URL con el id, sin abrir nada. Cliente: `archivoRendicion` es llamada «blanda» (tope 12 s, y si falla no marca sin conexión ni pausa lo automático). Solo sintaxis verificada.

## v326 — Caché por día comprimida (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: `getResumen` (dentro de un `batch`) tardaba 8,5 s en el servidor (Ejecuciones: doPost 8,55 s; las demás 1–2 s). Causa probable: `cargarDia_`/`byFechaRaw_`/`conCache_` no guardaban en CacheService lo que pasara de 95.000 caracteres (el límite de Google es ~100 KB por valor); el día completo de DOCUMENTOS/VENTAS_DETALLE lo pasaba y cada pantalla releía la planilla entera. Ahora se guarda comprimido (`zip_`/`unzip_`, gzip + base64, prefijo `z:`; `cachePutJ_`); la lectura acepta también el formato antiguo. Round-trip probado en Node (140 KB → 4,6 KB); sin probar en Apps Script real. `BUILD_` = v326. No cambia el cliente.

## v327 — Consultas atascadas al abrir la app se reintentan; sw.js restaurado (solo frontend: app.js, sw.js)
- Caso (DevTools + Ejecuciones del dueño): al abrir la app, `catalogo` quedó 1 min sin respuesta y se cortó, y Ejecuciones no mostró ningún doPost largo (todos 1–4 s): la petición no llegó a ejecutarse (atascada en la entrada de Google). Las siguientes responden en 2–3 s. `llamar1`: las consultas (LECTURA, `batch`, `ping`; no login ni guardados con `op`) se cortan a los 15 s y se piden de nuevo, hasta 3 intentos, antes de marcar sin conexión. Guardados: igual que antes (45 s, sin reintento).
- **sw.js estaba vacío (0 bytes) en el commit v325** (segunda vez, ver v148): no había service worker. Restaurado desde v324 y subido a v327. Antes de cada commit revisar `wc -c sw.js`.
- Solo sintaxis verificada; no probado en teléfono.

## v328 — Sin aviso rojo «sin respuesta» al abrir Rendición (solo frontend: app.js, sw.js)
- `archivoRendicion` (botón «Ver borrador», llamada «blanda» de 12 s) ya no muestra aviso si no responde: `api()` relanza el error `blando` sin `errorApi`. Solo sintaxis verificada.

## v329 — Consultas baratas con segunda petición a los 6 s (solo frontend: app.js, sw.js)
- Medido en el navegador integrado (sesión real): tras estar quieto, la primera consulta (`batch`) quedó pegada 15 s en Google y el reintento respondió en 1,5 s. `fetchCubierto` (solo `batch`, `ping`, `catalogo`): si a los 6 s no hay respuesta lanza una segunda igual y vale la que responda primero (cancela la otra); la pegada baja de ~16 s a ~7,5 s. Las demás consultas siguen cortando a los 15 s y reintentando (v327). Probado la lógica con `fetch` simulado en Node; no probado con pegadas reales de Google.
- Medidas de ese día (servidor): `listarAnulaciones` 12 s, `listarAdelantos` 12,4 s, `getSaldosClientes` 11,7 s, `getKpis` 8,5 s, `misDocumentos` 4,3 s (aislar cuál es lento por sí misma y cuál por competir con otras llamadas no se pudo). Pendiente posible: cachear ADELANTOS/ANULACIONES por versión como las tablas por día.

## v330 — `listarAdelantos` y `listarAnulaciones` con caché por versión (requiere pegar APPS_SCRIPT.js COMPLETO)
- Medido con la sesión real: `listarAdelantos` 12,4 s y `listarAnulaciones` 12 s. `listarAdelantos` armaba `indiceDocs_()` leyendo TODO el historial de DOCUMENTOS en cada llamada (y la pantalla se refresca sola cada 15 s). Ahora ambas van dentro de `conCache_` ligadas a las versiones de ADELANTOS/ANULACIONES, DOCUMENTOS y USUARIOS (clave por fecha y vendedor): se recalculan solo cuando alguna de esas tablas cambia. `BUILD_` = v330. Solo sintaxis verificada; no probado en Apps Script real. Pendiente posible: que `indiceDocs_` lea solo los días cercanos a los adelantos en vez de todo el historial (sirve también para el primer cálculo tras cada cambio).

## v331 — Cámara con los nombres de Mi DTE y PECHUGA DE POLLO (requiere pegar APPS_SCRIPT.js COMPLETO)
- Pedido del dueño: todo con el nombre tal cual de Mi DTE para cruzar exacto. Al comparar la lista (LISTA_DE_PRODUCTOS.xlsx) faltaba **PECHUGA DE POLLO (34, suelta, por kilo)**, distinta del pack SADIA: agregada a CONGELADOS/Cárnicos (`CFG.KILOS_EXACTO`, INV_EN_KILOS, CARNICOS, DESPACHO_PLANILLA).
- Cámara renombrada (con código DTE): GORGURA FILETE 1102, FORRO 1003, TOCINO 1010, PANA 1009, CUERO 20 1004, GORGURA CHICA 1103. `prepararProductosInventario_` renombra el producto antiguo en el lugar (4.º dato de INV_ITEMS = nombre antiguo), le pone el código DTE y traspasa lo guardado (`remapCodigos_`). `NOMINA_INV_` = 'v9' (corre al abrir Inventario).
- Siguen sin ir en la nómina a propósito: helados (módulo propio), CARTON, CARBON, envases. Solo sintaxis verificada.

## v332 — La migración de la nómina ya no confunde un producto de la nómina con «el antiguo» de otro (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: en la nómina hay dos pechugas (PECHUGA DE POLLO 34 y PECHUGA DE POLLO 4X1 KG SADIA) y el filete SADIA; en la app salía una sola y faltaba el filete. Sospecha: el nombre antiguo del SADIA («PECHUGA DE POLLO») coincidía con el producto 34, que se traspasaba y ocultaba. `esDestino` impide que un producto que ya es de la nómina sea tratado como antiguo de otro.
- Editor de Apps Script: `diagnosticoProductos()` (no escribe; lista los productos de la nómina que no están visibles, con su fila en PRODUCTOS) y `aplicarNominaAhora()` (fuerza la migración, invalida cachés y corre el diagnóstico). `NOMINA_INV_` = 'v10'. Solo sintaxis verificada.

## v333 — La nómina de Mi DTE es la única lista de productos (requiere pegar APPS_SCRIPT.js COMPLETO)
- Causa de que no salieran (log del dueño): 27 productos de la nómina estaban con `activo=false` en PRODUCTOS y `catalogo()` los filtra. La migración ahora los REACTIVA (`activo=true`, nombre exacto de Mi DTE, `nombre_vis` vacío, `inv_oculto` vacío) y a los que tenían código «?» les pone el código de Mi DTE (traspasando lo guardado). `NOMINA_INV_` = 'v12'.
- Se sacaron de `INV_ITEMS` los que NO están en LISTA_DE_PRODUCTOS.xlsx: PULPA ESTRELLA, PULPA PAMPLONA, PULPA ECOFRIGO, CHULETA VETADA de cámara, TRUTRO ENTERO POLLO, COSTILLAR SIN HUESO y TAPABARRIGA (la migración los OCULTA; no borra historial). `CAMARA_EN_DESPACHO`/`CARNICOS`/`DESPACHO_PLANILLA` usan TRUTRO CUARTO (código 33) en vez de TRUTRO ENTERO POLLO.
- Siguen fuera del inventario: helados (módulo propio), CARTON, CARBON y «envases mortadela lisa» (insumos/compras). Solo sintaxis verificada.

## v334 — Unidades por pack según el bodeguero (requiere pegar APPS_SCRIPT.js COMPLETO)
- Planilla «Productos: unidades por pack» llenada por el dueño. `CFG.UNIDADES` suma: PACK ENVASADO SALCHICHON CERVECERO 150G (CAJA, 10), CHEDDAR TONADITA FETAS (PACK_VENTA, 10), QUESO CREMA TONADITA TRIPA NATURAL 10X200G (PACK_VENTA, 10), QUESO POTE TONADITA UNTABLE CLASICO 6X180G (PACK_VENTA, 6). Emp med luna granel 1x3kg quedó en 1 (sin conversión, no se agregó). Siguen sin dato (no se tocaron): 6 de M. Verde, emp queso 1x24x25g, emp raviolera, 3 papas prefritas, mantequilla pan Huilco, queso crema 190g Huilco, pasta choclo. Los Sadia (4) y Super Capitán (4) no fueron cambiados por el dueño. Solo sintaxis verificada; sw.js sin cambios.

## v335 — Productos con pack/caja siempre en unidades (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: pechuga (Sadia) — el bodeguero anota el pack y no se calculaban las unidades. Causa probable: en PRODUCTOS el producto quedó con `unidad = KG` (la migración copia la unidad del producto antiguo, o la importación lo creó en KG) y `conPk` del cliente exige `unidad === 'UN'`. `read_('PRODUCTOS')` ahora fuerza `UN` a todo producto con `pack` en `CFG.UNIDADES` (PACK_ANOTA/PACK_VENTA/CAJA). No toca la hoja. Solo sintaxis verificada; sw.js sin cambios.

## v336 — La cámara de carnes recupera los productos de antes (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: en Inventario la cámara mostraba solo 3 productos. v333 había sacado de `INV_ITEMS` (y ocultado) PULPA ESTRELLA, PULPA PAMPLONA, PULPA ECOFRIGO, CHULETA VETADA y TRUTRO ENTERO POLLO. Vuelven a `INV_ITEMS` (CAMARA, sin código, nombres de antes) junto a los de Mi DTE; `NOMINA_INV_` = 'v13' (la migración los vuelve a mostrar al abrir Inventario). Solo sintaxis verificada.

## v337 — Cámara: los productos que existían pero estaban inactivos se reactivan (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: tras v336 seguían faltando cuero y otros de la cámara. `productosInv_` filtra `activo = FALSE` y la migración, para los de CÁMARA que ya existían, retornaba sin reactivarlos (solo los renombrados o con código DTE quedaban activos). Ahora reactiva (`activo`, sección CAMARA, sin `inv_oculto`/`nombre_vis`). `NOMINA_INV_` = 'v14'. Si aún falta alguno, ejecutar `aplicarNominaAhora()` y `diagnosticoProductos()` en el editor. Solo sintaxis verificada.

## v338 — Se quitó la edición de nombres de productos (solo frontend: app.js, sw.js)
- Pedido del dueño: «saca lo de editar nombre en inventario». Fuera el botón «✎ Editar nombres» de Despacho y el campo de nombre del editor «Editar planilla» (ahora el nombre es solo texto). El editor sigue ordenando, moviendo de sección, ocultando y agregando productos/columnas. Los nombres salen de Mi DTE.

## v339 — Logo del menú lateral (solo frontend: style.css, sw.js)
- El logo de 112 px y «Cecinas Naranjo» de 36 px no cabían lado a lado en el menú de 250 px y se cortaban. Ahora: logo 68 px (56 en pantallas bajas) y texto 26 px (22), en una fila.

## v340 — La encargada de rendición también puede reabrir (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- `reabrirRendicion` acepta ADMIN, SUPERVISOR y RENDICION (antes solo ADMIN) y deja en el registro quién reabrió. El botón «Reabrir rendición» del Resumen sale para esos tres roles. Mensajes de día cerrado actualizados. Sin pruebas en Apps Script real; solo sintaxis verificada.

## v341 — Ventas para Nubox (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- Pedido del dueño: generar con los datos de la app la planilla «Carga de ventas» de Nubox (conciliación bancaria), la misma que ya se había hecho a mano para la comercializadora (Plantilla_COMERCIALIZADORA.xlsx, ene–jul 2026) con las 30 columnas de la plantilla oficial `plantillaCargaVenta.xls`.
- Informes → tarjeta «Ventas para Nubox» (`nuboxCard`, al final de `vInformes`): elegir mes (por defecto el pasado), «Preparar archivo» muestra cantidad y total por tipo, avisos y las notas de crédito; «Descargar archivo para Nubox» baja `Ventas Nubox AAAA-MM.xlsx` (hoja «Ventas», fechas dd/mm/yyyy, armado en el navegador con `filaNubox`/`NUBOX_COLS`).
- Servidor: API `datosNubox(token, desde, hasta)` (RENDICION/SUPERVISOR/ADMIN/GERENCIA; lee DOCUMENTOS con sus fechas reales, sin la regla de «rinde con el día anterior»). Una fila por documento: factura 33 (34 exenta), boleta 39 (41), nota de débito 56, nota de crédito 61 (`tipoNubox_`). Guías no entran. RUT con dígito verificador (`rutNubox_`, `dvRut_` si Mi DTE lo trae sin dígito). Neto = round(total/1,19), IVA = total − neto. Boleta al público: RUT 66666666-6 y sin nombre; si se indicó a quién corresponde (v207) va con su RUT.
- Notas de crédito: la app no guarda qué factura anula. Se sugiere la factura del mismo RUT con el mismo total (la más reciente hasta la fecha de la nota) y se puede corregir/llenar en la pantalla; con folio la descripción es «NOTA DE CREDITO ANULA FOLIO n» y van Ref Tipo Documento (33) y Ref Folio. Sin folio queda vacío.
- Verificado con los 11.628 documentos de la plantilla de la comercializadora: 11.627 filas salen idénticas (la otra, folio 54858, tenía el neto de Mi DTE con $1 menos).
- Limitaciones: la app no guarda el monto exento (todo se trata como afecto); las fechas de las NC que la encargada movió a la de la factura (`moverNC`) salen con esa fecha; solo hay documentos desde que se importan a la app. Solo servidor/cliente probados con datos simulados.

## v342 — Hoja de inspección simple (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: simplificar. La hoja impresa (`imprimirInspeccion`) ya no lleva la diferencia de kilos (queda solo en la app) ni el cuadro «Total detalle» ni los bloques repetidos por forma de pago (Venta en efectivo / Crédito). Orden: RESUMEN corto (Efectivo → − gastos → **Entrega en mano**; transferencias por banco; cheques de cobranza; Crédito incl. cheques de ventas; **Total rendición**; el total no cambia) → **Ventas del día** (todos los folios en orden de número, con cliente, RUT, forma de pago y subtotales por forma al pie) → **Transferencias por banco** (venta y cobranza mezcladas, rotuladas «COBRANZA», para cotejar con el banco; un banco sin movimientos no sale) → **Cheques recibidos** (N°, banco, fecha, al día / a fecha) → Cobranza → devoluciones y depósitos (solo si hubo) → **Gastos** (con «Falta reponer $X» si corresponde) → firmas. Quien rinde con el día anterior conserva la tablita por día arriba.
- Bug de nombre de clase corregido: el título de cada bloque era `.bt`, que choca con el botón global `.bt` (v95) y salía como píldora naranja. Ahora es `.ibt`. Regla de siempre: grep en style.css y app.js antes de nombrar una clase.
- Probado con Playwright (`/home/claude/shots/shoot_ins.py`, datos inventados) generando el PDF; no probado imprimiendo desde el celular/tablet.

## v343 — Cobranza: varias facturas con un solo pago (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: con una transferencia de $500.000 pagar 3 facturas (150 + 150 + 100), incluso facturas que no están en la lista. En «Cobrar a un cliente», tras elegir al cliente, botón «Pagar varias facturas con un solo pago» (`#cmv`, función `varias`): 1) marcar las facturas y editar el monto de cada una (abonos) y/o «+ Agregar otra factura que no está en la lista» (N° de folio + monto, `folio_key` vacío); 2) cómo pagó (efectivo / transferencia con banco / cheque con sus datos, hasta 4 formas) con el monto del pago que se rellena solo con la suma. Aviso en vivo «cuadra / faltan / de más»; no deja registrar si el pago ≠ suma de facturas. Un solo `guardarCobro(token, fecha, cli, pagos[], items[])`: el servidor ya aceptaba lista de pagos e items, así que NO hay que pegar APPS_SCRIPT.js. Sin conexión se encola igual. Una factura agregada a mano queda como pago con ese folio (no baja el saldo de la lista salvo que calce por folio). Clases nuevas `.mvr`. Probado con Playwright y datos simulados.

## v344 — Cobranza de varias facturas: margen de $500 (solo frontend: app.js, sw.js)
- Pedido del dueño: en «Pagar varias facturas con un solo pago» el pago puede diferir hasta `TOL_COBRO` = $500 (de más o de menos) de la suma de las facturas. El aviso dice «cuadra con diferencia de $X (se ajusta) ✓» y al registrar la diferencia se suma/resta al pago más grande, de modo que el servidor (que exige pagos = suma de facturas) recibe montos exactos y las facturas quedan saldadas. Sobre $500 sigue bloqueado. No afecta el cobro de una sola factura. Probado con Playwright (dentro y fuera del margen).

## v345 — Cobros que no bajaban la deuda (requiere pegar APPS_SCRIPT.js COMPLETO; sw.js sube de versión)
- Reporte: cobros registrados (por «Cobrar a un cliente» o a mano) y el cliente seguía con deuda. Causas en `saldosClientes_`: (1) solo los créditos cargados de la planilla de control se enlazaban por `folio_key`; los de la app caían a comparar solo el N° de folio, y un mismo N° existe en boleta y factura y en distintos clientes; (2) el cliente del pago se buscaba solo por nombre (ignoraba el RUT que guarda el pago); un nombre escrito distinto y el pago se descartaba sin avisar; (3) el folio no se normalizaba (ceros, «.0»).
- Ahora `porKey` incluye todas las facturas a crédito, `fNorm` normaliza el folio en ambos lados y el cliente del pago se resuelve primero por RUT (`clientes['R'+rut]`) y luego por nombre. Probado en Node con datos simulados (boleta y factura con el mismo folio, pago a mano con nombre distinto). Sin probar en Apps Script real.

## v346 — Registro a mano de cobranza con varias formas de pago (solo frontend: app.js, sw.js)
- Pedido del dueño: poder pagar con varias formas una factura que no está en la lista. En «Registrar un pago a mano» (`vMov('COBRANZA')`), botón «+ Pagó una parte de otra forma» (hasta 4 formas; cada una con efectivo/transferencia+banco/cheque con sus datos y monto) y «Total del pago». Con extras se manda un solo `guardarCobro` (una fila por forma, mismo folio); sin extras sigue `guardarMov`. Servidor sin cambios. Probado con Playwright y datos simulados.

## v347 — Historial de créditos y comparación con la planilla (requiere pegar APPS_SCRIPT.js COMPLETO y subir app.js, sw.js, CLAUDE.md)
- Pedido del dueño: que la encargada de rendiciones vea el historial de créditos para ver cómo van y comparar con la planilla de control. Pantalla `vHistCred` (pestaña `histcred`, grupo Créditos; RENDICION/SUPERVISOR/ADMIN y GERENCIA solo lectura). Muestra emitido / cobrado / por cobrar / % cobrado, tarjeta «Comparación con la planilla de control» (documentos abiertos y monto de la planilla vs. lo que la app dice que se debe, y cuántos calzan / distintos / solo en la app), resumen por mes de emisión plegado, filtros (buscar cliente/RUT/folio, estado, comparación, vendedor, clientes/super/distribuidores), tabla con cada factura o boleta a crédito (pagadas y pendientes) y, al tocarla, sus pagos y lo que dice la planilla. «Descargar CSV» baja lo filtrado.
- Servidor: `historialCreditos(token)` (lectura, `conCache_('histcred')` sobre `saldosClientes_`, en `API` y `LECTURAS_`). Aplana facturas de clientes, supermercados y distribuidores y las cruza por `folio_key` con CREDITOS_CARGA. «Calza» = saldo de la app = monto abierto de la planilla (0 si la planilla la marca PAGADO). Las filas de la planilla que la app ya no ve como deuda (pagadas o cheque cobrado) salen como `soloPlanilla`. `BUILD_` = v347.
- Solo lectura; probado con datos simulados (Playwright) y sintaxis; nada probado en Apps Script real.

## v348 — Inventario en unidades sin decimales (requiere pegar APPS_SCRIPT.js COMPLETO)
- Caso: el bodeguero vio el jamón ahumado con decimales (Salió 8,2 · Quedan 2,6) en Inventario, que lo lleva en unidades. `inventarioDia_` convierte a unidades las salidas y retornos de Despacho con decimales de todo producto que el inventario cuenta en UN (kilos ÷ `kgUnidad_`; jamón ahumado 8,2 kg → 3 un, antes quedaban 2,8 en vez de 8). Es un parche: no se confirmó POR QUÉ llegaban kilos (falta saber qué columnas muestra Despacho para ese producto y qué unidad dice PRODUCTOS.unidad). Solo sintaxis verificada.

## v349 — Cabecera en celular: logo y calendario (solo frontend: style.css, sw.js)
- El logo de la cabecera de oficina se aplastaba (flex lo encogía): ahora `flex:none` y `object-fit:contain`. El calendario del día (`.fpop`, anclado a la derecha de la píldora) se cortaba por la izquierda en celular: en <900 px es `position:fixed`, centrado y con ancho máximo del 100 % menos 24 px. Solo CSS; sin probar en el teléfono.

## v350 — Menos peticiones por usuario (solo frontend: app.js, sw.js)
- App lenta con varios usuarios: el límite es Apps Script (≈30 ejecuciones simultáneas, lectura de hoja 0,3–0,9 s). Refresco automático de 15 s → 45 s; `FRESCURA` 20 s → 30 s; la precarga de oficina baja de 7 a 3 pantallas vecinas y ya no pide `historial` ni `cheques`. Vendedor/bodega conservan su precarga completa (para trabajar sin conexión). Solo sintaxis verificada; no medido con usuarios reales.

## v351 — «Sin conexión · N cambios por enviar» se queda pegado (solo frontend: app.js, sw.js)
- Caso: vendedor con wifi y 4 folios anotados, barra «Sin conexión» sin enviarlos (fallas del servidor ponen `EN_LINEA` en false y pausan lo automático 1–5 min). Ahora tocar la barra con cambios pendientes llama `reintentarYa()` (borra la pausa, hace ping y `sincronizar()`; si falla muestra el motivo `ULTIMO_FALLO`; si el servidor rechaza algo abre «Cambios por enviar»). El texto dice «toca para reintentar». El intervalo de 20 s sigue enviando pendientes aunque haya pausa, y «Actualizar» también borra la pausa. Solo sintaxis verificada.

## v352 — `calentar` más liviano (requiere pegar APPS_SCRIPT.js COMPLETO y ejecutar `activarPrecalentamiento()` una vez desde el editor)
- Caso: Ejecuciones mostró `calentar` de 64 s cada 5 min (más doPost de 2,4–3,8 s; ~1 consulta cada 10 s, sin saturación de concurrencia). Ahora corre cada 10 min, de 6:00 a 21:00, solo precalienta HOY (no ayer) y ya no precalcula `saldos`. `activarPrecalentamiento()` borra el disparador anterior y crea el de 10 min (hay que ejecutarla a mano una vez: `setup()` solo lo crea si no existe). `BUILD_` = v352. Solo sintaxis verificada.

## v353 — Migración a PHP + MySQL (etapa 1: acceso y catálogo; solo frontend config.js, sw.js + carpeta nueva `servidor-php/`)
- Motivo: Apps Script/Sheets da tiempos de espera y fallas con varios usuarios (límite ~30 ejecuciones, lectura de hoja 0,3–0,9 s). La empresa tiene una VPS con cPanel (lst.cl; PHP 8.1, MySQL). Base `lstcl_naranjo`, usuario `lstcl_app`, subdominio `naranjo.lst.cl` (SSL listo). La clave de la base NO está en el repo (va en `servidor-php/config.php`, ignorado por git).
- Plan por etapas: 1) tablas, login/claves/sesiones/usuarios, catálogo (HECHA); 2) lo diario (importar Mi DTE, folios, pagos, cobranza, gastos, depósitos, despacho, rendición); 3) el resto (inventario, créditos/cheques, caja chica, informes, supermercados/distribuidores, KPI). Se prueba en paralelo y se cambia cuando la etapa 2 esté probada con datos reales; la Sheet queda de respaldo. El cliente (`app.js`) no cambia: mismo `POST {"fn","args"}` → `{ok,data}`.
- Diseño: mismas tablas y columnas que SCHEMA (generadas por `servidor-php/herramientas/generar.js` → `schema.sql`, `config_negocio.json` con CFG). Capa de datos `lib/db.php` con la misma costumbre que `read_/append_/updateRow_/deleteRows_`: `leer`, `consultar(tabla, [col=>valor])` (con índice), `agregar`, `actualizar`, `cambiar`, `borrar`, `con_candado` (GET_LOCK). Texto vacío = '' y números vacíos = '' (como la hoja); booleanos se guardan 'TRUE'/'FALSE'; filas traen `_row` (= `_id`). Fechas siguen como texto `yyyy-MM-dd`.
- Para portar una función: escribirla en `servidor-php/lib/*.php` con el mismo nombre y agregarla a `$API` (y a `$LECTURAS` si solo lee) en `api.php`. Errores para la persona: `falla('mensaje')`; los demás se registran y salen como «Error del servidor (ref xxxx)».
- Claves: mismo hash que Apps Script (SHA-256 ×1000 con sal): las claves existentes siguen valiendo al migrar. Sesiones en tabla SESIONES (365 días). Bloqueo 5 intentos/15 min y tope por identificador en `_intentos`.
- Migración de datos: `servidor-php/EXPORTAR.js` (se pega como archivo aparte en el Apps Script de la planilla) manda cada hoja por tandas a `importar.php` (solo activo con `migracion_activa` y clave en config.php); reanuda si se corta.
- Prueba en paralelo: abrir la app con `?servidor=nuevo` (solo ese equipo; franja morada «SERVIDOR NUEVO»); `?servidor=antiguo` vuelve. Cambiar de servidor cierra la sesión local y no se hace con cambios por enviar. Mientras no se porten las pantallas, en el servidor nuevo solo funcionan login/usuarios/catálogo.
- Probado con SQLite (PHP 8.3) y `herramientas/probar_servidor.py`: 40 comprobaciones (login por RUT/correo, clave temporal, bloqueo, permisos, usuarios, reemplazo, batch, CORS) y el catálogo idéntico al de `APPS_SCRIPT.js` con datos de ejemplo. NO probado en MySQL real ni en el cPanel (MySQL: GET_LOCK, TRUNCATE, DECIMAL, índices).

## v353b — Migración por archivos (plan B)
- El `UrlFetchApp` de Apps Script no llegó a `naranjo.lst.cl/importar.php` («Dirección no disponible», aunque el archivo abre bien en el navegador): el hosting no deja entrar a Google. Plan B sin conexión Google→servidor: `servidor-php/EXPORTAR_ARCHIVOS.js` (`exportarAArchivos`) deja un .json por tabla (partes de 3.000 filas) en la carpeta «Migracion Naranjo» del Drive; `servidor-php/cargar.html` los sube desde el navegador a `importar.php` en tandas de 400 (clave de migración escrita en la página; bloquea si faltan partes de una tabla). Probado con SQLite y Playwright (partes, clave mala, partes faltantes); no con MySQL real.

## v354 — Migración a PHP, etapa 2, bloque 1: importar Mi DTE y folios del día (carpeta `servidor-php/`; la app no cambia)
- Migración de datos reales ya hecha en MySQL (por archivos, v353b). Pasos pendientes del dueño: `migracion_activa` en false, cambiar `migracion_clave`, borrar `importar.php` y `cargar.html` del servidor y la carpeta «Migracion Naranjo» del Drive.
- Portado a PHP (mismos nombres y respuestas que APPS_SCRIPT.js): `importarDTE`, `importarDetalle`, `listarTerminales`, `asignarTerminal`, `reasignarSinVendedor`, `misDocumentos` (en `$API`; `misDocumentos` y `listarTerminales` también en `$LECTURAS`). Archivos nuevos: `lib/dias.php` (lectura por día con la regla «rinde con el día anterior», clasificación de clientes `CLI_TIPO` —ahora en `config_negocio.json`, generado por `generar.js`—, `vendedor_rend`, `no_rend`) y `lib/importar.php`.
- `cruzar_adelantos()` es un STUB (no cruza nada) hasta el bloque 2, donde se porta con los adelantos de folio. `guardarInformeOrdenado` (sube Excel a Drive) NO se porta todavía: decidir si esos archivos van al hosting.
- Para el login de un VENDEDOR, el lote inicial ya incluye `misDocumentos`.
- Pruebas: `bash servidor-php/herramientas/correr_pruebas.sh` (SQLite limpia + php -S; 40 comprobaciones de etapa 1 y `probar_bloque1.py`). NO probado en MySQL real ni con datos reales.

## v355 — Migración a PHP, etapa 2, bloque 2: detallar folios y folios adelantados (carpeta `servidor-php/`; la app no cambia)
- Portado a PHP con los mismos nombres y respuestas que APPS_SCRIPT.js: `guardarDetalle`, `guardarDetalleVarios`, `guardarVarios`, `asignarClienteDoc` (`lib/detalle.php`, incluye `datos_cheque`) y `adelantarFolio`, `adelantarVarios`, `listarAdelantos` (lectura), `editarAdelanto`, `borrarAdelanto`, `reintentarAdelantos`, `aplicarAdelantoConNC` (`lib/adelantos.php`).
- `cruzar_adelantos()` de `lib/importar.php` ya no es stub: llama `cruzar_adelantos_real()` (cruce por N° de folio, margen `TOLERANCIA_ADELANTO`, REVISAR si el día ya se importó y el folio no está, descuentos/anulaciones → REVISAR, deshacer al editar/borrar un APLICADO).
- Diferencia con Apps Script: no hay caché por versión; `listarAdelantos` lee solo los documentos de los últimos 10 días antes del adelanto más antiguo (`indice_docs`) en vez de todo el historial.
- Pruebas: `bash servidor-php/herramientas/correr_pruebas.sh` (SQLite) ahora corre también `probar_bloque2.py`. NO probado en MySQL real ni en el teléfono.

## v356 — Migración a PHP, etapa 2, bloque 3: cobranza, gastos, proveedores, consumo y depósitos (carpeta `servidor-php/`; la app no cambia)
- Portado con los mismos nombres y respuestas que APPS_SCRIPT.js (`lib/movs.php`): `listarMov`, `guardarMov`, `editarCobranza`, `borrarMov`, `guardarCobro`, `listarClientes`, `porCobrar`, `getSaldosClientes` (= `saldosClientes_` completo: créditos de la app, créditos cargados de la planilla, cheques de venta como deuda hasta cobrarse, supermercados y distribuidores aparte, pagos por `folio_key`/folio/RUT/nombre), `efectivoParaDepositar`, `guardarDeposito`, `borrarDeposito`. `guardarMov`, `guardarCobro` y `guardarDeposito` quedan en `$NO_REPETIR` (reenvío sin duplicar). Lecturas en `$LECTURAS`: listarMov, listarClientes, porCobrar, getSaldosClientes, efectivoParaDepositar.
- No portado todavía: `subirAdjunto` (fotos a Drive), `vincularRut`/`cargarCreditos` y el resto de créditos/cheques (etapa 3). Sin caché por versión: `saldos_clientes()` lee DOCUMENTOS, PAGOS, COBRANZA y CLIENTES completos en cada llamada (si se nota lento con datos reales, cachear por versión de tablas).
- Pruebas: `bash servidor-php/herramientas/correr_pruebas.sh` corre ahora también `probar_bloque3.py` (60 comprobaciones). El `batch` lleva el token DENTRO de cada llamada (`['porCobrar',[token]]`); la prueba de batch del bloque 2 estaba mal escrita y ahora verifica el resultado interno.
- Solo probado en SQLite; no en MySQL real ni en el teléfono.

## v357 — Migración a PHP, etapa 2, bloque 4: Despacho, retornos, carga sugerida y devoluciones (carpeta `servidor-php/`; la app no cambia)
- Bloque 3 (v356) desplegado y probado por mí en el servidor real (navegador de la app de escritorio, sesión ADMIN, copia de prueba de MySQL): por cobrar 266 clientes en ~0,4 s, saldos totales $70.483.415 clientes / $34.428.384 supermercados / $44.773.290 distribuidores, cobro de varias facturas con un pago, editar forma de pago, gastos y depósitos (todo borrado después). Pendiente: comparar saldos con la app antigua cliente por cliente.
- Portado con los mismos nombres y respuestas (`lib/despacho.php`): `getDespacho` (facturado, guías, anulaciones aprobadas que restan kilos y avisan «vuelven», `retornoBloqueado` del día víspera), `saveDespacho` (regla «rinde con el día anterior», unidades salida_un/retorno_un que se conservan si no vienen, fila vacía se elimina, día cerrado bloquea), `getSugerido` (últimos 8 mismos días de la semana, descarta el más bajo, +20 %), `listarDevoluciones`, `guardarDevolucion` (valorada al precio de Mi DTE del día; en `$NO_REPETIR`), `asignarDevolucionCliente`, `completarDevolucion`, `borrarDevolucion`. Lecturas: getDespacho, getSugerido, listarDevoluciones.
- Sin caché por versión (el sugerido lee todo el historial del vendedor en VENTAS_DETALLE; si se nota lento, cachear). Fotos de devoluciones (`subirAdjunto`) siguen sin portar.
- Pruebas: `herramientas/probar_bloque4.py` (≈35 comprobaciones, incluye Javier jueves/viernes) corre con `correr_pruebas.sh`. Solo SQLite; no probado aún en MySQL real.

## v358 — Migración a PHP, etapa 2, bloque 5: Resumen del día, inspección, conteo de efectivo, avance y cierre (carpeta `servidor-php/`; la app no cambia)
- Portado con los mismos nombres y respuestas (`lib/resumen.php`): `getResumen` (= `resumen_`: venta neta, contado, crédito incl. cheques, a entregar / debe entregar, gastos por reponer, efectivo contado vs. esperado, kilos con precio de Mi DTE y todas las alertas de «Antes de cerrar»), `getInspeccion` (por vendedor o todos: transferencias por banco, cheques, cobranza, gastos, depósitos, devoluciones, créditos, desglose por día, folios), `getConteoEfectivo` / `guardarConteoEfectivo` (billetes y monedas por tipo; fila GENERAL; fila virtual `DIST_COBRANZA`), `getAvance` (con reemplazos), `cerrarRendicion`, `reabrirRendicion`, `archivoRendicion`. Lecturas en `$LECTURAS`: getResumen, getInspeccion, archivoRendicion, getConteoEfectivo, getAvance.
- **Sin Excel todavía**: `cerrarRendicion` cierra el día (RENDICIONES) pero deja `archivo_url` vacío; `vistaPreviaRendicion` responde «El archivo Excel de la rendición todavía no está disponible en el servidor nuevo». Decidir dónde se guarda (Drive u hosting).
- Caja chica: solo se LEE (`repos_de`, `cc_dia`, `cc_billetes_dia`); `guardarCajaChica` y compañía son etapa 3. Pruebas: `herramientas/probar_bloque5.py` (≈35 comprobaciones; corre con `correr_pruebas.sh`). Solo SQLite; no probado aún en MySQL real ni en la pantalla.

## v359 — Excel de la rendición en el hosting (servidor PHP; la app no cambia)
- Opción A elegida por el dueño: los archivos generados quedan en el hosting, no en Drive. `lib/xlsx.php` (escritor .xlsx con ZipArchive) y `lib/archivo.php` (port de `Hoja_`/`hojaVendedor_`/`generarArchivo_`): una hoja por vendedor (cuadratura con fórmulas, desglose por día, kilos, liquidación, ventas, cobranza, gastos, depósitos, cheques), RESUMEN, PROVEEDORES, CONSUMO, DEVOLUCIONES, EFECTIVO A DEPOSITAR, GASTOS, VENTA Y CREDITO y COBRANZA.
- Carpeta: `archivos_dir` de config.php o, por defecto, `$HOME/naranjo_archivos` (fuera de public_html). `Rendiciones/AAAA/MM mes/Rendición dd-mm-aaaa.xlsx`; borradores en `Rendiciones/Borradores/BORRADOR …`. Al cerrar se genera el definitivo y se borra el borrador. «Actualizar borrador» regenera (no rescata el «Efectivo recibido» escrito a mano: sale del conteo).
- Descarga con enlace firmado de 24 h (`descargar.php?f&t&e&s`, HMAC con `clave_firma` de config.php o derivada); no hay token en la URL. Las APIs `vistaPreviaRendicion`/`archivoRendicion`/`cerrarRendicion` siguen devolviendo `url` y `cerrada`, así app.js no cambió. `.cpanel.yml` copia también descargar.php.
- Fotos de respaldo (`subirAdjunto`) e informes de Mi DTE ordenados (`guardarInformeOrdenado`) irán en la misma carpeta (pendiente). Los «Ver» de adjuntos antiguos siguen apuntando a Drive.
- Prueba: `herramientas/probar_archivo.py` (abre el xlsx con openpyxl, recalcula con LibreOffice, sin errores de fórmula y efectivo a entregar y venta iguales al servidor). Solo SQLite; no probado en MySQL ni en el hosting real.

## v360 — Sin borrador descargable en Rendición (solo frontend: app.js, sw.js)
- Pedido del dueño: no descargar un Excel nuevo cada vez. Se quitó «Actualizar borrador» y el enlace «Ver borrador»; el adelanto es el propio Resumen (tarjetas y ficha de cada vendedor, impresión de inspección). El Excel se descarga solo al cerrar el día («Abrir archivo»). El servidor (`vistaPreviaRendicion`) sigue existiendo sin uso.

## v361 — El Excel de la rendición trae las fórmulas ya calculadas (servidor PHP: lib/xlsx.php)
- Pedido tras ver el archivo en Vista protegida de Excel (cifras vacías: no calcula fórmulas). `XlsxLibro` evalúa cada fórmula (SUM, ROUND, IF, HYPERLINK, + − × ÷, comparaciones, referencias y rangos de la misma hoja) y guarda el resultado junto a la fórmula (`<f>` + `<v>`); si una fórmula no se puede evaluar queda solo la fórmula. `fullCalcOnLoad` se mantiene. Probado: 121 fórmulas del archivo de prueba, todas con valor (las 2 «vacías» son `IF(...,"")` legítimos) y la suite SQLite completa en verde. Requiere desplegar en cPanel.

## v362 — Migración a PHP, etapa 3, bloque 6: créditos y cheques (carpeta `servidor-php/`; la app no cambia)
- Portado (`lib/creditos.php`, mismos nombres y respuestas): `cargarCreditos` (por `folio_key`; folio no numérico incluye cliente; recarga no duplica ni toca PAGADOS), `vincularRut`, `reintentarRut` (+ `resolver_rut`: por folio en DOCUMENTOS, luego alias/razón social, y aprende alias), `asignarVendedor`, `listarCheques`, `marcarCheque`, `listarNotasCredito`, `marcarNotaEmitida`, `historialCreditos` (usa `saldos_clientes()`), `listarBoletasSinCliente`. Lecturas en `$LECTURAS`: listarCheques, listarNotasCredito, historialCreditos, listarBoletasSinCliente.
- NO portado: planilla única de créditos y planilla por cobrar (Google Sheets), `sincronizarPlanillaCreditos`.
- Prueba: `herramientas/probar_bloque6.py` (corre al final de `correr_pruebas.sh`; limpia sus NC de prueba). Nota: `adelantarVarios` del bloque 2 es intermitente (REVISAR/ESPERANDO según el segundo); pasó en la repetición. Solo SQLite.
- Siguiente: inventario (bloque 7), caja chica/pozo, anulaciones, adjuntos, supermercados/distribuidores, KPIs, historial, Nubox.

## v363 — Migración a PHP, etapa 3, bloque 7: Inventario (carpeta `servidor-php/`; la app no cambia)
- Portado (`lib/inventario.php`): `getInventario` (STOCK solo ve TERMINADOS y CAMARA), `guardarInventario` (reemplaza el día de esos productos; BODEGA no puede fijar un inicial heredado), `agregarProductoInv`, `getConfigInventario`, `guardarConfigInventario` (orden, sección, ocultar y columnas de salida; ya no renombra, v338), `aplicarNominaInventario` (responde yaAplicada: la nómina viene en los datos migrados). Las columnas de salida personalizadas se guardan en la tabla `_config` (clave `INV_DEST`; se crea sola). `getInventario` y `getConfigInventario` en `$LECTURAS`. Sin caché por versión.
- NO portado: `generarPlanillaInventario` / `cargarSaldoDesdePlanilla` (Excel mensual en Drive).
- Prueba: `herramientas/probar_bloque7.py`. Solo SQLite.

## v364 — Migración a PHP, etapa 3, bloque 8: caja chica y pozo de monedas (carpeta `servidor-php/`; la app no cambia)
- Portado (`lib/caja.php`): `getCajaChica`, `guardarCajaChica` (INGRESO con billetes contados del día, REPOSICION, GASTO), `efectivoCajaChica`, `borrarCajaChica`, `getPozoMonedas`, `guardarDepositoMonedas`, `borrarDepositoMonedas`. Lecturas: getCajaChica, efectivoCajaChica, getPozoMonedas. Prueba: `probar_bloque8.py`. Solo SQLite.

## v365 — Migración a PHP, etapa 3, bloque 9a: anulaciones de folio (carpeta `servidor-php/`; la app no cambia)
- Portado (`lib/anulaciones.php`): `solicitarAnulacion` (en `$NO_REPETIR`), `listarAnulaciones`, `anulacionesPendientes`, `resolverAnulacion` (anulación completa deja el folio DETALLADO sin pagos; parcial que ya no cuadra vuelve a PENDIENTE), `borrarAnulacion`. Prueba `probar_bloque9a.py`. Solo SQLite.

## v366 — Migración a PHP, etapa 3, bloque 9b: historial, supermercados/distribuidores y cobranza de supermercados (carpeta `servidor-php/`; la app no cambia)
- Portado (`lib/canales.php`): `historial` (el enlace del Excel de cada día cerrado sale de `descargar.php`), `getCanal` (= `canal_`), `cargarSuperCreditos`, `getSuperCreditos`. Prueba `probar_bloque9b.py`. Solo SQLite. Sin caché (`getCanal` recalcula `saldos_clientes()`).

## v367 — Migración a PHP, etapa 3, bloque 9c: helados y Nubox (carpeta `servidor-php/`; la app no cambia)
- Portado (`lib/helados.php`): `getHelados`, `guardarHelados`, `borrarHelados` (el catálogo de 27 productos va dentro del archivo, `HELADOS_ITEMS`; el stock inicial e histórico viene de los datos migrados) y `datosNubox`. Prueba `probar_bloque9c.py`. Solo SQLite.
- Pendiente de etapa 3: `getKpis`, `subirAdjunto`/`borrarAdjunto` (fotos), `guardarInformeOrdenado`, `informeVentaDiario` y planillas de Drive (no se portarán salvo que se pidan), `listarPrecios`/`guardarPrecios` (sin uso).

## v368 — Migración a PHP, bloque 9d: fotos y comprobantes en el hosting (carpeta `servidor-php/`; la app no cambia)
- `lib/adjuntos.php`: `subirAdjunto` y `borrarAdjunto` (mismas reglas que Apps Script: tablas GASTOS/COBRANZA/PROVEEDORES/DEPOSITOS/DEVOLUCIONES, roles VENDEDOR/BODEGA/RENDICION/SUPERVISOR, máx. 15 MB, vendedor solo en lo suyo y día abierto). Archivos en `<archivos_dir>/Respaldos/<persona>/<AAAA-MM>/<fecha Tipo detalle $monto - persona>.ext`. El id guardado en `adjuntos` es `L:` + ruta en base64 (sin comas); los ids antiguos de Drive siguen mostrándose como enlace a Drive.
- Se ven con `descargar.php?a=<id>&e&s` (enlace firmado 24 h, solo dentro de Respaldos, rechaza `..`). `adjuntos_de()` (movs.php) arma esas URL. Prueba `probar_bloque9d.py`. Solo SQLite.
- Pendiente: `getKpis`, `guardarInformeOrdenado`.

## v369 — Los Excel se arman en la app (solo frontend: app.js, sw.js)
- Pedido del dueño: todo lo que se armaba en Google Sheets debe vivir en la app y descargarse. Saldos/«Política de créditos»: botón «Descargar Excel» (POR CLIENTE y DETALLE de la vista actual; reemplaza la planilla única de créditos). Inventario: «Descargar Excel» (una hoja por sección con lo que se ve en pantalla; reemplaza «Planilla del día»). Se arman en el navegador con XLSX, sin servidor.
- Pendiente: Reporte de venta (Informes), planilla por cobrar con cheques en cartera, Indicadores de gestión (`getKpis`), Excel ordenados de Mi DTE ya se descargan al importar.

## v370 — Reporte de venta mensual dentro de la app (servidor PHP `lib/reporte.php` + app.js, sw.js)
- Informes → «REPORTE DE VENTA»: elegir mes y «Descargar Excel». Servidor PHP `reporteVenta(token, mes)` (RENDICION/SUPERVISOR/GERENCIA/ADMIN; lectura) devuelve por día y línea (T1..Tn por terminal NARANJOT#, Supermercado, Distribuidor) venta neta, kilos, folios, RUT, propios, retorno, crédito (PAGOS CREDITO+CHEQUE / 1,19) y cobranza (bruta), más NC, del mes y del mes anterior. El navegador arma el Excel (`libroReporte`): hoja BASE DE INGRESO VENDEDORES con los mismos bloques y filas que NOVIEMBRE_2026 (totales con fórmula y valor calculado) y hoja KILOS POR PRODUCTO.
- Se quitó el flujo de Google Sheets (planilla base, `informeVentaDiario`). Faltan hojas Resumen, Resumen vendedores y Base de ingreso Resumen de la planilla manual; «Retorno %» queda vacío; KREEMS y Estacionalidad no se arman. Supuestos de retorno/crédito/cobranza sin confirmar contra la planilla. Probado en SQLite y Node; requiere desplegar el servidor.
- v370b: comparado en el servidor real con la columna del 27-11 de NOVIEMBRE_2026: venta T1–T5 y Supermercado exactas; kilos, folios, RUT y propios de T1–T5 también. Diferencias: **Distribuidor** (app 2.565.245 vs planilla 1.796.246: la app suma toda la venta de oficina/bodega que el terminal BODEGA, la planilla solo distribuidores), retorno (planilla algo mayor), crédito de T2/T4/T5 (depende de que el vendedor haya detallado sus folios) y cobranza de supermercados/distribuidores (manual en la planilla). Crédito de Supermercado y Distribuidor = su venta (todo es crédito).

## v371 — Servidor nuevo completo: Indicadores de gestión y se quitó lo de Drive (servidor-php/lib/kpis.php + app.js, sw.js)
- Pedido del dueño: dejar funcionando la app con el servidor nuevo y arreglar detalles después. `getKpis` portado (`lib/kpis.php`, ADMIN y GERENCIA, mismo resultado que `kpis_`; sin caché). Importar Mi DTE ya no sube los Excel ordenados a Drive (`guardarInformeOrdenado`) ni sincroniza la planilla única de créditos: quedan solo para descargar. Todas las funciones que llama app.js existen en el servidor PHP (verificado comparando nombres).
- Pendiente (detalles, después): comparar el Reporte de venta con la planilla manual (Distribuidor, retorno, crédito), hojas Resumen del reporte, planilla por cobrar con cheques, cierre de sesión de la migración (migracion_activa, borrar importar.php/cargar.html), re-migrar datos frescos antes del cambio real, fotos antiguas de Drive.

## v372 — La app pasa al servidor propio (PHP + MySQL) y empieza de cero (config.js, sw.js, servidor-php/lib/limpieza.php)
- Decisión del dueño: cambiar ya, con la base vacía (la app real casi no tenía datos), y subir la planilla de créditos desde Importar Mi DTE. `config.js`: por defecto `https://naranjo.lst.cl/api.php`; `?servidor=antiguo` vuelve a Apps Script (franja morada «SERVIDOR ANTIGUO»), `?servidor=nuevo` al nuevo. La marca `rn_srv` ('php'|'gas') en localStorage; al cambiar de servidor se borran sesión y caché del equipo (si no hay cambios por enviar). Los equipos que usaban el antiguo tienen que volver a entrar con su RUT/correo y clave (las claves migradas siguen valiendo).
- `limpiarParaEmpezar(token, 'EMPEZAR DE CERO')` (solo ADMIN, TEMPORAL): vacía todas las tablas salvo USUARIOS, PRODUCTOS, CLIENTES, SESIONES, HELADOS_MOV (stock de helados), _config y las de seguridad. Se usó una vez y se quita del código.
- Pendiente: fotos antiguas de Drive; la Sheet queda de respaldo y no se actualiza más; cerrar migración (migracion_activa=false, cambiar migracion_clave, borrar importar.php y cargar.html del servidor).

## v373 — Servidor nuevo en cero y se quitó la función de borrado (servidor-php/api.php)
- El 12-12-2026 se ejecutó `limpiarParaEmpezar` en naranjo.lst.cl: se vaciaron DOCUMENTOS, PAGOS, VENTAS_DETALLE, COBRANZA, DESPACHO, INVENTARIO_MOV, ADELANTOS, CREDITOS_CARGA, SUPER_CREDITOS, etc. Se conservaron USUARIOS (14), PRODUCTOS (54 en catálogo), CLIENTES, SESIONES y HELADOS_MOV. Verificado: saldos 0, por cobrar sin clientes, resumen del día en 0.
- Se eliminó `lib/limpieza.php`, su `require`, su entrada en `$API` y `probar_limpieza.py`. En el servidor puede quedar una copia vieja de `lib/limpieza.php` (el despliegue copia pero no borra); no está registrada en `$API`, así que no se puede llamar. Se puede borrar a mano desde el administrador de archivos.
- Pendiente del dueño: subir la planilla de créditos (Importar Mi DTE); cerrar la migración (`migracion_activa` false, cambiar `migracion_clave`, borrar `importar.php` y `cargar.html`).

## v374 — Cargar el saldo inicial del inventario desde una planilla (servidor PHP + app.js, sw.js; hay que desplegar en cPanel)
- Contexto: el 12-12 `limpiarParaEmpezar` vació INVENTARIO_MOV y DESPACHO (se avisó mal: ahí estaban los saldos del bodeguero). El respaldo de la Sheet antigua solo tiene inventario hasta el 02-12; el del viernes 11-12 lo tiene el dueño en otra planilla.
- API `cargarSaldoInicial(token, fecha, items=[{nombre|codigo, cantidad}], aplicar)` (RENDICION/SUPERVISOR/ADMIN). Con `aplicar=false` solo muestra qué cargaría y qué no calza; con `true` escribe filas SALDO_INICIAL de ESA fecha (reemplaza solo el saldo inicial de cada producto). **No toca Despacho, ingresos, salidas, cuadratura ni conteos** anotados ese día. Los días siguientes heredan del final. Coincidencia por código o por nombre (nombre actual, nombre_inv o nombre_vis, sin tildes/puntuación).
- App: Inventario → «Cargar saldo inicial» (ADMIN/RENDICION/SUPERVISOR): elegir día, subir Excel (formato del bodeguero «PRODUCTOS … INVENTARIO FINAL» + bloque de cámara «STOCK FINAL», o columnas Producto/Cantidad), elegir hoja, ver vista previa con los sin coincidencia y confirmar. `leerSaldosPlanilla` en app.js. Probado en SQLite y con Node; no probado en el servidor real.

## v375 — Cargar la planilla de cheques (servidor PHP + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: cargar el archivo `CHEQUES_SOCIEDAD.xlsx` (hoja CALENDARIO 2026: EMPRESA, FECHA DE RECEPCION, RAZON SOCIAL, MONTO, FECHA DE COBRO, BANCO, COBRADO, FOLIO, N° DE DOCUMENTO = N° de cheque). Cheques → «Cargar planilla de cheques» (RENDICION/SUPERVISOR/ADMIN): vista previa y confirmar. `leerChequesPlanilla` carga los que NO dicen «SI» en COBRADO (en cartera) y los PROTESTADO; los cobrados no se cargan. Archivo del 14-12: 52 (44 en cartera + 8 protestados, $26.951.501; mezcla CARNES SPA y KREEMS, la empresa queda en `obs`).
- Servidor: `cargarChequesCartera(token, filas, aplicar)`. Se guardan en `_config` (clave `CHEQUES_CARGADOS`, JSON) con clave `X|<hash>` y salen en `listarCheques` como origen «Planilla de cheques» (N°, banco, fecha de cobro, folios). **No tocan saldos ni deudas** (a diferencia de PAGOS/COBRANZA/CREDITOS_CARGA). Recargar no duplica; un cheque ya marcado COBRADO no vuelve a cartera; los protestados quedan en CHEQUES_ESTADO como PROTESTADO. Se pueden marcar cobrado/protestado como cualquier cheque.
- Un RUT en lugar de razón social (p. ej. 78081542-6) se muestra con la razón social del maestro de CLIENTES. Probado en SQLite con el archivo real; no en el servidor real.

## v376 — Planilla de créditos con abonos y saldo en columnas (solo frontend: app.js, sw.js)
- Pedido del dueño: exportar la planilla de créditos totales como la de control, con el saldo pendiente y cada abono en columnas aparte. Política de créditos → «Planilla de créditos (con abonos)» (`descargarPlanillaCreditos(r)`, junto a «Descargar Excel», que sigue igual). Se arma en el navegador con los datos de `getSaldosClientes` (sin cambios en el servidor).
- Hoja CREDITOS: una fila por factura/boleta a crédito (clientes, supermercados y distribuidores; pagadas y pendientes), ordenada por cliente y fecha. Columnas: Documento, Cliente, RUT, Condicion, Folio, Fecha, Monto (crédito original), por cada abono «Abono N / Fecha abono N / Forma abono N» (tantos como el máximo de pagos de una factura), **Total abonado** y **SALDO PENDIENTE** (fórmulas: se actualizan si se anota otro abono a mano), ¿PAGÓ? (SI / PARCIAL / NO / CHEQUE, también fórmula), Vendedor, Tipo de cliente, Días (solo si hay saldo), Metodo (marca «Cheque en cartera»). Fila TOTAL con SUM y filtro automático. Hoja ABONOS SIN FACTURA si hay pagos o NC que no calzaron con ninguna factura.
- Compatible con «Importar → planilla de créditos» (`leerCreditos`): los encabezados Cliente/Monto/¿PAGÓ?/Folio se reconocen y las filas con ¿PAGÓ? = SI se omiten; la fila TOTAL no tiene cliente. Ojo: al re-subirla, Monto es el crédito original (no el saldo); los abonos ya hechos en la app se siguen aplicando desde Cobranza.
- Probado en Node con datos simulados y recalculado con LibreOffice (saldos y totales coinciden). No probado con datos reales ni en el teléfono.

## v377 — Planilla de créditos: abonos ordenados por fecha (solo frontend: app.js, sw.js)
- Dentro de cada factura los abonos van de más antiguo a más nuevo (Abono 1 = el primero). Las columnas crecen de 3 en 3 según la factura con más abonos (un pago mixto cuenta como un abono por forma, misma fecha). Probado en Node con 8 abonos y abonos desordenados; no con datos reales.

## v378 — Se quitó agregar productos desde la app (solo frontend: app.js, sw.js)
- Pedido del dueño: los productos nuevos los va a dar de alta él mirando la planilla de productos (nombres de Mi DTE), para que no se confundan. Fuera la tarjeta «¿Falta un producto?» de Inventario y «Agregar producto» del editor de planilla. El editor sigue ordenando, moviendo de sección, ocultando/mostrando y editando columnas de salida. `agregarProductoInv` queda en el servidor sin uso desde la app. Solo sintaxis verificada.

## v379 — Cheques recibidos por día (requiere desplegar el servidor en cPanel; app.js, sw.js)
- Pedido del dueño: poder descargar el detalle de los cheques recibidos por día. Cheques → «Descargar cheques por día» (RENDICION/SUPERVISOR/ADMIN/GERENCIA): elegir desde/hasta (por defecto el mes en curso) y baja `Cheques recibidos <desde> a <hasta>.xlsx` (`descargarChequesPorDia`, se arma en el navegador). Hoja POR DIA: los cheques de cada día (cliente, RUT, documento, origen, vendedor, N° cheque, banco, fecha del cheque, Al día / A fecha respecto del día en que se recibió, estado) con «TOTAL dd-mm-aaaa» (fórmula SUM) y total del período. Hoja RESUMEN: una fila por día (cantidad, total, al día, a fecha) y total.
- Servidor: `listarCheques(token, desde, hasta)`; con las dos fechas devuelve los cheques RECIBIDOS en el período en todos los estados (cobrados y protestados también; máx. 13 meses). Sin fechas funciona igual que antes (cartera + cobrados de 45 días). Con el servidor sin desplegar solo salen los últimos 45 días de cobrados. Los cheques sin fecha de recepción no entran (la planilla de cheques cargada a veces no la trae).
- Probado en Node con datos simulados y recalculado con LibreOffice (totales por día y del período cuadran); `php -l` OK; no probado en el servidor real ni en pantalla.

## v380 — Producto PTR008 en la nómina (servidor PHP; requiere desplegar en cPanel)
- «QUESO UNTABLE CHEDDAR TONADITA 10X100GR» (código PTR008, LAMINADOS, PACK_VENTA pack 20 (corregido: era 10); pedido del dueño con foto de su planilla). `NOMINA_EXTRA` (lib/inventario.php) + `asegurar_nomina_extra()`: la primera vez que alguien abre Inventario o el catálogo (Despacho) lo crea en PRODUCTOS (después del untable clásico) y deja la marca `NOMINA_EXTRA_v1` en `_config`; no repite. También en `config_negocio.json` (UNIDADES y orden de Despacho). Para otro producto faltante, sumar una fila a `NOMINA_EXTRA` y cambiar el nombre de la marca. Probado en SQLite (suite completa); no en el servidor real.

## v381 — «Lo que fue a los bancos» en el Resumen del día (solo frontend: app.js, sw.js)
- Pedido del dueño: un resumen de lo que se fue a los bancos. Tarjeta plegable `details.avd.bcoc#bco` en `vResumen` (bajo «Avance de vendedores»): tabla por banco (BICE, ESTADO, SANTANDER, y «Otro» si hay) con Transferencias de ventas, Transferencias de cobranza, Depósitos de efectivo y Total, más tabla «Por vendedor». Sale de `getInspeccion(fecha, '')` (`transf` por banco con `tipo` Venta/COBRANZA y `depositos`), sin cambios en el servidor. No incluye cheques, el depósito de billetes del Conteo de efectivo (no tiene banco) ni los depósitos de monedas del pozo; supermercados y distribuidores no entran porque no se rinden (su cobranza no aparece aquí). Recuerda abierto/cerrado en `localStorage rn_bco`.
- Probado con la copia de prueba (SQLite) en pantalla; no con datos reales.

## v382 — «Bancos» pasa a su propia pantalla en Caja (solo frontend: app.js, sw.js)
- Pedido del dueño: el resumen de lo que fue a los bancos (v381) no va en el Resumen del día. Se quitó esa tarjeta y hay una pestaña «Bancos» (`vBancos`, grupo Caja, después de Depósitos; RENDICION/SUPERVISOR/ADMIN y GERENCIA solo mira) con el día elegido arriba: KPIs por banco y total, tabla Por banco (ventas / cobranza / depósitos de efectivo) y Por vendedor. Mismo cálculo de v381 (`getInspeccion` con vendedor ''); servidor sin cambios. Probado en pantalla con datos de ejemplo (SQLite).

## v383 — Banco ITAU y Excel de un solo vendedor (requiere desplegar el servidor en cPanel; app.js, style.css, sw.js)
- **Banco ITAU** (transferencias y depósitos): `BANCOS` en `config_negocio.json`, `BANCOS_EMPRESA` (detalle.php), `BANCOS_RES` (resumen.php) y los selectores/botones de la app (ahora 4 columnas; en celular angosto 2). Excel de rendición: columna «TRANSF. ITAU» en VENTAS DEL DÍA, COBRANZA y RESUMEN, y línea «Transferencias Itaú» en la cuadratura (20 filas; fórmulas desplazadas y verificadas recalculando con LibreOffice). Los bancos de cheques ya incluían ITAU. VENTA Y CREDITO / COBRANZA históricas no cambian (una sola columna TRANSFERENCIA).
- **Excel por vendedor**: en la ficha (`abrirVendedor`) botón «Descargar Excel» (oficina; no GERENCIA) → API `vistaPreviaVendedor(token, fecha, vendedor)` (RENDICION/SUPERVISOR/ADMIN): arma un libro con solo la hoja de ese vendedor (`generar_archivo(..., $solo)`), con lo que lleve hasta ahora, en `Rendiciones/Borradores/<vendedor> dd-mm-aaaa.xlsx`; enlace firmado `descargar.php?t=V&v=`. No cierra nada ni toca el archivo del día.
- La prueba «catálogo igual al de Apps Script» de `probar_servidor.py` sigue fallando a propósito (PTR008 y ITAU no están en APPS_SCRIPT.js, que es solo respaldo). Probado en SQLite; no en el servidor real.

## v384 — Cargar el inventario «de ahora» (con las salidas de hoy ya descontadas) desde la planilla Nómina (requiere desplegar el servidor en cPanel; app.js, sw.js)
- Caso: el bodeguero dejó la «Nomina_inventario.xlsx» (Sección, Código, Producto, Kilos, Unidades, Packs / Cajas, Un. por pack/caja) contada a media tarde, después de las salidas y antes de los retornos. Cargarla como saldo inicial del día habría descontado las salidas dos veces.
- `cargarSaldoInicial(token, fecha, items, aplicar, conSalidas)`: con `conSalidas` el saldo inicial que se guarda es `contado + salidas de vendedores + otras salidas − retornos − entradas (ingreso, ingreso2, cuadratura)` del día (`inventario_dia`), así el stock de ahora queda justo igual a lo contado y los retornos se suman encima. La respuesta trae `inicial` por producto.
- Items del formato Nómina `{seccion, codigo, nombre, kilos, unidades, packs, packUn}`: el servidor elige la columna según la unidad del inventario (KG → kilos; UN → unidades, o packs × pack, o cajas si el modo es CAJA; casilla vacía = 0). La sección desambigua productos con el mismo nombre (CHULETA VETADA, TRUTRO…). Formato antiguo `{nombre|codigo, cantidad}` sigue valiendo.
- App: en «Cargar saldo inicial» casilla «Este conteo es de ahora…» (marcada sola con el formato Nómina); la vista previa muestra «parte el día con N». Probado en SQLite (final = contado); no en el servidor real.

## v385 — Cobranza a mano: el botón se quedaba en «Guardando…» (solo frontend: app.js, sw.js)
- Caso (WhatsApp de la encargada): al registrar una cobranza de un cliente que no está en la lista, el botón «Agregar» quedaba con el giro «Guardando…» para siempre y, si salía de la pantalla, creía que no se había guardado. Causa: `#ad` de `vMov` llamaba `botonOcupado` pero en el `finally` solo hacía `b.disabled = false` (nunca `libre()`), así el texto/giro no volvía. Ahora `finally { libre(); }`. El guardado en sí ya funcionaba. Solo sintaxis verificada; pedir confirmación en terminal real.

## v386 — Depósitos vuelve a registrarse desde oficina; un pago para varias facturas en el registro a mano (solo frontend: app.js, sw.js)
- Pedido del dueño: la oficina (ADMIN/RENDICION/SUPERVISOR) vuelve a poder registrar y borrar depósitos de un vendedor (se revierte v285: `soloVer = false` en `vDepositos`; el servidor ya lo permitía).
- Caso (WhatsApp de la encargada): «2 cobranzas con 1 cheque» de un cliente que no está en la lista. En «Registrar un pago a mano» (`vMov('COBRANZA')`) botón «+ Con este mismo pago se pagó otra factura» (`#mfa`, filas `[data-mf]` con folio y monto): el pago único (forma/banco/cheque del formulario) vale la suma de todas las facturas y se manda con un solo `guardarCobro` (una fila de COBRANZA por factura, así que un cheque queda en dos filas con el mismo N° y su parte del monto). No se mezcla con «Pagó una parte de otra forma». Servidor sin cambios. Solo sintaxis verificada.

## v387 — Cobranza sin vendedor: se asigna sola y se puede corregir (servidor `lib/movs.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: pagos registrados desde oficina («Registró Rendición») salían sin vendedor. `guardarCobro` desde oficina usaba el vendedor del primer pago (vacío). Ahora, si no hay, toma el de la factura (`DOCUMENTOS.vendedor` por `folio_key`). Los de facturas que no están en la lista (folio_key vacío) siguen sin vendedor.
- «Editar» en Cobranza ahora se llama «Editar pago» y trae un selector «Vendedor» (oficina): `editarCobranza` acepta `vendedor` y lo cambia en esa fila. Solo sintaxis verificada.

## v388 — Cambiar el terminal solo por un día (servidor PHP + app.js, sw.js; hay que desplegar en cPanel)
- Caso: Javier salió con la tablet de Mario (NARANJOT11) el 15-12; cambiar el vendedor del terminal lo cambiaba para todos los días. Importar Mi DTE → «Terminales de Mi DTE» ahora tiene, por cada día mostrado, una columna «Solo el <día>» (selector con «— el de siempre —»). API `asignarTerminalDia(token, terminal, fecha, vendedor)` (RENDICION/SUPERVISOR): pasa los documentos y líneas de ese terminal y ese día al vendedor elegido SIN tocar USUARIOS ni otros días; vendedor vacío quita el cambio. Día cerrado se rechaza.
- El cambio queda en `_config` clave `TERMINAL_DIA` (`{"AAAA-MM-DD|TERMINAL": usuario}`); `vend_de_terminal()` lo aplica en `importarDTE`, `importarDetalle` y `reasignar_sin_vendedor`, así volver a importar ese día no lo deshace. `listarTerminales` devuelve `soloDia`. Prueba `herramientas/probar_terminal_dia.py`. Folios ya anotados/detallados por el vendedor equivocado no se mueven solos (el detalle ya hecho queda con sus pagos).

## v389 — El cambio de terminal «solo ese día» también vale para ventas de oficina (servidor PHP `lib/dias.php`; hay que desplegar en cPanel)
- Caso: terminal BODEGA (2 ventas de oficina, cliente fuera de la lista) puesto «Solo el 15-12» a Mario; en el Resumen seguían en «Sin clasificar». Causa: `vendedor_rend()` reasigna en memoria los documentos de oficina por cliente (→ SIN_CLASIFICAR) e ignoraba `DOCUMENTOS.vendedor`. Ahora, si hay cambio manual del día para ese terminal+fecha (`terminal_dia_mapa`), manda el vendedor guardado. Prueba nueva en `probar_terminal_dia.py` (folio 1005: de Sin clasificar al vendedor elegido). Solo SQLite.

## v390 — Editar o quitar salidas adicionales ya hechas (solo frontend: app.js, sw.js)
- Pedido del dueño. En Despacho, cada línea de «Salidas adicionales de hoy» (`#dxl`) tiene el botón «Editar» (`abrirEditarExtra`): se cambian kilos/unidades/hora o se toca «Quitar» (con confirmación). La diferencia se suma o resta a la salida del producto (`moverSalida`, no baja de 0), se reescribe el tramo `EXTRA hh:mm …` en `DESPACHO.obs` (`segsDe`/`valsDe`/`textoExtra`) y se guarda al tiro con `saveDespacho`. Servidor sin cambios. Solo sintaxis verificada. (sw.js = v389; el v389 del servidor no lleva cambio de sw.)

## v391 — Lo facturado a distribuidores y supermercados es siempre crédito por el total (servidor PHP `lib/movs.php`; hay que desplegar en cPanel)
- Pedido del dueño: no importa si la factura dice crédito o contado, la de un distribuidor siempre se acredita. `saldos_clientes()` ya los trataba como crédito, pero si el folio tenía algún pago a crédito parcial (o se había detallado distinto) quedaba solo esa parte. Ahora el crédito de cada documento de canal DISTRIBUIDORES/SUPERMERCADOS es siempre su `total` (las NC siguen restando). Solo SQLite (la única falla de la suite es la comparación de catálogo con Apps Script, conocida).

## v392 — Distribuidores: cada documento dice si fue a crédito (solo frontend: app.js, sw.js)
- En Ventas → Distribuidores (y Supermercados con la vista completa), la tabla de documentos de cada cliente muestra Fecha | Documento | Total | Crédito: «Fue a crédito» (con «Mi DTE decía contado» si corresponde) o «Baja el crédito» para notas de crédito. Se quitaron Condición y Estado. Solo sintaxis verificada.

## v393 — «Avance de vendedores» respeta «Rinde con el día anterior» (servidor PHP `lib/resumen.php`; hay que desplegar en cPanel)
- Caso Muñoz (rinde el miércoles con el martes): el Avance mostraba «Sin folios» el 16 aunque tenía 26 adelantos aplicados. `getAvance` contaba documentos, cobranza, gastos, depósitos y pagos con `por_fecha_raw` (solo ese día) mientras los adelantos sí sumaban la víspera. Ahora usa `por_fecha` (regla v110) en todo. Resumen, Mis folios y Gastos ya la aplicaban.

## v394 — «Rinde con el día anterior»: el día cerrado que cuenta es el de rendir (servidor PHP `lib/dias.php`, movs, detalle, adelantos; hay que desplegar en cPanel)
- Caso: Muñoz sale el 15 y rinde el 16; la cobranza del 15 se ve en el 16 pero al editarla pedía abrir el 15 (cerrado). `dia_rinde($fecha,$vend)` = día siguiente si el vendedor rinde con el día anterior (`ventana_ra(fecha).ocultas`) y `asegurar_abierta($fecha, $vend)` revisa ESE día. Aplica a cobranza, gastos, proveedores/consumo, depósitos, cobro múltiple, folios anotados y cliente de boleta. Sin vendedor se comporta como antes. Probado en SQLite (10 cerrado + 11 abierto edita; 11 cerrado bloquea); suite completa en verde.

## v395 — Kilos/liquidación con packs en la unidad de venta (servidor PHP; hay que desplegar en cPanel)
- Caso (Excel de rendición de José Muñoz 15/16-12): la tabla KILOS y la LIQUIDACIÓN comparaban la salida/retorno de Despacho (guardados en UNIDADES para PACK_ANOTA/PACK_VENTA) con lo facturado en Mi DTE (en PACKS): filete Sadia salió 24 un (6 packs) y se facturaron 4 packs → «diferencia 12» = $239.724; en total ≈ $1.122.502 de diferencia falsa y «Venta por kilos» inflada en la liquidación. Las trabajadoras corrigieron la planilla a mano dividiendo por el pack (6/2/4/4/0).
- `factor_venta(codigo)` / `es_pack(codigo)` / `mapa_pack()` (catalogo.php): dividen salida y retorno por el pack en PACK_ANOTA y PACK_VENTA (cajas y el resto: 1). Se usan en `kilos_de` (Resumen, ficha, KPI; ahora incluye también los productos con pack aunque su unidad sea UN) y en la hoja KILOS/LIQUIDACIÓN del Excel (`archivo.php`). Lo guardado en DESPACHO/INVENTARIO NO cambia (sigue en unidades).
- Pendiente (decisión del dueño): llevar TODO (Despacho e inventario) en la unidad de venta de Mi DTE, sin conversiones; hay que revisar con las trabajadoras producto por producto (planilla «Packs - corrección y revisión»). Dudas: mantequilla 12X125 (app 48/24, ellas 2/-) y si las empanadas/sopaipillas se venden por pack. Suite SQLite igual que antes (solo falla la comparación de catálogo con Apps Script, conocida); la corrección no tiene prueba propia.

## v396 — Cuadro «Cuadratura de la venta» en la ficha del vendedor (servidor PHP `lib/resumen.php` + app.js, style.css, sw.js; hay que desplegar en cPanel)
- Pedido de la encargada (audio del 16-12): ver de un vistazo si lo facturado cuadra con la mercadería. En `abrirVendedor` (ficha), bajo el bloque de arriba: **Venta facturada según Mi DTE** (suma de documentos, `ventaDocs`) · **Venta valorizada según mercadería** · **Diferencia** (chip «Cuadra» si |dif| ≤ $1.000, si no «Revisar»); más abajo **Venta facturada − Notas de crédito (− devoluciones) = Venta neta** (la línea de NC sale en 0 si no hay).
- Valorizada = Σ (salida − retorno) de TODOS los productos del Despacho (kilos, unidades, packs, cajas; packs ya divididos por `factor_venta`, v395) × precio de Mi DTE del día (`precios_kg`: vendedor|producto, luego producto). `kilos_de` devuelve `valorizada` y `sinPrecio` (productos sin precio ese día, no se valorizan; se avisan). Con retorno sin anotar avisa que es provisoria. Sin salida en Despacho muestra «no hay mercadería para comparar».
- Solo en la ficha; no está en la hoja impresa ni en el Excel. Prueba: `probar_bloque5.py` (valorizada = (10−2)×3000). Frontend probado solo con sintaxis; no visto en pantalla.

## v397 — Descuentos hechos en Mi DTE en la «Cuadratura de la venta» (servidor PHP `lib/resumen.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: un cliente (Higueras) tuvo un descuento y apareció una diferencia de plata. La venta valorizada usa los precios de las LÍNEAS del Informe de ventas (cantidad × precio), pero el total del documento (Ventas Diarias) ya viene con el descuento, así que la diferencia salía como «salió más de lo que se facturó».
- `descuentos_dte($ds, $detV)`: por folio compara la suma de líneas con el total del documento (no guías ni NC; margen $5); `getInspeccion.vendedores[].descuentoDTE = {total, lista[{folio, cliente, lineas, total, descuento}]}`. La ficha suma esa línea «+ Descuentos hechos en Mi DTE» (con cliente y folio) antes de comparar. Si no hay descuentos no cambia nada.
- Prueba en `probar_bloque5.py`. Solo SQLite; no visto en pantalla ni con datos reales.
- Sin resolver: «cobranza no se actualiza». Sospecha no confirmada: las notas de crédito de Mi DTE de clientes normales NO bajan su deuda (solo las de supermercados y distribuidores, `$superNC`); aplicarlas solas podría descontar dos veces cuando el vendedor ya anotó una línea NOTA_CREDITO en el folio.

## v398 — Efectivo a depositar suma los gastos del día (servidor PHP `lib/resumen.php`, `lib/archivo.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: los gastos que el vendedor pagó con la plata de la ruta bajan los billetes contados, y la caja chica los repone; por eso **Efectivo a depositar = billetes contados + gastos del día − caja chica**. `getConteoEfectivo` devuelve `gastos` (suma de los gastos de los vendedores del día); Efectivo del día muestra la línea «Gastos del día (los repone la caja chica)» y la hoja EFECTIVO A DEPOSITAR del Excel trae «(+) Gastos del día». La tabla «billetes a depositar» por tipo no cambia (los gastos no tienen billetes). Las monedas siguen sin depositarse. Solo SQLite; no visto en pantalla.

## v399 — Caja chica separada por día (servidor PHP `lib/caja.php` + app.js, style.css, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: en Caja chica los gastos de cada día salían mezclados con los otros días en «Movimientos». `getCajaChica` ahora devuelve `dias` (últimos 45 días): por día, los gastos de cada vendedor (gastado / repuesto / falta, detalle y reposiciones hechas), los gastos de la caja y la plata sacada del efectivo, con totales del día. `vCajaChica` reemplaza «Gastos por reponer» y la tabla «Movimientos» por una tarjeta por día (fecha, chip «Falta reponer $X» o «Repuesto ✓», «Total del día»), botón Reponer por vendedor y × para borrar. `pendientes` se mantiene (suma «faltan reponer» arriba). Solo sintaxis verificada.

## v400 — Detalle de la nota de crédito: producto, peso y motivo (servidor PHP `lib/detalle.php`, `lib/adelantos.php` + app.js, style.css, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: si un folio lleva nota de crédito, anotar de qué producto, cuánto pesa y por qué (causas sugeridas: «Mal facturado», «Producto en mal estado», «Otros» con texto). Cliente: `camposNC`/`leerNC` (app.js) con producto (lista del catálogo, también libre), peso o cantidad en texto («2 kg»), «+ Otro producto» y botones de motivo. Sale en el detalle completo (cuando hay una línea NOTA_CREDITO, también con «Dejar la diferencia como nota de crédito») y en «Anotar un folio» al marcar «+ Lleva nota de crédito». Es obligatorio en esas pantallas.
- Servidor: la línea NOTA_CREDITO trae `nc = {items:[{producto,cantidad}], motivo, detalle}`; `nc_texto()` lo guarda como texto en `PAGOS.referencia` (sin columnas nuevas, máx. 250 caracteres) y `listarNotasCredito` ya lo entrega como `nota`: se ve bajo cada nota en «Notas de crédito» y en la columna «Motivo» del Excel. El adelanto conserva `nc` dentro de su JSON `pagos`. Las NC que crea solas el servidor (`aplicarAdelantoConNC`) quedan sin detalle. Solo sintaxis verificada; no visto en pantalla.

## v401 — Trutro entero interfoliado en la cámara (servidor PHP; requiere desplegar en cPanel)
- Pedido del dueño (listado de Mi DTE del 18-12): agregar «TRUTRO ENTERO INTERFOLIADO 15 KILOS» (código PC301) al inventario. Va en CÁMARA, justo después de TRUTRO CUARTO (33), por kilo. `NOMINA_EXTRA` (lib/inventario.php) ahora lleva la unidad como 5.º dato y la marca pasó a `NOMINA_EXTRA_v2`: la primera vez que alguien abre Inventario se crea (los que ya existen se saltan). No se agregó a Despacho. Suite SQLite en verde.

## v402 — Billetes por tipo en «Efectivo del día» y cheques en el día que se rinde (frontend: app.js, style.css, sw.js; servidor PHP `lib/creditos.php`, hay que desplegar en cPanel)
- Efectivo del día: el recuadro resumen agrega «Cuántos de cada billete» (cantidad × valor de lo contado, en vivo). Es lo contado; el «Efectivo a depositar» además suma los gastos del día (v398), que no son billetes.
- Cheques: `cheques_todos()` usa `dia_rinde(fecha, vendedor)` como día de recepción (`recibido`) para ventas y cobranza, así el cheque de quien rinde con el día anterior sale solo en el día que rinde (listado y «Descargar cheques por día»). Prueba `probar_cheques_ra.py`.
- Pendiente: la inspección/Resumen ya usan `por_fecha` (ventana v110), no se tocaron.

## v403 — Reponer gastos pide el detalle de billetes (servidor PHP `lib/caja.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño. «Reponer» en Caja chica abre `reponerGastos`: monto (se rellena con lo que falta) y cuánto se entrega de cada billete ($20.000…$1.000); lo que falta para el monto se toma como monedas. `guardarCajaChica(REPOSICION)` guarda `billetes` en las columnas b20000…b1000 de CAJA_CHICA, rechaza billetes que suman más que el monto y exige billetes si el monto es ≥ $1.000. Las reposiciones del día muestran el detalle («1 × $5.000 · 1 × $2.000 · monedas $1.000»). Las antiguas sin detalle no lo muestran.
- Pendiente (hablado, sin hacer): gastos «de caja chica» (plata que la encargada dio antes) que no bajen lo que entrega el vendedor ni se repongan; falta que el dueño diga quién marca el origen.

## v404 — El Excel de la rendición muestra los packs facturados sin salida (servidor PHP `lib/archivo.php`; hay que desplegar en cPanel)
- Caso (Aguilera 18-12): la ficha/Resumen mostraba mantequilla Tonadita 12X125G y 6X250G (facturadas 2 packs, sin salida anotada, −$26.740 y −$25.212) pero la tabla KILOS del Excel no las traía (total −0,90 kg contra −4,88 en pantalla). El Excel excluía de «(sin salida anotada)» los productos con pack (`!es_pack`); `kilos_de` sí los cuenta. Ahora usa la misma regla: `unidad != UN || es_pack`. Solo sintaxis verificada.

## v405 — Se revierte v404 (servidor PHP `lib/archivo.php`; hay que desplegar en cPanel)
- El dueño dijo que ese día NO se facturó mantequilla a Aguilera: el Excel (sin esas filas) estaba bien y la ficha/Resumen (`kilos_de`) las mostraba por error (factura 2,00 de cada mantequilla, −$51.952). Se vuelve a la condición anterior en el Excel. Pendiente: ver de dónde sale ese «facturado» en VENTAS_DETALLE (¿otro día, otra fecha de importación o línea de otro vendedor?) y corregir `kilos_de`.

## v406 — Se vuelve a v404 (servidor PHP `lib/archivo.php`; hay que desplegar en cPanel)
- Aclaración del dueño: el 18-12 SÍ se facturó mantequilla a Aguilera y bodega no anotó la salida en Despacho; la ficha estaba bien y el Excel era el que no mostraba esas filas. v405 fue un error: se restaura la regla de v404 (el Excel incluye «(sin salida anotada)» también para productos con pack, igual que `kilos_de`). Pendiente de bodega: anotar la salida de mantequilla en Despacho.

## v407 — Menú lateral de a un grupo, más compacto y animado (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: se quedaban abiertos todos los grupos y el listado era muy grande. Ahora es acordeón: al abrir un grupo se cierran los demás (también al navegar, queda abierto solo el de la pantalla actual); se quitó `data-man`. Letras y espacios más chicos; grupo activo con fondo suave y pantalla activa con fondo cobre translúcido. Animaciones: las pantallas del grupo entran escalonadas (opacidad + 8 px), la pantalla se desplaza 4 px al pasar el cursor y el ícono del grupo crece un poco. Solo opacidad/posición (regla v83); sin movimiento con `prefers-reduced-motion`. Solo sintaxis verificada.

## v408 — Menú lateral: se vuelve al diseño de v297 conservando el acordeón y las animaciones (solo frontend: style.css, sw.js)
- Pedido del dueño: «mantén el diseño de antes». Se quitaron de v407 los tamaños y colores más chicos (títulos, pantallas, fondo del grupo activo); queda lo de comportamiento: un solo grupo abierto a la vez (app.js) y las animaciones (pantallas entran escalonadas, desplazamiento al pasar el cursor, ícono del grupo que crece). Solo sintaxis verificada.

## v409 — Rendición cerrada = Despacho y retorno bloqueados (servidor PHP `lib/despacho.php` + app.js, sw.js; hay que desplegar en cPanel)
- El servidor ya rechazaba `saveDespacho` y las devoluciones en día cerrado; ahora `saveDespacho` también revisa el día en que rinde el vendedor (`asegurar_abierta($fecha, $vendedor)`, caso «rinde con el día anterior») y `getDespacho` devuelve `cerrada`. Pantalla Despacho: con día cerrado muestra el aviso «La rendición de este día está cerrada…», campos desactivados, sin Guardar, sin «Salida adicional», sin botón de devolución/merma ni tarjeta de mermas. Se vuelve a abrir reabriendo la rendición. Solo sintaxis verificada.

## v410 — Totales del Resumen: «Venta contado» y desglose del crédito salían en $0 (servidor PHP `lib/resumen.php`; hay que desplegar en cPanel)
- Caso (captura del Resumen): Venta neta $6.495.656, crédito total $2.497.180 pero «Venta contado $0» y «$0 a crédito · $0 en cheques». `getResumen.totales` no traía `contado`, `creditoVenta` ni `creditoCheque` (la pantalla los lee) y `credito` sumaba solo el crédito sin cheques. Ahora `totales` suma de los vendedores `credito` (ya incluye cheques), `creditoVenta`, `creditoCheque` y `contado`. Solo sintaxis verificada.

## v411 — Resumen: cada grupo en su caja y «Sin folios» cuando no hay datos (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: los grupos (Vendedores, Sin clasificar…) se confundían entre sí y el punto de color a la izquierda se veía raro. Ahora cada `section.gsec` es una caja con borde, fondo suave y franja de color arriba; se quitó el punto (`.gdot`) y las tarjetas ya no llevan franja lateral.
- Bug: decía «todo detallado» y «Detallado» aunque no hubiera folios (0 pendientes = «todo»). Ahora el subtítulo del grupo dice «sin folios» si `documentos` suma 0 y la tarjeta muestra el chip gris «Sin folios». Solo sintaxis verificada.

## v412 — Cada tarjeta del Resumen lleva un distintivo de color e iniciales (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: distinguir a los vendedores entre sí. `colorVend` (color estable según el código del usuario, 10 colores) e `inicialesVend`; la tarjeta (`cardRes`) muestra un círculo `.rsav` con las iniciales y una franja izquierda del mismo color (`--vc`). Si dos vendedores caen en el mismo color, cambiar el orden de `COL_VEND`. Solo sintaxis verificada.

## v413 — Se quita el distintivo de v412 (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: «no me gustó, volvamos a como estaba». Las tarjetas del Resumen vuelven a v411 (sin círculo de iniciales ni franja de color). Fuera `COL_VEND`, `colorVend`, `inicialesVend` y `.rsav`. Si se retoma la idea, el dueño vio seis opciones (franja gruesa, cabecera de color, etiqueta con terminal T1…, píldora, tarjeta teñida, bloque lateral) y no eligió ninguna.

## v414 — Pasar un folio a hoy al importar (solo frontend: app.js, sw.js)
- Caso: a Iván le salió una factura de hoy con fecha de ayer en Mi DTE y no entraba a la rendición de hoy. En Importar, tarjeta «Pasar un folio a hoy» (`tarjetaPasar`): se sube el informe de ayer (Ventas Diarias + Informe de ventas), se busca por N° de folio o cliente y «Pasar a hoy» cambia la fecha de ese folio en AMBOS informes (`moverFolio`, mismo mecanismo que `moverNC`; marca `_aHoy`/`_fPrev`); «Volver a su día» lo deshace. Solo facturas/boletas (no NC ni guías). Un día que solo trae folios pasados no genera Excel ordenado.
- Limitación: el servidor solo agrega folios nuevos (y corrige la fecha de los no detallados); si el folio ya estaba importado y detallado con fecha de ayer, no se mueve (haría falta un botón «Mover a otro día» en el servidor). Probada la lógica con filas simuladas en Node; sintaxis verificada, no vista en pantalla.

## v415 — La app cambia sola de día a medianoche; folios anotados con fecha de ayer se pueden pasar a hoy (solo frontend: app.js, sw.js)
- Caso (Iván, 18-12): la tablet quedó abierta de un día para otro; `S.fecha` seguía en el 17 y los folios adelantados de hoy se anotaron con fecha 17 (el 17 ya estaba cerrado: «Cambios por enviar» con «La rendición del 2026-12-17 ya está cerrada»). Además `pintarDia`/`guardarFecha` podía guardar ese día pasado en `rn_fecha` y quedaba pegado aunque recargara.
- `avanzarDia()`: cada minuto y al volver a la app, si cambió el día y la persona estaba mirando «hoy» (`S.fecha === S.hoyVisto`), pasa a hoy, redibuja y avisa «Cambió el día». Si miraba otro día a propósito, no se mueve. `S.hoyVisto` se fija en `iniciar`.
- «Cambios por enviar»: los `adelantarFolio` rechazados con fecha anterior a hoy muestran el botón «Pasar a hoy» (cambia `args[0]` a hoy y reenvía, con confirmación).
- Solo sintaxis verificada; no probado con la tablet. Los folios ya rechazados se rescatan con ese botón (o descartando y anotando de nuevo).

## v416 — Lista de productos por planilla; en la app solo se mueve de categoría (servidor PHP `lib/inventario.php` + app.js, style.css, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: poder subir una planilla para agregar/quitar productos del inventario SIN afectar días anteriores, y que en la app solo se pueda cambiar la categoría (nada de agregar, renombrar, ocultar ni ordenar).
- **Los días anteriores no cambian**: cada cambio guarda antes una «foto» de la lista que regía (`_config`, clave `NH:<fecha del cambio>`, items `[codigo, seccion, orden_inv, oculto]`). `productos_inv(conOcultos, fecha)` usa la foto más cercana con fecha > el día pedido; `inventario_dia($fecha)` la usa. Un producto creado después no existe en los días pasados; uno quitado sigue apareciendo ahí; uno movido sigue en su categoría de entonces. Dos cambios el mismo día comparten la foto (no se pisa). Vale desde hoy (`hoy()`); no hay fecha elegible. Despacho/catálogo NO usan fotos (siempre la lista vigente).
- **Planilla** (Inventario → «Actualizar productos», ADMIN/RENDICION/SUPERVISOR): columnas Sección, Código, Producto (y Unidad opcional); la «Nómina» del bodeguero también sirve (se ignoran las cantidades). «Bajar la lista actual» descarga la lista vigente para editarla. API `actualizarNominaInventario(token, items, aplicar)`: con `aplicar=false` solo devuelve la vista previa (nuevos, movidos, vuelven a mostrarse, quitados con su stock, nombres distintos, advertencias, secciones que la planilla no trae); con `true` escribe. Se empareja por código (o por nombre si no trae código). Nuevos: se crean en PRODUCTOS (código de la planilla o `?…`), unidad de la planilla o la de la sección. Los que están en la lista, en una sección que la planilla trae, y no vienen: se OCULTAN (`inv_oculto`; no se borra historial). Una sección que la planilla no trae no se toca. Nunca renombra (los packs/kilos/Despacho se configuran por nombre): si el nombre difiere avisa y deja el de la app. El orden de la planilla fija `orden_inv`. Rechaza sección desconocida y código o nombre repetido. Avisa si se quitan más de la mitad o si lo quitado tiene stock.
- **Mover de categoría** (Inventario → «Cambiar categoría», antes «Editar planilla»; también BODEGA): `guardarConfigInventario` solo acepta `productos:[{codigo, seccion}]` y mueve (al final de la categoría; error si ya existe ese nombre allí). Ya no se aceptan ocultar, reordenar ni columnas de salida desde la app. `getConfigInventario` trae `ultima` (última actualización).
- Pendiente: un producto nuevo que se cuente por pack/caja o en kilos hay que configurarlo aparte (`UNIDADES`, `INV_EN_KILOS`, `DESPACHO_PLANILLA` en config_negocio.json); y que Despacho también respete la fecha. Prueba nueva `servidor-php/herramientas/probar_nomina.py` (entra a `correr_pruebas.sh`; `probar_bloque7.py` se adaptó). Probado en SQLite y en pantalla con datos de ejemplo (Playwright); nada probado en MySQL real ni con la planilla real.

## v417 — «Actualizar productos» acepta el listado de Mi DTE tal como baja (servidor PHP `lib/inventario.php` + app.js, sw.js; hay que desplegar en cPanel)
- Archivo «Listado_Productos_Seleccione__familia» (Codigo, Descripcion, Precio, Impuesto, **Familia**, Vigencia): la Familia de Mi DTE NO sirve de sección (CARNES CONGELADAS reparte en cámara, congelados, laminados y hasta terminados; CECINAS en terminados y laminados). Se probó contra la nómina actual el 21-12: los códigos calzan al 100 % (solo faltan en el listado 5 productos de cámara sin código de Mi DTE, que no se tocan).
- Cliente: `leerProductosPlanilla` detecta ese formato (sin Sección, con Familia + Código + Descripción), omite no vigentes y las familias HELADOS / compras / OTROS, y manda `dte:true`. API `actualizarNominaInventario(token, items, aplicar, {dte, asignar})`: lo que ya existe conserva sección y orden (no se ordena por el listado, que viene alfabético); lo desconocido sale en `sinSeccion` y la pantalla pide elegir sección (o «No va en el inventario», que se recuerda en `_config` `NOMINA_IGNORAR`); no deja aplicar con pendientes. «Se quitan» solo con productos que tienen código de Mi DTE (los `?…` y sin código no se tocan).
- Probado en SQLite (`probar_nomina.py`, suite completa en verde salvo la comparación de catálogo con Apps Script, conocida) y leyendo el Excel real con Node (74 productos tras omitir helados, compras y envases); no visto en pantalla ni con MySQL.

## v418 — «Actualizar productos»: la Familia del listado de Mi DTE se ignora (solo frontend: app.js, sw.js)
- Pedido del dueño. Ya no se usa la columna Familia: el listado de Mi DTE se reconoce por Código + Descripción (sin Sección) y solo se omiten los no vigentes. Los helados, compras y envases salen ahora como «productos que la app no conoce»; botón «Marcar todos como “No va”» para despacharlos de una vez (se recuerda y no se vuelve a preguntar). Solo sintaxis verificada.

## v419 — «Actualizar productos»: los códigos con ceros al inicio no son repetidos (servidor PHP `lib/inventario.php`; hay que desplegar en cPanel)
- Caso (listado de Mi DTE del 21-12): la app decía «El código 23 está repetido (filas 2 y 12)», lo mismo con 22 y 11. En Mi DTE «023» es CARTON, «0022» CARBON y «000011» envases, distintos de 23 (cazuela ahumada), 22 (costillar) y 11 (jamón sándwich). `code_key` quita los ceros de adelante y los juntaba.
- `cod_plan()`: en la planilla un código numérico con ceros al inicio se compara tal cual (clave `0:<código>`); el resto sigue con `code_key`. Se usa en el control de repetidos, en el cruce con productos existentes y en la lista «No va» (así marcar «0022» como «No va» no ignora al 22 real). Si alguien intenta agregar al inventario un producto con código de ceros (que chocaría con el código real en todo el sistema) sale error pidiendo marcarlo «No va». Prueba nueva en `probar_nomina.py`. No cambia `code_key` global. Solo SQLite.

## v420 — Descuentos de Mi DTE detallados por folio y producto (servidor PHP `lib/resumen.php`, `lib/archivo.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: que el descuento de los productos salga detallado. Sin aprobaciones ni formularios (sigue fuera el flujo de v277): sale automático de Mi DTE. `descuentos_dte` ahora devuelve, por folio, `productos` [{producto, cantidad, precio, valor, descuento, final}] y `exacto` (una sola línea). **Mi DTE solo trae el total del documento**, no a qué producto fue la rebaja, así que con varias líneas el descuento se reparte en proporción al valor de cada línea (el último absorbe el resto) y la pantalla lo avisa.
- Ficha del vendedor: la línea «+ Descuentos hechos en Mi DTE» de la cuadratura resume cantidad de folios y hay un bloque plegable «Descuentos hechos en Mi DTE» con cada folio y sus productos. Excel de la rendición: tabla «DESCUENTOS HECHOS EN MI DTE» en la hoja del vendedor (antes de KILOS), calculada con `descuentos_dte` desde `$datos['detV']`. Solo si hubo descuentos.
- Pendiente posible: si Mi DTE bajara el precio por línea (descuento real por producto) habría que leerlo del Informe de ventas. Solo SQLite; no visto en pantalla ni con datos reales.

## v421 — «Actualizar productos» puede valer desde un día pasado (servidor PHP `lib/inventario.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: el dueño necesitaba el trutro interfoliado (PC301) para el viernes 18 y la planilla solo valía desde hoy. Campo «Vale desde el día» (`#apD`, por defecto hoy; máx. 45 días atrás, no futuro) en Inventario → Actualizar productos; `actualizarNominaInventario(..., {desde})`. La foto `NH:<desde>` guarda lo anterior (los días antes de esa fecha no cambian) y los productos tocados se parchan también en las fotos posteriores (`nomina_parchar_fotos`), así los días entre «desde» y hoy los ven. No hay saldo inicial para el producto nuevo en esos días (cuenta desde 0). Prueba al final de `probar_nomina.py`. Solo SQLite.
- Mover de categoría (`guardarConfigInventario`) sigue valiendo solo desde hoy.

## v422 — «Actualizar productos» agrega a días anteriores un producto que ya existía desde hoy (servidor PHP `lib/inventario.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: el trutro interfoliado (PC301) se creó hoy sin fecha; al volver a subir la planilla «desde el viernes» decía «todo calza» porque el producto ya existía y v421 solo parchaba fotos de los productos nuevos/movidos/quitados. Ahora, con «desde» pasado, cada producto visible de la planilla que no está en alguna foto `NH:d` (d > desde) sale en `retro` («se agregan a días anteriores») y se parcha en esas fotos; cuenta como cambio. 
- `nomina_foto_antes($desde)` ahora copia la foto posterior más cercana (lo que regía de verdad antes de «desde»), no la lista de hoy; si no hay fotos posteriores sigue siendo la lista actual.
- Cambiar el día en «Vale desde el día» recalcula la vista previa. Prueba v422 en `probar_nomina.py`. Solo SQLite; no probado en MySQL real.

## v423 — El trutro interfoliado (PC301) se ve desde el viernes 18-12 sin pasar por la planilla (servidor PHP `lib/inventario.php`; hay que desplegar en cPanel)
- Caso: v422 no se pudo usar (el celular del dueño tenía la app vieja y el servidor no mostraba el cambio). `asegurar_nomina_extra()` (se corre al abrir Inventario o el catálogo) hace una sola vez (marca `RETRO_PC301_v1` en `_config`) `nomina_parchar_fotos('2026-12-18', [PC301])`: pone el producto, con su sección y orden de hoy, en las fotos `NH:d` con d > 18-12, así los días 18, 19 y 20 lo muestran como hoy. Si PC301 no existe aún, no hace nada y no deja marca. Los días antes del 18 no cambian. Solo SQLite (suite en verde salvo la comparación de catálogo con Apps Script, conocida).

## v424 — Clientes de helados (servidor PHP `lib/helados.php` + app.js, sw.js; hay que desplegar en cPanel)
- Primer paso del módulo de helados (pedido del dueño: «lo mismo que en las otras rendiciones pero con helados», facturado por Mi DTE, usa la encargada de rendición, clientes unidos por RUT mostrando la razón social). Base: CSV «asignación por cliente» (Cod cliente, RUT, Nombre, Sucursal, Dirección, Comuna, Ruta, Vendedor, Visita Lunes…Domingo; 138 locales de 127 RUT, vendedora Macarena Garrido VD01).
- Pestaña «Clientes helados» (grupo Bodega; RENDICION/SUPERVISOR/ADMIN cargan, GERENCIA mira): botón «Cargar la base de clientes» (el navegador lee el CSV, `leerClientesHelados`), vista previa (locales, RUT, cuántos ya están en Mi DTE) y confirmar; reemplaza la lista anterior. Filtros por ruta, día de visita, vendedor y buscador. Muestra la razón social de CLIENTES (la del DTE) por RUT; si el RUT aún no está en el DTE usa el nombre del archivo y lo avisa. Columna «Debe» = deuda de `saldos_clientes()` por RUT.
- Servidor: `cargarClientesHelados(token, filas, aplicar)` y `getClientesHelados(token)`. La lista va comprimida en `_config` (`HELADOS_CLIENTES`, `HELADOS_CLIENTES_INFO`), sin tabla nueva. Omite filas de prueba («prueba» en nombre/vendedor) y repetidos. Un RUT con varios locales (La Cigarra, Calafatte, OH! Market) queda como varios locales. NO toca CLIENTES.
- Prueba `herramientas/probar_clihel.py` (SQLite, con el CSV real). Falta lo grande: que la vendedora de helados rinda (usuario con su terminal de Mi DTE, productos de helados en el DTE, separar su rendición de la de cecinas si corresponde). Solo SQLite; no probado en pantalla ni en MySQL real.

## v425 — HELADOS rinde como un vendedor más, por RUT (servidor PHP + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: no importa el terminal; los documentos de un cliente de la base de helados (v424) pasan solos a «Helados» según el RUT. `vendedor_rend()` (dias.php): si el RUT del documento está en `hel_ruts()` (base cargada en Clientes helados) y no es guía ni boleta genérica, el documento rinde como usuario virtual `HELADOS` (`HELADOS_USR`), sea cual sea el terminal. Va después de supermercados/distribuidores y antes de «Sin clasificar». Nota: una venta de cecinas de un vendedor de ruta a un cliente que también está en la base de helados también iría a Helados (se rige solo por RUT).
- Resumen del día: `rendidores()` agrega «Helados» siempre que haya base cargada (`hel_activo()`); sale en el grupo Vendedores (tarjeta normal, ficha, impresión, Excel). `nombre_rend('HELADOS')` = «Helados». La ficha oculta «Diferencia de kilos» para Helados (no hay Despacho).
- Detallar ventas (y Depósito de oficina): `catalogo().heladosOn` + `opcVend(..., conHel)` suman «Helados» al selector, al lado de los vendedores. No se agrega a Despacho ni a otros selectores. Prueba en `probar_clihel.py`. Pendiente: cobranza, depósitos y efectivo registrados a nombre de Helados (hoy los registra quien entra), y cierre del día aparte si se pide. Solo SQLite; no probado en pantalla ni en MySQL real.

## v426 — Helados: el RUT sin dígito de Mi DTE también calza (servidor PHP `lib/helados.php`; hay que desplegar en cPanel)
- Caso (OH! MARKET, folios 68875–68879): seguían en «Sin clasificar» aunque el cliente estaba en la base. Mi DTE trae el RUT del documento SIN dígito verificador (`76765865`) y la base de helados lo trae con dígito (`76.765.865-6` → `767658656`), así que `hel_ruts()` no calzaba. Ahora el conjunto guarda cada RUT con dígito y también sin él. Prueba nueva en `probar_clihel.py` (factura con RUT sin dígito). Solo SQLite.

## v427 — «Avance de vendedores» cuenta los folios igual que la ficha (servidor PHP `lib/resumen.php`; hay que desplegar en cPanel)
- Caso (Javier Robles 21-12): la ficha decía «Venta neta (15 docs)» y Avance «16 de 16». `getAvance` contaba los documentos por el vendedor guardado en la tabla; la ficha/Resumen usan `vendedor_rend` (reclasifica en memoria a Helados, distribuidor, supermercado). Un folio de Javier a un cliente de la base de helados (por RUT, v425) cuenta en Helados en la ficha pero seguía en Javier en Avance. Ahora `getAvance` aplica `vendedor_rend` antes de contar. Sin prueba propia; no visto con datos reales.

## v428 — Los terminales NARANJOT# nunca pasan a Helados (servidor PHP `lib/dias.php`; hay que desplegar en cPanel)
- Corrección a v425 por aviso del dueño: la regla «cliente de la base de helados → Helados» ahora solo vale para documentos de oficina/bodega (`es_oficina`). Un folio emitido desde un terminal NARANJOT# sigue siendo de su vendedor aunque el cliente también esté en la base de helados (caso Javier Robles 21-12: 15 vs 16 folios). Prueba nueva en `probar_clihel.py`. Si la vendedora de helados emite desde un NARANJOT#, hay que asignarle ese terminal a su usuario. Solo SQLite.

## v429 — La encargada elige a qué rendición va cada folio (servidor PHP `lib/dias.php`, `lib/detalle.php`, `lib/importar.php`, `api.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: la vendedora de helados emite desde varios terminales, así que la regla automática por RUT no basta. En el detalle de un folio (rápido y completo), RENDICION/SUPERVISOR/ADMIN ven «Rendir este folio en»: Automático, cada vendedor de ruta, Venta en bodega (SALA) o Helados. Cambia al tiro (`asignarFolioDestino(token, folio_key, destino)`; destino '' vuelve a la regla automática).
- Se guarda en `_config` clave `FOLIO_DESTINO` (`{folio_key: [destino, vendedor_original]}`); `vendedor_rend()` lo revisa PRIMERO, antes de terminal_dia, distribuidores, supermercados, helados y sin clasificar, así que vale para Resumen, ficha, Avance, Detallar y Excel. Si el destino es un usuario real también se cambia `DOCUMENTOS.vendedor` (para que ese vendedor lo vea y lo detalle); al volver a automático se restaura el original. Importar de nuevo no lo pisa. Rechaza día cerrado (el de origen y el de destino) y destinos no válidos (supermercados, distribuidores, usuarios inactivos). `docs_del_dia` entrega `destinoManual`.
- Prueba en `probar_clihel.py` (mover a Helados, sacar de Helados, volver a automático, permisos). Solo SQLite; no probado en MySQL real ni en pantalla.

## v430 — Cajas chicas separadas: Bodega y Fábrica (servidor PHP `lib/caja.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: hay cajas chicas de bodega y otras de fábrica; que no se confundan. CAJA_CHICA agrega la columna `caja` (`BODEGA` | `FABRICA`). Todo movimiento nuevo la exige (sacar del efectivo, gasto de la caja, reponer gastos de vendedores): «Elige de qué caja chica es: Bodega o Fábrica.». El servidor crea la columna solo la primera vez (`asegurar_col_caja`, ALTER TABLE); no hay que tocar MySQL a mano.
- `getCajaChica` devuelve `cajas` (saldo, ingresos, repuesto y gastos de cada una; «Sin asignar» solo si hay movimientos antiguos sin caja) y cada movimiento trae `caja`. El total de arriba (`saldo`, etc.) sigue siendo la suma.
- Pantalla Caja chica: selector Todas / Bodega / Fábrica (`S.ccCaja`). En «Todas» se ven los saldos de cada caja y cada fila lleva su etiqueta; en una caja solo lo suyo. Los botones «Sacar caja chica», «Anotar un gasto» y «Reponer» abren con esa caja ya elegida (o piden elegirla). Los gastos de los vendedores no pertenecen a una caja: la caja es de dónde sale la plata al reponer.
- Los movimientos hechos antes de este cambio quedan «Sin asignar» (no se reasignan: se borran con la × y se anotan de nuevo). No cambia el efectivo a depositar (la plata sacada es la misma, solo se rotula).
- Prueba: `probar_bloque8.py` (cajas separadas, sin caja se rechaza, caja inválida). Solo SQLite; la creación de la columna en MySQL real y la pantalla no están probadas.

## v431 — Lo antiguo de Caja chica sin caja cuenta como Bodega (servidor PHP `lib/caja.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: lo que estaba como «Sin asignar» era de la caja de Bodega. `getCajaChica` trata todo movimiento sin caja como `BODEGA` (no hay que reasignar ni tocar la base); desaparece el botón y el saldo «Sin asignar». Solo sintaxis verificada.

## v432 — Importar lee el «Registro de créditos» (REGISTRO CREDITOS 2026) (servidor PHP + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: la planilla nueva de la encargada (hojas REPORTE CRÉDITO, CARTERA CLIENTES, REGISTRO CREDITOS, BASE CLIENTES, CHEQUES) debe poder subirse para ir actualizando los créditos. Importar Mi DTE la reconoce sola (`leerRegistroCreditos`: hoja con CLIENTE + MONTO FACTURA + SALDO A CRÉDITO; la fecha «Actualizado al» sale de la primera fila). La planilla de control antigua sigue funcionando igual.
- Qué manda: por factura (clave tipo+folio, igual que antes): ¿PAGÓ?=SI o PAGADA → PAGADO; INCOBRABLE o cheque PROTESTADO → APARTE (fuera de lo por cobrar, como el reporte de la planilla); ¿PAGÓ?=CHEQUE sin pagar → CHEQUE (con N° de cheque, banco, fecha de cobro y de recepción); el resto sin pagar → CREDITO con `monto` = **SALDO A CRÉDITO** (factura − nota de crédito − abonos), obs PENDIENTE / ACUERDO DE PAGO / KREEMS. Se mandan primero las abiertas y después las pagadas/aparte, en tandas de 1.500 (`cargarCreditos(token, filas, {registro:true, base})`).
- Servidor `cargarCreditos`: con `registro` la planilla es la verdad: lo PAGADO/APARTE cierra el crédito que estaba abierto (si la app no lo conocía, no se agrega: `pagadasSinRegistro`); un crédito que la planilla vuelve a abrir se reabre; lo que no cambió no se toca (`sinCambios`). Estados cerrados = `cred_cerrado()` (PAGADO | APARTE) en saldos, historial y sin-RUT.
- CREDITOS_CARGA agrega columnas `base` (fecha de la planilla), `cheque_numero`, `cheque_banco`, `cheque_fecha` (`asegurar_cols_creditos()` las crea sola con ALTER la primera vez; también en schema.sql, config_negocio.json, schema_sqlite.sql y APPS_SCRIPT.js). Cheques → los de la planilla ahora muestran N°, banco y fecha.
- **Cobros de la app y la planilla (no duplicar)**: el saldo de la planilla ya incluye lo que la encargada anotó hasta su fecha. En `saldos_clientes`, un cobro de la app con fecha ≤ `base` sobre una factura cargada del registro no se descuenta otra vez (se consume sin efecto, para que no caiga en otra factura del cliente); los cobros posteriores sí. Un cobro anterior a la planilla sobre un folio que ella ya cerró se ignora. Un crédito que la app tenía de sus propias ventas y la planilla da por pagado/aparte deja de ser deuda.
- Verificado con el archivo real del 22-12: 403 por cobrar $70.126.880 (igual al reporte), 46 en cheque, 8.064 pagadas, 18 aparte (11 incobrables + 7 protestados); cargado en una base de prueba la deuda total da $90.243.988 = «Saldo hoy» de la hoja (clientes $64.587.235 + distribuidores $25.656.753; la app los separa por RUT). Prueba nueva `probar_registro.py` (entra a `correr_pruebas.sh`). Solo SQLite y Node; no probado en MySQL real ni en la pantalla de Importar.
- No cambia: la hoja CHEQUES de la misma planilla (cheques en cartera con empresa, folios y observación) se sigue cargando aparte desde Cheques → «Cargar planilla de cheques». Decisión pendiente: los protestados y los incobrables hoy no se ven en ninguna pantalla (solo se cuentan al cargar).

## v433 — Un solo archivo para créditos y cheques (servidor PHP `lib/creditos.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: subir solo el archivo «REGISTRO CREDITOS» y que la app haga todo. Importar Mi DTE ahora lee, además de la hoja REGISTRO CREDITOS, la hoja **CHEQUES** del mismo libro (`leerChequesPlanilla`; cartera + protestados, los cobrados no) y la carga en la misma importación (`cargarChequesCartera(token, filas, true, {completa:true})`, un paso más en el panel de avance). Ya no hace falta «Cargar planilla de cheques» (sigue existiendo por si se sube sola).
- `completa`: la hoja trae todos los cheques, así que los cheques cargados antes que ya no vienen en cartera se marcan COBRADO («Cobrado según planilla»); el resultado informa cuántos.
- Sin duplicados: un cheque de la hoja CHEQUES con el mismo N° que uno del registro (que ya es crédito abierto, `P|`) no se muestra dos veces en Cheques (`cheques_todos`); se muestra el del registro, que es el que arrastra la deuda. Con el archivo del 22-12: 55 de la hoja (47 cartera + 8 protestados), 46 calzan por N° con el registro.
- Cobranza: no se carga como filas de COBRANZA. Los abonos y pagos del registro ya vienen en el SALDO de cada factura y las pagadas cierran el crédito (v432); crear cobros históricos descontaría dos veces.
- Prueba en `probar_registro.py` (cheque sin duplicar, cobrado al no venir). Solo SQLite; no probado en pantalla ni en MySQL real.

## v434 — Pasar un folio de «Sin clasificar» a Venta en bodega (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño. En la ficha de «Sin clasificar» (Resumen → tocar la tarjeta), cada folio (RENDICION/SUPERVISOR/ADMIN) lleva el botón «Pasar a venta en bodega» (un toque) y el selector «Otro destino…» (vendedores de ruta y Helados). Usa `asignarFolioDestino` (v429, sin cambios en el servidor): destino `SALA` = Venta en bodega. Al cambiar, la ficha y el Resumen se refrescan. Día cerrado: el servidor lo rechaza con su aviso. El cambio sigue disponible también dentro del detalle del folio («Rendir este folio en»). Solo sintaxis verificada; suite del servidor igual que antes.

## v435 — «Salida adicional (retiro de fábrica)» también en los distribuidores (solo frontend: app.js, sw.js)
- Pedido del dueño: los distribuidores también sacan producto de fábrica durante el día. El botón de v163 (`#dxb`) ahora sale en cada distribuidor (`DIST:…`); sigue sin salir en Venta en bodega y Consumo. Se guarda igual (suma a la salida y deja `EXTRA hh:mm …` en `DESPACHO.obs`; se puede editar/quitar). Solo sintaxis verificada.

## v436 — Los retornos se suman al inicial del día siguiente aunque haya conteo (servidor PHP `lib/inventario.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: el bodeguero cuenta por la tarde, antes de que lleguen los retornos. Con conteo, el final del día era solo el conteo (los retornos se perdían) y el inicial del día siguiente quedaba corto (descuadres). Ahora final = conteo + retornos de vendedores; la diferencia («calza / faltan / sobran») compara el conteo con lo que debería haber ANTES de los retornos (`teórico − retornos`). «Debería haber» en Contar y anotar muestra ese valor. Sin conteo no cambia nada. Distribuidores/consumo/sala siguen restando su (salida − retorno) en «otras salidas». Solo sintaxis verificada.

## v437 — Pasar un folio al día más reciente de los informes subidos (solo frontend: app.js, sw.js)
- Caso: subir los informes del 21 y del 22 y pasar un folio del 21 al 22. `tarjetaPasar` (Importar) ya no manda siempre a «hoy»: el destino es el día más reciente de los informes subidos (si traen 2+ días; con un solo día sigue siendo hoy). Con 3+ días aparece un selector «Pasar al …» (`#pasard`, `S.pasarD`). Título «Pasar un folio a otro día». Sigue valiendo solo si el folio aún no se importó/detalló (el servidor solo agrega folios nuevos). Solo sintaxis verificada.

## v438 — Usuario «Helados» (solo frontend: app.js, sw.js)
- Pedido del dueño: un usuario que vea lo mismo que un vendedor pero se llame «Helados», y conteo de efectivo para helados. No hizo falta código de servidor: Helados ya es un rendidor (`HELADOS`, v425) y su efectivo sale en «Efectivo del día» como cualquier vendedor (aparece cuando ese día tiene folios, cobranza, gastos o depósitos).
- Para crearlo: Usuarios → Nuevo, nombre «Helados», rol Vendedor, RUT o correo de quien lo usa, sin terminales. El código se arma solo del nombre y queda `HELADOS`, igual al rendidor virtual, así esa persona ve sus folios (por RUT de cliente, o los que la encargada le pase con «Rendir este folio en»), cobranza, gastos y depósito. Si ya existe un usuario con ese código hay que editarlo.
- Frontend: Helados no sale en Despacho (no tiene salida/retorno) y no se duplica en los selectores (`NO_RUTA`, `opcVend`). Solo sintaxis verificada.

## v439 — «Pasar este folio a otro día» desde el detalle (servidor PHP `lib/detalle.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: el paso de v414/v437 en Importar solo vale si el folio aún no estaba detallado; si ya estaba, quedaba en su día sin aviso. En el detalle de un folio (rápido y completo; RENDICION/SUPERVISOR/ADMIN), bajo «Rendir este folio en», hay un selector de día y el botón «Mover…» que pide confirmación («Sí, mover»). API `moverFolioDia(token, folio_key, fecha)`: cambia la fecha del documento, sus líneas de VENTAS_DETALLE, PAGOS, DESCUENTOS y ANULACIONES. Exige que el día de origen y el de destino estén abiertos (`asegurar_abierta` con el vendedor que rinde), no admite futuro ni notas de crédito/guías. Queda en el log del servidor (`FOLIO_MOVIDO_DIA`). Solo sintaxis verificada; sin prueba en SQLite ni en pantalla.

## v440 — Terminales «LAPTOP-…» cuentan como equipo de oficina (servidor PHP `lib/dias.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso (23-12): folios de clientes como La Cigarra salían en «Documentos sin vendedor» con terminal `LAPTOP-EQH5I8F0` y no iban a Helados. `es_oficina()` solo reconocía DESKTOP*, PC-*, OFICINA, así que un equipo LAPTOP-* no se clasificaba (ni por RUT de helados, ni sin clasificar, ni venta en bodega). Ahora LAPTOP también es oficina (servidor `es_oficina`, cliente `EQUIPO_OFICINA` al importar y `internos` en Terminales). Como la clasificación se hace al leer, los folios ya importados se reclasifican solos al desplegar.
- El selector «Asignar a» de «Documentos sin vendedor» ahora incluye «Helados» (`opcVend('', false, false, true)`). Los clientes que no estén en la base de helados quedarán en «Sin clasificar» (desde ahí se pasan con «Rendir este folio en»). Solo sintaxis verificada.

## v441 — Las entradas de fábrica suman al inventario aunque haya conteo (servidor PHP `lib/inventario.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño. Con conteo físico, final = conteo + retornos de vendedores + entrada de fábrica (`ingreso` + `ingreso2`); antes las entradas se daban por ya contadas y no sumaban. La diferencia («calza / faltan / sobran») compara el conteo con lo que debería haber ANTES de retornos y entradas. Sin conteo no cambia. La cuadratura (+/−) sigue sin sumarse sobre un conteo. Ojo: si el bodeguero cuenta DESPUÉS de que entró la mercadería de fábrica, esa entrada se cuenta dos veces; el conteo debe hacerse antes de anotar la entrada. Solo sintaxis verificada.

## v442 — Distribuidores: resumen por día o rango y detalle de la forma de pago por folio (servidor PHP `lib/distribuidores.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: sacar un resumen de ventas de distribuidores por día o rango de días, y un sistema como «detallar folios» pero solo para distribuidores, dentro del módulo Distribuidores.
- **Resumen**: el período tiene el botón «Elegir días» (desde/hasta). Tarjeta «Resumen de ventas» arriba: tabla por día (documentos, facturado, notas de crédito, venta neta con IVA, con total) y «Por distribuidor» plegado. «Descargar Excel» (`descargarDistDias`, en el navegador) trae POR DIA (con neto sin IVA), POR DISTRIBUIDOR (distribuidor × día) y DETALLE (cada documento con su forma de pago). API `getDistDias(token, desde, hasta)` (RENDICION/SUPERVISOR/GERENCIA/ADMIN, lectura, máx. 13 meses): `dias`, `distribuidores` (por tarjeta), `docs` con `pagos`, `total`, `porDetallar`. La venta neta coincide con la de `getCanal`.
- **Detallar folios** (botón «Detallar folios», `abrirDetalleDist`; no GERENCIA): lista los folios del período (filtro Por detallar / Todos, buscador), agrupados por día; por folio un toque en Efectivo / Transferencia (+ banco) / Cheque (con sus datos) / Crédito y «Guardar N folios». API `guardarDetalleDist(token, items)` (RENDICION/SUPERVISOR/ADMIN): valida que cada folio sea de distribuidor y no nota de crédito, solo esas 4 formas, y delega en `guardarDetalleVarios` (una línea por el total; la suma debe cuadrar). Solo en línea (no va a la cola sin conexión).
- **Solo es un registro** (decisión del dueño): la deuda del distribuidor NO cambia (`saldos_clientes` sigue tomando todo lo facturado como crédito, v391); baja con Cobranza. Un cheque detallado aparece en la lista de Cheques. Si el folio ya tenía pagos, se reemplazan. Folios con varias formas se pueden reemplazar por una sola.
- Prueba nueva `herramientas/probar_distdias.py` (entra a `correr_pruebas.sh`); pantalla probada con Playwright y datos de ejemplo (SQLite). No probado en MySQL real ni en el teléfono.

## v443 — Caja chica: el retiro pide billetes y monedas; las monedas de la reposición se descuentan del depósito (servidor PHP `lib/caja.php`, `lib/resumen.php`, `lib/archivo.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño. **Sacar caja chica** (`sacarCajaChica`) ahora pide, además de los billetes, cuántas monedas de $500/$100/$50/$10 se sacan (solo hasta lo contado ese día menos lo ya sacado; el día debe tener conteo guardado). CAJA_CHICA agrega columnas `m500,m100,m50,m10` (`asegurar_col_caja` las crea sola con ALTER; también en schema.sql, config_negocio.json y APPS_SCRIPT.js). `efectivoCajaChica` devuelve `monedas` (disponibles por tipo), `monedasContadas`, `monedasDisponible` y `yaMonedas`.
- Las monedas sacadas **bajan el pozo de monedas** (`pozo_datos`: saldo = entradas − depósitos − monedas sacadas; trae `cajaChica`) y NO cambian el efectivo a depositar: `cc_dia` ahora suma solo la parte en billetes (monto − monedas). Los retiros antiguos (solo billetes) no cambian.
- **Reposición de gastos**: las monedas con que se repuso (monto − billetes entregados) se descuentan del efectivo a depositar de ese día: depositar = billetes contados + gastos del día − caja chica (billetes) − monedas de reposición. `repos_monedas_dia(fecha)` (suma de las reposiciones con `fecha_gasto` = ese día); `getConteoEfectivo` devuelve `reposMonedas` y `cajaChicaMon`; Efectivo del día muestra la línea «Monedas con que se repusieron los gastos» solo si hay; la hoja EFECTIVO A DEPOSITAR del Excel trae «(−) Monedas con que se repusieron los gastos». Interpretación: esas monedas no son billetes y ya van dentro de «gastos del día» que se suman.
- Caja → Caja chica muestra las monedas de cada retiro; Pozo de monedas muestra «Sacado para caja chica». Prueba: `probar_bloque8.py` (monedas de más rechazadas, pozo baja, depósito no cambia, reposMonedas = 1.000). Probado en SQLite y en pantalla con datos de ejemplo; no en MySQL real.

## v444 — «Pasar un folio a otro día» (Importar): se elige la fecha de destino (solo frontend: app.js, sw.js)
- Pedido del dueño. La tarjeta `tarjetaPasar` ya no decide sola el día (más reciente de los informes u hoy): lleva un selector de fecha «¿A qué día lo quieres pasar?» (`#pasard`, input date, máximo hoy; `S.pasarD`). Por defecto sigue siendo el más reciente de los informes subidos (o hoy). El botón de cada folio dice «Pasar a hoy» o «Pasar al <día>». Solo vale para folios aún no importados (el servidor solo agrega folios nuevos); para uno ya importado, el botón «Mover…» del detalle del folio (v439) ya permite elegir cualquier día. Solo sintaxis verificada.

## v445 — Filtro «Crédito» en los folios de la ficha del vendedor (solo frontend: app.js, sw.js)
- Pedido del dueño: en la ficha (`abrirVendedor` → Folios) botón «Crédito (N)» junto a Por detallar / Detallados / Todos; muestra los folios detallados con alguna línea CREDITO y arriba «N folios a crédito · $total» (solo la parte CREDITO; los cheques no cuentan aquí aunque en la rendición sí sean crédito). Un folio aún por detallar no cuenta (no se sabe su forma). Solo sintaxis verificada.

## v446 — El efectivo de Helados se deposita aparte (servidor PHP `lib/resumen.php`, `lib/caja.php`, `lib/archivo.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: el efectivo de Helados no entra al depósito del día. En «Efectivo del día» la fila de Helados lleva el chip «Depósito aparte» y se cuenta igual, pero NO suma a «Billetes contados», «Debían entregar», «Cuántos de cada billete», monedas del pozo ni «Efectivo a depositar». Bajo el resumen aparece el bloque «Helados (se deposita aparte)»: billetes + gastos de Helados = efectivo a depositar de Helados (monedas aparte, al pozo).
- Servidor: `getConteoEfectivo` marca `aparte` en la fila de Helados y separa `gastos` (sin Helados) de `gastosHelados`. Caja chica: los billetes y monedas contados de Helados ya no cuentan como disponibles para sacar caja chica (`cc_billetes_contados`, `cc_monedas_contadas`). Excel: la hoja EFECTIVO A DEPOSITAR trae la fila de Helados en la tabla de conteo y una tabla «HELADOS (depósito aparte)»; «A DEPOSITAR» queda sin Helados.
- Pendiente: las monedas de Helados siguen entrando al pozo de monedas (no se pidió separarlas). Suite SQLite igual que antes (solo falla la comparación de catálogo con Apps Script); sin prueba propia ni vista en pantalla.

## v447 — Reponer gastos con el detalle de billetes Y monedas (servidor PHP `lib/caja.php`, `lib/resumen.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño. «Reponer» (`reponerGastos`) ahora pide cuánto se entrega de cada billete ($20.000…$1.000) y de cada moneda ($500/$100/$50/$10); billetes + monedas deben sumar EXACTAMENTE el monto (antes lo que faltaba se tomaba como monedas). Las monedas se guardan en las columnas `m500…m10` de CAJA_CHICA (ya existían desde v443) y se ven en el detalle de cada reposición. Las monedas no se depositan: `repos_monedas_dia` suma esas monedas (las reposiciones antiguas sin detalle de monedas siguen usando monto − billetes) y se descuentan del efectivo a depositar como en v443. Prueba en `probar_bloque8.py`. Solo SQLite; no visto en pantalla.

## v448 — Trutro entero interfoliado también en Despacho (servidor PHP `config_negocio.json`; hay que desplegar en cPanel)
- Caso: «TRUTRO ENTERO INTERFOLIADO 15 KILOS» (PC301) se agregó solo al Inventario (v401) y no salía en Despacho ni en kilos. Se suma a `CAMARA_EN_DESPACHO`, `CARNICOS` y al bloque Cárnicos de `DESPACHO_PLANILLA` (junto a TRUTRO CUARTO). Las salidas a vendedores bajan la cámara como el trutro cuarto. La prueba `probar_nomina.py` usa ahora un producto de prueba propio (PZ301) para no chocar con el real. Solo SQLite; no visto en pantalla.

## v449 — Reponer gastos: los pesos sueltos (menos de $10) no se anotan (servidor PHP `lib/caja.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso (encargada, gasto de $15.223 de Jaime Parada): no hay moneda menor a $10, así que billetes + monedas nunca sumaban el monto y no dejaba reponer. Ahora billetes + monedas pueden ser menores al monto por hasta $9 (los pesos sueltos); no pueden ser mayores. El aviso dice «Cuadra ✓ (N sueltos…)». Los sueltos cuentan como repuestos (queda saldado el gasto). Solo sintaxis verificada.

## v450 — Reponer gastos: si billetes y monedas no suman el monto, se guarda igual (servidor PHP `lib/caja.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: «que no pase nada si no cuadra el total». Se quitó el bloqueo de v447/v449: solo se exige que cada billete/moneda sea múltiplo de su valor. Si no suman el monto, la pantalla avisa «Faltan $X (se guarda igual)» o «Sobran $X» y registra. El gasto queda saldado por el monto. Solo sintaxis verificada.

## v451 — El inventario de bodega ya no sale en la app (solo frontend: app.js, sw.js)
- Decisión del dueño (24-12): el inventario se lleva aparte, sin relación con la app. Se quitó la pestaña «Inventario» de BODEGA, RENDICION/SUPERVISOR/ADMIN, GERENCIA y del grupo Bodega. La app solo registra salidas y retornos en Despacho (vendedores y distribuidores), que ya no se usan para ningún stock.
- NO se tocó: `vInventario` y el servidor (`getInventario`, `inventario_dia`, nómina, etc.) quedan en el código sin acceso desde el menú; el rol STOCK sigue apuntando a esa pantalla (queda huérfano, no crear usuarios nuevos con ese rol). Inventario de helados, Despacho, kilos y devoluciones no cambian. Pendiente posible: quitar de Despacho lo que solo servía al inventario (unidades/packs, cámara) si se pide.

## v452 — El inventario de helados ya no sale en la app (solo frontend: app.js, sw.js)
- Pedido del dueño (24-12), junto con v451. Se quitó la pestaña `helados` («Inventario helados») de BODEGA, RENDICION/SUPERVISOR/ADMIN, GERENCIA y del grupo Bodega. Queda «Clientes helados» (`clihel`). `vHelados` y el servidor (`getHelados`, `guardarHelados`, HELADOS_MOV) quedan en el código sin acceso desde el menú.

## v453 — Registros de quien rinde con el día anterior «no quedaban guardados» (servidor PHP `lib/movs.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso (WhatsApp de la encargada, 24-12): no podía ingresar los gastos de Javier (rinde el viernes con el jueves) y él tampoco. Causa más probable (no confirmada con datos reales): el gasto SÍ se guardaba, pero `listarMov` usa `por_fecha`, que esconde el día de venta de quien rinde con el día anterior (v110) y lo muestra recién en el día de rendir; la lista quedaba vacía y parecía que no se guardó.
- `listarMov` ahora suma esos registros ocultos del día (cobranza, gastos, depósitos, etc.) con el campo `rinde` = día en que se rinden. La app los muestra con «se rinde el dd-mm-aaaa» y NO los suma al total «Gastado hoy» / pie de tabla. La rendición no cambia.
- Pruebas: suite SQLite igual que antes (siguen fallando 3 de `probar_bloque8.py` sobre reponer gastos, ya desactualizadas desde v450, y la comparación de catálogo). Sin prueba propia ni vista en pantalla.

## v454 — Feriados: quien rinde con el día anterior rinde el mismo día (servidor PHP `lib/dias.php`; hay que desplegar en cPanel)
- Caso: el 25-12 (viernes) es feriado, así que Javier (rinde el viernes con el jueves) rinde el jueves 24 con lo de ese día. `FERIADOS_RA` (dias.php) = ['2026-12-25','2027-01-01']: en `ventana_ra`, si el día siguiente es feriado nadie queda «oculto» (se rinde el mismo día, también el retorno de Despacho y el cierre) y si el día mismo es feriado no trae el anterior. No cambia ningún otro día ni lo ya cerrado. Para otro feriado, sumar la fecha a la lista. Solo sintaxis verificada.

## v455 — «Este día se rinde el mismo día» sin tocar código (servidor PHP `lib/dias.php`, `api.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: si un día cualquiera (p. ej. un jueves) quien rinde con el día anterior no sale a ruta y rinde ese mismo día, la encargada debe poder marcarlo ella, sin que yo agregue la fecha a `FERIADOS_RA`. En Resumen, bajo el título, aparece (solo si hay vendedores con «rinde con el día anterior») «¿hoy se rinde el mismo día?» → «Sí, hoy se rinde el mismo día» (confirma); ya marcado, avisa y deja «Volver a lo normal» (los feriados de `FERIADOS_RA` se avisan pero no se desmarcan). RENDICION/SUPERVISOR/ADMIN marcan; GERENCIA solo ve.
- Servidor: `_config` clave `RA_MISMO_DIA` (lista de fechas, solo se guardan las de los últimos 120 días en adelante). `rinde_mismo_dia(D)` = marcado o mañana feriado. En `ventana_ra`: un día marcado NO oculta a nadie y el día siguiente NO trae lo del marcado (no se cuenta dos veces). API `getMismoDia(token, fecha)` (lectura) y `marcarMismoDia(token, fecha, activo)`; se rechaza si ese día o el siguiente ya está cerrado (reabrir primero).
- Prueba nueva `herramientas/probar_mismodia.py` (entra a `correr_pruebas.sh`). Solo SQLite; no visto en pantalla ni en MySQL real.

## v456 — Sin aviso rojo si el servidor aún no tiene `getMismoDia` (solo frontend: app.js, sw.js)
- Caso: la app nueva llegó antes que el despliegue del servidor y el Resumen mostraba «Acción desconocida: getMismoDia». Esa consulta es opcional: si falla por eso, no se avisa y simplemente no aparece la opción.

## v457 — Se quitó la línea «José y Javier rinden con el día anterior · ¿hoy se rinde el mismo día?» del Resumen (solo frontend: app.js, sw.js)
- Pedido del dueño. Ya no aparece la opción de marcar un día como «se rinde el mismo día» (el servidor y `marcarMismoDia` siguen). Si un día ya está marcado (o es feriado) el aviso verde de «Este día se rinde el mismo día» sí se muestra. Solo sintaxis verificada.

## v458 — Excel de la cobranza del día y más filtros en el Historial de créditos (solo frontend: app.js, sw.js)
- Cobranza (oficina): botón «Descargar Excel» junto al buscador y el filtro de vendedor (`descargarCobranzaDia`). Baja lo que se ve (respeta filtro y búsqueda) en `Cobranza AAAA-MM-DD.xlsx`: hoja COBRANZA (fecha, vendedor, cliente, RUT, folio, monto, forma, banco, datos del cheque, quién registró, «se rinde el», total con SUM) y hoja RESUMEN (por forma de pago/banco y por vendedor).
- Historial de créditos: filtros nuevos «Emitidas entre» (desde/hasta), antigüedad con saldo (más de 7/14/30/60 días) y «Limpiar filtros»; ya existían cliente/RUT/folio, estado, vendedor, tipo de cliente y comparación con la planilla. Botón «Descargar Excel» (`descargarHistCred`, lo filtrado): hoja DOCUMENTOS (una fila por documento, abonos en columnas, totales) y POR CLIENTE (crédito, cobrado y por cobrar). El CSV sigue. Probado el armado con Node/openpyxl; no visto en pantalla.

## v459 — Lista de precios por categoría (servidor PHP `lib/precios.php` + app.js, sw.js; hay que desplegar en cPanel)
- Informes → «LISTA DE PRECIOS» → «Descargar Excel» (`libroPrecios`): hoja TODOS y una hoja por categoría con código, producto, unidad, **último precio facturado en Mi DTE** (el más usado del día más reciente), fecha, mínimo/máximo de ese día, precio anterior distinto y su fecha, y el precio de referencia (PRODUCTOS.precio; es el que queda si nunca se facturó). Sin guías ni notas de crédito, últimos 400 días.
- API `ultimosPrecios(token)` (RENDICION/SUPERVISOR/ADMIN/GERENCIA, lectura; solo productos vigentes y activos). Prueba `herramientas/probar_precios.py`. Solo SQLite; no probado en MySQL real ni en pantalla.

## v460 — Lista de precios solo hasta «Último precio» (solo frontend: app.js, sw.js)
- Pedido del dueño: la planilla llega hasta la columna D. `libroPrecios` ahora trae solo Código, Producto, Unidad y Último precio (si el producto nunca se facturó, usa el precio de referencia). Se quitaron fecha, mínimo/máximo, precio anterior y referencia. Solo sintaxis verificada.

## v461 — Cobranza (oficina): filtro por Helados y Distribuidores (servidor PHP `lib/movs.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: en el selector «Todos los vendedores» de la Cobranza del día, poder elegir también Helados y Distribuidores (dijo «proveedor» y confirmó que era Distribuidores). `listarMov('COBRANZA')` agrega `canal` a cada cobro (`HELADOS` si el RUT está en la base de helados, `DISTRIBUIDORES` / `SUPERMERCADOS` por `tipo_cliente`; el RUT sale del cobro o del folio del día). El selector suma «Helados» y «Distribuidores» (valores `@HELADOS`, `@DISTRIBUIDORES`); el total y «Descargar Excel» respetan el filtro. Supermercados no tiene opción (no se pidió). Suite SQLite igual que antes (fallas conocidas); sin prueba propia ni vista en pantalla.

## v462 — Historial de créditos: Excel y CSV ordenados por fecha (solo frontend: app.js, sw.js)
- Pedido del dueño: los archivos descargados salen por fecha, no por cliente. `descargarHistCred` (hoja DOCUMENTOS) y el CSV ordenan por fecha (más reciente primero, igual que la pantalla), luego cliente y folio. La hoja POR CLIENTE no cambia. La «Planilla de créditos (con abonos)» de Política de créditos sigue por cliente. Solo sintaxis verificada.

## v463 — Cuadratura de kilos del mes por vendedor (servidor PHP `lib/kilosmes.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: un resumen mensual de la cuadratura de kilos de los vendedores. Informes → tarjeta «CUADRATURA DE KILOS DEL MES»: elegir mes, «Ver resumen» (tabla por vendedor: días, salió, volvió, facturado, diferencia kg, faltante $, sobrante $, días con diferencia) y «Descargar Excel» (`libroKilosMes`: RESUMEN con fila TOTAL con SUM, POR DIA y POR PRODUCTO).
- Servidor: API `getKilosMes(token, mes)` (RENDICION/SUPERVISOR/GERENCIA/ADMIN; lectura). Recorre los días del mes con Despacho y usa `resumen($f)` de cada día, así los números son los mismos de la ficha del vendedor (precio de Mi DTE, packs, anulaciones). **Solo suman los días con todo el retorno anotado** (`sinRetorno = 0`); los demás salen en POR DIA como «Falta retorno» y se cuentan en `diasSinRetorno` sin sumar (si no, el faltante sería falso). Faltante = diferencia $ positiva; sobrante = negativa (se suman por separado, no se compensan). «Días con diferencia» = más de `TOLERANCIA_KG`. Sin caché: recalcula un resumen por día (si tarda con un mes completo, cachear por versión de tablas).
- Prueba `herramientas/probar_kilosmes.py` (entra a `correr_pruebas.sh`, usa los datos de bloque5). Probado en SQLite y el Excel con Node + LibreOffice; no visto en pantalla ni con datos reales.

## v464 — Cuadratura de kilos del mes: detalle día por día en pantalla (solo frontend: app.js, sw.js)
- Pedido del dueño. Bajo la tabla por vendedor, «Detalle día por día»: una fila por día y vendedor (fecha, salió, volvió, facturado, dif. kg, dif. $ con «falta/sobra», estado Cuadra / Revisar / Falta retorno), más reciente primero, con filtro por vendedor. Los días sin todo el retorno salen atenuados y no suman. El Excel ya traía la hoja POR DIA. Servidor sin cambios. Solo sintaxis verificada.

## v465 — Cuadratura de kilos del mes: una tabla por día (solo frontend: app.js, sw.js)
- Pedido del dueño: el detalle día por día va como listado de tablas (la del 15-12, la del 16-12…), no una sola tabla con filtro. `kilosMesCard` arma una tabla por día (más reciente primero) con los vendedores como filas, estado y fila «TOTAL DEL DÍA» (solo suma los vendedores con retorno completo). Se quitó el selector de vendedor. Solo sintaxis verificada.

## v466 — Alertas por vendedor en el Resumen (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño. Cada tarjeta del Resumen (`cardRes`) muestra bajo las cifras sus propias alertas (`.rsal`): ámbar «Falta registrar retorno (N productos)», «Falta contar el efectivo», «Falta reponer gastos $X», «N devoluciones sin cliente»; rojo «Revisar diferencia de kilos: faltan/sobran N kg», «Efectivo falta/sobra $X», «Depositó $X más que el efectivo», «El depósito no cuadra». Usa los mismos datos y reglas de «Antes de cerrar» (`resumen()`), sin cambios en el servidor. Se quitaron los chips sueltos «Falta/Sobra» y «Kilos» de arriba. Solo sintaxis verificada.

## v467 — Alertas del vendedor: resumen en la cabecera y lista plegable (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño (mezcla de las opciones A y C): las chips de v466 se veían poco atractivas. Ahora la tarjeta del Resumen (`cardRes`) trae una chip «N por revisar» (roja si hay algo a revisar, ámbar si solo falta algo), franja de color a la izquierda (`.tbad`/`.twarn`, sombra interna fija) y bajo las cifras «Ver las N alertas» (`details.rsal2`) con filas punto de color + texto + valor a la derecha (`.rsa`). Tocar el plegable no abre la ficha (el click y el teclado de la tarjeta lo ignoran). Mismas reglas de v466. Solo sintaxis verificada.

## v468 — Alertas del Resumen: mismo alto, sin franja roja y sin «por revisar» (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño: las tarjetas de una misma fila quedan del mismo alto (`.vcard.rs{align-self:stretch}`), se quitó la franja de color a la izquierda y el chip dice «N alertas» (antes «N por revisar», que se confundía con folios por revisar). Solo sintaxis verificada.

## v469 — Cuadratura de kilos del mes: Excel con una hoja por vendedor (servidor PHP `lib/kilosmes.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: lo importante es descargarlo y en la app no debe ser invasivo. La tarjeta de Informes queda con mes + «Descargar Excel» + «Ver resumen» (tabla corta por vendedor: días, dif. kg, faltante, sobrante); se quitaron las tablas día por día de la pantalla.
- Excel (`libroKilosMes`): hoja RESUMEN (todos los vendedores, con TOTAL) y una hoja por vendedor con todas las tablas del mes: una tabla por día (producto, salió, volvió, facturado, diferencia, diferencia $, con TOTAL DEL DÍA con SUM); los días sin todo el retorno se rotulan «FALTA RETORNO: no suma». Servidor: `getKilosMes` ahora entrega `detalle` por producto en cada día. Suite SQLite igual que antes (fallas conocidas). Excel no probado abriéndolo; solo sintaxis.

## v470 — Historial de créditos: cheques separados de la otra deuda (solo frontend: app.js, sw.js)
- Pedido del dueño. Nuevo filtro «Crédito y cheques / Solo crédito (sin cheques) / Solo cheques» (`H.tipo`, `#ht`); los KPI muestran «De eso: crédito» y «De eso: en cheques» cuando no hay filtro; cada fila de cheque lleva la chip «Cheque». CSV y Excel traen la columna «Tipo de deuda» y POR CLIENTE suma «De eso en cheques» y «De eso en crédito». `getMismoDia` ya no muestra aviso rojo si falla (consulta opcional). Solo sintaxis verificada.

## v471 — Historial de créditos con más aire y cheques claros en la planilla de créditos (solo frontend: app.js, style.css, sw.js)
- Pedido del dueño (captura: las cifras se veían pegadas). `#hck` con tarjetas de mín. 230 px y más relleno. «Planilla de créditos (con abonos)» agrega la columna **TIPO DE DEUDA** (CRÉDITO / CHEQUE / Pagada, fórmula según el saldo) antes de ¿PAGÓ? y, bajo TOTAL, «DE ESO: EN CRÉDITO» y «DE ESO: EN CHEQUES» (SUMIF del saldo). Metodo/¿PAGÓ? siguen igual para poder volver a importarla. Solo sintaxis verificada.

## v472 — Historial de créditos: columnas con más aire en PC (solo frontend: style.css, sw.js)
- Las columnas Crédito / Cobrado / Por cobrar de la tabla (y del resumen por mes) salían pegadas. Más relleno por celda (11×18 px) y las columnas de monto con ancho mínimo 112 px y 28 px de margen izquierdo. Solo CSS; sin probar en pantalla.

## v473 — Historial de créditos: tarjetas de arriba con más espacio (solo frontend: style.css, sw.js)
- Captura del PC: las cifras (p. ej. $244.036.897) llenaban toda la celda y se pegaban con la siguiente. `#hck`: tarjetas de mín. 300 px (3 por fila en PC), relleno 20×32 px y cifra de 20 px. Solo CSS; no visto en pantalla.

## v474 — Devolución que ya está en la nota de crédito del folio no se descuenta dos veces; editar folios anotados ya cruzados (servidor PHP `lib/despacho.php`, `resumen.php`, `movs.php`, `archivo.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: una nota de crédito anotada en el folio (línea NOTA_CREDITO) y la misma devolución registrada por el bodeguero en Despacho restaban las dos de la venta. Ahora, en Devoluciones, cada una (RENDICION/SUPERVISOR/ADMIN) tiene «Ya está en la NC del folio» / «Volver a descontar» (`completarDevolucion(token, id, {enFolio})`). Se guarda como `nota_credito = 'EN FOLIO'` (sin columna nueva); `dev_resta()` da 0 para esas en Resumen, ficha, efectivo a depositar y Excel (el monto se conserva y se muestra). No es automático a propósito: la app no sabe si una NC y una devolución son lo mismo.
- Folios anotados: los «Detallado ✓» (APLICADO) ahora tienen Editar y Quitar (el servidor ya los deshacía desde v303: borra los pagos que creó y recruza). No se ofrece si el folio ya estaba detallado antes de anotarlo («ya estaba detallado»). Día cerrado: el servidor rechaza. Suite SQLite igual que antes; sin prueba propia ni vista en pantalla.

## v475 — «Helados» en el selector Responsable de Gastos (solo frontend: app.js, sw.js)
- Pedido (Johanna): al registrar un gasto desde oficina, el selector «Responsable» suma «Helados» junto a los vendedores, Supermercados y Venta en bodega (`opcVend(..., conHel)` solo para GASTOS; aparece si hay base de helados cargada). El servidor ya guardaba cualquier responsable, y Helados es un rendidor, así que el gasto cae en su rendición. Solo sintaxis verificada.

## v476 — Papelera y confirmación al quitar (servidor PHP `lib/papelera.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: un vendedor quitó un folio anotado sin querer y no había cómo recuperarlo (el borrado era definitivo; el que se perdió ese día NO se puede recuperar desde la app: hay que volver a anotarlo, o restaurar la base desde un respaldo de cPanel).
- Servidor: antes de borrar, `papelera_guardar()` deja una copia (quién, cuándo, fila completa) en la tabla `_papelera` (se crea sola) para `borrarAdelanto`, `borrarMov` (cobranza, gastos, proveedores, consumo), `borrarDeposito`, `borrarDevolucion`, `borrarAnulacion`, `borrarCajaChica` y `borrarDepositoMonedas`. API `listarBorrados(token, dias)` (RENDICION/SUPERVISOR/ADMIN, últimos 30 días) y `recuperarBorrado(token, clave)`: vuelve a insertar la fila (si el día está abierto y no existe ya); un adelanto vuelve como ESPERANDO y se recruza con Mi DTE (si estaba APLICADO, se aplica de nuevo). No se recupera dos veces. No guarda copia de lo que otras funciones borran por dentro (reemplazos de pagos, Despacho vacío, etc.).
- App: «Quitar» un folio anotado (`abrirAnotados`) y una solicitud de anulación ahora piden confirmación con hoja (`confirmarHoja`) que nombra folio y monto y avisa si ya estaba detallado; el cuadro de «Borrar este registro» ahora dice que la oficina puede recuperarlo. Informes → tarjeta «Borrados recientes» con botón Recuperar (no GERENCIA). Prueba `herramientas/probar_papelera.py`. Solo SQLite; no visto en pantalla ni en MySQL real.

## v477 — NC de fin de mes (subir desde Mi DTE) y boletas siempre con razón social (servidor PHP `lib/creditos.php`, `lib/adelantos.php` + app.js, sw.js; hay que desplegar en cPanel)
- Las notas de crédito se emiten a fin de mes. Notas de crédito → «Subir las NC emitidas en Mi DTE» (RENDICION/SUPERVISOR/ADMIN): se sube «Ventas Diarias» de Mi DTE (cualquier archivo con NC; se leen solo las filas «Nota de crédito»). API `cargarNCEmitidas(token, filas[{folio,fecha,rut,cliente,total}], aplicar)`: con `aplicar=false` muestra qué calza; con `true` guarda. **No crea documentos ni cambia ninguna venta** (así no se descuentan dos veces).
- Cruce (`nc_calzar`): por RUT (sin dígito) con las notas anotadas «por emitir» de los 150 días anteriores: una línea del mismo monto, o varias líneas del mismo cliente que sumen justo (una NC puede juntar varios folios; si hay 2+ combinaciones posibles NO se aplica sola). Las que calzan quedan EMITIDA con su N° de NC y su fecha (`NC_EMITIDAS`). Las NC emitidas que nadie anotó quedan guardadas (`_config` clave `NC_DTE`) y se ven en «N NC emitidas en Mi DTE que ningún vendedor anotó» (`listarNotasCredito.sinAnotar`); si después anotan y se vuelve a subir el archivo, calzan. Subir el mismo archivo dos veces no duplica. `nc_filas()` es el cálculo de siempre sacado de `listarNotasCredito`.
- **Boletas**: la razón social es obligatoria. «Anotar un folio» con Boleta exige elegir el cliente (cliente y `validar_adelanto` del servidor: «La boleta necesita la razón social…»; también al editar). En el detalle de un folio que es boleta genérica (CLIENTE BOLETA / RUT 66666666) no deja guardar la forma de pago hasta elegir el cliente (detalle rápido y completo). **Pendiente:** «Detallar varios de una vez» (`marcarVarios`) todavía deja pasar boletas genéricas; folios anotados sin conexión con boleta sin cliente quedarán rechazados en «Cambios por enviar».
- Prueba nueva `herramientas/probar_nc_fin_mes.py`; `probar_bloque2.py` y `probar_papelera.py` se adaptaron (boleta con cliente). Solo SQLite; no visto en pantalla ni con el archivo real de Mi DTE.

## v478 — Despacho: después de guardar se vuelve a pedir al servidor (solo frontend: app.js, sw.js)
- Caso (Muñoz, 30-12): las salidas adicionales «no se sumaban». El servidor SÍ suma bien (probado jueves/viernes de un vendedor que rinde con el día anterior: extra del viernes → 27, y del jueves → 23 y el viernes 30). Sospecha no confirmada: tras guardar, `getDespacho` seguía en la caché del teléfono (hasta 30 s) sin la salida adicional; al volver al vendedor se veía el valor viejo y un Guardar posterior lo pisaba. `getDespacho` entra a `LISTAS_TRAS_ESCRIBIR`: tras cualquier guardado en línea se borra su copia y la siguiente lectura va al servidor. Solo sintaxis verificada; falta que el dueño confirme si el problema sigue.

## v479 — Aviso en Despacho si la salida es menor que las salidas adicionales (solo frontend: app.js, sw.js)
- Caso (captura de Muñoz 30-12): chuleta con «+31,15 kg» de salida adicional y «Salió» 14,35. La salida adicional no quedó en el total (causa no encontrada en el servidor: probado jueves/viernes con el día anterior). Ahora, en Salida, si el total en kilos es menor que la suma de los `EXTRA … kg` de `obs`, la fila muestra en rojo «La salida (X kg) es menor que las salidas adicionales (Y kg). Revisa el total.» Solo sintaxis verificada.

## v481 — Un pago ya no cubre facturas emitidas después (servidor PHP `lib/movs.php`; hay que desplegar en cPanel)
- Caso (Iván Aguilera, 30-12): la boleta 41556 de Dulce Aroma (29-12) salía «Pagada» con una transferencia del 15-12. Causa probable (no confirmada con datos reales): en `saldos_clientes`, lo que sobra de un pago sin factura calzada se repartía entre las facturas más antiguas del cliente sin mirar fechas. Ahora solo usa facturas con fecha igual o anterior al pago; el resto queda como «abono sin factura». Los pagos con folio exacto no cambian.
- Comparación Iván planilla vs app (17.526.787 vs 17.587.192): 3 facturas pagadas en la planilla que la app no sabe (subir la planilla las cierra), Miriam Bustos 69292 y Dulce Aroma 41556.

## v482 — Buscar cobranzas en todos los días (servidor PHP `lib/movs.php`, `api.php` + app.js, sw.js; hay que desplegar en cPanel)
- Cobranza (oficina) → botón «Buscar en todos los días» (`buscarCobranzaTodos`): se escribe cliente, RUT, folio o monto y salen los pagos de todas las fechas (día, cliente, folio, monto, forma/banco, vendedor, quién registró y cuándo). API `buscarCobranza(token, q)` (RENDICION/SUPERVISOR/ADMIN/GERENCIA, lectura, mín. 2 caracteres, hasta 150 filas, más recientes primero). Prueba en `probar_bloque3.py`. Solo SQLite; no visto en pantalla.

## v483 — Un mismo cliente con RUT con y sin dígito ya no se parte en dos (servidor PHP `lib/util.php`, `lib/movs.php`; hay que desplegar en cPanel)
- Caso (Iván/Javier, 30-12): facturas «Pagadas» con abonos de fecha anterior a la factura. En el Historial de créditos del 30-12 había **14 clientes con dos RUT** (≈ $7,2 M de saldo): Mi DTE a veces trae el RUT sin dígito verificador (8964353) y la planilla/CLIENTES con él (8.964.353-8), y `saldos_clientes` los tomaba como clientes distintos. Un cobro de un cliente no encontraba sus facturas del otro «grupo» y se repartía en las demás. Ej.: Oscar Lagos (distribuidor) $3,37 M + $218 mil, Trujillo, Carrillo, Rosa Olivares, etc.
- `rut_base($r)` (util.php): número sin dígito (si el RUT es válido con dígito se lo quita; si no, se toma tal cual). `saldos_clientes` agrupa clientes, maestro, alias y búsqueda del cliente de un pago por `rut_base`; se muestra el RUT con dígito. Ojo: ya existía `rut_cuerpo` en creditos.php (siempre quita el último dígito, lo usa el cruce de NC); no mezclarlas.
- Límite: un RUT de 8 dígitos sin dígito que por casualidad calce como válido (~9 %) sigue sin unirse. Prueba `herramientas/probar_rut.php`. Los datos guardados no se tocan: solo cambia cómo se agrupan al calcular. Solo SQLite/unidad; no probado con los datos reales.

## v484 — La razón social de la boleta vuelve a ser opcional (servidor PHP `lib/adelantos.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño (30-12): sacar «eso del nombre a la boleta» por ahora, lo ven mañana. Se quitó lo obligatorio de v477: «Anotar un folio» con Boleta ya no exige elegir cliente (botón «Indicar a quién corresponde la boleta», opcional; servidor `validar_adelanto` ya no rechaza) y el detalle rápido/completo ya no bloquea una boleta genérica sin razón social. Lo de NC de fin de mes (v477) no cambia.

## v485 — Buscador global de folios (servidor PHP `lib/buscar.php` + app.js, style.css, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: saber de un vistazo si un documento es venta, si está detallado, si tiene abonos, etc. Pantalla «Buscar folio» (grupo Ventas, primera; RENDICION/SUPERVISOR/ADMIN y GERENCIA). Se busca por N° de folio, cliente (parte del nombre), RUT (6+ dígitos) o monto exacto, en TODOS los días.
- API `buscarFolio(token, q)` (lectura, mín. 2 caracteres, hasta 60 documentos, más recientes primero). Por documento: clase (VENTA / NC / GUÍA: solo la venta cuenta como venta), quién lo rinde (`vendedor_rend`: ruta, supermercado, distribuidor, venta en bodega, Helados, sin clasificar) y el terminal de origen, estado (detallado / por detallar), día cerrado, líneas de pago (forma, banco, cheque, quién detalló y cuándo, motivo de NC), crédito (monto, abonado, saldo, días, tipo de cliente) tomado de `saldos_clientes()`, abonos de COBRANZA (por `folio_key`, o por folio+RUT si el cobro no trae clave), fila de la planilla de créditos, folios anotados por el vendedor y anulaciones. Aparte: folios anotados que aún no llegan de Mi DTE y créditos que solo están en la planilla (sin documento importado).
- Sin caché: cada búsqueda lee DOCUMENTOS y COBRANZA completas y llama `saldos_clientes()` (si se nota lenta con datos reales, cachear). Prueba en `probar_bloque3.py`. Probado en SQLite y en pantalla con datos de ejemplo; no con datos reales ni en MySQL.

## v486 — Las notas de crédito de Mi DTE no se detallan (servidor PHP `lib/importar.php`, `lib/detalle.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: una NC importada de Mi DTE salía «Por detallar» en Mis folios y no se podía guardar (el total es negativo y el detalle solo acepta pagos positivos: la suma nunca cuadraba). Ahora `docs_del_dia` entrega las NC con `esNC:true`, estado DETALLADO y diferencia 0 (no cuentan como pendientes en Resumen, Mis folios ni cierre); `guardarDetalle` sobre una NC solo la marca DETALLADO. La venta no cambia: sigue sumando su total como antes. En la app la tarjeta dice «Nota de crédito · no se detalla» y al tocarla avisa.
- Supuesto sin confirmar con el dueño: que una NC de Mi DTE no necesita forma de pago. Si hay que indicar cómo se devolvió/compensó, habría que definirlo. Solo SQLite; no visto en pantalla. Fallas conocidas de la suite igual que antes (más la prueba «boleta sin razón social», vieja desde v484).

## v487 — Helados en el producto de la nota de crédito (solo frontend: app.js, sw.js)
- Pedido del dueño: al detallar una nota de crédito (v400), la lista de productos también trae los helados Kreems de `PRECIOS KREEMS.xlsx` (28 productos: paletas cremosas, rellenas y frutales, galletas NY). `HELADOS_NC` (app.js) se suma a la lista del catálogo en `camposNC`; el campo sigue admitiendo texto libre. Para agregar/quitar un helado, editar esa lista. Solo sintaxis verificada.

## v488 — «Cambiar la fecha de un folio» (solo frontend: app.js, sw.js)
- Pedido del dueño: ya no se habla de «pasar a hoy» ni «pasar a otro día»; solo se elige la fecha y se cambia. Detalle del folio: «Cambiar la fecha de este folio» + botón «Cambiar fecha»; Importar: tarjeta «Cambiar la fecha de un folio» (botón «Cambiar a <fecha>» / «Dejar su fecha»); Cambios por enviar: «Usar la fecha de hoy». El servidor no cambia: acepta cualquier día pasado (antes o después del actual), no futuro; ambos días deben estar abiertos.

## v489 — Pagos con fecha anterior a la factura (servidor PHP `lib/movs.php`, `lib/creditos.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso: facturas «Pagadas» con abonos de fecha anterior a la emisión. v481 (el sobrante de un pago no cubre facturas emitidas después) y v483 (RUT con y sin dígito = mismo cliente) cerraron dos causas. Esta cierra la tercera: un cobro con N° de folio sin `folio_key` se calzaba con cualquier factura/boleta de ese N° (de otro cliente o emitida después). Ahora `saldos_clientes` prefiere el mismo cliente con factura emitida antes del pago, luego el mismo cliente sin mirar fecha, y a otro cliente solo si el cobro no trae RUT/cliente y la factura ya existía.
- Un cobro con `folio_key` exacto sigue aplicándose (la persona eligió ese folio), pero cada pago lleva `anterior` = fecha del pago < fecha de la factura. Historial de créditos: filtro «Con pago anterior a la factura», chip en la fila y «antes de la factura» en cada pago. Así se ven los que hay que corregir (fecha o folio mal puesto en la cobranza).
- Sin prueba propia (suite SQLite igual que antes, solo fallas conocidas); no probado con datos reales.

## v490 — La boleta a crédito exige razón social (servidor PHP `lib/adelantos.php` + app.js, sw.js; hay que desplegar en cPanel)
- Pedido del dueño: solo las boletas A CRÉDITO deben asociarse a una razón social; efectivo y transferencia siguen sin pedirla (reemplaza lo de v484 solo para crédito). Si el cliente no está en la lista, se puede escribir un nombre («Usar «…»» en el buscador `elegirClienteBoleta`; ahora avisa si se cancela).
- `exigirClienteBoleta(d)`: en detalle rápido (botón Crédito), detalle completo (al guardar con una línea CREDITO) y «Detallar varios» (cada boleta genérica a crédito pide su cliente), si el documento es boleta genérica abre el buscador y guarda con `asignarClienteDoc` antes de detallar; si se cancela o no hay internet, no guarda. «Anotar un folio»: Boleta + Crédito sin cliente abre el buscador; `validar_adelanto` también lo rechaza en el servidor.
- NO hay chequeo en el servidor para `guardarDetalle` (solo en el cliente). Cheque no lo exige. Solo sintaxis verificada; prueba nueva en `probar_bloque2.py`.

## v491 — Efectivo del día: el depósito de Helados baja lo que falta depositar (servidor PHP `lib/resumen.php` + app.js, sw.js; hay que desplegar en cPanel)
- Caso (31-12): se depositaron $250.000 de Helados (Depósitos, a nombre de Helados) pero el conteo seguía diciendo «Efectivo a depositar de Helados $251.000». `getConteoEfectivo` devuelve `depositosHelados` (suma de los depósitos del día del usuario HELADOS). El bloque «Helados (se deposita aparte)» muestra Efectivo de Helados, «Ya depositado» y «Falta depositar de Helados» (o «todo depositado ✓»). Si el depósito se registró a nombre de otro usuario, no se descuenta. El Excel no cambia (sigue mostrando lo contado). Solo sintaxis verificada.
