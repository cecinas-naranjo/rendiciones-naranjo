// ============================================================
// APPS SCRIPT — Rendiciones Naranjo (backend / API)
// Vinculado a la Google Sheet "BD Rendiciones Naranjo" (Extensiones → Apps Script).
// INSTALAR / ACTUALIZAR:
// 1. Borrar todo → pegar este archivo → Guardar
// 2. Primera vez: elegir la función setup → Ejecutar (crea las hojas)
// 3. Implementar → Administrar implementaciones → editar → Nueva versión → Implementar
//    (Ejecutar como: "Yo" / Quién tiene acceso: "Cualquier usuario")
// La app (GitHub Pages) llama a este script por POST. El archivo del repo NO se
// autodespliega: si se edita, hay que volver a pegarlo e implementar nueva versión.
// ============================================================

const CFG = {
  TZ: 'America/Santiago',
  // Carpeta "Resumen Rendición" en el Drive de la empresa (donde se guardan las rendiciones cerradas)
  RENDICIONES_FOLDER_ID: '',   // v126: vacío = la carpeta «Cecinas Naranjo» se crea sola en el Drive de la cuenta que publica el script (ver carpetaBase_)
  // Carpeta donde se guardan fotos y archivos de respaldo. Vacío = se crea "Respaldos" junto a la carpeta de rendiciones.
  RESPALDOS_FOLDER_ID: '',
  APP_NAME: 'Rendiciones Naranjo',
  // Diferencia de kilos (vendido según bodega vs facturado) desde la cual se alerta, por vendedor
  TOLERANCIA_KG: 1,
  TOLERANCIA_ADELANTO: 500,      // v222: diferencia (en $) entre el monto anotado y el de Mi DTE que se acepta sola; sobre eso queda REVISAR con alerta
  // Sugerencia de carga: peso aproximado de una unidad de cecina (kg). Se aplica a los productos PROPIOS por kilo; excepciones por código de Mi DTE.
  KG_POR_UNIDAD: { porDefecto: 3, porCodigo: { '7': 1.8 } },   // 7 = salchichón cervecero
  // Se sugieren por kilo, no por unidad (patés y longanizas)
  SOLO_KILOS: ['1', '1.1', '3'],
  // v123: productos que Mi DTE factura con OTRO nombre que el de la bodega/inventario. [nombre en Mi DTE, nombre del producto en la app]. Las ventas (Informe de ventas) se leen como el producto de la app.
  ALIAS_PRODUCTOS: [],   // v313: el inventario usa los nombres y códigos de Mi DTE, ya no hacen falta alias
  KILOS_EXACTO: ['PECHUGA DE POLLO'],   // v331: se venden por kilo (nombre completo, no parte)
  VENTA_EN_KILOS: ['COSTILLAR', 'CHULETA'],   // productos que se venden y se pesan en kilos aunque la hoja PRODUCTOS diga UN (parte del nombre)
  // v164: listado vigente de productos (el resto no sale en la app) y cómo se cuenta cada uno. Clave = nombre del inventario.
  //   kgUn = kilos de 1 unidad (se vende por kilo y el bodeguero cuenta unidades)
  //   modo 'PACK_ANOTA'  = el bodeguero anota PACKS y la app guarda UNIDADES (pack = unidades por pack)
  //   modo 'PACK_VENTA'  = Mi DTE vende por pack y el bodeguero cuenta unidades (la carga sugerida se multiplica por pack)
  //   modo 'CAJA'        = se vende y se cuenta por caja/pack (solo cambia el rótulo; pack = unidades que trae, informativo)
  NO_VIGENTES: ['P.LAM-CERVECERO 150G'],
  // v244: productos de la cámara de carnes que también salen con el vendedor en Despacho (la salida baja el stock de la cámara; nombre del inventario)
  CAMARA_EN_DESPACHO: ['TRUTRO CUARTO'],
  // v168: nombre que se muestra en la app (el nombre interno no cambia, así no se pierde lo ya guardado)
  // v169: orden de Despacho = el de las planillas de papel del bodeguero (3 bloques). Nombres como en la nómina del inventario; lo que no esté aquí va al final de su bloque.
  DESPACHO_PLANILLA: [
    ['Productos terminados', ['LONGANIZA', 'LONGANIZA LARGA', 'PATE DE CERDO', 'ARROLLADO C/AJI', 'ARROLLADO', 'ARROLLADO CON CUERO', 'QUESO DE CABEZA', 'SALCHICHON CERVECERO', 'MORTADELA LISA', 'MORTADELA JAMONADA', 'JAMON SANDWICH', 'JAMON ACARAMELADO', 'JAMON AHUMADO']],
    ['Cárnicos', ['CHULETA VETADA', 'COSTILLAR DE CERDO AHUMADO ENV.', 'TRUTRO CUARTO', 'FILETE DE PECHIGA DE POLLO 4X1 KG SADIA', 'PECHUGA DE POLLO 4X1 KG SADIA', 'PECHUGA DE POLLO', 'CAZUELA AHUMADA', 'CARNE DE VACUNO DESMECHADO CAMESTRE 1KG', 'CERDO BBQ DESMECHADA 1KG', 'CARNE MOLIDA VACUNO 500G - 10 PORCIENTO', 'CARNE MOLIDA DE VACUNO 500G- 5 PORCIENTO']],
    ['Congelados y verduras', ['CHOCLO 10X200G M. VERDE', 'ARVEJAS 10X200G M. VERDE', 'PRIMAVERA 10X200G M. VERDE', 'POROTO VERDE 10X150G M. VERDE', 'SOFRITO CON AJO 12X150G M. VERDE', 'CHOCLO TROCITO M. VERDE 20X180G', 'EMP QUESO MED LUNA 8X600G', 'EMP PINO VACUNO MED LUNA 8X600G BOLSA', 'EMP QUESO CAMARON PACK 8', 'SOPAIPILLA 5X12X420G', 'SOPAIPILLA 5X48X500G', 'PASTA CHOCLO 1 KILO', 'EMP MED LUNA QUESO GRANEL 1X3KG', 'EMP QUESO 1X24X25G ESTUCHE', 'EMP RAVIOLERA GRANEL 120 UND 3KG']],
    ['Quesos y otros', ['PAPAS PRE FRITAS 4X2.5KG SUPER CAPITAN', 'PAPA PRE FRITA MINUTO VERDE 2.5 X 4  CAJA 10K', 'PAPAS FRITAS 9MM BEM BRASIL 6X2.5 KG', 'PAPAS PREFRITAS EUROP FRITE 4X2.5 KL', 'CHEDDAR TONADITA FETAS 160 FETAS 3.84 KG 2 U', 'QUESO CREMA TONADITA TRIPA NATURAL 10X200G', 'MANTEQUILLA PAN. HUILCO 5X250G', 'QUESO CREMA 190G HUILCO', 'Q. LAM GAUDA 3X500G HUILCO', 'QUESO CREMA TONADITA CHEDDAER 200 GR 2KG 10 U', 'MANTEQUILLA TONADITA 12X125G', 'QUESO POTE TONADITA UNTABLE CLASICO 6X180G', 'QUESO CREMA TONADITA TRIPA NATURAL 10X100G', 'MANTEQUILLA TONADITA 6X250G',
      'PACK ENVASADO ARROLLADO HUASO 150G', 'PACK ENVASADO ARROLLADO CON AJI 150G', 'PACK ENVASADO MORTADELA JAMONADA 150G', 'PACK ENVASADO MORTADELA LISA 150G', 'PACK ENVASADO QUESO CABEZA 150G', 'PACK ENVASADO SALCHICHON CERVECERO 150G']]
  ],
  RENOMBRAR: {},   // v313: se muestran los nombres de Mi DTE tal cual
  // v167: cortes de carne que deben salir en «Cárnicos» (en la hoja PRODUCTOS algunos quedaron en Productos propios o Congelados). Nombre del inventario.
  CARNICOS: ['TRUTRO CUARTO', 'CHULETA VETADA', 'CAZUELA AHUMADA', 'COSTILLAR DE CERDO AHUMADO ENV.', 'FILETE DE PECHIGA DE POLLO 4X1 KG SADIA', 'PECHUGA DE POLLO 4X1 KG SADIA', 'PECHUGA DE POLLO', 'CARNE MOLIDA VACUNO 500G - 10 PORCIENTO', 'CARNE MOLIDA DE VACUNO 500G- 5 PORCIENTO', 'CARNE DE VACUNO DESMECHADO CAMESTRE 1KG', 'CERDO BBQ DESMECHADA 1KG'],
  UNIDADES: {   // v313: clave = nombre de Mi DTE
    'ARROLLADO C/AJI': { kgUn: 3 }, 'ARROLLADO': { kgUn: 3 }, 'ARROLLADO CON CUERO': { kgUn: 3 }, 'QUESO DE CABEZA': { kgUn: 3 }, 'SALCHICHON CERVECERO': { kgUn: 1.5 },
    'MORTADELA LISA': { kgUn: 2.8 }, 'MORTADELA JAMONADA': { kgUn: 2.8 }, 'JAMON SANDWICH': { kgUn: 3 }, 'JAMON ACARAMELADO': { kgUn: 2.5 }, 'JAMON AHUMADO': { kgUn: 2.5 },
    'EMP QUESO MED LUNA 8X600G': { modo: 'PACK_ANOTA', pack: 8 }, 'EMP PINO VACUNO MED LUNA 8X600G BOLSA': { modo: 'PACK_ANOTA', pack: 8 }, 'EMP QUESO CAMARON PACK 8': { modo: 'PACK_ANOTA', pack: 8 },
    'SOPAIPILLA 5X12X420G': { modo: 'PACK_ANOTA', pack: 5 }, 'SOPAIPILLA 5X48X500G': { modo: 'PACK_ANOTA', pack: 5 },
    'PAPAS PRE FRITAS 4X2.5KG SUPER CAPITAN': { modo: 'CAJA', pack: 4 },
    'FILETE DE PECHIGA DE POLLO 4X1 KG SADIA': { modo: 'PACK_VENTA', pack: 4 }, 'PECHUGA DE POLLO 4X1 KG SADIA': { modo: 'PACK_VENTA', pack: 4 },   // caja 12 un = 3 packs de 4
    'PACK ENVASADO MORTADELA JAMONADA 150G': { modo: 'CAJA', pack: 10 }, 'PACK ENVASADO MORTADELA LISA 150G': { modo: 'CAJA', pack: 10 }, 'PACK ENVASADO ARROLLADO CON AJI 150G': { modo: 'CAJA', pack: 10 },
    'PACK ENVASADO ARROLLADO HUASO 150G': { modo: 'CAJA', pack: 10 }, 'PACK ENVASADO QUESO CABEZA 150G': { modo: 'CAJA', pack: 10 },
    'PACK ENVASADO SALCHICHON CERVECERO 150G': { modo: 'CAJA', pack: 10 },   // v334: respuesta del bodeguero
    'CHEDDAR TONADITA FETAS 160 FETAS 3.84 KG 2 U': { modo: 'PACK_VENTA', pack: 10 }, 'QUESO CREMA TONADITA TRIPA NATURAL 10X200G': { modo: 'PACK_VENTA', pack: 10 }, 'QUESO POTE TONADITA UNTABLE CLASICO 6X180G': { modo: 'PACK_VENTA', pack: 6 },
    'Q. LAM GAUDA 3X500G HUILCO': { modo: 'PACK_VENTA', pack: 3 }, 'QUESO CREMA TONADITA CHEDDAER 200 GR 2KG 10 U': { modo: 'PACK_VENTA', pack: 10 },
    'MANTEQUILLA TONADITA 6X250G': { modo: 'PACK_VENTA', pack: 6 }, 'QUESO CREMA TONADITA TRIPA NATURAL 10X100G': { modo: 'PACK_VENTA', pack: 10 }, 'MANTEQUILLA TONADITA 12X125G': { modo: 'PACK_VENTA', pack: 12 },
    'CHOCLO 10X200G M. VERDE': { modo: 'CAJA' }, 'ARVEJAS 10X200G M. VERDE': { modo: 'CAJA' }, 'PRIMAVERA 10X200G M. VERDE': { modo: 'CAJA' }, 'POROTO VERDE 10X150G M. VERDE': { modo: 'CAJA' }, 'SOFRITO CON AJO 12X150G M. VERDE': { modo: 'CAJA' }, 'CHOCLO TROCITO M. VERDE 20X180G': { modo: 'CAJA' }
  },
  INV_EN_KILOS: ['LONGANIZA', 'LONGANIZA LARGA', 'PATE DE CERDO', 'COSTILLAR DE CERDO AHUMADO ENV.', 'CHULETA VETADA', 'CAZUELA AHUMADA', 'PECHUGA DE POLLO'],   // v313: nombres de Mi DTE; lo que el inventario lleva en kilos (el resto de terminados va en unidades)
  // Informes de Mi DTE ya ordenados (Ventas Diarias e Informe de ventas): vacío = "Informes Mi DTE" junto a la carpeta de rendiciones, con subcarpetas año/mes
  INFORMES_FOLDER_ID: '',
  // Inventario: carpeta donde se guardan las planillas mensuales (vacío = "Inventario" junto a la de rendiciones)
  INVENTARIO_FOLDER_ID: '',
  // Vendedores cuyo despacho no va en columna propia sino como destino (igual que en la planilla de inventario)
  DESTINO_DE_VENDEDOR: { DISTRIBUIDOR: 'SUPERMERCADO', SUPERMERCADOS: 'SUPERMERCADO', SALA: 'CONSUMO EXTERNO', CONSUMO: 'CONSUMO' },
  // Destinos de "otras salidas". Los 4 primeros siempre tienen columna en la planilla; el resto aparece si se usa ese día.
  DESTINOS: ['REPROCESO','CONSUMO','CONSUMO EXTERNO','LAMINADO','MERMA','DEGUSTACION','MUESTRA','OTRAS SALIDAS CON GUIA','SUPERMERCADO'],
  // Distribuidores: en la planilla de inventario cada uno tiene su columna de salida (aparece si retiró ese día)
  // Carga sugerida: cuántos días se miran (mismo día de la semana) y colchón sobre el promedio
  SUG_DIAS: 8, SUG_COLCHON: 0.20,
  DISTRIBUIDORES: ['PATRICIO','CESAR','JUAN CARLOS','AMIR','OSCAR','CHILOE','ANBA','AAMF','PICHIHUILLINCO'],
  // v149: columnas de salida de la planilla de inventario por sección (nómina del bodeguero); él las edita desde la app (propiedad INV_DEST). SUPERMERCADO siempre va al final.
  DEST_SECCION: { TERMINADOS: ['REPROCESO','CONSUMO','CONSUMO EXTERNO','LAMINADO','PATRICIO','OSCAR','AMIR'],
    CONGELADOS: ['OTRAS SALIDAS CON GUIA','CONSUMO','REPROCESO','LAMINADO','PATRICIO','CESAR','JUAN CARLOS'],
    LAMINADOS: ['OTRAS SALIDAS CON GUIA','CONSUMO','REPROCESO','LAMINADO','PATRICIO','CESAR','JUAN CARLOS'] }
};

const SCHEMA = {
  USUARIOS:    ['usuario','nombre','rol','pin','terminales','activo','rut','correo','clave_hash','sal','cambiar_clave','intentos','bloqueado_hasta','emite_antes','deposita'],
  PRODUCTOS:   ['codigo','nombre','categoria','unidad','precio','orden','activo','seccion','nombre_inv','orden_inv','inv_oculto','nombre_vis'],
  INVENTARIO_MOV: ['key','fecha','codigo','tipo','destino','cantidad','obs','registrado_por','registrado'],
  DESPACHO:    ['id','fecha','vendedor','codigo','producto','unidad','salida','retorno','obs','actualizado_por','actualizado','salida_un','retorno_un'],
  DOCUMENTOS:  ['folio_key','fecha','tipo','folio','rut','cliente','total','condicion_dte','terminal','vendedor','estado','importado'],
  VENTAS_DETALLE: ['linea_key','fecha','folio_key','tipo','folio','codigo','producto','cantidad','precio','total','neto','terminal','vendedor','categoria','pago','es_guia','importado'],
  PAGOS:       ['id','folio_key','fecha','vendedor','forma','banco','monto','referencia','registrado_por','registrado','cheque_numero','cheque_fecha','cheque_titular'],
  DESCUENTOS:  ['id','folio_key','fecha','vendedor','cliente','monto','motivo','estado','solicitado_por','autorizado_por','resuelto'],
  COBRANZA:    ['id','fecha','vendedor','cliente','folio','monto','forma','banco','referencia','registrado_por','registrado','adjuntos','cheque_numero','cheque_fecha','cheque_titular','rut','folio_key'],
  PROVEEDORES: ['id','fecha','proveedor','documento','folio','monto','forma','obs','registrado_por','registrado','adjuntos'],
  CONSUMO:     ['id','fecha','cliente','folio','monto','forma','obs','registrado_por','registrado'],
  CONTEO_EFECTIVO: ['key','fecha','vendedor','b20000','b10000','b5000','b2000','b1000','monedas','m500','m100','m50','m10','caja_chica','obs','registrado_por','registrado'],
  CLIENTES:    ['rut','razon_social','condicion','vendedor','alias','actualizado'],
  CREDITOS_CARGA: ['folio_key','rut','cliente_excel','tipo','folio','fecha','monto','condicion','vendedor','estado','recepcion','metodo','obs','cargado','base','cheque_numero','cheque_banco','cheque_fecha'],
  DEVOLUCIONES: ['id','fecha','tipo','origen','cliente','codigo','producto','unidad','cantidad','nota_credito','motivo','obs','registrado_por','registrado','adjuntos','monto','rut'],
  GASTOS:      ['id','fecha','responsable','concepto','monto','respaldo','obs','registrado_por','registrado','adjuntos'],
  DEPOSITOS:   ['id','fecha','vendedor','banco','monto','referencia','folios','cobranzas','obs','registrado_por','registrado','adjuntos'],
  OPERACIONES: ['op','fn','fecha'],
  CHEQUES_ESTADO: ['clave','estado','fecha','registrado_por','registrado','obs'],
  NC_EMITIDAS: ['clave','nc_folio','fecha','registrado_por','registrado'],
  SUPER_CREDITOS: ['tipo','cliente','rut','folio','fecha','total','nota','pagadas_n','pagadas_monto','dias_prom','cargado','cargado_por','hasta'],
  CAJA_CHICA:  ['id','fecha','tipo','fecha_gasto','vendedor','monto','obs','registrado_por','registrado','b20000','b10000','b5000','b2000','b1000','caja','m500','m100','m50','m10'],
  POZO_MONEDAS: ['id','fecha','tipo','monto','banco','operacion','obs','registrado_por','registrado'],
  HELADOS_MOV: ['id','lote','fecha','tipo','codigo','cantidad','documento','obs','registrado_por','registrado'],
  RENDICIONES: ['fecha','estado','cerrado_por','cerrado','archivo_url','resumen_json'],
  SESIONES:    ['token','usuario','creado'],
  REEMPLAZOS:  ['id','fecha','reemplazo','vendedor','inicio'],
  ADELANTOS:   ['id','fecha','vendedor','tipo','folio','folio_key','monto','forma','banco','estado','nota','registrado','resuelto','pagos','cliente','rut'],
  ANULACIONES: ['id','fecha','vendedor','tipo','folio','folio_key','cliente','modo','lineas','monto','motivo','reemplazo','vuelve','estado','nc_folio','nota','registrado_por','registrado','resuelto_por','resuelto']
};

// Formas de pago estructuradas (reemplazan el texto libre "ESTADO Y EF 20000", etc.)
const FORMAS = ['EFECTIVO','TRANSFERENCIA','DEP_EFECTIVO','CHEQUE','CREDITO','NOTA_CREDITO'];
const BANCOS = ['BICE','ESTADO','SANTANDER'];
// Bancos emisores de cheques (el banco del cliente, no el de la empresa)
const BANCOS_CHEQUE = ['BANCO DE CHILE','BANCOESTADO','SANTANDER','BCI','ITAU','SCOTIABANK','BICE','SECURITY','FALABELLA','RIPLEY',
  'CONSORCIO','INTERNACIONAL','COOPEUCH','OTRO'];
/** Un cheque debe traer número, banco emisor y fecha de cobro; el titular es opcional. Devuelve los campos limpios. */
function datosCheque_(p) {
  const numero = String(p.cheque_numero || '').replace(/\D/g, '');
  const fecha = String(p.cheque_fecha || '').slice(0, 10);
  if (!numero) throw new Error('Falta el número del cheque.');
  if (!p.banco) throw new Error('Falta el banco del cheque.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('Falta la fecha del cheque.');
  return { cheque_numero: numero, cheque_fecha: fecha, cheque_titular: String(p.cheque_titular || '').trim(), referencia: 'Cheque N° ' + numero };
}
// En el detalle de un folio el vendedor ya no usa "depósito en efectivo": marca Efectivo, y si después deposita
// ese efectivo a la empresa lo registra en DEPOSITOS (un depósito puede cubrir muchos folios).
const FORMAS_APP = ['EFECTIVO','TRANSFERENCIA','CHEQUE','CREDITO','NOTA_CREDITO'];
const ROLES_AUTORIZAN = ['ADMIN','SUPERVISOR'];

/* ============================ SETUP ============================ */

// Lista de precios 2026. Códigos numéricos = códigos de Mi DTE. Los que empiezan con "?" aún no se conocen:
// se completan solos la primera vez que aparecen en un "Informe de ventas" (se busca por nombre).
const PRODUCTOS_BASE = [
  ['1','LONGANIZA','PROPIOS','KG',6390], ['1.1','LONGANIZA LARGA','PROPIOS','KG',6390],
  ['3','PATE DE CERDO','PROPIOS','KG',6390], ['5','ARROLLADO','PROPIOS','KG',7390],
  ['5.1','ARROLLADO CON CUERO','PROPIOS','KG',''], ['10','ARROLLADO C/AJI','PROPIOS','KG',7490],
  ['6','QUESO DE CABEZA','PROPIOS','KG',6590], ['7','SALCHICHON CERVECERO','PROPIOS','KG',6690],
  ['8','MORTADELA LISA','PROPIOS','KG',5590], ['9','MORTADELA JAMONADA','PROPIOS','KG',6190],
  ['11','JAMON SANDWICH','PROPIOS','KG',6090], ['?CAZUELA','CAZUELA AHUMADA','PROPIOS','KG',4300],
  ['?DESMECH','CARNE DE VACUNO DESMECHADO CAMESTRE 1KG','CARNICOS','UN',12531],
  ['?MOLIDA','CARNE MOLIDA VACUNO 500G - 10 PORCIENTO','CARNICOS','UN',4553],
  ['?BBQ','CERDO BBQ DESMECHADA 1KG','CARNICOS','UN',12531],
  ['?CHULETA','CHULETA VETADA','CARNICOS','KG',4190],
  ['?COSTILLAR','COSTILLAR DE CERDO AHUMADO ENV.','CARNICOS','KG',7000],
  ['?ARVEJAS','ARVEJAS 10X200G M. VERDE','CONGELADOS','UN',6139],
  ['?CHOCLO','CHOCLO 10X200G M. VERDE','CONGELADOS','UN',6186],
  ['?CHOCLOT','CHOCLO TROCITO M. VERDE 20X180G','CONGELADOS','UN',16135],
  ['?EMPQG1','EMP MED LUNA QUESO GRANEL 1X3KG','CONGELADOS','UN',11345],
  ['?EMPQG3','EMP MED LUNA QUESO GRANEL 3X3 9KG','CONGELADOS','UN',34034],
  ['?EMPPINO','EMP PINO VACUNO MED LUNA 8X600G BOLSA','CONGELADOS','UN',23990],
  ['?EMPQ14','EMP QUESO 14X24X25G ESTUCHE','CONGELADOS','UN',36602],
  ['?EMPQ1','EMP QUESO 1X24X25G ESTUCHE','CONGELADOS','UN',2614],
  ['?EMPQML','EMP QUESO MED LUNA 8X600G','CONGELADOS','UN',21301],
  ['?PAPAS','PAPAS PRE FRITAS 4X2.5KG SUPER CAPITAN','CONGELADOS','UN',20230],
  ['?PCHOCLO','PASTA CHOCLO 1 KILO','CONGELADOS','UN',2939],
  ['?POROTO','POROTO VERDE 10X150G M. VERDE','CONGELADOS','UN',6389],
  ['?PRIMAV','PRIMAVERA 10X200G M. VERDE','CONGELADOS','UN',6153],
  ['?SOFRITO','SOFRITO CON AJO 12X150G M. VERDE','CONGELADOS','UN',7670],
  ['?SOPA12','SOPAIPILLA 20X12X420G','CONGELADOS','UN',31868],
  ['?SOPA48','SOPAIPILLA 20X48X500G','CONGELADOS','UN',38056],
  ['?MANTEQ','MANTEQUILLA PAN. HUILCO 5X250G','LACTEOS','UN',13108],
  ['?GAUDA','Q. LAM GAUDA 3X500G HUILCO','LACTEOS','UN',12271],
  ['?MANTEC','Q. LAM MANTECOSO 3X500G HUILCO','LACTEOS','UN',13164]
];

/* ============================ LIMPIAR DATOS DE PRUEBA ============================ */
// Para dejar la app en blanco antes de entregarla. Se ejecuta SOLO desde el editor de Apps Script (no está en la API de la app).
// 1) Ejecuta `vistaPreviaLimpieza` y mira en el registro cuántas filas se borrarían.
// 2) En `limpiarPruebas` cambia `CONFIRMO = false` por `true`, guarda y ejecútala. Después vuelve a dejarlo en false.
// Se conservan los usuarios, sus claves y los productos. Todo lo demás queda vacío (folios, pagos, cobranza, gastos, inventario, saldos de clientes, etc.).
const LIMPIEZA_CONSERVAR = ['USUARIOS', 'PRODUCTOS', 'CLIENTES'];
function tablasALimpiar_() { return Object.keys(SCHEMA).filter(n => LIMPIEZA_CONSERVAR.indexOf(n) < 0); }
function vistaPreviaLimpieza() {
  const ss = SpreadsheetApp.getActive();
  const l = tablasALimpiar_().map(n => { const sh = ss.getSheetByName(n); return n + ': ' + (sh ? Math.max(sh.getLastRow() - 1, 0) : 0) + ' filas'; });
  Logger.log('SE BORRARÍAN (conserva ' + LIMPIEZA_CONSERVAR.join(', ') + '):\n' + l.join('\n') +
    '\n\nLos archivos que ya están en Drive (rendiciones, informes, respaldos, planillas) NO se borran: revísalos y bórralos a mano si quieres.');
}
function limpiarPruebas() {
  const CONFIRMO = false;           // <- cambiar a true para borrar de verdad
  if (!CONFIRMO) throw new Error('Seguridad: para borrar los datos cambia CONFIRMO a true dentro de limpiarPruebas y vuelve a ejecutarla.');
  const resumen = limpiarTodo_();
  Logger.log('LIMPIEZA LISTA\n' + resumen.join('\n') + '\n\nEntra a la app de nuevo (se cerraron todas las sesiones). Vuelve a dejar CONFIRMO en false.');
  return resumen;
}
function limpiarTodo_() {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  const resumen = [];
  try {
    const ss = SpreadsheetApp.getActive(), cc = CacheService.getScriptCache();
    const ses = ss.getSheetByName('SESIONES');
    if (ses && ses.getLastRow() > 1) {            // las sesiones también viven 6 horas en la caché: se sacan de ahí
      const toks = ses.getRange(2, 1, ses.getLastRow() - 1, 1).getValues().map(r => 's_' + r[0]).filter(k => k.length > 2);
      if (toks.length) try { cc.removeAll(toks); } catch (e) {}
    }
    tablasALimpiar_().forEach(n => {
      const sh = ss.getSheetByName(n); if (!sh) return;
      const filas = sh.getLastRow() - 1;
      if (filas > 0) { sh.getRange(2, 1, filas, Math.max(sh.getLastColumn(), 1)).clearContent(); }
      resumen.push(n + ': ' + Math.max(filas, 0) + ' filas borradas');
    });
    try { const pr = PropertiesService.getScriptProperties(); pr.deleteProperty('PLANILLA_CREDITOS_ID'); pr.deleteProperty('PLANILLA_SUCIA'); resumen.push('Planilla única de créditos soltada (el archivo viejo queda en Drive)'); } catch (e) {}
    try { const pr = PropertiesService.getScriptProperties(), ps = pr.getProperties(); Object.keys(ps).filter(k => /^ARCH_/.test(k)).forEach(k => pr.deleteProperty(k)); } catch (e) {}
    Object.keys(CACHEADAS_).forEach(limpiarCache_);
    invalidarTodo_();
  } finally { lock.releaseLock(); }
  return resumen;
}

/* ===== Limpiar SOLO la lista de créditos cargada (desde el editor de Apps Script; no está en API) =====
   Sirve cuando la deuda de Saldos no calza porque quedaron créditos de cargas anteriores (la carga actualiza por folio, pero no borra los que ya no vienen en la planilla).
   Borra CREDITOS_CARGA y los cheques en cartera que venían de esa planilla, y suelta la "planilla única" para que se cree una nueva con la próxima carga.
   NO toca ventas, pagos de la app, cobranza, clientes ni usuarios. Después hay que volver a subir la planilla de créditos desde Importar Mi DTE. */
function vistaPreviaLimpiezaCreditos() {
  const ss = SpreadsheetApp.getActive(), n = h => { const sh = ss.getSheetByName(h); return sh ? Math.max(sh.getLastRow() - 1, 0) : 0; };
  Logger.log('SE BORRARÍAN: CREDITOS_CARGA ' + n('CREDITOS_CARGA') + ' filas (y los cheques de CHEQUES_ESTADO con clave P|…).\nNo se toca nada más.');
}
function limpiarCreditos() {
  const CONFIRMO = false;           // <- cambiar a true para borrar de verdad (y volver a dejarlo en false)
  if (!CONFIRMO) throw new Error('Seguridad: cambia CONFIRMO a true dentro de limpiarCreditos y vuelve a ejecutarla.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.getActive(), res = [];
    const sh = ss.getSheetByName('CREDITOS_CARGA');
    if (sh && sh.getLastRow() > 1) { const f = sh.getLastRow() - 1; sh.getRange(2, 1, f, Math.max(sh.getLastColumn(), 1)).clearContent(); res.push('CREDITOS_CARGA: ' + f + ' filas borradas'); }
    const ce = ss.getSheetByName('CHEQUES_ESTADO');
    if (ce && ce.getLastRow() > 1) {
      const vals = ce.getRange(2, 1, ce.getLastRow() - 1, Math.max(ce.getLastColumn(), 1)).getValues(), keep = vals.filter(r => String(r[0]).indexOf('P|') !== 0);
      ce.getRange(2, 1, vals.length, Math.max(ce.getLastColumn(), 1)).clearContent();
      if (keep.length) ce.getRange(2, 1, keep.length, keep[0].length).setValues(keep);
      res.push('CHEQUES_ESTADO: ' + (vals.length - keep.length) + ' filas de la planilla borradas');
    }
    const pr = PropertiesService.getScriptProperties();
    if (pr.getProperty('PLANILLA_CREDITOS_ID')) { pr.deleteProperty('PLANILLA_CREDITOS_ID'); res.push('Planilla única soltada (el archivo viejo queda en Drive; bórralo a mano)'); }
    pr.deleteProperty('PLANILLA_SUCIA');
    Object.keys(CACHEADAS_).forEach(limpiarCache_); invalidarTodo_();
    Logger.log('LISTA\n' + res.join('\n') + '\n\nAhora sube la planilla de créditos en Importar Mi DTE. Vuelve a dejar CONFIRMO en false.');
    return res;
  } finally { lock.releaseLock(); }
}

/** Crea o actualiza las hojas. Se puede ejecutar de nuevo sin perder datos. */
function setup() {
  Object.keys(CACHEADAS_).forEach(limpiarCache_);
  activarPrecalentamiento();
  const ss = SpreadsheetApp.getActive();
  Object.keys(SCHEMA).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const head = SCHEMA[name];
    const actual = sh.getLastRow() ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0] : [];
    const igual = head.every((h, i) => actual[i] === h);
    const soloAgrega = actual.filter(String).length > 0 && actual.filter(String).every((h, i) => head[i] === h);
    if (!igual) {
      // Si solo se agregaron columnas al final, se conservan los datos. PRODUCTOS v1 (otra estructura) se reemplaza.
      if (!soloAgrega && (name === 'PRODUCTOS' || sh.getLastRow() <= 1)) sh.clear();
      sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  ss.getSheetByName('DOCUMENTOS').getRange('A:E').setNumberFormat('@');
  ss.getSheetByName('VENTAS_DETALLE').getRange('A:F').setNumberFormat('@');
  ss.getSheetByName('PRODUCTOS').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('USUARIOS').getRange('D:E').setNumberFormat('@');
  ss.getSheetByName('USUARIOS').getRange('G:J').setNumberFormat('@');

  const us = ss.getSheetByName('USUARIOS');
  if (us.getLastRow() === 1) {
    us.getRange(2, 1, 10, 6).setValues([
      ['ADMIN','Administrador','ADMIN','1234','',true],
      ['RENDICION','Encargada rendición','RENDICION','2222','',true],
      ['BODEGA','Bodeguero','BODEGA','3333','',true],
      ['PARADA','Parada','VENDEDOR','1001','NARANJOT1',true],
      ['AGUILERA','Aguilera','VENDEDOR','1002','NARANJOT2',true],
      ['VARGAS','Vargas','VENDEDOR','1003','NARANJOT6',true],
      ['MUÑOZ','Muñoz','VENDEDOR','1004','NARANJOT7',true],
      ['GUTIERREZ','Gutiérrez','VENDEDOR','1005','NARANJOT9',true],
      ['DISTRIBUIDOR','Distribuidor','VENDEDOR','1006','SUPERMERCADO',true],
      ['SALA','Venta en bodega','VENDEDOR','1007','BODEGA',true]
    ]);
  } else {
    const sala = read_('USUARIOS').find(u => u.usuario === 'SALA');
    if (sala && !sala.terminales) { sala.nombre = 'Venta en bodega'; sala.terminales = 'BODEGA'; updateRow_('USUARIOS', sala._row, sala); }
  }
  const ps = ss.getSheetByName('PRODUCTOS');
  if (ps.getLastRow() === 1) {
    const base = PRODUCTOS_BASE.map((r, i) => r.concat([i + 1, true, '', '']));
    ps.getRange(2, 1, base.length, SCHEMA.PRODUCTOS.length).setValues(base);
  }
  prepararProductosInventario_();
  ['Hoja 1','Sheet1'].forEach(n => { const d = ss.getSheetByName(n); if (d && ss.getSheets().length > 1) ss.deleteSheet(d); });
  Object.keys(CACHEADAS_).forEach(limpiarCache_);
  invalidarTodo_();
  migrarUsuarios();
  return 'Listo';
}

/* ============================ API ============================ */

// Funciones que la app puede llamar. Cualquier otra se rechaza.
const API = {
  listarPrecios, guardarPrecios, getAvance, batch, ping, login, cambiarClaveInicial, cambiarMiClave, listarUsuariosAdmin, guardarUsuario, restablecerClave, logout, catalogo, getDespacho, saveDespacho, importarDTE, asignarVendedor,
  misDocumentos, guardarDetalle, guardarDetalleVarios, guardarVarios, reasignarSinVendedor, getCanal, importarDetalle, listarTerminales, asignarTerminal, listarMov, guardarMov,
  aplicarNominaInventario, getConfigInventario, guardarConfigInventario, editarCobranza, getCajaChica, guardarCajaChica, efectivoCajaChica, borrarCajaChica, getPozoMonedas, guardarDepositoMonedas, borrarDepositoMonedas, getHelados, guardarHelados, borrarHelados, listarNotasCredito, datosNubox, marcarNotaEmitida, cargarSuperCreditos, getSuperCreditos, listarBoletasSinCliente, aplicarAdelantoConNC, asignarClienteDoc, listarClientes, listarDevoluciones, guardarDevolucion, borrarDevolucion, asignarDevolucionCliente, completarDevolucion, getConteoEfectivo, guardarConteoEfectivo, cargarCreditos, guardarInformeOrdenado, entrarComo, vendedoresReemplazo, reemplazarA, adelantarFolio, adelantarVarios, listarAdelantos, borrarAdelanto, editarAdelanto, reintentarAdelantos, solicitarAnulacion, listarAnulaciones, anulacionesPendientes, resolverAnulacion, borrarAnulacion, porCobrar, guardarCobro, vincularRut, reintentarRut, generarPlanillaPorCobrar, sincronizarPlanillaCreditos, listarCheques, marcarCheque, borrarMov, getInventario, guardarInventario, getSaldosClientes, historialCreditos, agregarProductoInv, generarPlanillaInventario, subirAdjunto, borrarAdjunto, efectivoParaDepositar, guardarDeposito, borrarDeposito, getResumen, getInspeccion, cerrarRendicion, vistaPreviaRendicion, archivoRendicion, informeVentaDiario, fijarPlantillaInforme, plantillaInforme, reabrirRendicion, historial, getKpis, getSugerido,
};

function doGet() { return json_({ ok: true, app: CFG.APP_NAME }); }

// Cuerpo: {"fn":"nombre","args":[...]} enviado como text/plain (evita el preflight CORS)
function doPost(e) {
  MEMO_ = {}; SLICE_ = {}; VER_ = {}; TOCADAS_ = {}; ALIAS_ = null;
  try {
    const req = JSON.parse(e.postData.contents);
    const fn = API[req.fn];
    if (!fn) throw new Error('Acción desconocida: ' + req.fn);
    // Solo las consultas (que no escriben) pueden usar la caché por día; cualquier otra acción lee siempre la planilla.
    FRESCO_ = !LECTURAS_[req.fn];
    // v320: si ya hay muchas peticiones en curso, las CONSULTAS (no los guardados) se rechazan al tiro para que el servidor se desatasque
    miId_ = Utilities.getUuid().slice(0, 8);
    if (entrar_(!!LECTURAS_[req.fn] && req.fn !== 'login')) return json_({ ok: false, error: 'OCUPADO: el servidor está con mucho trabajo. Espera un minuto.' });
    // Guardados que la app envía de nuevo desde su cola (se cortó internet): si ya se aplicó, no se repite.
    const op = req.op ? String(req.op).slice(0, 40) : '';
    if (op && req.rep && NO_REPETIR_[req.fn] && opAplicada_(op)) return json_({ ok: true, data: { duplicado: true } });
    const data = fn.apply(null, req.args || []);
    if (op && NO_REPETIR_[req.fn]) registrarOp_(op, req.fn);
    return json_({ ok: true, data });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    salir_();
    cerrarPeticion_();
  }
}
/** v320: control de carga. Lista de peticiones en curso en CacheService (id → hora de inicio); las de más de 3 min se consideran terminadas. */
let miId_ = '', entro_ = false;
const MAX_CONSULTAS_ = 8;
function entrar_(esConsulta) {
  entro_ = false;
  try {
    const c = CacheService.getScriptCache(); let l = {}; try { l = JSON.parse(c.get('inflight') || '{}'); } catch (e) {}
    const ahora = Date.now(); Object.keys(l).forEach(k => { if (ahora - l[k] > 180000) delete l[k]; });
    if (esConsulta && Object.keys(l).length >= MAX_CONSULTAS_) { c.put('inflight', JSON.stringify(l), 300); return true; }
    l[miId_] = ahora; entro_ = true; c.put('inflight', JSON.stringify(l), 300);
  } catch (e) {}
  return false;
}
function salir_() {
  if (!entro_) return;
  try { const c = CacheService.getScriptCache(); const l = JSON.parse(c.get('inflight') || '{}'); delete l[miId_]; c.put('inflight', JSON.stringify(l), 300); } catch (e) {}
}

/** Guardados que agregan filas: si la app los reenvía (se cortó internet y no se supo si llegaron), se reconocen por su `op` y no se duplican. */
const NO_REPETIR_ = { guardarMov: 1, guardarCobro: 1, guardarDevolucion: 1, guardarDeposito: 1, solicitarAnulacion: 1 };
function opAplicada_(op) { return read_('OPERACIONES').some(x => x.op === op); }
function registrarOp_(op, fn) {
  withLock_(() => {
    const xs = read_('OPERACIONES');
    if (xs.length > 3000) deleteRows_('OPERACIONES', xs.slice(0, 1500).map(x => x._row));       // solo importan las operaciones recientes
    append_('OPERACIONES', [{ op, fn, fecha: now_() }]);
  });
}
function ping() { return true; }

// Consultas que no modifican datos: se pueden pedir juntas (batch) y usan la caché por día.
const LECTURAS_ = { ping: 1, getCanal: 1, getCajaChica: 1, getPozoMonedas: 1, listarClientes: 1, getAvance: 1, listarAdelantos: 1, listarAnulaciones: 1, anulacionesPendientes: 1, catalogo: 1, getDespacho: 1, misDocumentos: 1, listarTerminales: 1, listarMov: 1, listarDevoluciones: 1, listarCheques: 1, getConteoEfectivo: 1, porCobrar: 1, getInventario: 1,
  getSaldosClientes: 1, historialCreditos: 1, efectivoParaDepositar: 1, getResumen: 1, getInspeccion: 1, historial: 1, getKpis: 1, getSugerido: 1, batch: 1 };

/** Varias consultas en una sola petición: [[fn, args], …] → [{ok, data} | {ok:false, error}, …]. Comparten las lecturas de la planilla. */
function batch(llamadas) {
  return (llamadas || []).map(l => {
    try {
      if (!LECTURAS_[l[0]] || l[0] === 'batch') throw new Error('Solo se pueden agrupar consultas: ' + l[0]);
      return { ok: true, data: API[l[0]].apply(null, l[1] || []) };
    } catch (err) { return { ok: false, error: String(err.message || err) }; }
  });
}

/* ---------- velocidad ----------
   1) Dentro de una misma petición cada hoja se lee una sola vez (MEMO_), y cualquier escritura la invalida.
   2) USUARIOS y PRODUCTOS (casi no cambian) quedan además en CacheService 10 minutos; se limpian solos
      al escribir desde la app y, con onEdit, cuando alguien edita esas hojas a mano. */
let MEMO_ = {};
let SS_ = null;
let FRESCO_ = true;      // true: se lee siempre de la planilla (acciones que escriben)
let SLICE_ = {};         // filas de un día ya leídas en esta petición: 'TABLA|fecha' → filas
let VER_ = {};           // versiones de tabla ya leídas en esta petición
let TOCADAS_ = {};       // tablas escritas en esta petición
// Tablas con una fila por movimiento y columna fecha: se guardan por día en CacheService (clave con la versión de la tabla).
const POR_DIA_ = { DOCUMENTOS: 1, PAGOS: 1, DESCUENTOS: 1, DESPACHO: 1, COBRANZA: 1, GASTOS: 1, DEPOSITOS: 1, PROVEEDORES: 1, CONSUMO: 1, DEVOLUCIONES: 1, VENTAS_DETALLE: 1 };
const TTL_DIA_ = 600;
/** v326: la caché de Google rechaza valores de más de ~100 KB (sin avisar) y el día completo de DOCUMENTOS/VENTAS_DETALLE los pasaba: cada pantalla releía la planilla entera (8 s). Ahora se guarda comprimido (gzip + base64, prefijo "z:") y se lee con tolerancia al formato antiguo. */
function zip_(j) { try { return 'z:' + Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(j, 'text/plain', 'x.txt')).getBytes()); } catch (e) { return j; } }
function unzip_(v) { return v.charAt(0) === 'z' && v.charAt(1) === ':' ? Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(v.slice(2)), 'application/x-gzip', 'x.gz')).getDataAsString() : v; }
function cachePutJ_(c, k, obj) { const z = zip_(JSON.stringify(obj)); if (z.length < 95000) c.put(k, z, TTL_DIA_); }

/* ---------- precalentamiento ----------
   Cada 5 minutos (de 6:00 a 23:00) un disparador deja listas en la caché las tablas de hoy y de ayer, usuarios, productos,
   saldos de clientes y el inventario del día. Así, aunque nadie haya usado la app en un rato, la primera pantalla no tiene que
   leer la planilla. No escribe nada. Se instala solo al ejecutar setup() (o ejecutando activarPrecalentamiento() una vez). */
function calentar() {
  const h = Number(Utilities.formatDate(new Date(), CFG.TZ, 'H'));
  if (h < 6 || h >= 21) return;   // v352: fuera de horario de trabajo no se precalienta
  MEMO_ = {}; SLICE_ = {}; VER_ = {}; TOCADAS_ = {}; FRESCO_ = false; ALIAS_ = null;
  const hoy = hoy_(), ayer = Utilities.formatDate(new Date(Date.now() - 864e5), CFG.TZ, 'yyyy-MM-dd');
  try { read_('USUARIOS'); read_('PRODUCTOS'); } catch (e) {}
  const tablas = Object.keys(POR_DIA_);
  [hoy].forEach(f => {   // v352: solo hoy (ayer tardaba y casi nadie lo mira)
    try { cargarDia_(f, tablas); tablas.forEach(n => { if (!SLICE_[n + '|' + f]) byFecha_(n, f); }); } catch (e) {}
  });
  // v352: ya no precalcula los saldos (era lo más lento: más de 1 minuto en total); se calculan al abrir la pantalla y quedan en caché.
  try { conCache_('inv|' + hoy, ['INVENTARIO_MOV', 'DESPACHO', 'PRODUCTOS', 'USUARIOS'], () => inventarioDia_(hoy)); } catch (e) {}
  FRESCO_ = true;
  // v160: el borrador ya no se rearma solo (hacía esperar los guardados); se actualiza con el botón «Actualizar borrador».
}
/** v107: rearma las planillas de rendición (las que ya se generaron con «Ver cómo quedaría») de los días que no están cerrados. Máx. 2, las más recientes. */
function actualizarArchivosAbiertos_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const fechas = Object.keys(props).filter(k => /^ARCH_\d{4}-\d{2}-\d{2}$/.test(k)).map(k => k.slice(5)).sort().reverse();
  const cerradas = {}; read_('RENDICIONES').forEach(x => { if (x.estado === 'CERRADA') cerradas[x.fecha] = 1; });
  fechas.filter(f => !cerradas[f]).slice(0, 2).forEach(f => {
    // v159: SIN el candado. Armar la planilla tarda decenas de segundos y, con el candado tomado, nadie podía guardar ("tiempo de espera del candado").
    try { FRESCO_ = true; MEMO_ = {}; SLICE_ = {}; generarArchivo_(f, resumen_(f), true); } catch (e) { Logger.log('Archivo ' + f + ': ' + e); }
  });
}
const ARCH_TABLAS_ = { DOCUMENTOS: 1, PAGOS: 1, DESCUENTOS: 1, DESPACHO: 1, VENTAS_DETALLE: 1, COBRANZA: 1, GASTOS: 1, DEPOSITOS: 1, PROVEEDORES: 1, CONSUMO: 1, DEVOLUCIONES: 1, CONTEO_EFECTIVO: 1, CAJA_CHICA: 1 };
function activarPrecalentamiento() {
  try {
    // v352: cada 10 minutos (antes 5). Si ya había un disparador de otro intervalo, se reemplaza.
    ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'calentar').forEach(t => ScriptApp.deleteTrigger(t));
    ScriptApp.newTrigger('calentar').timeBased().everyMinutes(10).create();
  } catch (e) { Logger.log('No se pudo crear el disparador: ' + e); }
}

function nuevaVersion_() { return String(Date.now()) + Math.random().toString(36).slice(2, 6); }
/** Versiones actuales de las tablas (una sola consulta a la caché). Si no existe, se crea. */
function versiones_(nombres) {
  const c = CacheService.getScriptCache(), faltan = nombres.filter(n => !VER_[n]);
  if (faltan.length) {
    let got = {}; try { got = c.getAll(faltan.map(n => 'v_' + n)) || {}; } catch (e) {}
    const nuevas = {};
    faltan.forEach(n => { let v = got['v_' + n]; if (!v) { v = nuevaVersion_(); nuevas['v_' + n] = v; } VER_[n] = v; });
    if (Object.keys(nuevas).length) try { c.putAll(nuevas, 21600); } catch (e) {}
  }
  return VER_;
}
/** Trae de la caché, de una vez, los días de varias tablas. Lo que no esté se lee de la planilla cuando se pida. */
function cargarDia_(fecha, nombres) {
  if (FRESCO_) return;
  const lista = nombres.filter(n => POR_DIA_[n] && !SLICE_[n + '|' + fecha]);
  if (!lista.length) return;
  versiones_(lista);
  let got = {}; try { got = CacheService.getScriptCache().getAll(lista.map(n => 'd|' + n + '|' + VER_[n] + '|' + fecha)) || {}; } catch (e) {}
  lista.forEach(n => { const v = got['d|' + n + '|' + VER_[n] + '|' + fecha]; if (v) try { SLICE_[n + '|' + fecha] = JSON.parse(unzip_(v)); } catch (e) {} });
}
/** Guarda el resultado de una consulta cara, ligado a las versiones de las tablas de las que depende: si cualquiera cambia, se recalcula. */
function conCache_(clave, tablas, fn) {
  if (FRESCO_) return fn();
  const c = CacheService.getScriptCache(), vs = versiones_(tablas), k = 'r|' + clave + '|' + tablas.map(n => vs[n]).join('.');
  try { const hit = c.get(k); if (hit) return JSON.parse(unzip_(hit)); } catch (e) {}
  const r = fn();
  try { cachePutJ_(c, k, r); } catch (e) {}
  return r;
}
function tocar_(name) { FRESCO_ = true; TOCADAS_[name] = 1; SLICE_ = {}; }
/** Al terminar una petición que escribió: se confirman las escrituras y se cambia la versión de las tablas tocadas (la caché vieja deja de usarse). */
function cerrarPeticion_() {
  const t = Object.keys(TOCADAS_); if (!t.length) return;
  try { SpreadsheetApp.flush(); } catch (e) {}
  const v = {}; t.forEach(n => v['v_' + n] = nuevaVersion_());
  if (t.some(n => ARCH_TABLAS_[n])) v['arch_sucio'] = '1';
  try { CacheService.getScriptCache().putAll(v, 21600); } catch (e) {}
  TOCADAS_ = {};
}
/** Para funciones que se ejecutan desde el editor (setup, cargas): descarta toda la caché por día. */
function invalidarTodo_() {
  const v = {}; Object.keys(SCHEMA).forEach(n => v['v_' + n] = nuevaVersion_());
  try { CacheService.getScriptCache().putAll(v, 21600); } catch (e) {}
}
const CACHEADAS_ = { USUARIOS: 1, PRODUCTOS: 1 };
function limpiarCache_(name) {
  delete MEMO_[name]; tocar_(name);
  if (CACHEADAS_[name]) try { CacheService.getScriptCache().remove('tbl_' + name); } catch (e) {}
}
/** Disparador simple: si alguien edita USUARIOS o PRODUCTOS directo en la planilla, se refresca la caché. */
function onEdit(e) {
  try {
    const n = e.range.getSheet().getName();
    if (CACHEADAS_[n]) CacheService.getScriptCache().remove('tbl_' + n);
    if (SCHEMA[n]) CacheService.getScriptCache().put('v_' + n, nuevaVersion_(), 21600);     // alguien editó la hoja a mano
  } catch (err) {}
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ============================ HELPERS ============================ */

let HOJAS_ = null;
/** Una sola llamada a getSheets() por petición (en vez de getSheetByName por cada tabla). Si la hoja no está (recién creada), se vuelve a listar. */
function sh_(name) {
  SS_ = SS_ || SpreadsheetApp.getActive();
  if (!HOJAS_) { HOJAS_ = {}; SS_.getSheets().forEach(h => { HOJAS_[h.getName()] = h; }); }
  let h = HOJAS_[name];
  if (!h) { h = SS_.getSheetByName(name); if (h) HOJAS_[name] = h; }
  return h;
}
function now_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd HH:mm:ss'); }
function hoy_() { return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd'); }
function uid_() { return Utilities.getUuid().slice(0, 8); }
function num_(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).replace(/[^\d.,-]/g, '');
  // Separador de miles solo si es inequívoco: 1.234.567 o 1.234,5. "3.135" se lee como 3,135 (kilos).
  if (/^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(s) || /^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '.');
  const n = Number(s); return isNaN(n) ? 0 : n;
}

// "1.0" → "1", "1.1" → "1.1", "abc" → "ABC"
function codeKey_(c) { const s = String(c == null ? '' : c).trim(); const n = Number(s.replace(',', '.')); return s !== '' && !isNaN(n) ? String(n) : s.toUpperCase(); }
function normTxt_(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); }
function esGuia_(tipo) { return /gu[ií]a/i.test(String(tipo)); }
function folioKey_(tipo, folio) { return String(tipo).normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() + '-' + String(folio).trim(); }
/** Los supermercados van aparte de los distribuidores (estos salen por el terminal BODEGA). Si nadie tiene el terminal SUPERMERCADO se crea el usuario
    "Supermercados"; si lo tiene el antiguo "Distribuidor" del arranque, solo se le cambia el nombre. */
function asegurarSupermercados_() {
  const us = read_('USUARIOS'), tiene = u => String(u.terminales || '').toUpperCase().split(',').map(x => x.trim()).indexOf('SUPERMERCADO') >= 0;
  const hay = us.filter(u => u.rol === 'VENDEDOR' && tiene(u));
  if (hay.length) {
    const d = hay.find(u => u.usuario === 'DISTRIBUIDOR' && String(u.nombre).trim().toLowerCase() === 'distribuidor');
    if (d) { d.nombre = 'Supermercados'; updateRow_('USUARIOS', d._row, d); }
    return;
  }
  if (us.some(u => u.usuario === 'SUPERMERCADOS')) return;      // existe pero sin el terminal o sin activar: lo decide el administrador en Usuarios
  append_('USUARIOS', [{ usuario: 'SUPERMERCADOS', nombre: 'Supermercados', rol: 'VENDEDOR', pin: '', terminales: 'SUPERMERCADO', activo: true, rut: '', correo: '', clave_hash: '', sal: '', cambiar_clave: 'TRUE', intentos: 0, bloqueado_hasta: '' }]);
}
/** Lo ya importado del terminal SUPERMERCADO que quedó "sin vendedor" pasa al usuario de supermercados (se hace una sola vez, al primer import). */
function asignarSupermercadosAntiguos_() {
  const dueno = mapaTerminales_()['SUPERMERCADO']; if (!dueno) return;
  ['DOCUMENTOS', 'VENTAS_DETALLE'].forEach(t => read_(t).filter(r => String(r.terminal).toUpperCase() === 'SUPERMERCADO' && !r.vendedor).forEach(r => { r.vendedor = dueno; updateRow_(t, r._row, r); }));
}
/** v181: documentos y líneas de días NO cerrados que quedaron «sin vendedor» y cuyo terminal ya tiene dueño en USUARIOS (p. ej. se editó la columna
    `terminales` a mano en la planilla) pasan a ese vendedor. Una escritura por tabla. Devuelve cuántos documentos se asignaron. */
function reasignarSinVendedor_() {
  const term = mapaTerminales_(); if (!Object.keys(term).length) return 0;
  const cerradas = {}; read_('RENDICIONES').filter(r => r.estado === 'CERRADA').forEach(r => cerradas[r.fecha] = true);
  let n = 0;
  ['DOCUMENTOS', 'VENTAS_DETALLE'].forEach(t => {
    const cambia = read_(t).filter(r => !r.vendedor && term[String(r.terminal || '').trim().toUpperCase()] && !cerradas[r.fecha]);
    cambia.forEach(r => r.vendedor = term[String(r.terminal).trim().toUpperCase()]);
    escribirCols_(t, cambia, ['vendedor']); if (t === 'DOCUMENTOS') n = cambia.length;
  });
  return n;
}
/** Botón/aviso en Rendición: «Documentos sin vendedor» que ya tienen terminal asignado. */
function reasignarSinVendedor(token) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => ({ asignados: reasignarSinVendedor_() }));
}
function mapaTerminales_() {
  const term = {};
  vendedores_().forEach(v => String(v.terminales || '').split(',').map(x => x.trim().toUpperCase()).filter(String).forEach(t => term[t] = v.usuario));
  return term;
}

const FECHAS_D_ = {};   // v321: formatear una fecha cuesta una llamada a Google; hay pocas fechas distintas y miles de filas
function normFecha_(v) {
  if (v instanceof Date) { const t = v.getTime(); return FECHAS_D_[t] || (FECHAS_D_[t] = Utilities.formatDate(v, CFG.TZ, 'yyyy-MM-dd')); }
  const s = String(v || '').trim();
  let m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : s;
}

function valores_(name) {
  const head = SCHEMA[name];
  if (name === 'PRODUCTOS') asegurarColsProductos_();
  if (CACHEADAS_[name]) {
    try { const c = CacheService.getScriptCache().get('tbl_' + name); if (c) return JSON.parse(c); } catch (e) {}
  }
  const sh = sh_(name), last = sh.getLastRow();
  const vals = last < 2 ? [] : sh.getRange(2, 1, last - 1, head.length).getValues();
  if (CACHEADAS_[name]) try { const j = JSON.stringify(vals); if (j.length < 90000) CacheService.getScriptCache().put('tbl_' + name, j, 600); } catch (e) {}
  return vals;
}
let ALIAS_ = null;
/** nombre en Mi DTE (normalizado) -> {codigo, nombre} del producto de la app (CFG.ALIAS_PRODUCTOS). Una vez por petición. */
function aliasProductos_() {
  if (ALIAS_) return ALIAS_;
  ALIAS_ = {}; const pp = {}; const pesoAl = p => (p.seccion && p.seccion !== 'CAMARA' ? 2 : 0) + (String(p.codigo).charAt(0) !== '?' ? 1 : 0);   // v298: manda el producto que usa Despacho/inventario (tiene sección), luego el de código real
  read_('PRODUCTOS').forEach(p => { [p.nombre, p.nombre_inv].forEach(n => { if (!n) return; const k = claveInv_(n); if (!pp[k] || pesoAl(p) > pesoAl(pp[k])) pp[k] = p; }); });   // v307: también por nombre_inv (la chuleta se llama «CHULETA VETADA» en PRODUCTOS y «CHULETA AHUMADA» solo en nombre_inv)
  (CFG.ALIAS_PRODUCTOS || []).forEach(([dte, app]) => { const p = pp[claveInv_(app)]; if (p) ALIAS_[claveInv_(dte)] = { codigo: codeKey_(p.codigo), nombre: p.nombre }; });
  return ALIAS_;
}
function filaObj_(name, head, r, i) {
  const o = { _row: i + 2 };
  head.forEach((h, j) => o[h] = r[j] instanceof Date && (h === 'fecha' || h === 'cheque_fecha') ? normFecha_(r[j]) : r[j]);
  if (o.fecha !== undefined) o.fecha = normFecha_(o.fecha);
  if (name === 'PRODUCTOS' && (CFG.VENTA_EN_KILOS.some(k => normTxt_(o.nombre).indexOf(k) >= 0) || CFG.KILOS_EXACTO.some(k => normTxt_(o.nombre) === k))) o.unidad = 'KG';
  if (name === 'PRODUCTOS') { const cu = cfgUn_(o); if (cu && cu.pack > 0 && (cu.modo === 'PACK_ANOTA' || cu.modo === 'PACK_VENTA' || cu.modo === 'CAJA')) o.unidad = 'UN'; }   // v335: un producto con pack/caja siempre se cuenta en unidades (aunque PRODUCTOS diga KG)
  if (name === 'VENTAS_DETALLE') { const a = aliasProductos_()[claveInv_(o.producto)]; if (a) { o.codigo = a.codigo; o.producto = a.nombre; } }   // v123: mismo producto con otro nombre en Mi DTE
  return o;
}
function read_(name) {
  if (!MEMO_[name]) MEMO_[name] = valores_(name);
  const head = SCHEMA[name];
  // copia nueva de los objetos en cada llamada: quien los modifica no afecta a otras lecturas
  return MEMO_[name].map((r, i) => filaObj_(name, head, r, i));
}
/** v321: solo las filas de UN día (arma el objeto solo de esas filas; antes se armaban todas las de la tabla y luego se filtraba). */
function readDia_(name, fecha) {
  const head = SCHEMA[name], fi = head.indexOf('fecha');
  if (fi < 0) return read_(name).filter(r => r.fecha === fecha);
  if (!MEMO_[name]) MEMO_[name] = valores_(name);
  const out = [];
  MEMO_[name].forEach((r, i) => { if (normFecha_(r[fi]) === fecha) out.push(filaObj_(name, head, r, i)); });
  return out;
}
function byFechaRaw_(name, fecha) {
  if (FRESCO_ || !POR_DIA_[name]) return readDia_(name, fecha);
  const k = name + '|' + fecha;
  if (!SLICE_[k]) {
    SLICE_[k] = readDia_(name, fecha);
    try { cachePutJ_(CacheService.getScriptCache(), 'd|' + name + '|' + versiones_([name])[name] + '|' + fecha, SLICE_[k]); } catch (e) {}
  }
  return SLICE_[k].map(r => Object.assign({}, r));
}

/* ===== Rinden con el día anterior (v110): p. ej. Javier carga el jueves y rinde el viernes con los folios de jueves + viernes =====
   Config por vendedor en USUARIOS.emite_antes (texto con días, p. ej. "VI" o "MA,JU"): en esos días de la semana su rendición
   incluye también lo del día anterior; y el día anterior ese vendedor NO aparece (así no se cuenta dos veces). Solo cambia lo que se
   LEE por día (byFecha_); lo guardado sigue con su fecha real. DESPACHO se suma (salida del jueves + retorno del viernes). */
const DIAS_RA_ = ['DO','LU','MA','MI','JU','VI','SA'];
let RA_ = null;
function parseDiasRA_(v) {
  const out = []; String(v || '').toUpperCase().replace(/[^A-Z,]/g, '').split(',').forEach(t => { const i = DIAS_RA_.indexOf(t); if (i >= 0 && out.indexOf(i) < 0) out.push(i); });
  return out;
}
function rindeAntes_() {
  if (RA_) return RA_;
  const map = {}; let hay = false;
  read_('USUARIOS').forEach(u => { if (u.rol !== 'VENDEDOR') return; const d = parseDiasRA_(u.emite_antes); if (d.length) { map[u.usuario] = d; hay = true; } });
  return (RA_ = { map, hay });
}
function diaSem_(iso) { return new Date(String(iso) + 'T12:00:00').getDay(); }
/** {ocultas: {vendedor:1}, trae: {vendedor:1}} para esa fecha. */
function ventanaRA_(fecha) {
  const ra = rindeAntes_(), ocultas = {}, trae = {}; let n = 0;
  if (ra.hay) { const dm = diaSem_(sumarDias_(fecha, 1)), dh = diaSem_(fecha);
    Object.keys(ra.map).forEach(v => { if (ra.map[v].indexOf(dm) >= 0) { ocultas[v] = 1; n++; } if (ra.map[v].indexOf(dh) >= 0) { trae[v] = 1; n++; } }); }
  return { ocultas, trae, hay: n > 0 };
}
const REMAP_ = { DOCUMENTOS: 'vendedor', PAGOS: 'vendedor', DESCUENTOS: 'vendedor', VENTAS_DETALLE: 'vendedor', COBRANZA: 'vendedor', DEPOSITOS: 'vendedor', GASTOS: 'responsable', DESPACHO: 'vendedor' };
function sumaVacia_(a, b) { return (a === '' || a === undefined || a === null) && (b === '' || b === undefined || b === null) ? '' : num_(a) + num_(b); }
function mezclarDesp_(own, prev) {
  const m = {}, orden = [];
  own.concat(prev).forEach(r => { const k = r.vendedor + '|' + codeKey_(r.codigo);
    if (!m[k]) { m[k] = Object.assign({}, r); orden.push(k); return; }
    const e = m[k]; ['salida','retorno','salida_un','retorno_un'].forEach(c => e[c] = sumaVacia_(e[c], r[c])); });
  return orden.map(k => m[k]);
}
function byFecha_(name, fecha) {
  const col = REMAP_[name];
  if (!col) return byFechaRaw_(name, fecha);
  const w = ventanaRA_(fecha);
  if (!w.hay) return byFechaRaw_(name, fecha);
  let filas = byFechaRaw_(name, fecha).filter(r => !w.ocultas[r[col]]);
  if (Object.keys(w.trae).length) {
    const prev = byFechaRaw_(name, sumarDias_(fecha, -1)).filter(r => w.trae[r[col]]);
    if (name === 'DESPACHO') { const own = filas.filter(r => w.trae[r.vendedor]); filas = filas.filter(r => !w.trae[r.vendedor]).concat(mezclarDesp_(own, prev)); }
    else filas = filas.concat(prev);
  }
  return filas;
}

function append_(name, objs) {
  if (!objs.length) return;
  limpiarCache_(name);
  const head = SCHEMA[name], sh = sh_(name);
  sh.getRange(sh.getLastRow() + 1, 1, objs.length, head.length)
    .setValues(objs.map(o => head.map(h => o[h] === undefined ? '' : o[h])));
}
function updateRow_(name, row, obj) {
  limpiarCache_(name);
  const head = SCHEMA[name];
  sh_(name).getRange(row, 1, 1, head.length).setValues([head.map(h => obj[h] === undefined ? '' : obj[h])]);
}
/** v316: escribe VARIAS filas de una tabla en una sola operación (antes una escritura por fila: lento y con el candado tomado). objs necesitan _row. */
function updateRows_(name, objs) {
  objs = (objs || []).filter(o => o && o._row); if (!objs.length) return;
  limpiarCache_(name);
  const head = SCHEMA[name], sh = sh_(name), n = sh.getLastRow() - 1; if (n < 1) return;
  const rng = sh.getRange(2, 1, n, head.length), vals = rng.getValues();
  objs.forEach(o => { if (o._row - 2 < n && o._row >= 2) vals[o._row - 2] = head.map(h => o[h] === undefined ? '' : o[h]); });
  rng.setValues(vals);
}
function deleteRows_(name, rows) {
  if (!rows.length) return;
  limpiarCache_(name);
  const sh = sh_(name);
  // filas seguidas se borran de una vez (borrar fila por fila era lo más lento al guardar)
  const r = [...new Set(rows)].sort((a, b) => b - a);
  let fin = r[0], ini = r[0];
  for (let i = 1; i <= r.length; i++) {
    if (i < r.length && r[i] === ini - 1) { ini = r[i]; continue; }
    sh.deleteRows(ini, fin - ini + 1);
    if (i < r.length) { fin = ini = r[i]; }
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { FRESCO_ = true; MEMO_ = {}; SLICE_ = {}; return fn(); } finally { lock.releaseLock(); }
}

/* ============================ SESIÓN ============================ */

const SESION_DIAS = 365; // v231: la sesión dura un año en el celular (los vendedores en ruta no deben quedar fuera sin internet)

/* ---------- claves ----------
   Cada persona entra con su RUT (o correo) y su clave personal; el rol lo asigna la administración. La clave se guarda con sal y
   SHA-256 repetido (nunca en texto). Una clave nueva o restablecida es temporal: la persona debe cambiarla al entrar.
   5 intentos fallidos bloquean la cuenta 15 minutos. */
const CLAVE_MIN = 4, MAX_INTENTOS = 5, BLOQUEO_MIN = 15, ROLES_VALIDOS = ['ADMIN','SUPERVISOR','RENDICION','BODEGA','VENDEDOR','GERENCIA','REEMPLAZO','STOCK'];
function hashClave_(clave, sal) {
  const D = Utilities.DigestAlgorithm.SHA_256;
  let h = Utilities.computeDigest(D, String(sal) + '|' + String(clave), Utilities.Charset.UTF_8);
  for (let i = 0; i < 999; i++) h = Utilities.computeDigest(D, h);
  return h.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function aleatorio_(n) { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, n); }
function claveTemporal_() {
  const al = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', h = Utilities.getUuid().replace(/-/g, ''); let s = '';
  for (let i = 0; i < 6; i++) s += al[parseInt(h.substr(i * 2, 2), 16) % al.length];
  return s;
}
const activo_ = u => String(u.activo).toUpperCase() !== 'FALSE';
function rutValido_(r) {
  const n = rutNorm_(r); if (n.length < 8 || n.length > 9) return false;
  const cuerpo = n.slice(0, -1), dv = n.slice(-1); let s = 0, m = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) { s += Number(cuerpo[i]) * m; m = m === 7 ? 2 : m + 1; }
  const e = 11 - (s % 11), esp = e === 11 ? '0' : e === 10 ? 'K' : String(e);
  return esp === dv;
}
function buscarUsuario_(ident) {
  const t = String(ident || '').trim(); if (!t) return null;
  const sinPuntos = t.replace(/[.\-\s]/g, ''), esRut = /^[0-9]{7,9}[0-9kK]$/.test(sinPuntos), arroba = t.indexOf('@') >= 0;
  return read_('USUARIOS').find(u => (esRut && rutNorm_(u.rut) === rutNorm_(t)) || (arroba && String(u.correo || '').trim().toLowerCase() === t.toLowerCase())
    || String(u.usuario).toUpperCase() === t.toUpperCase()) || null;
}
function claveNuevaValida_(clave, u, actual) {
  clave = String(clave || '');
  if (clave.length < CLAVE_MIN) throw new Error('La clave debe tener al menos ' + CLAVE_MIN + ' caracteres.');
  if (actual && String(actual) === clave) throw new Error('La clave nueva debe ser distinta de la actual.');
}
/** Comprueba la clave de una persona con control de intentos. Devuelve el usuario o lanza el error. */
function verificarCredenciales_(ident, clave) {
  const cc = CacheService.getScriptCache(), kk = 'lg_' + String(ident || '').toLowerCase().replace(/[^a-z0-9@]/g, '').slice(0, 40), n = Number(cc.get(kk) || 0);
  if (n >= 10) throw new Error('Demasiados intentos. Espera ' + BLOQUEO_MIN + ' minutos e intenta de nuevo.');
  const malo = () => { cc.put(kk, String(n + 1), 900); Utilities.sleep(700); throw new Error('RUT, correo o clave incorrectos.'); };
  const u = buscarUsuario_(ident);
  if (!u || !activo_(u)) malo();
  if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) throw new Error('Cuenta bloqueada por intentos fallidos. Prueba en unos minutos o pide a la administración que restablezca tu clave.');
  const antiguo = !read_('USUARIOS').some(x => String(x.clave_hash || ''));      // antes de migrar las claves se acepta el PIN antiguo
  let ok;
  if (antiguo) ok = String(u.pin || '') !== '' && String(u.pin) === String(clave);
  else if (!u.clave_hash) throw new Error('Tu usuario aún no tiene clave. Pide a la administración que te la asigne.');
  else {
    // las claves temporales son en MAYÚSCULAS sin espacios: se perdona si se escribe en minúsculas o se pega con un espacio
    const temporal = String(u.cambiar_clave).toUpperCase() === 'TRUE';
    ok = hashClave_(clave, u.sal) === String(u.clave_hash) || (temporal && hashClave_(String(clave).trim().toUpperCase(), u.sal) === String(u.clave_hash));
  }
  if (!ok) {
    withLock_(() => { const f = read_('USUARIOS').find(x => x.usuario === u.usuario); if (!f) return;
      f.intentos = num_(f.intentos) + 1;
      if (f.intentos >= MAX_INTENTOS) { f.bloqueado_hasta = new Date(Date.now() + BLOQUEO_MIN * 60000).toISOString(); f.intentos = 0; }
      updateRow_('USUARIOS', f._row, f); });
    malo();
  }
  if (num_(u.intentos) || u.bloqueado_hasta) withLock_(() => { const f = read_('USUARIOS').find(x => x.usuario === u.usuario); if (f) { f.intentos = 0; f.bloqueado_hasta = ''; updateRow_('USUARIOS', f._row, f); } });
  cc.remove(kk);
  return { u, antiguo };
}
/** Cierra todas las sesiones abiertas de una persona (dentro de withLock_). */
function cerrarSesionesDe_(usuario) {
  const cc = CacheService.getScriptCache(), ss = read_('SESIONES').filter(s => s.usuario === usuario);
  ss.forEach(s => cc.remove('s_' + s.token));
  if (ss.length) deleteRows_('SESIONES', ss.map(s => s._row));
}
function aplicarClave_(usuario, clave, temporal) {        // debe llamarse dentro de withLock_
  const f = read_('USUARIOS').find(x => x.usuario === usuario); if (!f) throw new Error('Usuario no encontrado.');
  f.sal = aleatorio_(8); f.clave_hash = hashClave_(clave, f.sal); f.cambiar_clave = temporal ? 'TRUE' : 'FALSE'; f.pin = ''; f.intentos = 0; f.bloqueado_hasta = '';
  updateRow_('USUARIOS', f._row, f);
  if (temporal) cerrarSesionesDe_(usuario);
}
const fijarClave_ = (usuario, clave, temporal) => withLock_(() => aplicarClave_(usuario, clave, temporal));
/** Primera entrada (o clave restablecida): valida la clave temporal y fija la clave personal. */
function cambiarClaveInicial(ident, temporal, nueva) {
  const c = verificarCredenciales_(ident, temporal);
  claveNuevaValida_(nueva, c.u, temporal);
  fijarClave_(c.u.usuario, nueva, false);
  return true;
}
function cambiarMiClave(token, actual, nueva) {
  const u = auth_(token);
  if (!u.clave_hash || hashClave_(actual, u.sal) !== String(u.clave_hash)) { Utilities.sleep(700); throw new Error('La clave actual no es correcta.'); }
  claveNuevaValida_(nueva, u, actual);
  fijarClave_(u.usuario, nueva, false);
  return true;
}
/** Para el editor de Apps Script (también lo llama setup): da una clave temporal a quien no tenga y borra los PIN antiguos. */
function migrarUsuarios() {
  const salida = [];
  read_('USUARIOS').forEach(u => { if (String(u.clave_hash || '')) return;
    const t = claveTemporal_(); u.sal = aleatorio_(8); u.clave_hash = hashClave_(t, u.sal); u.cambiar_clave = 'TRUE'; u.pin = ''; u.intentos = 0; u.bloqueado_hasta = '';
    updateRow_('USUARIOS', u._row, u); salida.push(u.usuario + ' (' + u.nombre + ', ' + u.rol + '): clave temporal ' + t); });
  if (salida.length) Logger.log('CLAVES TEMPORALES (entregar en privado; cada persona la cambia al entrar):\n' + salida.join('\n'));
  return salida;
}

/** Para el editor de Apps Script: si alguien (por ejemplo el ADMIN) no puede entrar, pone una clave temporal nueva y la muestra en el registro.
 *  Uso: cambia el nombre entre comillas y ejecuta `recuperarAcceso`. */
function recuperarAcceso() {
  const usuario = 'ADMIN';
  const u = read_('USUARIOS').find(x => x.usuario === usuario); if (!u) throw new Error('No existe el usuario ' + usuario);
  const t = claveTemporal_(); fijarClave_(usuario, t, true);
  Logger.log('Clave temporal de ' + usuario + ': ' + t + '  (entra con "' + usuario + '" o su RUT/correo y esta clave; la app te pedirá crear una nueva)');
  return t;
}

function login(ident, clave, fecha) {
  const c = verificarCredenciales_(ident, clave), u = c.u;
  if (!c.antiguo && String(u.cambiar_clave).toUpperCase() === 'TRUE') return { cambiarClave: true, nombre: u.nombre };
  return sesionDe_(u, fecha);
}
/** Crea la sesión de un usuario ya verificado y devuelve lo que la app necesita para abrir (usado por login). */
function sesionDe_(u, fecha) {
  const token = Utilities.getUuid();
  withLock_(() => {
    const lim = new Date(Date.now() - SESION_DIAS * 864e5);
    deleteRows_('SESIONES', read_('SESIONES').filter(s => new Date(s.creado) < lim).map(s => s._row));
    append_('SESIONES', [{ token, usuario: u.usuario, creado: new Date().toISOString() }]);
  });
  CacheService.getScriptCache().put('s_' + token, u.usuario, 21600);
  const sesion = { token, usuario: u.usuario, nombre: u.nombre, rol: u.rol, puedeAutorizar: ROLES_AUTORIZAN.indexOf(u.rol) >= 0 };
  // Para que la app abra de una vez: se devuelve el catálogo y los datos de la primera pantalla (ahorra dos viajes al servidor).
  try {
    FRESCO_ = false; MEMO_ = {}; SLICE_ = {};          // el login solo escribió en SESIONES: las lecturas por día pueden usar la caché
    const f = fecha || hoy_(), cat = catalogo(token);
    const primera = u.rol === 'VENDEDOR' ? ['misDocumentos', [token, f, '']]
      : u.rol === 'BODEGA' ? ['getDespacho', [token, f, (cat.vendedores[0] || {}).usuario || '']]
      : u.rol === 'STOCK' ? ['getInventario', [token, f]]
      : ['getResumen', [token, f]];
    const lote = [['catalogo', [token]], u.rol === 'REEMPLAZO' ? null : primera].filter(Boolean).map(l => ({ fn: l[0], args: l[1], data: API[l[0]].apply(null, l[1]) }));
    sesion.lote = lote;
  } catch (e) { /* si algo falla, la app pide cada cosa por separado como siempre */ }
  return sesion;
}

/** El ADMIN entra como otro usuario para ver su pantalla (botón "Ver como…"). Solo ADMIN; queda en el registro de ejecuciones. */
function entrarComo(token, usuario, fecha) {
  const adm = auth_(token, ['ADMIN']);
  if (adm.rol !== 'ADMIN') throw new Error('Solo la administración puede ver la app como otro usuario.');
  const u = read_('USUARIOS').find(x => x.usuario === String(usuario));
  if (!u || !activo_(u)) throw new Error('Ese usuario no existe o está desactivado.');
  Logger.log('VER COMO: ' + adm.usuario + ' entró como ' + u.usuario);
  return sesionDe_(u, fecha);
}

/* ---------- Usuario de reemplazo (v203) ----------
 * Rol REEMPLAZO: entra con su propia clave, elige a qué vendedor reemplaza y trabaja con los datos de ese vendedor.
 * Lo que registra queda a nombre del vendedor (así cuenta en su rendición); la hoja REEMPLAZOS deja constancia de quién lo hizo. */
function asegurarReemplazosRaw_() {
  if (MEMO_.__reemp) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('REEMPLAZOS')) {
    const sh = ss.insertSheet('REEMPLAZOS'), head = SCHEMA.REEMPLAZOS;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.REEMPLAZOS = null;
  }
  MEMO_.__reemp = true;
}
function vendedoresReemplazo(token) {
  auth_(token, ['REEMPLAZO']);
  return read_('USUARIOS').filter(u => u.rol === 'VENDEDOR' && activo_(u) && !CFG.DESTINO_DE_VENDEDOR[u.usuario]).map(u => ({ usuario: u.usuario, nombre: u.nombre, terminales: u.terminales || '' }))   // sin Supermercados ni Venta en bodega
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}
function reemplazarA(token, usuario, fecha) {
  const yo = auth_(token, ['REEMPLAZO']);
  const v = read_('USUARIOS').find(x => x.usuario === String(usuario) && x.rol === 'VENDEDOR' && !CFG.DESTINO_DE_VENDEDOR[x.usuario]);
  if (!v || !activo_(v)) throw new Error('Ese vendedor no existe o está desactivado.');
  withLock_(() => {
    asegurarReemplazos_();
    const f = hoy_(), hay = read_('REEMPLAZOS').find(r => String(r.fecha) === f && r.reemplazo === yo.usuario && r.vendedor === v.usuario);
    if (!hay) append_('REEMPLAZOS', [{ id: uid_(), fecha: f, reemplazo: yo.usuario, vendedor: v.usuario, inicio: now_() }]);
  });
  Logger.log('REEMPLAZO: ' + yo.usuario + ' trabaja como ' + v.usuario);
  const s = sesionDe_(v, fecha); s.reemplazo = { usuario: yo.usuario, nombre: yo.nombre };
  return s;
}
/** Para el Resumen/Avance: quién reemplazó a cada vendedor ese día (nombres). */
function reemplazosDe_(fecha) {
  asegurarReemplazos_(); const nom = {}, por = {}; read_('USUARIOS').forEach(u => { nom[u.usuario] = u.nombre; });
  read_('REEMPLAZOS').filter(r => String(r.fecha) === String(fecha)).forEach(r => { (por[r.vendedor] = por[r.vendedor] || []).indexOf(nom[r.reemplazo] || r.reemplazo) < 0 && por[r.vendedor].push(nom[r.reemplazo] || r.reemplazo); });
  return por;
}

function logout(token) {
  CacheService.getScriptCache().remove('s_' + token);
  withLock_(() => deleteRows_('SESIONES', read_('SESIONES').filter(s => s.token === token).map(s => s._row)));
  return true;
}

function auth_(token, roles) {
  const cache = CacheService.getScriptCache();
  let usuario = token && cache.get('s_' + token);
  if (!usuario && token) {
    const s = read_('SESIONES').find(x => x.token === token);
    if (s && new Date(s.creado) > new Date(Date.now() - SESION_DIAS * 864e5)) {
      usuario = s.usuario; cache.put('s_' + token, usuario, 21600);
    }
  }
  if (!usuario) throw new Error('SESION: Tu sesión expiró. Vuelve a ingresar.');
  const u = read_('USUARIOS').find(x => x.usuario === usuario);
  if (!u || String(u.activo).toUpperCase() === 'FALSE') throw new Error('SESION: Usuario desactivado.');
  if (roles && roles.indexOf(u.rol) < 0 && u.rol !== 'ADMIN') throw new Error('No tienes permiso para esta acción.');
  return u;
}

/* ---------- administración de usuarios (solo ADMIN) ---------- */
/** Agrega el encabezado de una columna nueva de USUARIOS si la hoja es anterior (en su posición del SCHEMA). */
function asegurarColUsuarios_(col) {
  const sh = SpreadsheetApp.getActive().getSheetByName('USUARIOS'); if (!sh) return;
  const pos = SCHEMA.USUARIOS.indexOf(col) + 1; if (pos < 1) return;
  if (String(sh.getRange(1, pos).getValue() || '') !== col) sh.getRange(1, pos).setValue(col).setFontWeight('bold');
}
function listarUsuariosAdmin(token) {
  auth_(token, ['ADMIN']);
  return read_('USUARIOS').map(u => ({ usuario: u.usuario, nombre: u.nombre, rol: u.rol, rut: u.rut ? rutFmt_(u.rut) : '', correo: u.correo || '', terminales: u.terminales || '', rindeAntes: parseDiasRA_(u.emite_antes).map(i => DIAS_RA_[i]).join(','), deposita: esSi_(u.deposita),
    activo: activo_(u), tieneClave: !!String(u.clave_hash || ''), debeCambiar: String(u.cambiar_clave).toUpperCase() === 'TRUE',
    bloqueado: !!(u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) }));
}
function guardarUsuario(token, o) {
  const yo = auth_(token, ['ADMIN']);
  const nombre = String(o.nombre || '').trim(), rol = String(o.rol || '').toUpperCase();
  const rut = String(o.rut || '').trim(), correo = String(o.correo || '').trim().toLowerCase();
  if (!nombre) throw new Error('Escribe el nombre.');
  if (ROLES_VALIDOS.indexOf(rol) < 0) throw new Error('Elige el rol.');
  if (!rut && !correo) throw new Error('Indica el RUT o el correo con el que va a entrar.');
  if (rut && !rutValido_(rut)) throw new Error('El RUT no es válido. Revisa el dígito verificador.');
  if (correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new Error('El correo no es válido.');
  return withLock_(() => {
    const us = read_('USUARIOS'); let codigo = String(o.usuario || '').trim().toUpperCase().replace(/\s+/g, '');
    const ex = codigo ? us.find(u => u.usuario === codigo) : null;
    if (!ex) { if (!codigo) codigo = nombre.split(/\s+/).pop().toUpperCase().replace(/[^A-ZÑÁÉÍÓÚ0-9]/g, '');
      if (!codigo) throw new Error('Indica un código para el usuario.');
      if (us.some(u => u.usuario === codigo)) throw new Error('Ya existe un usuario con el código ' + codigo + '. Escribe otro.'); }
    if (rut && us.some(u => u.usuario !== codigo && rutNorm_(u.rut) === rutNorm_(rut))) throw new Error('Ese RUT ya está asignado a otra persona.');
    if (correo && us.some(u => u.usuario !== codigo && String(u.correo || '').toLowerCase() === correo)) throw new Error('Ese correo ya está asignado a otra persona.');
    const activo = o.activo === false || String(o.activo).toUpperCase() === 'FALSE' ? false : true;
    if (ex && ex.usuario === yo.usuario && (rol !== 'ADMIN' || !activo)) throw new Error('No puedes quitarte a ti mismo el rol de administrador ni desactivarte.');
    if (ex && ex.rol === 'ADMIN' && (rol !== 'ADMIN' || !activo) && !us.some(u => u.usuario !== ex.usuario && u.rol === 'ADMIN' && activo_(u))) throw new Error('Debe quedar al menos un administrador activo.');
    const fila = Object.assign({}, ex || { usuario: codigo, pin: '', clave_hash: '', sal: '', cambiar_clave: 'TRUE', intentos: 0, bloqueado_hasta: '' },
      { nombre, rol, rut: rut ? rutFmt_(rut) : '', correo, terminales: rol === 'VENDEDOR' ? String(o.terminales || '').trim() : (ex ? ex.terminales : ''), activo,
        emite_antes: rol === 'VENDEDOR' ? parseDiasRA_(Array.isArray(o.rindeAntes) ? o.rindeAntes.join(',') : o.rindeAntes).map(i => DIAS_RA_[i]).join(',') : '',   // v110: días en que rinde con el día anterior ("VI" o "MA,JU")
        deposita: rol === 'VENDEDOR' && (o.deposita === true || String(o.deposita).toUpperCase() === 'TRUE') ? 'TRUE' : '' });
    asegurarColUsuarios_('deposita');
    let temporal = '';
    if (ex) { updateRow_('USUARIOS', ex._row, fila); if (!activo) cerrarSesionesDe_(ex.usuario); }
    else { append_('USUARIOS', [fila]); }
    if (!ex || !fila.clave_hash) { temporal = claveTemporal_(); aplicarClave_(fila.usuario, temporal, true); }
    return { usuario: fila.usuario, temporal };
  });
}
function restablecerClave(token, usuario) {
  auth_(token, ['ADMIN']);
  const u = read_('USUARIOS').find(x => x.usuario === usuario); if (!u) throw new Error('Usuario no encontrado.');
  const t = claveTemporal_(); fijarClave_(usuario, t, true);
  return { usuario, nombre: u.nombre, temporal: t };
}

function vendedores_() {
  return read_('USUARIOS').filter(u => u.rol === 'VENDEDOR' && String(u.activo).toUpperCase() !== 'FALSE');
}

const ordenNomina_ = p => { const r = { TERMINADOS: 0, CONGELADOS: 1, LAMINADOS: 2 }[p.seccion];
  return r !== undefined && p.orden_inv !== '' && p.orden_inv !== undefined && p.orden_inv !== null ? r * 10000 + num_(p.orden_inv) : 90000 + (num_(p.orden) || 999); };
/** v164: configuración de unidades de un producto (ver CFG.UNIDADES). */
function cfgUn_(p) {
  if (!MEMO_.__cu) { MEMO_.__cu = {}; Object.keys(CFG.UNIDADES).forEach(k => MEMO_.__cu[claveInv_(k)] = CFG.UNIDADES[k]); }
  return MEMO_.__cu[claveInv_(p.nombre_inv || p.nombre)] || null;
}
/** v164: producto del listado vigente (terminados, congelados y laminados de la nómina). Cámara va solo en Inventario. */
function vigente_(p) {
  const k = claveInv_(p.nombre_inv || p.nombre);
  if (p.seccion === 'CAMARA' && CFG.CAMARA_EN_DESPACHO.some(n => claveInv_(n) === k)) return !invOculto_(p);   // v244
  if (!p.seccion || p.seccion === 'CAMARA' || invOculto_(p)) return false;
  return !CFG.NO_VIGENTES.some(n => claveInv_(n) === k);
}
function categoriaDe_(p) { return CFG.CARNICOS.some(n => claveInv_(n) === claveInv_(p.nombre_inv || p.nombre)) && (p.seccion !== 'CAMARA' || CFG.CAMARA_EN_DESPACHO.some(n => claveInv_(n) === claveInv_(p.nombre_inv || p.nombre))) ? 'CARNICOS' : p.categoria; }
/** v169: posición del producto en las planillas del bodeguero → {g: título del bloque, o: orden global}. */
function despPos_(p) {
  if (!MEMO_.__dp) { MEMO_.__dp = {}; CFG.DESPACHO_PLANILLA.forEach(([t, l], gi) => l.forEach((n, i) => MEMO_.__dp[claveInv_(n)] = { gi, o: gi * 1000 + i })); }
  const x = MEMO_.__dp[claveInv_(p.nombre_inv || p.nombre)];
  if (x) return { g: CFG.DESPACHO_PLANILLA[x.gi][0], o: x.o };
  const gi = { TERMINADOS: 0, CONGELADOS: 2, LAMINADOS: 3 }[p.seccion] || 0;
  return { g: CFG.DESPACHO_PLANILLA[gi][0], o: gi * 1000 + 500 + ordenNomina_(p) % 500 };
}
function nombreVis_(t) { const k = claveInv_(t); for (const n in CFG.RENOMBRAR) if (claveInv_(n) === k) return CFG.RENOMBRAR[n]; return t; }
function packDe_(p) { const c = cfgUn_(p); return c && c.pack ? c.pack : 0; }
function modoDe_(p) { const c = cfgUn_(p); return c && c.modo ? c.modo : ''; }

function catalogo(token) {
  auth_(token);
  const conDeposito = {}; read_('DEPOSITOS').forEach(d => conDeposito[d.vendedor] = 1);   // quien ya depositó antes sigue viendo el botón
  return {
    hoy: hoy_(), distribuidores: CFG.DISTRIBUIDORES,
    // v155: Despacho usa los mismos productos y el mismo orden que la nómina del bodeguero (lo oculto del inventario no sale)
    productos: read_('PRODUCTOS').filter(p => String(p.activo).toUpperCase() !== 'FALSE' && vigente_(p))
      .sort((a, b) => despPos_(a).o - despPos_(b).o)
      .map(p => ({ codigo: codeKey_(p.codigo), grupo: despPos_(p).g, nombre: p.nombre_vis ? String(p.nombre_vis) : nombreVis_(p.nombre), categoria: categoriaDe_(p), unidad: p.unidad, precio: num_(p.precio), inv: p.seccion ? unidadInv_(p) : '', kgUn: kgUnidad_(p), pack: packDe_(p), modo: modoDe_(p) })),
    // v164: todos los productos (también los que ya no salen en la app) solo para ordenar los informes de Mi DTE por categoría
    todosProductos: read_('PRODUCTOS').filter(p => p.seccion !== 'CAMARA').map(p => ({ codigo: codeKey_(p.codigo), nombre: p.nombre, categoria: categoriaDe_(p) })),
    vendedores: vendedores_().map(v => ({ usuario: v.usuario, nombre: v.nombre, terminales: v.terminales, rindeAntes: parseDiasRA_(v.emite_antes).map(i => DIAS_RA_[i]).join(','), deposita: esSi_(v.deposita) || conDeposito[v.usuario] === 1 })),
    formas: FORMAS_APP, bancos: BANCOS, bancosCheque: BANCOS_CHEQUE
  };
}

function estadoDia_(fecha) {
  const r = read_('RENDICIONES').find(x => x.fecha === fecha);
  return r ? r.estado : 'ABIERTA';
}
function assertAbierta_(fecha) {
  if (estadoDia_(fecha) === 'CERRADA') throw new Error('La rendición del ' + fecha + ' ya está cerrada. Pide a la encargada de rendición o a un administrador que la reabra.');
}

/* ============================ BODEGA ============================ */

function getDespacho(token, fecha, vendedor) {
  auth_(token, ['BODEGA','RENDICION','SUPERVISOR']);
  cargarDia_(fecha, ['VENTAS_DETALLE', 'DESPACHO']);
  const oculto = !!ventanaRA_(fecha).ocultas[vendedor];   // v110: el día antes de rendir con el siguiente, el bodeguero ve lo suyo tal cual
  const det = (oculto ? byFechaRaw_ : byFecha_)('VENTAS_DETALLE', fecha).filter(r => r.vendedor === vendedor);
  const facturado = {}, guias = {};
  det.forEach(r => {
    const c = codeKey_(r.codigo);
    if (esGuiaFlag_(r.es_guia)) { (guias[r.folio] = guias[r.folio] || {})[c] = ((guias[r.folio] || {})[c] || 0) + num_(r.cantidad); }
    else facturado[c] = (facturado[c] || 0) + num_(r.cantidad);
  });
  anulKg_(fecha).filter(x => x.vendedor === vendedor).forEach(x => { facturado[x.codigo] = (facturado[x.codigo] || 0) - x.kg; });     // folios anulados no cuentan como vendidos
  return {
    vuelven: anulVuelve_(fecha).filter(x => x.vendedor === vendedor),
    filas: (oculto ? byFechaRaw_ : byFecha_)('DESPACHO', fecha).filter(r => r.vendedor === vendedor)
      .map(r => ({ codigo: codeKey_(r.codigo), salida: r.salida, retorno: r.retorno, salidaUn: r.salida_un === undefined ? '' : r.salida_un, retornoUn: r.retorno_un === undefined ? '' : r.retorno_un, obs: r.obs })),
    retornoBloqueado: oculto,   // v113: vendedor que rinde con el día siguiente: el retorno se anota ese día, no hoy
    facturado, hayDetalle: det.length > 0,
    guias: Object.keys(guias).map(f => ({ folio: f, lineas: guias[f] }))
  };
}
function esSi_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function esGuiaFlag_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }

/** Hojas DESPACHO de antes de v77 no tienen las columnas de unidades: se agregan al final. */
function asegurarColsDespachoRaw_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('DESPACHO'); if (!sh) return;
  const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]; let n = h.filter(String).length, hecho = false;
  ['salida_un', 'retorno_un'].forEach(c => { if (h.indexOf(c) < 0) { sh.getRange(1, ++n).setValue(c).setFontWeight('bold'); hecho = true; } });
  if (hecho) { MEMO_.DESPACHO = null; SLICE_ = {}; }
}
function saveDespacho(token, fecha, vendedor, filas) {
  const u = auth_(token, ['BODEGA','RENDICION','SUPERVISOR']);
  assertAbierta_(fecha);
  return withLock_(() => {
    asegurarColsDespacho_();
    const prods = {}; read_('PRODUCTOS').forEach(p => prods[codeKey_(p.codigo)] = p);
    const exist = byFechaRaw_('DESPACHO', fecha).filter(r => r.vendedor === vendedor);
    const map = {}; exist.forEach(r => map[codeKey_(r.codigo)] = r);
    const bloqRet = !!ventanaRA_(fecha).ocultas[vendedor];   // v113: el día antes de rendir, el retorno no se puede anotar
    const prevMap = {}; if (ventanaRA_(fecha).trae[vendedor]) byFechaRaw_('DESPACHO', sumarDias_(fecha, -1)).filter(r => r.vendedor === vendedor).forEach(r => prevMap[codeKey_(r.codigo)] = r);   // v110: la pantalla muestra salida+retorno de los dos días; aquí se guarda solo lo de este día
    const resta = (v, prev) => { if (v === '' || v === undefined || v === null || !prev) return v; const r = num_(v) - num_(prev); return r > 0 ? Math.round(r * 1000) / 1000 : ''; };
    const nuevos = [], borrar = [];
    filas.forEach(f => {
      const pv = prevMap[f.codigo] || null;
      const e = map[f.codigo];
      const salida = f.salida === '' ? '' : resta(num_(f.salida), pv && pv.salida);
      const retorno = bloqRet ? (e ? e.retorno : '') : (f.retorno === '' ? '' : resta(num_(f.retorno), pv && pv.retorno));
      const un = (nuevo, previo) => nuevo === undefined ? (previo === undefined ? '' : previo) : (nuevo === '' || nuevo === null ? '' : num_(nuevo));   // unidades (v77): si el cliente no las manda, se conserva lo guardado
      const salida_un = pv && f.salidaUn !== undefined ? resta(un(f.salidaUn, ''), pv.salida_un) : un(f.salidaUn, e && e.salida_un), retorno_un = bloqRet ? (e && e.retorno_un !== undefined ? e.retorno_un : '') : (pv && f.retornoUn !== undefined ? resta(un(f.retornoUn, ''), pv.retorno_un) : un(f.retornoUn, e && e.retorno_un));
      if (e) {
        if (salida === '' && retorno === '' && salida_un === '' && retorno_un === '') { borrar.push(e._row); return; }      // v161: si se vació todo, la fila se elimina (antes quedaba la salida vieja y el retorno nunca cuadraba)
        Object.assign(e, { salida, retorno, salida_un, retorno_un, obs: f.obs || '', actualizado_por: u.usuario, actualizado: now_() });
        updateRow_('DESPACHO', e._row, e);
      } else if (salida !== '' || retorno !== '' || salida_un !== '' || retorno_un !== '') {
        const p = prods[f.codigo] || {};
        nuevos.push({ id: uid_(), fecha, vendedor, codigo: f.codigo, producto: p.nombre, unidad: p.unidad,
          salida, retorno, salida_un, retorno_un, obs: f.obs || '', actualizado_por: u.usuario, actualizado: now_() });
      }
    });
    append_('DESPACHO', nuevos);
    if (borrar.length) deleteRows_('DESPACHO', borrar);
    return true;
  });
}

/* ============================ IMPORTAR DTE ============================ */

/**
 * filas: arreglo de objetos con los encabezados del export de Mi DTE:
 * RUT, Documento, Folio, Fecha, Total, Condicion, Nombre Cliente, Emitido en
 */
function importarDTE(token, filas) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    asegurarSupermercados_(); asignarSupermercadosAntiguos_(); reasignarSinVendedor_();
    const term = mapaTerminales_();
    const existentes = {}; read_('DOCUMENTOS').forEach(d => existentes[d.folio_key] = d);
    const nuevos = []; let guias = 0, repetidos = 0, sinVendedor = 0, corregidos = 0; const fechas = {}, sinTerminal = {}, porVendedor = {};
    filas.forEach(f => {
      const tipo = String(f.Documento || '').trim();
      const folio = String(f.Folio || '').trim();
      if (!tipo || !folio) return;
      if (esGuia_(tipo)) { guias++; return; }         // guías de despacho internas: no son venta
      const key = folioKey_(tipo, folio);
      if (existentes[key]) {
        // ya estaba: si todavía no lo detallan y ahora viene con otra fecha (p. ej. folios emitidos el día antes), se corrige la fecha
        const ex = existentes[key], nf = normFecha_(f.Fecha);
        if (ex !== true && !/nota de cr/i.test(tipo) && ex.estado !== 'DETALLADO' && nf && ex.fecha !== nf) { ex.fecha = nf; updateRow_('DOCUMENTOS', ex._row, ex); corregidos++; fechas[nf] = true; }
        else repetidos++;
        return;
      }
      const terminal = String(f['Emitido en'] || '').trim().toUpperCase();
      const vendedor = term[terminal] || '';
      if (!vendedor) { sinVendedor++; sinTerminal[terminal] = true; }
      const fecha = normFecha_(f.Fecha);
      fechas[fecha] = true;
      const cond = String(f.Condicion || '').trim();
      nuevos.push({ folio_key: key, fecha, tipo, folio, rut: String(f.RUT || f['Datos RUT'] || '').trim(),
        cliente: String(f['Nombre Cliente'] || '').trim(), total: num_(f.Total), condicion_dte: cond,
        terminal, vendedor, estado: 'PENDIENTE', importado: now_() });
      existentes[key] = true; porVendedor[vendedor] = (porVendedor[vendedor] || 0) + 1;
    });
    append_('DOCUMENTOS', nuevos);
    actualizarClientes_(nuevos);
    let adel = { aplicados: 0, revisar: 0 }; try { adel = cruzarAdelantos_(); } catch (e) { Logger.log('cruzarAdelantos_: ' + e); }
    return { adelantos: adel, importados: nuevos.length, corregidos, guias, repetidos, sinVendedor, porVendedor, terminalesSinAsignar: Object.keys(sinTerminal), fechas: Object.keys(fechas).sort() };
  });
}

/* ============================ FOLIOS ADELANTADOS (v68) ============================ */
// El vendedor anota en su celular el tipo, el N° de folio, el monto y cómo le pagaron, ANTES de que el folio llegue en Mi DTE.
// Cuando la encargada importa Ventas Diarias, la app cruza por tipo+folio y deja el folio ya detallado (si el monto calza).
// Pago único o mixto (varias líneas, guardadas como JSON en `pagos`). Estados: ESPERANDO (aún no llega de Mi DTE) · APLICADO (cruzado y detallado) · REVISAR (no calza; `nota` dice por qué; el folio queda por detallar normal).
const FORMAS_ADELANTO_ = ['EFECTIVO', 'TRANSFERENCIA', 'CREDITO', 'CHEQUE', 'NOTA_CREDITO'];   // v196: NOTA_CREDITO = parte del folio que lleva nota de crédito (una sola línea)
/** v196: forma y banco que se muestran del adelanto: el pago principal (la nota de crédito va aparte). */
function formaAdel_(ls) { const pp = ls.filter(x => x.forma !== 'NOTA_CREDITO'); return { forma: pp.length > 1 ? 'MIXTO' : pp.length ? pp[0].forma : 'NOTA_CREDITO', banco: pp.length ? (pp[0].banco || '') : '' }; }
function asegurarAdelantosRaw_() {
  const ss = SpreadsheetApp.getActive();
  const ex = ss.getSheetByName('ADELANTOS');
  if (ex) {   // hoja de v68 sin la columna `pagos`: se agrega al final
    const h = ex.getRange(1, 1, 1, Math.max(ex.getLastColumn(), 1)).getValues()[0];
    ['pagos', 'cliente', 'rut'].forEach(c => { if (h.indexOf(c) < 0) { ex.getRange(1, SCHEMA.ADELANTOS.indexOf(c) + 1).setValue(c).setFontWeight('bold'); MEMO_.ADELANTOS = null; } });   // v207: cliente y rut de la boleta
    return;
  }
  const sh = ss.insertSheet('ADELANTOS'), head = SCHEMA.ADELANTOS;
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
  MEMO_.ADELANTOS = null;
}
/** Detalla el documento d con una sola forma de pago (monto completo, menos descuento aprobado). Devuelve true si lo hizo. */
function lineasDe_(a) {
  try { const l = JSON.parse(a.pagos || '[]'); if (l.length) return l; } catch (e) {}
  return [{ forma: a.forma, banco: a.banco || '', monto: num_(a.monto) }];
}
function aplicarAdelanto_(a, d) {
  deleteRows_('PAGOS', read_('PAGOS').filter(x => x.folio_key === d.folio_key).map(x => x._row));
  append_('PAGOS', lineasDe_(a).map(p => ({ id: uid_(), folio_key: d.folio_key, fecha: d.fecha, vendedor: d.vendedor, forma: p.forma, banco: p.banco || '',
    monto: num_(p.monto), referencia: p.referencia || '', registrado_por: a.vendedor, registrado: now_(),
    cheque_numero: p.cheque_numero || '', cheque_fecha: p.cheque_fecha || '', cheque_titular: p.cheque_titular || '' })));
  d.estado = 'DETALLADO'; ponerClienteBoleta_(a, d); updateRow_('DOCUMENTOS', d._row, d);
}
/** v207: las boletas de Mi DTE vienen genéricas («CLIENTE BOLETA»): si el vendedor anotó a quién correspondía, se deja ese cliente en el documento. */
function ponerClienteBoleta_(a, d) {
  if (!a || !String(a.cliente || '').trim() || !/bol/i.test(String(d.tipo)) || !esBoletaGenerica_(d)) return false;
  d.cliente = String(a.cliente).trim().toUpperCase(); d.rut = String(a.rut || '').trim(); return true;
}
function limpiarClienteArg_(cliente, rut) {
  const c = String(cliente || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 80);
  const r = String(rut || '').replace(/[^0-9kK-]/g, '').toUpperCase().slice(0, 12);
  return { cliente: c, rut: c ? r : '' };
}
/** v181: escribe solo las columnas indicadas de varias filas ya leídas (objs con _row): una escritura por columna, no una por fila. */
function escribirCols_(name, objs, cols) {
  if (!objs.length) return;
  limpiarCache_(name);
  const sh = sh_(name), n = sh.getLastRow() - 1; if (n < 1) return;
  cols.forEach(c => {
    const col = SCHEMA[name].indexOf(c) + 1; if (!col) return;
    const rng = sh.getRange(2, col, n, 1), vals = rng.getValues();
    objs.forEach(o => { if (o._row - 2 < n) vals[o._row - 2][0] = o[c] === undefined ? '' : o[c]; });
    rng.setValues(vals);
  });
}
/** v181: aplica muchos adelantos juntos: borra los pagos viejos de todos, agrega los nuevos y marca los documentos, cada cosa en UNA escritura. lista = [{a, d}]. */
function aplicarAdelantos_(lista) {
  if (!lista.length) return;
  const keys = {}; lista.forEach(x => keys[x.d.folio_key] = 1);
  deleteRows_('PAGOS', read_('PAGOS').filter(x => keys[x.folio_key]).map(x => x._row));
  const filas = []; lista.forEach(({ a, d }) => lineasDe_(a).forEach(p => filas.push({ id: uid_(), folio_key: d.folio_key, fecha: d.fecha, vendedor: d.vendedor, forma: p.forma, banco: p.banco || '',
    monto: num_(p.monto), referencia: p.referencia || '', registrado_por: a.vendedor, registrado: now_(),
    cheque_numero: p.cheque_numero || '', cheque_fecha: p.cheque_fecha || '', cheque_titular: p.cheque_titular || '' })));
  append_('PAGOS', filas);
  lista.forEach(x => { x.d.estado = 'DETALLADO'; ponerClienteBoleta_(x.a, x.d); });
  escribirCols_('DOCUMENTOS', lista.map(x => x.d), ['estado', 'cliente', 'rut']);
}
/** Compara los adelantos pendientes con los documentos ya importados y aplica los que calzan. Se llama dentro de un lock. */
/** Clave del folio sin ceros a la izquierda ni ".0" (Excel a veces trae 00123 o 123.0): así el folio anotado y el de Mi DTE calzan igual. */
function keyNorm_(k) { const m = String(k || '').match(/^([A-Z]*)-(.*)$/); if (!m) return String(k || ''); return m[1] + '-' + m[2].trim().replace(/\.0+$/, '').replace(/^0+(?=\d)/, ''); }
/** v222: busca el documento de Mi DTE de un adelanto. Se rige por el N° de folio: si el tipo anotado (Boleta/Factura) no coincide pero el folio existe, vale igual.
    Prefiere el mismo tipo, luego el mismo vendedor. Las notas de crédito y guías no cuentan. */
function docDeAdelanto_(a, docs, porFolio) {
  const exacto = docs[keyNorm_(a.folio_key)]; if (exacto) return exacto;
  const c = (porFolio[String(a.folio).replace(/\.0+$/, '').replace(/^0+(?=\d)/, '')] || []).filter(x => !/nota de cr/i.test(x.tipo) && !esGuia_(x.tipo));
  return c.find(x => x.vendedor === a.vendedor) || c[0] || null;
}
function indiceDocs_() {
  const docs = {}, porFolio = {};
  read_('DOCUMENTOS').forEach(d => { docs[keyNorm_(d.folio_key)] = d; const n = keyNorm_(d.folio_key).split('-').slice(1).join('-'); (porFolio[n] = porFolio[n] || []).push(d); });
  return { docs, porFolio };
}
/** Cruza los folios adelantados con los documentos de Mi DTE. Cada adelanto queda con un estado y un motivo claro:
    APLICADO (el folio quedó detallado), REVISAR (llegó pero algo no calza, o ya hay importación de ese día y no apareció), ESPERANDO (aún no hay Mi DTE de ese día). */
function cruzarAdelantos_() {
  asegurarAdelantos_();
  const pend = read_('ADELANTOS').filter(a => a.estado === 'ESPERANDO' || a.estado === 'REVISAR');
  if (!pend.length) return { aplicados: 0, revisar: 0, sinLlegar: 0 };
  const docs = {}, porFolio = {}, fechasConDocs = {};
  read_('DOCUMENTOS').forEach(d => { docs[keyNorm_(d.folio_key)] = d; const n = keyNorm_(d.folio_key).split('-').slice(1).join('-'); (porFolio[n] = porFolio[n] || []).push(d); if (String(d.importado || '') > (fechasConDocs[d.fecha] || '')) fechasConDocs[d.fecha] = String(d.importado || ' '); });
  const descKey = {}; read_('DESCUENTOS').forEach(x => { if (x.estado === 'PENDIENTE' || x.estado === 'APROBADO') descKey[x.folio_key] = 1; });
  const anulPorFecha = {}, tieneAnul = d => { const f = d.fecha; if (!anulPorFecha[f]) { anulPorFecha[f] = {}; anulacionesDe_(f).forEach(x => { if (x.estado !== 'RECHAZADA') anulPorFecha[f][x.folio_key] = 1; }); } return !!anulPorFecha[f][d.folio_key]; };
  const aAplicar = [], cambiados = [];
  let aplicados = 0, revisar = 0, sinLlegar = 0;
  pend.forEach(a => {
    let d = docDeAdelanto_(a, docs, porFolio);
    let estado, nota = '';
    if (!d) {
      if (fechasConDocs[a.fecha] && String(a.registrado || '') <= fechasConDocs[a.fecha]) { estado = 'REVISAR'; nota = 'Se importó Mi DTE después de que lo anotaste y el folio ' + a.folio + ' no aparece. Revisa el número o espera la próxima carga.'; sinLlegar++; }
      else { estado = 'ESPERANDO'; nota = ''; }
    }
    else if (d.estado === 'DETALLADO') { estado = 'APLICADO'; nota = 'El folio ya estaba detallado.'; }
    else if (d.vendedor !== a.vendedor) { estado = 'REVISAR'; nota = 'Mi DTE lo asignó a otro terminal/vendedor.'; }
    else if (Math.abs(Math.round(num_(d.total)) - Math.round(num_(a.monto))) > CFG.TOLERANCIA_ADELANTO) { estado = 'REVISAR';
      const dif = Math.round(num_(d.total)) - Math.round(num_(a.monto));
      nota = 'Anotaste $' + Math.round(num_(a.monto)) + ' y en Mi DTE el folio es de $' + Math.round(num_(d.total)) + (dif < 0 ? ' (anotaste $' + (-dif) + ' de más: revisa si se cobró de más)' : '') + '.' + (dif > 0 ? ' Si la diferencia es una nota de crédito por hacer, tócalo y queda como nota de crédito.' : ''); }
    else if (descKey[d.folio_key]) { estado = 'REVISAR'; nota = 'Tiene un descuento: detállalo normal.'; }
    else if (tieneAnul(d)) { estado = 'REVISAR'; nota = 'Tiene una anulación o nota de crédito: detállalo normal.'; }
    else {
      // v222: se rige por el folio. Si el tipo anotado era otro, o hay una diferencia chica de monto (hasta CFG.TOLERANCIA_ADELANTO), se aplica igual:
      // el monto del documento manda y la diferencia se ajusta en el pago más grande.
      const dif = Math.round(num_(d.total)) - Math.round(num_(a.monto)), avisos = [];
      if (keyNorm_(d.folio_key) !== keyNorm_(a.folio_key)) { avisos.push('Mi DTE lo trae como ' + (/bol/i.test(d.tipo) ? 'Boleta' : 'Factura') + ' (anotaste ' + (/bol/i.test(a.tipo) ? 'Boleta' : 'Factura') + '): se detalló igual por el N° de folio.'); a.tipo = d.tipo; a.folio_key = d.folio_key; }
      if (dif !== 0) {
        const ls = lineasDe_(a).map(x => Object.assign({}, x)); let k = -1;
        ls.forEach((x, i) => { if (x.forma !== 'NOTA_CREDITO' && (k < 0 || num_(x.monto) > num_(ls[k].monto))) k = i; });
        if (k >= 0 && num_(ls[k].monto) + dif > 0) { ls[k].monto = num_(ls[k].monto) + dif; a.pagos = JSON.stringify(ls); }
        avisos.push('Diferencia de $' + Math.abs(dif) + ' con Mi DTE (anotaste $' + Math.round(num_(a.monto)) + ', el folio es de $' + Math.round(num_(d.total)) + '): se usó el monto de Mi DTE.'); a.monto = Math.round(num_(d.total));
      }
      nota = avisos.join(' '); a._ajust = true;
      aAplicar.push({ a, d }); d.estado = 'DETALLADO'; estado = 'APLICADO'; aplicados++; }
    if (estado === 'REVISAR') revisar++;
    if (a.estado !== estado || a.nota !== nota || a._ajust) { a.estado = estado; a.nota = nota; a.resuelto = now_(); cambiados.push(a); }
  });
  aplicarAdelantos_(aAplicar);          // v181: una sola escritura de pagos y de estados, no una por folio
  escribirCols_('ADELANTOS', cambiados, ['estado', 'nota', 'resuelto', 'pagos', 'monto', 'tipo', 'folio_key']);
  return { aplicados, revisar, sinLlegar };
}
/** v128: el vendedor anotó un monto menor al de Mi DTE porque había una nota de crédito por hacer. Aplica el adelanto y deja la diferencia
    como línea NOTA_CREDITO (queda en «Notas de crédito por emitir»). Solo si el folio llegó, es del mismo vendedor y el monto anotado es menor. */
function aplicarAdelantoConNC(token, id) {
  const u = auth_(token);
  return withLock_(() => {
    asegurarAdelantos_();
    const a = read_('ADELANTOS').find(x => x.id === String(id));
    if (!a) throw new Error('No encontré ese folio anotado.');
    if (u.rol === 'VENDEDOR' && a.vendedor !== u.usuario) throw new Error('Este folio no es tuyo.');
    if (a.estado === 'APLICADO') return { estado: 'APLICADO', diferencia: 0 };
    const ix = indiceDocs_(), d = docDeAdelanto_(a, ix.docs, ix.porFolio);
    if (!d) throw new Error('Ese folio aún no llega de Mi DTE.');
    if (d.vendedor !== a.vendedor) throw new Error('Mi DTE lo asignó a otro vendedor.');
    assertAbierta_(d.fecha);
    const dif = Math.round(num_(d.total)) - Math.round(num_(a.monto));
    if (!(dif > 0)) throw new Error('El monto anotado no es menor al de Mi DTE.');
    if (d.estado === 'DETALLADO') throw new Error('El folio ya está detallado.');
    if (read_('DESCUENTOS').some(x => x.folio_key === d.folio_key && (x.estado === 'PENDIENTE' || x.estado === 'APROBADO'))) throw new Error('Tiene un descuento: detállalo normal.');
    const lineas = lineasDe_(a).concat([{ forma: 'NOTA_CREDITO', banco: '', monto: dif }]);
    a.pagos = JSON.stringify(lineas);
    aplicarAdelanto_(a, d);
    a.estado = 'APLICADO'; a.nota = 'Diferencia de $' + dif + ' registrada como nota de crédito por emitir.'; a.resuelto = now_();
    updateRow_('ADELANTOS', a._row, a);
    return { estado: 'APLICADO', diferencia: dif };
  });
}
/** Vuelve a cruzar los adelantos a mano (por si Mi DTE se cargó antes o se corrigió algo). */
function reintentarAdelantos(token) {
  auth_(token);
  return withLock_(() => cruzarAdelantos_());
}
/** El vendedor (o la oficina a nombre de uno) anota un folio por adelantado. tipo: 'Factura' | 'Boleta'. */
function validarAdelanto_(u, fecha, tipo, folio, monto, pagos, vendedor, vend2, rut2) {
  let cli = { cliente: '', rut: '' };
  if (typeof pagos === 'string') { pagos = [{ forma: pagos, banco: vendedor || '' }]; vendedor = vend2; }
  else cli = limpiarClienteArg_(vend2, rut2);       // v207: cliente de la boleta (opcional)     // formato de v68 (forma, banco, vendedor)
  const v = u.rol === 'VENDEDOR' ? u.usuario : String(vendedor || '');
  if (!v) throw new Error('Indica el vendedor.');
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  assertAbierta_(fecha);
  const t = /bol/i.test(String(tipo)) ? 'Boleta Electrónica' : 'Factura Electrónica', f = String(folio || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!f) throw new Error('Escribe el número de folio.');
  if (f.length > 5) throw new Error('El folio tiene como máximo 5 números. Revisa que no sobre un dígito.');
  const m = Number(String(monto == null ? '' : monto).replace(/\D/g, '')) || 0; if (!(m > 0)) throw new Error('Escribe el monto del folio.');
  const ls = (pagos || []).map(p => {
    if (FORMAS_ADELANTO_.indexOf(p.forma) < 0) throw new Error('Forma de pago no válida: ' + p.forma);
    if (p.forma === 'TRANSFERENCIA' && !p.banco) throw new Error('Indica el banco de la transferencia.');
    const mm = (pagos.length === 1 && !p.monto) ? m : Number(String(p.monto == null ? '' : p.monto).replace(/\D/g, '')) || 0;
    if (!(mm > 0)) throw new Error('Falta el monto de uno de los pagos.');
    const o = { forma: p.forma, banco: p.forma === 'NOTA_CREDITO' ? '' : (p.banco || ''), monto: mm, referencia: '' };
    return p.forma === 'CHEQUE' ? Object.assign(o, datosCheque_(p)) : o;
  });
  if (!ls.length) throw new Error('Indica cómo pagó.');
  if (ls.filter(x => x.forma === 'NOTA_CREDITO').length > 1) throw new Error('Solo puede haber una nota de crédito por folio.');
  if (ls.reduce((a, p) => a + p.monto, 0) !== m) throw new Error('Los pagos no suman el monto del folio ($' + m + ').');
  if (!/bol/i.test(String(tipo))) cli = { cliente: '', rut: '' };
  return { v, fecha, t, f, m, ls, key: folioKey_(t, f), cliente: cli.cliente, rut: cli.rut };
}
function adelantarFolio(token, fecha, tipo, folio, monto, pagos, vendedor, cliente, rut) {
  const u = auth_(token);
  const p = validarAdelanto_(u, fecha, tipo, folio, monto, pagos, vendedor, cliente, rut);
  return withLock_(() => {
    asegurarAdelantos_();
    const prev = read_('ADELANTOS').filter(a => a.folio_key === p.key);
    if (prev.some(a => a.estado === 'APLICADO')) return { estado: 'APLICADO', nota: 'Ese folio ya estaba detallado.', id: prev[0].id };
    const reg = { id: uid_(), fecha: p.fecha, vendedor: p.v, tipo: p.t, folio: p.f, folio_key: p.key, monto: p.m, forma: formaAdel_(p.ls).forma, banco: formaAdel_(p.ls).banco,
      estado: 'ESPERANDO', nota: '', registrado: now_(), resuelto: '', pagos: JSON.stringify(p.ls), cliente: p.cliente, rut: p.rut };
    if (prev.length) { reg.id = prev[0].id; updateRow_('ADELANTOS', prev[0]._row, reg); } else append_('ADELANTOS', [reg]);
    cruzarAdelantos_();      // si el folio ya llegó de Mi DTE, se cruza al tiro
    const fin = read_('ADELANTOS').find(a => a.folio_key === p.key);
    return { estado: fin.estado, nota: fin.nota, id: fin.id };
  });
}
/** v99: anota varios folios adelantados de una vez (los que el vendedor dejó en el teléfono sin internet).
    Una sola petición, un solo bloqueo y UN solo cruce con Mi DTE (antes cada folio hacía todo eso por separado y tardaba minutos).
    items = [[fecha, tipo, folio, monto, pagos, vendedor], …]. Devuelve un resultado por folio, en el mismo orden. Es idempotente por folio_key. */
function adelantarVarios(token, items) {
  const u = auth_(token);
  items = (items || []).slice(0, 200);
  const res = items.map(() => null), ok = [];
  items.forEach((it, i) => {
    try { ok.push({ i, p: validarAdelanto_(u, it[0], it[1], it[2], it[3], it[4], it[5], it[6], it[7]) }); }
    catch (e) { res[i] = { ok: false, error: String(e.message || e) }; }
  });
  if (!ok.length) return { resultados: res };
  return withLock_(() => {
    asegurarAdelantos_();
    const existentes = {}; read_('ADELANTOS').forEach(a => { (existentes[a.folio_key] = existentes[a.folio_key] || []).push(a); });
    const nuevos = {}, ids = {};
    ok.forEach(o => {
      const p = o.p, prev = existentes[p.key] || [];
      if (prev.some(a => a.estado === 'APLICADO')) { res[o.i] = { ok: true, estado: 'APLICADO', nota: 'Ese folio ya estaba detallado.' }; return; }
      const reg = { id: (nuevos[p.key] || prev[0] || {}).id || uid_(), fecha: p.fecha, vendedor: p.v, tipo: p.t, folio: p.f, folio_key: p.key, monto: p.m, forma: formaAdel_(p.ls).forma, banco: formaAdel_(p.ls).banco,
        estado: 'ESPERANDO', nota: '', registrado: now_(), resuelto: '', pagos: JSON.stringify(p.ls), cliente: p.cliente, rut: p.rut };
      ids[p.key] = reg.id;
      if (prev.length) updateRow_('ADELANTOS', prev[0]._row, reg); else nuevos[p.key] = reg;      // si el mismo folio viene dos veces, vale el último
      res[o.i] = { ok: true, key: p.key };
    });
    const lista = Object.keys(nuevos).map(k => nuevos[k]);
    if (lista.length) append_('ADELANTOS', lista);
    cruzarAdelantos_();
    const fin = {}; read_('ADELANTOS').forEach(a => { fin[a.folio_key] = a; });
    res.forEach(r => { if (r && r.ok && r.key) { const a = fin[r.key]; r.estado = a ? a.estado : 'ESPERANDO'; r.nota = a ? a.nota : ''; delete r.key; } });
    return { resultados: res };
  });
}
/** Avance de cada vendedor en el día (v78): folios detallados / por detallar, adelantos anotados y la hora del último envío al servidor.
    La "última actividad" es la hora en que el servidor recibió el último registro del vendedor (si anotó sin internet, es cuando recuperó la señal). */
function getAvance(token, fecha) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  cargarDia_(fecha, ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'GASTOS', 'DEPOSITOS']);
  asegurarAdelantos_();
  const vend = vendedores_().filter(v => !CFG.DESTINO_DE_VENDEDOR[v.usuario]), por = {};
  vend.forEach(v => por[v.usuario] = { usuario: v.usuario, nombre: v.nombre, documentos: 0, detallados: 0, pendientes: 0, adelantos: { esperando: 0, aplicado: 0, revisar: 0 }, cobranza: 0, gastos: 0, depositos: 0, ultima: '' });
  const ult = (o, t) => { if (!t) return; const x = t instanceof Date ? Utilities.formatDate(t, CFG.TZ, 'yyyy-MM-dd HH:mm:ss') : String(t); if (x > o.ultima) o.ultima = x; };
  byFecha_('DOCUMENTOS', fecha).forEach(d => { const o = por[d.vendedor]; if (!o || /nota de cr/i.test(d.tipo)) return; o.documentos++; if (d.estado === 'DETALLADO') o.detallados++; else o.pendientes++; });
  // solo lo que hizo el propio vendedor cuenta como su actividad (no lo que detalló la oficina por él)
  byFecha_('PAGOS', fecha).forEach(x => { const o = por[x.vendedor]; if (o && x.registrado_por === x.vendedor) ult(o, x.registrado); });
  byFecha_('COBRANZA', fecha).forEach(x => { const o = por[x.vendedor]; if (!o) return; o.cobranza++; if (x.registrado_por === x.vendedor) ult(o, x.registrado); });
  byFecha_('GASTOS', fecha).forEach(x => { const o = por[x.responsable]; if (!o) return; o.gastos++; if (x.registrado_por === x.responsable) ult(o, x.registrado); });
  byFecha_('DEPOSITOS', fecha).forEach(x => { const o = por[x.vendedor]; if (!o) return; o.depositos++; if (x.registrado_por === x.vendedor) ult(o, x.registrado); });
  read_('ADELANTOS').filter(a => enDiaAdel_(a, fecha)).forEach(a => { const o = por[a.vendedor]; if (!o) return;
    const k = a.estado === 'APLICADO' ? 'aplicado' : a.estado === 'REVISAR' ? 'revisar' : 'esperando'; o.adelantos[k]++; ult(o, a.registrado); });
  const reemp = reemplazosDe_(fecha); Object.keys(por).forEach(k => { por[k].reemplazo = (reemp[k] || []).join(', '); });
  return { fecha, vendedores: Object.keys(por).map(k => por[k]).sort((a, b) => a.nombre.localeCompare(b.nombre)) };
}

/** v302: los folios anotados la víspera de un vendedor que rinde con el día anterior se ven también el día de rendir. */
function enDiaAdel_(a, fecha) {
  if (a.fecha === fecha) return true;
  const w = ventanaRA_(fecha);
  return !!w.trae[a.vendedor] && a.fecha === sumarDias_(fecha, -1);
}
function listarAdelantos(token, fecha, vendedor) {
  const u = auth_(token);
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  asegurarAdelantos_();
  const v = u.rol === 'VENDEDOR' ? u.usuario : String(vendedor || '');
  // v330: leía TODO el historial de DOCUMENTOS en cada llamada (12 s). Ahora el resultado se guarda ligado a las versiones de ADELANTOS, DOCUMENTOS y USUARIOS.
  return conCache_('adel|' + fecha + '|' + v, ['ADELANTOS', 'DOCUMENTOS', 'USUARIOS'], () => {
  const ix = indiceDocs_();
  return read_('ADELANTOS').filter(a => enDiaAdel_(a, fecha) && (!v || a.vendedor === v))
    .map(a => { const d = docDeAdelanto_(a, ix.docs, ix.porFolio);
      return { id: a.id, pagos: lineasDe_(a), rut: a.rut || '', tipo: /bol/i.test(a.tipo) ? 'Boleta' : 'Factura', folio: a.folio, monto: num_(a.monto), forma: a.forma, banco: a.banco, estado: a.estado, nota: a.nota, vendedor: a.vendedor,
        nc: lineasDe_(a).filter(x => x.forma === 'NOTA_CREDITO').reduce((t, x) => t + num_(x.monto), 0), cliente: a.cliente || '', anotado: a.registrado, resuelto: a.resuelto, llego: !!d, docCliente: d ? d.cliente : '', docTotal: d ? num_(d.total) : 0, docEstado: d ? d.estado : '' }; })
    .reverse();
  });
}
/** v260: boletas genéricas («CLIENTE BOLETA») emitidas desde oficina/bodega, para asignarlas a un distribuidor. Últimos 30 días. */
function listarBoletasSinCliente(token) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
  const desde = sumarDias_(hoy_(), -30);
  const dv = n => { let s = 0, m = 2; String(n).split('').reverse().forEach(ch => { s += Number(ch) * m; m = m === 7 ? 2 : m + 1; }); const r = 11 - (s % 11); return r === 11 ? '0' : r === 10 ? 'K' : String(r); };
  const boletas = read_('DOCUMENTOS').filter(d => String(d.fecha) >= desde && /bol/i.test(String(d.tipo)) && !esGuia_(d.tipo) && esOficina_(d) && esBoletaGenerica_(d) && !tipoCliente_(d))
    .map(d => ({ folio_key: d.folio_key, fecha: d.fecha, folio: String(d.folio), total: Math.round(num_(d.total)), cliente: d.cliente || '', rut: d.rut || '' }))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || Number(b.folio) - Number(a.folio));
  const distribuidores = Object.keys(CLI_TIPO_).filter(k => CLI_TIPO_[k][0] === 'D').map(k => ({ tarjeta: CLI_TIPO_[k][2] || CLI_TIPO_[k][1], nombre: CLI_TIPO_[k][1], rut: k + '-' + dv(k) }));
  return { boletas, distribuidores };
}
/** v207: indica a qué cliente corresponde una boleta (Mi DTE las trae genéricas: «CLIENTE BOLETA»). Solo boletas; no cambia montos ni pagos.
    El cliente/RUT queda en DOCUMENTOS, así Saldos, Cobranza, Resumen e impresión lo muestran. Día cerrado: no. Vendedor: solo las suyas. */
function asignarClienteDoc(token, folio_key, cliente, rut) {
  const u = auth_(token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR', 'ADMIN']);
  const c = limpiarClienteArg_(cliente, rut);
  if (!c.cliente) throw new Error('Elige o escribe el cliente.');
  return withLock_(() => {
    const d = read_('DOCUMENTOS').find(x => x.folio_key === String(folio_key));
    if (!d) throw new Error('Documento no encontrado.');
    if (u.rol === 'VENDEDOR' && d.vendedor !== u.usuario) throw new Error('Este documento no es tuyo.');
    if (!/bol/i.test(String(d.tipo))) throw new Error('Solo las boletas llevan este cliente; las facturas ya traen el suyo.');
    assertAbierta_(d.fecha);
    d.cliente = c.cliente; d.rut = c.rut;
    updateRow_('DOCUMENTOS', d._row, d);
    return { cliente: d.cliente, rut: d.rut };
  });
}
/** v222: corrige un folio anotado (tipo, N°, monto o pagos) mientras no esté APLICADO. Conserva id, fecha y vendedor; vuelve a cruzar con Mi DTE. */
/** v303: deshace un adelanto APLICADO (borra los pagos que creó y deja el folio por detallar) para poder corregirlo o quitarlo. */
function deshacerAdelanto_(a) {
  if (a.estado !== 'APLICADO' || /ya estaba detallado/i.test(String(a.nota || ''))) return;
  const { docs, porFolio } = indiceDocs_(); const d = docDeAdelanto_(a, docs, porFolio);
  if (!d) return;
  assertAbierta_(d.fecha);
  deleteRows_('PAGOS', read_('PAGOS').filter(x => x.folio_key === d.folio_key && x.registrado_por === a.vendedor).map(x => x._row));
  d.estado = 'PENDIENTE'; escribirCols_('DOCUMENTOS', [d], ['estado']);
}
function editarAdelanto(token, id, tipo, folio, monto, pagos, cliente, rut) {
  const u = auth_(token);
  return withLock_(() => {
    asegurarAdelantos_();
    const a = read_('ADELANTOS').find(x => x.id === String(id));
    if (!a) throw new Error('No se encontró el folio anotado.');
    if (u.rol === 'VENDEDOR' && a.vendedor !== u.usuario) throw new Error('Este folio no es tuyo.');
    deshacerAdelanto_(a);
    const p = validarAdelanto_(u, a.fecha, tipo, folio, monto, pagos, a.vendedor, cliente, rut);
    if (read_('ADELANTOS').some(x => x.id !== a.id && x.folio_key === p.key)) throw new Error('Ese folio ya está anotado.');
    const reg = Object.assign({}, a, { tipo: p.t, folio: p.f, folio_key: p.key, monto: p.m, forma: formaAdel_(p.ls).forma, banco: formaAdel_(p.ls).banco,
      estado: 'ESPERANDO', nota: '', resuelto: '', pagos: JSON.stringify(p.ls), cliente: p.cliente, rut: p.rut });
    updateRow_('ADELANTOS', a._row, reg);
    cruzarAdelantos_();
    const fin = read_('ADELANTOS').find(x => x.id === a.id);
    return { estado: fin.estado, nota: fin.nota, id: fin.id };
  });
}
function borrarAdelanto(token, id) {
  const u = auth_(token);
  return withLock_(() => {
    asegurarAdelantos_();
    const a = read_('ADELANTOS').find(x => x.id === String(id));
    if (!a) return true;
    if (u.rol === 'VENDEDOR' && a.vendedor !== u.usuario) throw new Error('Este folio no es tuyo.');
    deshacerAdelanto_(a);
    deleteRows_('ADELANTOS', [a._row]); return true;
  });
}

/* ============================ ANULACIONES Y NOTAS DE CRÉDITO POR FOLIO (v72) ============================ */
// El vendedor avisa que un folio necesita nota de crédito (se equivocó, cobró de más…): anula el documento COMPLETO o POR PARTES
// (cada producto con sus kilos y su monto). ADMIN/SUPERVISOR la aprueban. Aprobada: el monto anulado se trata como un descuento
// (el vendedor ya no lo rinde), se descuenta de los kilos facturados y, si el producto volvió, el bodeguero lo anota en el retorno.
// Estados: PENDIENTE · APROBADA · RECHAZADA. `nc_folio` (opcional) = folio de la nota de crédito en Mi DTE: esa NC se oculta
// para que no se cuente dos veces.
function asegurarAnulacionesRaw_() {
  if (MEMO_.__anul) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('ANULACIONES')) {
    const sh = ss.insertSheet('ANULACIONES'), head = SCHEMA.ANULACIONES;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.ANULACIONES = null;
  }
  MEMO_.__anul = true;
}
function anulacionesDe_(fecha) {
  asegurarAnulaciones_(); const todas = read_('ANULACIONES');
  if (!fecha) return todas;
  const w = ventanaRA_(fecha), ayer = w.hay ? sumarDias_(fecha, -1) : '';
  return todas.filter(a => w.hay ? ((a.fecha === fecha && !w.ocultas[a.vendedor]) || (a.fecha === ayer && w.trae[a.vendedor])) : a.fecha === fecha);
}
function lineasAnul_(a) { try { const l = JSON.parse(a.lineas || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
/** Monto anulado y aprobado por folio_key de ese día. */
function ncAprobDe_(fecha) {
  const m = {};
  anulacionesDe_(fecha).filter(a => a.estado === 'APROBADA').forEach(a => m[a.folio_key] = (m[a.folio_key] || 0) + Math.round(num_(a.monto)));
  return m;
}
/** Kilos anulados y aprobados del día (solo productos por kilo): [{vendedor, codigo, producto, kg}]. Si un folio se anuló completo y no trae líneas, usa las del Informe de ventas. */
function anulKg_(fecha) {
  const unidad = {}; read_('PRODUCTOS').forEach(p => unidad[codeKey_(p.codigo)] = p.unidad);
  const det = byFecha_('VENTAS_DETALLE', fecha).filter(r => !esGuiaFlag_(r.es_guia));
  const out = [];
  anulacionesDe_(fecha).filter(a => a.estado === 'APROBADA').forEach(a => {
    let ls = lineasAnul_(a);
    if (!ls.length && a.modo === 'COMPLETO') ls = det.filter(r => r.folio_key === a.folio_key).map(r => ({ codigo: r.codigo, producto: r.producto, unidad: unidad[codeKey_(r.codigo)] || 'KG', cantidad: num_(r.cantidad) }));
    ls.forEach(l => { const c = codeKey_(l.codigo), un = unidad[c] || l.unidad || 'KG'; if (un === 'UN') return;
      const kg = num_(l.cantidad); if (kg > 0) out.push({ vendedor: a.vendedor, codigo: c, producto: l.producto || '', kg }); });
  });
  return out;
}
/** Unidades anuladas y aprobadas del día de productos por unidad (para avisar al bodeguero). */
function anulVuelve_(fecha) {
  const r = [];
  anulacionesDe_(fecha).filter(a => a.estado === 'APROBADA' && String(a.vuelve) === 'SI').forEach(a => lineasAnul_(a).forEach(l => r.push({ vendedor: a.vendedor, folio: a.folio, producto: l.producto || '', unidad: l.unidad || 'KG', cantidad: num_(l.cantidad) })));
  return r;
}
function formatoAnul_(a, docs) {
  const d = docs && docs[a.folio_key];
  return { id: a.id, fecha: a.fecha, vendedor: a.vendedor, tipo: /bol/i.test(a.tipo) ? 'Boleta' : 'Factura', folio: a.folio, folio_key: a.folio_key,
    cliente: a.cliente || (d ? d.cliente : ''), modo: a.modo, lineas: lineasAnul_(a), monto: Math.round(num_(a.monto)), motivo: a.motivo, reemplazo: a.reemplazo,
    vuelve: String(a.vuelve) === 'SI', estado: a.estado, nc_folio: a.nc_folio, nota: a.nota, totalDoc: d ? Math.round(num_(d.total)) : 0, existe: !!d, registrado_por: a.registrado_por, resuelto_por: a.resuelto_por };
}
/** modo: 'COMPLETO' | 'PARCIAL'. lineas: [{codigo, producto, unidad, cantidad, monto}] (obligatorias si es PARCIAL). */
function solicitarAnulacion(token, fecha, tipo, folio, modo, lineas, monto, motivo, reemplazo, vuelve, vendedor) {
  const u = auth_(token, ['VENDEDOR', 'RENDICION', 'SUPERVISOR', 'ADMIN']);
  const v = u.rol === 'VENDEDOR' ? u.usuario : String(vendedor || '');
  if (!v) throw new Error('Indica el vendedor.');
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  assertAbierta_(fecha);
  const t = /bol/i.test(String(tipo)) ? 'Boleta Electrónica' : 'Factura Electrónica', f = String(folio || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!f) throw new Error('Escribe el número del folio que se anula.');
  modo = modo === 'PARCIAL' ? 'PARCIAL' : 'COMPLETO';
  const ls = (lineas || []).map(l => {
    const cant = Number(String(l.cantidad == null ? '' : l.cantidad).replace(',', '.')) || 0, m = Number(String(l.monto == null ? '' : l.monto).replace(/\D/g, '')) || 0;
    if (!(cant > 0)) throw new Error('Falta la cantidad en uno de los productos.');
    if (!(m > 0)) throw new Error('Falta el monto en uno de los productos.');
    return { codigo: String(l.codigo || ''), producto: String(l.producto || '').slice(0, 80), unidad: l.unidad === 'UN' ? 'UN' : 'KG', cantidad: Math.round(cant * 100) / 100, monto: m };
  });
  if (modo === 'PARCIAL' && !ls.length) throw new Error('Agrega al menos un producto con sus kilos y su monto.');
  return withLock_(() => {
    asegurarAnulaciones_();
    const key = folioKey_(t, f), d = read_('DOCUMENTOS').find(x => x.folio_key === key);
    if (d && u.rol === 'VENDEDOR' && d.vendedor !== u.usuario) throw new Error('Ese folio no es tuyo.');
    const previas = read_('ANULACIONES').filter(a => a.folio_key === key && a.estado !== 'RECHAZADA');
    if (previas.some(a => a.modo === 'COMPLETO')) throw new Error('Ese folio ya tiene una anulación completa.');
    if (modo === 'COMPLETO' && previas.length) throw new Error('Ese folio ya tiene anulaciones por partes: pide que se rechacen antes de anularlo completo.');
    let m = modo === 'COMPLETO' ? (d ? Math.round(num_(d.total)) : Number(String(monto == null ? '' : monto).replace(/\D/g, '')) || 0) : ls.reduce((a, l) => a + l.monto, 0);
    if (!(m > 0)) throw new Error(modo === 'COMPLETO' ? 'Escribe el monto total del folio.' : 'El monto debe ser mayor que cero.');
    if (d) {
      const yaDesc = read_('DESCUENTOS').filter(x => x.folio_key === key && x.estado !== 'RECHAZADO').reduce((a, x) => a + Math.round(num_(x.monto)), 0);
      const yaAnul = previas.reduce((a, x) => a + Math.round(num_(x.monto)), 0);
      if (m + yaAnul + yaDesc > Math.round(num_(d.total))) throw new Error('Lo anulado ($' + (m + yaAnul) + ') más descuentos supera el total del folio ($' + Math.round(num_(d.total)) + ').');
    }
    const reg = { id: uid_(), fecha, vendedor: v, tipo: t, folio: f, folio_key: key, cliente: d ? d.cliente : '', modo, lineas: JSON.stringify(ls), monto: m,
      motivo: String(motivo || '').slice(0, 200), reemplazo: String(reemplazo || '').replace(/\D/g, ''), vuelve: vuelve ? 'SI' : 'NO', estado: 'PENDIENTE', nc_folio: '', nota: '',
      registrado_por: u.usuario, registrado: now_(), resuelto_por: '', resuelto: '' };
    append_('ANULACIONES', [reg]);
    return { id: reg.id, monto: m, existe: !!d };
  });
}
function listarAnulaciones(token, fecha, vendedor) {
  const u = auth_(token);
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  const v = u.rol === 'VENDEDOR' ? u.usuario : String(vendedor || '');
  // v330: ligado a las versiones de ANULACIONES, DOCUMENTOS y USUARIOS (rinde con el día anterior).
  return conCache_('anul|' + fecha + '|' + v, ['ANULACIONES', 'DOCUMENTOS', 'USUARIOS'], () => {
    const docs = {}; byFecha_('DOCUMENTOS', fecha).forEach(d => docs[d.folio_key] = d);
    return anulacionesDe_(fecha).filter(a => !v || a.vendedor === v).map(a => formatoAnul_(a, docs)).reverse();
  });
}
function anulacionesPendientes(token) {
  auth_(token, ROLES_AUTORIZAN);
  const nombres = {}; read_('USUARIOS').forEach(x => nombres[x.usuario] = x.nombre);
  const docs = {}; read_('DOCUMENTOS').forEach(d => docs[d.folio_key] = d);
  return anulacionesDe_().filter(a => a.estado === 'PENDIENTE').map(a => Object.assign(formatoAnul_(a, docs), { vendedorNombre: nombres[a.vendedor] || a.vendedor }));
}
/** Aprueba o rechaza. ncFolio (opcional): N° de la nota de crédito en Mi DTE, para ocultarla y no contarla dos veces. */
function resolverAnulacion(token, id, aprobar, ncFolio, nota) {
  const u = auth_(token, ROLES_AUTORIZAN);
  return withLock_(() => {
    asegurarAnulaciones_();
    const a = read_('ANULACIONES').find(x => x.id === String(id));
    if (!a) throw new Error('Anulación no encontrada.');
    assertAbierta_(a.fecha);
    a.estado = aprobar ? 'APROBADA' : 'RECHAZADA'; a.resuelto_por = u.usuario; a.resuelto = now_();
    a.nc_folio = aprobar ? String(ncFolio || '').replace(/\D/g, '').replace(/^0+/, '') : ''; a.nota = String(nota || '').slice(0, 200);
    updateRow_('ANULACIONES', a._row, a);
    const d = read_('DOCUMENTOS').find(x => x.folio_key === a.folio_key);
    if (d) {
      const desc = read_('DESCUENTOS').filter(x => x.folio_key === d.folio_key && x.estado === 'APROBADO').reduce((s, x) => s + num_(x.monto), 0);
      const nc = read_('ANULACIONES').filter(x => x.folio_key === d.folio_key && x.estado === 'APROBADA').reduce((s, x) => s + num_(x.monto), 0);
      const pagos = read_('PAGOS').filter(x => x.folio_key === d.folio_key), pagado = pagos.reduce((s, x) => s + num_(x.monto), 0);
      const restante = Math.round(num_(d.total) - desc - nc);
      if (restante <= 0) {            // anulado completo: no hay nada que rendir
        if (pagos.length) deleteRows_('PAGOS', pagos.map(x => x._row));
        if (d.estado !== 'DETALLADO') { d.estado = 'DETALLADO'; updateRow_('DOCUMENTOS', d._row, d); }
      } else if (d.estado === 'DETALLADO' && Math.round(pagado) !== restante) {   // lo detallado ya no cuadra: el vendedor lo corrige
        d.estado = 'PENDIENTE'; updateRow_('DOCUMENTOS', d._row, d);
      }
    }
    return true;
  });
}
function borrarAnulacion(token, id) {
  const u = auth_(token);
  return withLock_(() => {
    asegurarAnulaciones_();
    const a = read_('ANULACIONES').find(x => x.id === String(id));
    if (!a) return true;
    if (u.rol === 'VENDEDOR' && a.vendedor !== u.usuario) throw new Error('Esta anulación no es tuya.');
    if (a.estado !== 'PENDIENTE') throw new Error('Esa anulación ya fue resuelta; pide a supervisión que la revise.');
    assertAbierta_(a.fecha);
    deleteRows_('ANULACIONES', [a._row]); return true;
  });
}

function asignarVendedor(token, folio_key, vendedor) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const d = read_('DOCUMENTOS').find(x => x.folio_key === folio_key);
    if (!d) throw new Error('Documento no encontrado');
    d.vendedor = vendedor; updateRow_('DOCUMENTOS', d._row, d); return true;
  });
}

/* ============================ INFORMES ORDENADOS EN EL DRIVE ============================ */

function carpetaInformes_(fecha, tipo) {
  let base;
  if (CFG.INFORMES_FOLDER_ID) base = DriveApp.getFolderById(CFG.INFORMES_FOLDER_ID);
  else {
    let padre;
    padre = carpetaBase_();
    base = sub_(padre, 'Informes Mi DTE');
  }
  const f = String(fecha).split('-');
  // Ventas (folios) y kilos van en carpetas distintas: Informes Mi DTE / Ventas Diarias / año / mes  y  Informes Mi DTE / Informe de ventas (kilos) / año / mes
  return sub_(sub_(sub_(base, tipo === 'dte' ? 'Ventas Diarias' : 'Informe de ventas (kilos)'), f[0]), f[1]);
}
/** a: {nombre, fecha 'YYYY-MM-DD', data(base64 de un .xlsx)}. Si ya hay un archivo con ese nombre se reemplaza (la versión de la tarde incluye la de la mañana). */
function guardarInformeOrdenado(token, a) {
  const u = auth_(token, ['RENDICION','SUPERVISOR']);
  if (!a || !a.data) throw new Error('El archivo llegó vacío.');
  if (!/^(Ventas Diarias|Informe de ventas) \d{1,2}-\d{1,2}-\d{4}\.xlsx$/.test(String(a.nombre))) throw new Error('Nombre de archivo no válido.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(a.fecha))) throw new Error('Fecha no válida.');
  const bytes = Utilities.base64Decode(a.data);
  if (bytes.length > 10 * 1024 * 1024) throw new Error('El archivo pesa más de 10 MB.');
  const carpeta = carpetaInformes_(a.fecha, /^Ventas Diarias/.test(String(a.nombre)) ? 'dte' : 'detalle');
  let reemplazado = false; const prev = carpeta.getFilesByName(a.nombre);
  while (prev.hasNext()) { prev.next().setTrashed(true); reemplazado = true; }
  const file = carpeta.createFile(Utilities.newBlob(bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', a.nombre));
  file.setDescription('Ordenado automáticamente por ' + u.usuario + ' el ' + now_() + ' desde Rendiciones Naranjo');
  return { url: file.getUrl(), nombre: a.nombre, reemplazado };
}

/* ============================ IMPORTAR DETALLE POR PRODUCTO ============================ */

/**
 * "Informe de ventas" de Mi DTE (una fila por producto de cada documento). Columnas:
 * Codigo, Descripcion, Cantidad, Precio, Nombre (tipo doc), Folio, Razon social, Pago, Equipo, Fecha, TOTAL, NETO, PRODUCTOS
 * Las guías de despacho se guardan marcadas (es_guia) porque son la carga que sale con el vendedor.
 */
function importarDetalle(token, filas) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    asegurarSupermercados_();
    const term = mapaTerminales_();
    const yaHay = {}; read_('VENTAS_DETALLE').forEach(r => { (yaHay[r.folio_key] = yaHay[r.folio_key] || []).push(r); });
    const docsEx = {}; read_('DOCUMENTOS').forEach(d => docsEx[d.folio_key] = d);
    let corregidas = 0; const movidos = {};
    const prods = read_('PRODUCTOS');
    const porCodigo = {}, porNombre = {};
    prods.forEach(p => { porCodigo[codeKey_(p.codigo)] = p; porNombre[normTxt_(p.nombre)] = p; });
    const nuevos = [], nuevosProd = {}, fechas = {}, sinTerminal = {};
    let lineas = 0, guias = 0, omitidas = 0;
    const contador = {};
    filas.forEach(f => {
      const tipo = String(f.Nombre || '').trim(), folio = String(f.Folio || '').trim();
      const desc = String(f.Descripcion || '').trim();
      if (!tipo || !folio || !desc) return;
      const fk = folioKey_(tipo, folio);
      if (yaHay[fk]) {                                    // ese documento ya se importó antes
        const nf = normFecha_(f.Fecha), de = docsEx[fk];
        if (!movidos[fk] && nf && !/nota de cr/i.test(tipo) && (de ? de.estado !== 'DETALLADO' : true) && yaHay[fk].some(r => String(r.fecha) !== nf)) {   // misma corrección de fecha del día antes
          movidos[fk] = true; yaHay[fk].forEach(r => { r.fecha = nf; updateRow_('VENTAS_DETALLE', r._row, r); }); corregidas++; fechas[nf] = true;
        }
        omitidas++; return;
      }
      let codigo = codeKey_(f.Codigo);
      let p = porCodigo[codigo];
      if (!p) {
        const pn = porNombre[normTxt_(desc)];
        if (pn && String(pn.codigo).charAt(0) === '?') {  // completar el código de Mi DTE que faltaba
          delete porCodigo[codeKey_(pn.codigo)]; pn.codigo = codigo; porCodigo[codigo] = pn;
          updateRow_('PRODUCTOS', pn._row, pn);
          p = pn;
        } else if (!nuevosProd[codigo]) {
          nuevosProd[codigo] = { codigo, nombre: desc, categoria: 'REVISAR', unidad: 'KG', precio: num_(f.Precio), orden: 999, activo: false };
        }
      }
      const terminal = String(f.Equipo || '').trim().toUpperCase();
      const vendedor = term[terminal] || '';
      if (!vendedor && !esGuia_(tipo)) sinTerminal[terminal] = true;
      const fecha = normFecha_(f.Fecha); fechas[fecha] = true;
      contador[fk] = (contador[fk] || 0) + 1;
      const g = esGuia_(tipo); g ? guias++ : lineas++;
      nuevos.push({ linea_key: fk + '#' + contador[fk], fecha, folio_key: fk, tipo, folio, codigo,
        producto: p ? p.nombre : desc, cantidad: num_(f.Cantidad), precio: num_(f.Precio), total: Math.round(num_(f.TOTAL)),
        neto: Math.round(num_(f.NETO)), terminal, vendedor, categoria: String(f.PRODUCTOS || '').trim(),
        pago: String(f.Pago || '').trim(), es_guia: g, importado: now_() });
    });
    append_('VENTAS_DETALLE', nuevos);
    const np = Object.keys(nuevosProd).map(k => nuevosProd[k]);
    append_('PRODUCTOS', np);
    return { lineas, guias, omitidas, corregidas, productosNuevos: np.map(p => p.nombre), terminalesSinAsignar: Object.keys(sinTerminal),
      fechas: Object.keys(fechas).sort() };
  });
}

/* ============================ TERMINALES DE MI DTE ============================ */

/** Terminales de Mi DTE con la cantidad de documentos de los días indicados (fechas ISO; por cada día, aparte). Sin fechas cuenta todo el historial. */
function listarTerminales(token, fechas) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  const fs = (Array.isArray(fechas) ? fechas : []).map(String).filter(f => /^\d{4}-\d{2}-\d{2}$/.test(f)).slice(0, 7);
  const term = mapaTerminales_(), vistos = {}, porFecha = {};
  const sumar = (t, f, n) => { vistos[t] = (vistos[t] || 0) + n; if (f) { porFecha[t] = porFecha[t] || {}; porFecha[t][f] = (porFecha[t][f] || 0) + n; } };
  read_('DOCUMENTOS').forEach(d => { if (!d.terminal) return; if (!fs.length) sumar(d.terminal, '', 1); else if (fs.indexOf(d.fecha) >= 0) sumar(d.terminal, d.fecha, 1); else if (vistos[d.terminal] === undefined) vistos[d.terminal] = 0; });
  read_('VENTAS_DETALLE').forEach(d => { if (d.terminal && vistos[d.terminal] === undefined) vistos[d.terminal] = 0; });
  Object.keys(term).forEach(t => { if (vistos[t] === undefined) vistos[t] = 0; });
  return Object.keys(vistos).sort().map(t => ({ terminal: t, vendedor: term[t] || '', documentos: vistos[t], porFecha: porFecha[t] || {} }));
}

/** Asigna (o quita, con vendedor vacío) un terminal a un vendedor, y reasigna los documentos abiertos de ese terminal. */
function asignarTerminal(token, terminal, vendedor) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  terminal = String(terminal).trim().toUpperCase();
  return withLock_(() => {
    read_('USUARIOS').forEach(u => {
      const lista = String(u.terminales || '').split(',').map(x => x.trim().toUpperCase()).filter(String);
      const tiene = lista.indexOf(terminal) >= 0;
      if (u.usuario === vendedor && !tiene) lista.push(terminal);
      else if (u.usuario !== vendedor && tiene) lista.splice(lista.indexOf(terminal), 1);
      else return;
      u.terminales = lista.join(','); updateRow_('USUARIOS', u._row, u);
    });
    const cerradas = {}; read_('RENDICIONES').filter(r => r.estado === 'CERRADA').forEach(r => cerradas[r.fecha] = true);
    let n = 0;
    ['DOCUMENTOS', 'VENTAS_DETALLE'].forEach(tabla => read_(tabla).forEach(d => {
      if (d.terminal === terminal && !cerradas[d.fecha] && d.vendedor !== vendedor) {
        d.vendedor = vendedor; updateRow_(tabla, d._row, d); if (tabla === 'DOCUMENTOS') n++;
      }
    }));
    return { documentosReasignados: n };
  });
}

/* ============================ VENDEDOR: DETALLE POR FOLIO ============================ */

function docsDelDia_(fecha, vendedor) {
  const pagos = byFecha_('PAGOS', fecha), descs = byFecha_('DESCUENTOS', fecha);
  const nombres = {}; read_('USUARIOS').forEach(u => nombres[u.usuario] = u.nombre);
  const anuls = anulacionesDe_(fecha);
  // notas de crédito de Mi DTE ya enlazadas a una anulación aprobada: se ocultan (su efecto ya está en el folio anulado)
  const ncOcultas = {}; anuls.filter(a => a.estado === 'APROBADA' && a.nc_folio).forEach(a => ncOcultas[String(a.nc_folio)] = 1);
  return byFecha_('DOCUMENTOS', fecha).map(d => { const vr = vendedorRend_(d); return vr === d.vendedor ? d : Object.assign({}, d, { vendedor: vr }); })
    .filter(d => !noRend_(d.vendedor))                       // v192/v260: supermercados y distribuidores no se rinden
    .filter(d => !vendedor || d.vendedor === vendedor)
    .filter(d => !(ncOcultas[String(d.folio).replace(/\D/g, '').replace(/^0+/, '')] && /cr[eé]dito/i.test(String(d.tipo)))).map(d => {
    const p = pagos.filter(x => x.folio_key === d.folio_key);
    const ds = descs.filter(x => x.folio_key === d.folio_key);
    const as = anuls.filter(x => x.folio_key === d.folio_key);
    const ncAprob = as.filter(x => x.estado === 'APROBADA').reduce((a, x) => a + Math.round(num_(x.monto)), 0);
    const descAprob = ds.filter(x => x.estado === 'APROBADO').reduce((a, x) => a + num_(x.monto), 0) + ncAprob;
    const completo = ncAprob > 0 && Math.round(num_(d.total) - descAprob) <= 0;
    const pg = completo ? [] : p;
    const pagado = pg.reduce((a, x) => a + num_(x.monto), 0);
    return {
      folio_key: d.folio_key, fecha: d.fecha, tipo: d.tipo, folio: d.folio, cliente: d.cliente, rut: d.rut, total: num_(d.total),
      condicion_dte: d.condicion_dte, terminal: d.terminal, vendedor: d.vendedor, estado: completo ? 'DETALLADO' : d.estado,
      pagos: pg.map(x => ({ forma: x.forma, banco: x.banco, monto: num_(x.monto), referencia: x.referencia,
        cheque_numero: x.cheque_numero || '', cheque_fecha: x.cheque_fecha || '', cheque_titular: x.cheque_titular || '' })),
      // las anulaciones aprobadas se ven como un descuento más (marcado nc:true) para que todas las cuentas del folio sigan cuadrando
      descuentos: ds.map(x => ({ id: x.id, monto: num_(x.monto), motivo: x.motivo, estado: x.estado, autorizado_por: x.autorizado_por }))
        .concat(as.filter(x => x.estado === 'APROBADA').map(x => ({ id: x.id, monto: Math.round(num_(x.monto)), motivo: (x.modo === 'COMPLETO' ? 'Anulación completa' : 'Nota de crédito parcial') + (x.motivo ? ': ' + x.motivo : ''), estado: 'APROBADO', autorizado_por: x.resuelto_por, nc: true }))),
      anulaciones: as.map(x => ({ id: x.id, modo: x.modo, monto: Math.round(num_(x.monto)), estado: x.estado })),
      ncAprob, anulado: completo,
      pagado, descAprob, diferencia: num_(d.total) - pagado - descAprob,
      // si lo detalló otra persona (encargada o administración), se muestra para que el vendedor lo sepa
      detalladoPor: p[0] && p[0].registrado_por && p[0].registrado_por !== d.vendedor ? (nombres[p[0].registrado_por] || p[0].registrado_por) : ''
    };
  });
}

function misDocumentos(token, fecha, vendedor) {
  const u = auth_(token);
  const v = u.rol === 'VENDEDOR' ? u.usuario : vendedor;
  cargarDia_(fecha, ['DOCUMENTOS', 'PAGOS', 'DESCUENTOS']);
  return { estadoDia: estadoDia_(fecha), docs: docsDelDia_(fecha, v) };
}

/** pagos: [{forma, banco, monto, referencia}] — reemplaza el detalle anterior del folio */
function guardarDetalle(token, fecha, folio_key, pagos, _sinUso, minimo) {
  const u = auth_(token);
  assertAbierta_(fecha);
  return withLock_(() => {
    const d = read_('DOCUMENTOS').find(x => x.folio_key === folio_key);
    if (!d) throw new Error('Documento no encontrado');
    if (u.rol === 'VENDEDOR' && d.vendedor !== u.usuario) throw new Error('Este documento no es tuyo.');
    const limpios = (pagos || []).filter(p => num_(p.monto) > 0).map(p => {
      if (FORMAS.indexOf(p.forma) < 0) throw new Error('Forma de pago inválida: ' + p.forma);
      if ((p.forma === 'TRANSFERENCIA' || p.forma === 'DEP_EFECTIVO') && !p.banco) throw new Error('Indica el banco de la transferencia/depósito.');
      return p.forma === 'CHEQUE' ? Object.assign({}, p, datosCheque_(p)) : p;
    });
    const suma = limpios.reduce((a, p) => a + num_(p.monto), 0);
    const prevDesc = read_('DESCUENTOS').filter(x => x.folio_key === folio_key);
    const aprobado = prevDesc.find(x => x.estado === 'APROBADO');
    const ncAprob = ncAprobDe_(d.fecha)[folio_key] || 0;      // anulaciones aprobadas (nota de crédito parcial o completa)
    const descVigente = (aprobado ? num_(aprobado.monto) : 0) + ncAprob;     // rebajas ya aprobadas (descuentos antiguos y anulaciones)
    if (Math.round(suma + descVigente) !== Math.round(num_(d.total)))
      throw new Error('La suma (' + (suma + descVigente) + ') no cuadra con el total del documento (' + num_(d.total) + ').');

    deleteRows_('PAGOS', read_('PAGOS').filter(x => x.folio_key === folio_key).map(x => x._row));
    append_('PAGOS', limpios.map(p => ({ id: uid_(), folio_key, fecha: d.fecha, vendedor: d.vendedor, forma: p.forma,
      banco: p.banco || '', monto: num_(p.monto), referencia: p.referencia || '', registrado_por: u.usuario, registrado: now_(),
      cheque_numero: p.cheque_numero || '', cheque_fecha: p.cheque_fecha || '', cheque_titular: p.cheque_titular || '' })));

    d.estado = 'DETALLADO'; updateRow_('DOCUMENTOS', d._row, d);
    if (minimo) return { folio_key, estado: 'DETALLADO' };      // el detalle rápido ya muestra el resultado: no se vuelve a leer todo el día
    return docsDelDia_(d.fecha, d.vendedor).find(x => x.folio_key === folio_key) || { folio_key, estado: 'DETALLADO' };   // v311: si el documento no sale en la lista del día (p. ej. cliente que no se rinde) igual se confirma el guardado
  });
}

/**
 * v181: guarda varios detalles de folio en UNA petición (la cola del detalle rápido los manda juntos).
 * items = [{fecha, folio_key, pagos}]. Un solo bloqueo, una lectura y una escritura por tabla. Devuelve un resultado por folio, en el mismo orden.
 * Misma validación que guardarDetalle (sin descuentos: el detalle rápido no los usa); un folio con error no impide guardar los demás.
 */
function guardarDetalleVarios(token, items) {
  const u = auth_(token);
  items = (items || []).slice(0, 100);
  return withLock_(() => {
    const docs = {}; read_('DOCUMENTOS').forEach(d => docs[d.folio_key] = d);
    const descs = read_('DESCUENTOS'), pagosAct = read_('PAGOS'), ncPorFecha = {}, abiertas = {};
    const res = items.map(() => null), listos = [], keys = {};
    items.forEach((it, i) => {
      try {
        const fecha = it.fecha, key = it.folio_key;
        if (abiertas[fecha] === undefined) { try { assertAbierta_(fecha); abiertas[fecha] = ''; } catch (e) { abiertas[fecha] = String(e.message || e); } }
        if (abiertas[fecha]) throw new Error(abiertas[fecha]);
        const d = docs[key]; if (!d) throw new Error('Documento no encontrado');
        if (u.rol === 'VENDEDOR' && d.vendedor !== u.usuario) throw new Error('Este documento no es tuyo.');
        if (keys[key]) throw new Error('Folio repetido en el envío.');
        const limpios = (it.pagos || []).filter(p => num_(p.monto) > 0).map(p => {
          if (FORMAS.indexOf(p.forma) < 0) throw new Error('Forma de pago inválida: ' + p.forma);
          if ((p.forma === 'TRANSFERENCIA' || p.forma === 'DEP_EFECTIVO') && !p.banco) throw new Error('Indica el banco de la transferencia/depósito.');
          return p.forma === 'CHEQUE' ? Object.assign({}, p, datosCheque_(p)) : p;
        });
        const suma = limpios.reduce((a, p) => a + num_(p.monto), 0);
        const aprobado = descs.find(x => x.folio_key === key && x.estado === 'APROBADO');
        if (!ncPorFecha[d.fecha]) ncPorFecha[d.fecha] = ncAprobDe_(d.fecha);
        const descVigente = (aprobado ? num_(aprobado.monto) : 0) + (ncPorFecha[d.fecha][key] || 0);
        if (Math.round(suma + descVigente) !== Math.round(num_(d.total)))
          throw new Error('La suma (' + (suma + descVigente) + ') no cuadra con el total del documento (' + num_(d.total) + ').');
        keys[key] = 1; listos.push({ d, limpios }); res[i] = { ok: true, folio_key: key, estado: 'DETALLADO' };
      } catch (e) { res[i] = { ok: false, error: String(e.message || e) }; }
    });
    if (listos.length) {
      deleteRows_('PAGOS', pagosAct.filter(x => keys[x.folio_key]).map(x => x._row));
      const filas = []; listos.forEach(({ d, limpios }) => limpios.forEach(p => filas.push({ id: uid_(), folio_key: d.folio_key, fecha: d.fecha, vendedor: d.vendedor, forma: p.forma,
        banco: p.banco || '', monto: num_(p.monto), referencia: p.referencia || '', registrado_por: u.usuario, registrado: now_(),
        cheque_numero: p.cheque_numero || '', cheque_fecha: p.cheque_fecha || '', cheque_titular: p.cheque_titular || '' })));
      append_('PAGOS', filas);
      deleteRows_('DESCUENTOS', descs.filter(x => keys[x.folio_key] && x.estado === 'PENDIENTE').map(x => x._row));    // igual que guardarDetalle: se reemplaza la solicitud pendiente
      listos.forEach(x => x.d.estado = 'DETALLADO');
      escribirCols_('DOCUMENTOS', listos.map(x => x.d), ['estado']);
    }
    return { resultados: res };
  });
}

/**
 * Detalla varios folios de una vez, cada uno pagado completo con una sola forma.
 * items: [{folio_key, forma, banco}] — se usa para "marcar el resto" (efectivo / crédito según Mi DTE).
 * Solo toma folios sin detallar y sin descuento pendiente; los demás se saltan.
 */
function guardarVarios(token, fecha, items) {
  const u = auth_(token);
  assertAbierta_(fecha);
  return withLock_(() => {
    const docs = {}; read_('DOCUMENTOS').forEach(d => { if (d.fecha === fecha) docs[d.folio_key] = d; });
    const descs = byFecha_('DESCUENTOS', fecha), ncs = ncAprobDe_(fecha);
    const ok = [], saltados = [];
    (items || []).forEach(it => {
      const d = docs[it.folio_key];
      if (!d || (u.rol === 'VENDEDOR' && d.vendedor !== u.usuario)) return saltados.push(it.folio_key);
      if (FORMAS.indexOf(it.forma) < 0) throw new Error('Forma de pago inválida: ' + it.forma);
      if ((it.forma === 'TRANSFERENCIA' || it.forma === 'DEP_EFECTIVO') && !it.banco) throw new Error('Falta el banco de la transferencia.');
      const ds = descs.filter(x => x.folio_key === d.folio_key);
      if (d.estado === 'DETALLADO' || ds.some(x => x.estado === 'PENDIENTE')) return saltados.push(it.folio_key);
      const aprob = ds.filter(x => x.estado === 'APROBADO').reduce((a, x) => a + num_(x.monto), 0) + (ncs[d.folio_key] || 0);
      ok.push({ d, forma: it.forma, banco: it.banco || '', monto: num_(d.total) - aprob, ch: it.forma === 'CHEQUE' ? datosCheque_(it) : {} });
    });
    const keys = {}; ok.forEach(x => keys[x.d.folio_key] = 1);
    deleteRows_('PAGOS', read_('PAGOS').filter(x => keys[x.folio_key]).map(x => x._row));
    append_('PAGOS', ok.filter(x => x.monto > 0).map(x => ({ id: uid_(), folio_key: x.d.folio_key, fecha: x.d.fecha, vendedor: x.d.vendedor, forma: x.forma,
      banco: x.banco, monto: x.monto, referencia: x.ch.referencia || '', registrado_por: u.usuario, registrado: now_(),
      cheque_numero: x.ch.cheque_numero || '', cheque_fecha: x.ch.cheque_fecha || '', cheque_titular: x.ch.cheque_titular || '' })));
    // el estado se escribe en una sola operación sobre la columna
    if (ok.length) {
      const sh = sh_('DOCUMENTOS'), col = SCHEMA.DOCUMENTOS.indexOf('estado') + 1;
      const rng = sh.getRange(2, col, sh.getLastRow() - 1, 1), vals = rng.getValues();
      ok.forEach(x => vals[x.d._row - 2][0] = 'DETALLADO');
      rng.setValues(vals); limpiarCache_('DOCUMENTOS');
    }
    return { guardados: ok.length, saltados: saltados.length, docs: docsDelDia_(fecha, u.rol === 'VENDEDOR' ? u.usuario : '') };
  });
}

/* ============================ MOVIMIENTOS SIMPLES ============================ */

const MOV_ROLES = {
  COBRANZA: ['VENDEDOR','RENDICION','SUPERVISOR'],
  PROVEEDORES: ['RENDICION','SUPERVISOR'],
  CONSUMO: ['RENDICION','SUPERVISOR'],
  GASTOS: ['VENDEDOR','RENDICION','SUPERVISOR']
};

function listarMov(token, tabla, fecha) {
  const u = auth_(token, MOV_ROLES[tabla]);
  let rows = byFecha_(tabla, fecha);
  if (u.rol === 'VENDEDOR') rows = rows.filter(r => r.registrado_por === u.usuario);
  const nom = {}; read_('USUARIOS').forEach(x => nom[x.usuario] = x.nombre);
  return rows.map(r => { delete r._row; if (r.monto !== undefined) r.monto = num_(r.monto); r.adjuntos = adjuntosDe_(r); r.por = nom[r.registrado_por] || r.registrado_por || ''; return r; });
}

function guardarMov(token, tabla, fecha, obj) {
  const u = auth_(token, MOV_ROLES[tabla]);
  assertAbierta_(fecha);
  if (num_(obj.monto) <= 0) throw new Error('Ingresa un monto mayor a cero.');
  return withLock_(() => {
    const o = Object.assign({}, obj, { id: uid_(), fecha, monto: num_(obj.monto), registrado_por: u.usuario, registrado: now_() });
    if (tabla === 'COBRANZA') { o.folio = String(o.folio || '').replace(/[^0-9]/g, ''); if (!o.folio) throw new Error('Falta el folio de la factura que paga. Es obligatorio.'); }
    if (tabla === 'COBRANZA' && o.rut) { const cl = read_('CLIENTES').find(c => String(c.rut) === String(o.rut)); if (cl && cl.razon_social) o.cliente = cl.razon_social; }   // el nombre vale el del DTE
    if (tabla === 'COBRANZA' && o.forma === 'CHEQUE') Object.assign(o, datosCheque_(o));
    if (tabla === 'COBRANZA' && u.rol === 'VENDEDOR') o.vendedor = u.usuario;
    if (tabla === 'GASTOS' && u.rol === 'VENDEDOR') o.responsable = u.usuario;
    append_(tabla, [o]); return o;
  });
}

/** Corrige la forma de pago de una cobranza ya registrada (p. ej. dijo efectivo y fue transferencia). Solo cambia forma, banco y datos del cheque. */
function editarCobranza(token, id, obj) {
  const u = auth_(token, MOV_ROLES.COBRANZA);
  obj = obj || {};
  if (['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE'].indexOf(obj.forma) < 0) throw new Error('Elige cómo pagó: efectivo, transferencia o cheque.');
  return withLock_(() => {
    const r = read_('COBRANZA').find(x => String(x.id) === String(id));
    if (!r) throw new Error('No se encontró el pago. Recarga la pantalla.');
    assertAbierta_(r.fecha);
    if (u.rol === 'VENDEDOR' && r.registrado_por !== u.usuario) throw new Error('Solo puedes cambiar tus registros.');
    const n = Object.assign({}, r);
    n.forma = obj.forma; n.banco = ''; n.referencia = r.forma === 'CHEQUE' ? '' : (r.referencia || ''); n.cheque_numero = ''; n.cheque_fecha = ''; n.cheque_titular = '';
    if (obj.forma === 'TRANSFERENCIA') {
      if (BANCOS.indexOf(obj.banco) < 0) throw new Error('Elige el banco de la transferencia.');
      n.banco = obj.banco;
    } else if (obj.forma === 'CHEQUE') {
      Object.assign(n, datosCheque_(obj)); n.banco = obj.banco;
    }
    updateRow_('COBRANZA', r._row, n);
    Logger.log('editarCobranza ' + id + ' ' + r.forma + ' → ' + n.forma + ' por ' + u.usuario);
    return true;
  });
}

function borrarMov(token, tabla, id) {
  const u = auth_(token, MOV_ROLES[tabla]);
  return withLock_(() => {
    const r = read_(tabla).find(x => x.id === id);
    if (!r) return true;
    assertAbierta_(r.fecha);
    if (u.rol === 'VENDEDOR' && r.registrado_por !== u.usuario) throw new Error('Solo puedes borrar tus registros.');
    deleteRows_(tabla, [r._row]); return true;
  });
}

/* ============================ FOTOS Y ARCHIVOS DE RESPALDO ============================ */
// Drive:  Respaldos / <Persona> / <AAAA-MM> / "2026-09-22 Gasto Combustible $25.000 - Jaime Parada.jpg"
// La carpeta es la de la persona a quien pertenece el registro (no la de quien sube el archivo).

const ADJ_TABLAS = { GASTOS: 'Gasto', COBRANZA: 'Cobranza', PROVEEDORES: 'Proveedor', DEPOSITOS: 'Depósito', DEVOLUCIONES: 'Devolución' };
const ADJ_ROLES = ['VENDEDOR','BODEGA','RENDICION','SUPERVISOR'];
const MAX_ADJ_MB = 15;

function adjuntosDe_(r) {
  return lista_(r.adjuntos).map(id => ({ id, url: 'https://drive.google.com/file/d/' + id + '/view' }));
}
function carpetaRespaldos_() {
  if (CFG.RESPALDOS_FOLDER_ID) return DriveApp.getFolderById(CFG.RESPALDOS_FOLDER_ID);
  let base;
  base = carpetaBase_();
  return sub_(base, 'Respaldos');
}
const limpiarNombre_ = t => String(t || '').replace(/[\\/:*?"<>|#\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
const pesos_ = n => '$' + Math.round(num_(n)).toLocaleString('es-CL').replace(/,/g, '.');

/** Dueño del registro: define la carpeta y el nombre. */
function duenoAdj_(tabla, r) {
  const nombres = {}; read_('USUARIOS').forEach(u => nombres[u.usuario] = u.nombre);
  if (tabla === 'PROVEEDORES') return { usuario: '', carpeta: 'Proveedores' };
  if (tabla === 'DEVOLUCIONES') return { usuario: '', carpeta: 'Devoluciones' };
  const us = tabla === 'GASTOS' ? r.responsable : r.vendedor;
  if (!us || us === 'GENERAL') return { usuario: '', carpeta: 'General planta' };
  return { usuario: us, carpeta: nombres[us] || us };
}
function nombreAdj_(tabla, r, dueno, n, ext) {
  const detalle = {
    GASTOS: () => r.concepto, COBRANZA: () => r.cliente + (r.folio ? ' folio ' + r.folio : ''),
    PROVEEDORES: () => r.proveedor + (r.folio ? ' ' + (r.documento || 'doc') + ' ' + r.folio : ''),
    DEPOSITOS: () => r.banco + (r.referencia ? ' N°' + r.referencia : ''),
    DEVOLUCIONES: () => String(r.tipo).toLowerCase() + ' NC ' + r.nota_credito + ' ' + r.producto
  }[tabla]();
  const valor = tabla === 'DEVOLUCIONES' ? num_(r.cantidad) + ' ' + String(r.unidad).toLowerCase() : pesos_(r.monto);
  return limpiarNombre_([r.fecha, ADJ_TABLAS[tabla], detalle, valor].filter(String).join(' ') +
    (dueno.usuario ? ' - ' + dueno.carpeta : '') + (n > 1 ? ' (' + n + ')' : '')) + ext;
}

/** a: {tabla, id, nombre, mimeType, data(base64)} */
function subirAdjunto(token, a) {
  const u = auth_(token, ADJ_ROLES);
  if (!ADJ_TABLAS[a.tabla]) throw new Error('No se pueden adjuntar archivos aquí.');
  if (!a.data) throw new Error('El archivo llegó vacío.');
  const bytes = Utilities.base64Decode(a.data);
  if (bytes.length > MAX_ADJ_MB * 1024 * 1024) throw new Error('El archivo pesa más de ' + MAX_ADJ_MB + ' MB.');
  return withLock_(() => {
    const r = read_(a.tabla).find(x => x.id === a.id);
    if (!r) throw new Error('No encontré el registro al que corresponde el archivo.');
    if (u.rol === 'VENDEDOR') {
      const suyo = r.registrado_por === u.usuario || r.vendedor === u.usuario || r.responsable === u.usuario;
      if (!suyo) throw new Error('Solo puedes adjuntar a tus registros.');
      assertAbierta_(r.fecha);
    }
    const dueno = duenoAdj_(a.tabla, r);
    const mes = r.fecha.slice(0, 7);
    const carpeta = sub_(sub_(carpetaRespaldos_(), dueno.carpeta), mes);
    const ext = (String(a.nombre || '').match(/\.[A-Za-z0-9]{2,5}$/) || [/pdf/.test(a.mimeType) ? '.pdf' : '.jpg'])[0].toLowerCase();
    const previos = lista_(r.adjuntos);
    const nombre = nombreAdj_(a.tabla, r, dueno, previos.length + 1, ext);
    const file = carpeta.createFile(Utilities.newBlob(bytes, a.mimeType || 'application/octet-stream', nombre));
    file.setDescription('Subido por ' + u.usuario + ' el ' + now_() + ' desde Rendiciones Naranjo');
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    previos.push(file.getId());
    r.adjuntos = previos.join(','); updateRow_(a.tabla, r._row, r);
    return { id: file.getId(), url: 'https://drive.google.com/file/d/' + file.getId() + '/view', nombre };
  });
}

function borrarAdjunto(token, tabla, id, fileId) {
  const u = auth_(token, ADJ_ROLES);
  return withLock_(() => {
    const r = read_(tabla).find(x => x.id === id);
    if (!r) return true;
    assertAbierta_(r.fecha);
    if (u.rol === 'VENDEDOR' && r.registrado_por !== u.usuario && r.vendedor !== u.usuario && r.responsable !== u.usuario) throw new Error('Solo puedes quitar archivos de tus registros.');
    r.adjuntos = lista_(r.adjuntos).filter(x => x !== fileId).join(','); updateRow_(tabla, r._row, r);
    try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) {}
    return true;
  });
}

/* ============================ INVENTARIO DE BODEGA ============================ */
// Mismo esquema que la planilla "INVENTARIO SEPTIEMBRE": por día y producto
//   inicial − salidas (vendedores + otros destinos) + ingreso fábrica + retornos = final
// Cámara de carnes: inicial − salida fábrica − salida vendedores + ingreso producto = final
// Movimientos en INVENTARIO_MOV (una fila por fecha|código|tipo|destino):
//   SALDO_INICIAL (stock al comenzar el día), INGRESO, SALIDA (destino), CONTEO (stock físico al cierre del día)
// Salidas y retornos de vendedores se leen de DESPACHO (no se ingresan dos veces).

const SECCIONES_INV = [['TERMINADOS', 'Productos terminados', 'KG'], ['CAMARA', 'Cámara de carnes', 'KG'],
  ['CONGELADOS', 'Congelados y cárnicos', 'UN'], ['LAMINADOS', 'Laminados, quesos y verduras', 'UN']];

// nombre en la planilla de inventario → [sección, nombre del producto de venta (si ya existe)]
const INV_ITEMS = [   // [sección, nombre en Mi DTE, código en Mi DTE ('' = no está en Mi DTE), nombre que tenía en el inventario antes de v313 (solo para traspasar lo ya guardado)]
  ['TERMINADOS', 'LONGANIZA', '1', 'LONGANIZA CORTA'], ['TERMINADOS', 'LONGANIZA LARGA', '1.1', 'LONGANIZA LARGA'], ['TERMINADOS', 'PATE DE CERDO', '3', 'PATE CERDO'],
  ['TERMINADOS', 'ARROLLADO C/AJI', '10', 'ARROLLADO C/AJI'], ['TERMINADOS', 'ARROLLADO', '5', 'ARROLLADO SIN CUERO'], ['TERMINADOS', 'ARROLLADO CON CUERO', '5.1', ''], ['TERMINADOS', 'QUESO DE CABEZA', '6', 'Q. CABEZA'],
  ['TERMINADOS', 'SALCHICHON CERVECERO', '7', 'S. CERVEZA'], ['TERMINADOS', 'MORTADELA LISA', '8', 'M. LISA'], ['TERMINADOS', 'MORTADELA JAMONADA', '9', 'M. JAMONADA'],
  ['TERMINADOS', 'JAMON SANDWICH', '11', 'JAMON SANDWICH'], ['TERMINADOS', 'JAMON ACARAMELADO', '12', 'JAMON ACARAMELADO'], ['TERMINADOS', 'JAMON AHUMADO', '13', 'JAMON AHUMADO'],
  ['CAMARA', 'GORGURA FILETE', '1102', 'GORDURA FILETE'], ['CAMARA', 'FORRO', '1003', 'FORRO FRICASA'], ['CAMARA', 'TOCINO', '1010', 'TOCINO FRIVAR'],
  ['CAMARA', 'PANA', '1009', 'PANA AGROSUPER'], ['CAMARA', 'CUERO 20', '1004', 'CUERO'], ['CAMARA', 'GORGURA CHICA', '1103', 'GORDURA CHICA'],
  ['CAMARA', 'LENGUA', '1005'], ['CAMARA', 'MANTECA', '1008'], ['CAMARA', 'PULPA DE CERDO', '1002'], ['CAMARA', 'TRIMING', '1001'], ['CAMARA', 'T80/20', '000000'], ['CAMARA', 'CARNE LONGANIZA', '1011'], ['CAMARA', 'TRUTRO CUARTO', '33'],
  // v336: los de la cámara de antes (se habían ocultado en v333)
  ['CAMARA', 'PULPA ESTRELLA', ''], ['CAMARA', 'TRUTRO ENTERO POLLO', ''], ['CAMARA', 'CHULETA VETADA', ''], ['CAMARA', 'PULPA PAMPLONA', ''], ['CAMARA', 'PULPA ECOFRIGO', ''],
  // cárnicos (en «Congelados y cárnicos»)
  ['CONGELADOS', 'CHULETA VETADA', '25', 'CHULETA AHUMADA'], ['CONGELADOS', 'COSTILLAR DE CERDO AHUMADO ENV.', '22', 'COSTILLAR'],
  ['CONGELADOS', 'CAZUELA AHUMADA', '23', 'CAZUELA'],
  ['CONGELADOS', 'FILETE DE PECHIGA DE POLLO 4X1 KG SADIA', 'PC1002', 'FILETILLO DE POLLO'], ['CONGELADOS', 'PECHUGA DE POLLO 4X1 KG SADIA', 'PC1001', 'PECHUGA DE POLLO'],
  ['CONGELADOS', 'PECHUGA DE POLLO', '34', ''],   // v331: producto 34 de Mi DTE (suelta, por kilo), distinto del pack SADIA
  ['CONGELADOS', 'CARNE MOLIDA VACUNO 500G - 10 PORCIENTO', 'PC201', 'CARNE MOLIDA 10'], ['CONGELADOS', 'CARNE MOLIDA DE VACUNO 500G- 5 PORCIENTO', 'PC202', 'CARNE MOLIDA 5'],
  ['CONGELADOS', 'CARNE DE VACUNO DESMECHADO CAMESTRE 1KG', 'PC203', 'MECHADA CAMPESTRE'], ['CONGELADOS', 'CERDO BBQ DESMECHADA 1KG', 'PC204', 'MECHADA CERDO BBQ'],
  // congelados
  ['CONGELADOS', 'EMP QUESO MED LUNA 8X600G', 'PC102', 'EMPANADA QUESO 16X600'], ['CONGELADOS', 'EMP PINO VACUNO MED LUNA 8X600G BOLSA', 'PC104', 'EMPANADA PINO 16X600'],
  ['CONGELADOS', 'EMP QUESO CAMARON PACK 8', 'PC 109', 'EMPANADA QUESO CAMARON'],
  ['CONGELADOS', 'SOPAIPILLA 5X12X420G', 'PC105', 'SOPAIPILLA 20X12'], ['CONGELADOS', 'SOPAIPILLA 5X48X500G', 'PC106', 'SOPAIPILLA 20X48'],
  ['CONGELADOS', 'PASTA CHOCLO 1 KILO', 'PC101', 'PASTA CHOCLO 15X1'], ['CONGELADOS', 'PAPAS PRE FRITAS 4X2.5KG SUPER CAPITAN', 'SC10', 'PAPAS FRITAS'],
  ['CONGELADOS', 'EMP MED LUNA QUESO GRANEL 1X3KG', 'PC108', 'EMPANADA QUESO 3X3'],
  ['CONGELADOS', 'EMP QUESO 1X24X25G ESTUCHE', 'PC103', ''], ['CONGELADOS', 'EMP RAVIOLERA GRANEL 120 UND 3KG', 'PC107', ''],
  ['CONGELADOS', 'PAPA PRE FRITA MINUTO VERDE 2.5 X 4  CAJA 10K', 'SC11', ''], ['CONGELADOS', 'PAPAS FRITAS 9MM BEM BRASIL 6X2.5 KG', 'PCT10001', ''], ['CONGELADOS', 'PAPAS PREFRITAS EUROP FRITE 4X2.5 KL', '4000001', ''],
  // laminados, quesos y verduras
  ['LAMINADOS', 'PACK ENVASADO MORTADELA JAMONADA 150G', '2001', 'P.LAM-JAMONADA 150G'], ['LAMINADOS', 'PACK ENVASADO MORTADELA LISA 150G', '2002', 'P.LAM-LISA 150G'],
  ['LAMINADOS', 'PACK ENVASADO ARROLLADO CON AJI 150G', '2004', 'P.LAM-ARROLLADO CON AJI 150G'], ['LAMINADOS', 'PACK ENVASADO ARROLLADO HUASO 150G', '2005', 'P.LAM-ARROLLADO 150G'],
  ['LAMINADOS', 'PACK ENVASADO QUESO CABEZA 150G', '2006', 'P.LAM-QUESO CABEZA 150G'],
  ['LAMINADOS', 'PACK ENVASADO SALCHICHON CERVECERO 150G', '2003', ''],
  ['LAMINADOS', 'Q. LAM GAUDA 3X500G HUILCO', 'H01', 'GAUDA LAM. RIG. 24X500G HUILCO'], ['LAMINADOS', 'CHEDDAR TONADITA FETAS 160 FETAS 3.84 KG 2 U', 'PTR007', ''], ['LAMINADOS', 'QUESO CREMA TONADITA TRIPA NATURAL 10X200G', 'PTR005', ''],
  ['LAMINADOS', 'MANTEQUILLA PAN. HUILCO 5X250G', 'H60', ''], ['LAMINADOS', 'QUESO CREMA 190G HUILCO', 'H50', ''], ['LAMINADOS', 'QUESO CREMA TONADITA CHEDDAER 200 GR 2KG 10 U', 'PTR006', 'QUESO CREMA TONADITA CHEDDAR 200GR'],
  ['LAMINADOS', 'MANTEQUILLA TONADITA 6X250G', 'PTR002', 'MANTEQUILLA TONADITA 250GR 12X1'], ['LAMINADOS', 'QUESO POTE TONADITA UNTABLE CLASICO 6X180G', 'PTR003', 'UNTABLE TONADITA'],
  ['LAMINADOS', 'QUESO CREMA TONADITA TRIPA NATURAL 10X100G', 'PTR004', 'QUESO CREMA TONADITA 100GR 20X1'], ['LAMINADOS', 'MANTEQUILLA TONADITA 12X125G', 'PTR001', 'MANTEQUILLA TONADITA 125GR 24X1'],
  ['LAMINADOS', 'CHOCLO 10X200G M. VERDE', 'MV102', 'CHOCLO M.V'], ['LAMINADOS', 'ARVEJAS 10X200G M. VERDE', 'MV101', 'ARVEJA M.V'], ['LAMINADOS', 'PRIMAVERA 10X200G M. VERDE', 'MV103', 'PRIMAVERA M.V'],
  ['LAMINADOS', 'POROTO VERDE 10X150G M. VERDE', 'MV105', 'POROTO VERDE M.V'], ['LAMINADOS', 'SOFRITO CON AJO 12X150G M. VERDE', 'MV104', 'SOFRITO M.V'],
  ['LAMINADOS', 'CHOCLO TROCITO M. VERDE 20X180G', 'MV110', 'CHOCLO TROZITO']
];
// nombre "suelto" para comparar nombres escritos de distintas formas (P-LAM -ARROLLADO vs P.LAM-ARROLLADO, dobles espacios, etc.)
const claveInv_ = t => normTxt_(t).replace(/[^A-Z0-9]/g, '').replace(/^PILPA/, 'PULPA').replace(/^PULKPA/, 'PULPA');

/** Cambia el código de un producto en lo ya guardado (Despacho, movimientos de inventario y devoluciones). Devuelve cuántas filas cambió. */
function remapCodigo_(viejo, nuevoCod) { const m = {}; m[codeKey_(viejo)] = nuevoCod; return remapCodigos_(m); }
/** v316: traspasa varios códigos de una vez (mapa codeKey viejo → código nuevo): una lectura y una escritura por tabla. */
function remapCodigos_(mapa) {
  let n = 0;
  ['DESPACHO', 'INVENTARIO_MOV', 'DEVOLUCIONES'].forEach(t => {
    const rows = read_(t).filter(x => mapa[codeKey_(x.codigo)] !== undefined);
    if (!rows.length) return; rows.forEach(x => { x.codigo = mapa[codeKey_(x.codigo)]; }); escribirCols_(t, rows, ['codigo']); n += rows.length; });
  return n;
}
/** v313: deja los productos del inventario con el nombre y el código de Mi DTE (INV_ITEMS). Si el producto ya existía con otro código/nombre
 *  (p. ej. «P.LAM-ARROLLADO 150G» = «pack envasado arrollado huaso 150g»), traspasa lo guardado al producto de Mi DTE y oculta el antiguo.
 *  Se llama desde setup() y desde la nómina. Devuelve {creados, traspasados, filas}. */
function prepararProductosInventario_() {
  asegurarColsProductos_(); MEMO_.PRODUCTOS = null;
  const prods = read_('PRODUCTOS');
  const porCod = {}, porNom = {}, porInvViejo = {};
  prods.forEach(p => { porCod[codeKey_(p.codigo)] = p;
    if (p.seccion !== 'CAMARA') { porNom[claveInv_(p.nombre)] = porNom[claveInv_(p.nombre)] || p; if (p.nombre_inv) porInvViejo[claveInv_(p.nombre_inv)] = porInvViejo[claveInv_(p.nombre_inv)] || p; } });
  const porInvCam = {}; prods.forEach(p => { if (p.seccion === 'CAMARA') porInvCam[claveInv_(p.nombre_inv || p.nombre)] = p; });
  const sucios = new Set(), mapa = {}, nuevos = [], res = { creados: 0, traspasados: 0, filas: 0 }; let orden = 1000;
  const usados = {}; prods.forEach(p => usados[codeKey_(p.codigo)] = 1);
  const codigoLibre = base => { let c = base, n = 2; while (usados[codeKey_(c)]) c = base + n++; usados[codeKey_(c)] = 1; return c; };
  const destCod = {}, destNom = {}; INV_ITEMS.forEach(([sec, inv, cod]) => { if (cod) destCod[codeKey_(cod)] = 1; destNom[sec + '|' + claveInv_(inv)] = 1; });
  const esDestino = p => p && (destCod[codeKey_(p.codigo)] || destNom[p.seccion + '|' + claveInv_(p.nombre_inv || p.nombre)]);   // v332: un producto que ya es de la nómina nunca es «el antiguo» de otro
  INV_ITEMS.forEach(([sec, inv, cod, viejo]) => {
    if (sec === 'CAMARA') {                       // materia prima: sin Mi DTE, igual que antes
      if (porInvCam[claveInv_(inv)]) { const pe = porInvCam[claveInv_(inv)]; if (pe._row && (String(pe.activo).toUpperCase() === 'FALSE' || invOculto_(pe) || pe.seccion !== 'CAMARA')) { pe.activo = true; pe.seccion = 'CAMARA'; pe.nombre_vis = ''; if (invOculto_(pe)) pe.inv_oculto = ''; sucios.add(pe); } return; }   // v337: si ya existía pero estaba inactivo u oculto, se reactiva
      const pc = cod && porCod[codeKey_(cod)], pv = viejo ? porInvCam[claveInv_(viejo)] : null;
      if (pv && pv._row && (!pc || pc === pv)) {   // v331: se renombra al nombre de Mi DTE (y toma su código, traspasando lo guardado)
        if (cod && codeKey_(pv.codigo) !== codeKey_(cod)) { mapa[codeKey_(pv.codigo)] = cod; pv.codigo = cod; usados[codeKey_(cod)] = 1; res.traspasados++; }
        pv.nombre = inv; pv.nombre_inv = inv; pv.nombre_vis = ''; pv.activo = true; if (invOculto_(pv)) pv.inv_oculto = '';
        sucios.add(pv); porInvCam[claveInv_(inv)] = pv; return; }
      if (pc) {
        if (pv && pv !== pc && pv._row) { mapa[codeKey_(pv.codigo)] = pc.codigo; pv.inv_oculto = true; sucios.add(pv); res.traspasados++; } if (!pc._row) return; pc.seccion = 'CAMARA'; pc.nombre_inv = inv; pc.nombre = inv; pc.nombre_vis = ''; pc.activo = true; if (invOculto_(pc)) pc.inv_oculto = ''; sucios.add(pc); return; }
      nuevos.push({ codigo: cod ? (usados[codeKey_(cod)] = 1, cod) : codigoLibre('?CAM-' + claveInv_(inv).slice(0, 18)), nombre: inv, categoria: 'MATERIA PRIMA', unidad: 'KG', precio: '', orden: orden++, activo: true, seccion: sec, nombre_inv: inv }); res.creados++; return; }
    let p0 = viejo ? porInvViejo[claveInv_(viejo)] : null; if (esDestino(p0)) p0 = null;                    // producto con el nombre antiguo del inventario
    let p1 = (cod && porCod[codeKey_(cod)]) || porNom[claveInv_(inv)] || null;   // producto de Mi DTE: por código y si no por nombre
    if (!p1 && p0 && !cod) p1 = p0;                                              // sin código en Mi DTE: sigue siendo el mismo
    if (!p1) {
      if (!cod && !p0) { nuevos.push({ codigo: codigoLibre('?' + claveInv_(inv).slice(0, 18)), nombre: inv, categoria: sec === 'TERMINADOS' ? 'PROPIOS' : sec, unidad: sec === 'TERMINADOS' ? 'KG' : 'UN', precio: '', orden: orden++, activo: true, seccion: sec, nombre_inv: inv }); res.creados++; return; }
      const nuevoP = { codigo: cod, nombre: inv, categoria: p0 ? p0.categoria : (sec === 'TERMINADOS' ? 'PROPIOS' : sec), unidad: p0 ? p0.unidad : (sec === 'TERMINADOS' ? 'KG' : 'UN'), precio: p0 ? p0.precio : '', orden: p0 ? p0.orden : orden++, activo: true, seccion: sec, nombre_inv: inv };
      nuevos.push(nuevoP); usados[codeKey_(cod)] = 1; res.creados++; p1 = nuevoP;
    }
    if (p0 && p0 !== p1 && codeKey_(p0.codigo) !== codeKey_(p1.codigo)) {            // traspasa lo guardado del producto antiguo al de Mi DTE
      mapa[codeKey_(p0.codigo)] = p1.codigo; res.traspasados++;
      if (p1._row) { if (p1.categoria === 'REVISAR' || !p1.categoria) p1.categoria = p0.categoria; p1.unidad = p0.unidad || p1.unidad; if (!p1.precio) p1.precio = p0.precio; }
      p0.inv_oculto = true; p0.seccion = p0.seccion || sec; sucios.add(p0); }
    if (p1._row) {
      if (cod && /^\?/.test(String(p1.codigo)) && !porCod[codeKey_(cod)]) { mapa[codeKey_(p1.codigo)] = cod; p1.codigo = cod; porCod[codeKey_(cod)] = p1; }   // v333: toma el código de Mi DTE
      p1.seccion = sec; p1.nombre_inv = inv; p1.nombre = inv; p1.nombre_vis = ''; p1.activo = true; if (invOculto_(p1)) p1.inv_oculto = '';   // v333: también lo reactiva (27 productos de la nómina estaban con activo=false y no salían)
      sucios.add(p1); }
  });
  updateRows_('PRODUCTOS', Array.from(sucios));
  if (Object.keys(mapa).length) res.filas = remapCodigos_(mapa);
  append_('PRODUCTOS', nuevos);
  MEMO_.PRODUCTOS = null;
  return res;
}

/** Unidad en que el inventario lleva el producto (como la planilla): terminados en unidades salvo longanizas, paté y costillar (kilos). */
function unidadInv_(p) {
  if (p.seccion === 'TERMINADOS') return CFG.INV_EN_KILOS.some(n => claveInv_(n) === claveInv_(p.nombre_inv || p.nombre)) ? 'KG' : 'UN';
  if (p.seccion === 'CONGELADOS' && CFG.INV_EN_KILOS.some(n => claveInv_(n) === claveInv_(p.nombre_inv || p.nombre))) return 'KG';   // v227: cárnicos en kilos
  if (p.seccion === 'CAMARA') return 'UN';   // v212: la cámara se lleva en unidades SOLO en el inventario (el producto sigue en KG)
  return (SECCIONES_INV.find(x => x[0] === p.seccion) || [])[2] || p.unidad || 'UN';
}
function asegurarColsProductosRaw_() {
  if (MEMO_.__cp) return; MEMO_.__cp = true;
  const sh = SpreadsheetApp.getActive().getSheetByName('PRODUCTOS'); if (!sh) return;
  const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0], need = SCHEMA.PRODUCTOS;
  if (sh.getMaxColumns() < need.length) sh.insertColumnsAfter(sh.getMaxColumns(), need.length - sh.getMaxColumns());
  let hecho = false;
  need.forEach((c, i) => { if (h[i] !== c) { sh.getRange(1, i + 1).setValue(c).setFontWeight('bold'); hecho = true; } });
  if (hecho) { MEMO_.PRODUCTOS = null; SLICE_ = {}; try { CacheService.getScriptCache().remove('tbl_PRODUCTOS'); } catch (e) {} }
}
const invOculto_ = p => p.inv_oculto === true || String(p.inv_oculto).toUpperCase() === 'TRUE';
function productosInv_(conOcultos) {
  const orden = {}; INV_ITEMS.forEach((x, i) => orden[x[0] + '|' + claveInv_(x[1])] = i * 10);
  const noVig = p => CFG.NO_VIGENTES.some(n => claveInv_(n) === claveInv_(p.nombre_inv || p.nombre));
  return read_('PRODUCTOS').filter(p => p.seccion && String(p.activo).toUpperCase() !== 'FALSE' && (conOcultos || (!invOculto_(p) && !noVig(p))))
    .map(p => { const k = p.seccion + '|' + claveInv_(p.nombre_inv || p.nombre);
      return { codigo: codeKey_(p.codigo), nombre: p.nombre_vis ? String(p.nombre_vis) : nombreVis_(p.nombre_inv || p.nombre), seccion: p.seccion, unidad: unidadInv_(p), unidadVenta: p.unidad, kgUn: kgUnidad_(p), pack: packDe_(p), modo: modoDe_(p), oculto: invOculto_(p),
        orden: p.orden_inv !== '' && p.orden_inv !== undefined && p.orden_inv !== null ? num_(p.orden_inv) : (orden[k] !== undefined ? orden[k] : 5000 + num_(p.orden)) }; })
    .sort((a, b) => a.orden - b.orden);
}

/** Columnas de salida por sección (editables por el bodeguero). SUPERMERCADO siempre va al final y no se quita. */
function invDestinos_() {
  let g = {}; try { g = JSON.parse(PropertiesService.getScriptProperties().getProperty('INV_DEST') || '{}'); } catch (e) {}
  const o = {}; ['TERMINADOS', 'CONGELADOS', 'LAMINADOS'].forEach(sec => { o[sec] = (Array.isArray(g[sec]) ? g[sec] : CFG.DEST_SECCION[sec]).filter(x => x !== 'SUPERMERCADO'); });
  return o;
}
const invSello_ = () => String(PropertiesService.getScriptProperties().getProperty('INV_DEST_V') || '0');
const ROLES_INV_ = ['BODEGA', 'RENDICION', 'SUPERVISOR'];
/** v318: DIAGNÓSTICO (solo desde el editor de Apps Script: elegir «diagnostico» y Ejecutar; no escribe nada). Mide cuánto tarda cada paso del arranque y dice si el candado está tomado. */
function diagnostico() {
  const t0 = Date.now(), lap = (txt, t) => Logger.log(txt + ': ' + (Date.now() - t) + ' ms');
  MEMO_ = {}; SLICE_ = {}; VER_ = {}; TOCADAS_ = {}; ALIAS_ = null;
  let t = Date.now(); const ss = SpreadsheetApp.getActive(); lap('abrir la planilla', t);
  const props = PropertiesService.getScriptProperties();
  Logger.log('NOMINA_INV guardada = ' + props.getProperty('NOMINA_INV') + ' (la del script es ' + NOMINA_INV_ + ')');
  t = Date.now(); const lock = LockService.getScriptLock(); const tomado = lock.tryLock(2000); lap('candado (tryLock 2 s)', t);
  Logger.log(tomado ? 'Candado LIBRE' : 'Candado TOMADO por otra ejecución (por eso todo espera)'); if (tomado) lock.releaseLock();
  ['USUARIOS', 'PRODUCTOS', 'SESIONES', 'DOCUMENTOS', 'PAGOS', 'DESPACHO', 'INVENTARIO_MOV'].forEach(n => {
    t = Date.now(); let k = '?'; try { MEMO_ = {}; CacheService.getScriptCache().remove('tbl_' + n); k = read_(n).length; } catch (e) { k = 'ERROR ' + e; } lap('leer ' + n + ' (' + k + ' filas)', t);
  });
  t = Date.now(); try { MEMO_ = {}; const p = read_('PRODUCTOS').filter(x => String(x.activo).toUpperCase() !== 'FALSE' && vigente_(x)).sort((a, b) => despPos_(a).o - despPos_(b).o).map(x => ({ n: nombreVis_(x.nombre), c: categoriaDe_(x), u: unidadInv_(x), k: kgUnidad_(x), p: packDe_(x) })); lap('armar catálogo (' + p.length + ' productos)', t); } catch (e) { Logger.log('ERROR armando catálogo: ' + e + ' ' + (e.stack || '')); }
  Logger.log('Disparadores: ' + ScriptApp.getProjectTriggers().map(x => x.getHandlerFunction()).join(', '));
  Logger.log('TOTAL diagnóstico: ' + (Date.now() - t0) + ' ms');
}
const NOMINA_INV_ = 'v14';   // v313: nombres y códigos de Mi DTE
/** Deja los productos como la nómina del bodeguero (INV_ITEMS): crea los que faltan, ordena y oculta (sin borrar) los que ya no están. Se corre sola una vez. */
function aplicarNominaInventario(token) {
  auth_(token, ROLES_INV_);
  return withLock_(() => nominaAplicar_(false));
}
/** v332: lo que hace la migración, también ejecutable desde el editor (aplicarNominaAhora) para forzarla y ver el resultado en el registro. */
function nominaAplicar_(forzar) {
  {
    const props = PropertiesService.getScriptProperties();
    if (!forzar && props.getProperty('NOMINA_INV') === NOMINA_INV_) return { ok: true, yaAplicada: true };
    asegurarColsProductos_(); prepararProductosInventario_(); MEMO_.PRODUCTOS = null;
    const pos = {}; INV_ITEMS.forEach(([sec, inv], i) => pos[sec + '|' + claveInv_(inv)] = i * 10);
    let ocultos = 0; const cambiados = [];
    read_('PRODUCTOS').forEach(p => { if (!p.seccion) return;
      const k = pos[p.seccion + '|' + claveInv_(p.nombre_inv || p.nombre)], oculto = k === undefined;
      const ord = oculto ? 5000 + num_(p.orden) : k;
      if (String(p.orden_inv) === String(ord) && invOculto_(p) === oculto) return;
      p.orden_inv = ord; p.inv_oculto = oculto ? true : ''; if (oculto) ocultos++; cambiados.push(p); });
    updateRows_('PRODUCTOS', cambiados);
    props.setProperty('NOMINA_INV', NOMINA_INV_); props.setProperty('INV_DEST_V', String(Date.now()));
    invalidarTodo_();
    return { ok: true, ocultos };
  }
}
/** v332: EDITOR. Fuerza la migración de la nómina (aunque ya figure aplicada) y deja en el registro qué productos de la nómina quedaron visibles. Ver → Registros. */
function aplicarNominaAhora() {
  const r = withLock_(() => nominaAplicar_(true)); Logger.log('Migración: ' + JSON.stringify(r)); diagnosticoProductos();
}
/** v332: EDITOR (no escribe). Para cada producto de INV_ITEMS dice si existe en PRODUCTOS, su sección, si está oculto y su código. Ver → Registros. */
function diagnosticoProductos() {
  MEMO_.PRODUCTOS = null; try { CacheService.getScriptCache().remove('tbl_PRODUCTOS'); } catch (e) {}
  const prods = read_('PRODUCTOS'); let mal = 0;
  INV_ITEMS.forEach(([sec, inv, cod]) => {
    const hit = prods.filter(p => (cod && codeKey_(p.codigo) === codeKey_(cod)) || claveInv_(p.nombre_inv || p.nombre) === claveInv_(inv));
    const ok = hit.some(p => p.seccion === sec && !invOculto_(p) && String(p.activo).toUpperCase() !== 'FALSE');
    if (!ok) { mal++; Logger.log('✗ ' + sec + ' | ' + inv + ' | ' + cod + ' → ' + (hit.length ? hit.map(p => '[' + p.codigo + ' «' + p.nombre + '» sec=' + p.seccion + ' oculto=' + p.inv_oculto + ' activo=' + p.activo + ']').join(' ') : 'NO EXISTE en PRODUCTOS')); }
  });
  Logger.log('Productos de la nómina: ' + INV_ITEMS.length + ' · con problema: ' + mal);
  prods.filter(p => /POLLO|PECHUG|FILET/i.test(p.nombre + ' ' + p.nombre_inv)).forEach(p => Logger.log('· ' + p.codigo + ' «' + p.nombre + '» / inv «' + p.nombre_inv + '» sec=' + p.seccion + ' oculto=' + p.inv_oculto + ' activo=' + p.activo));
}
/** Lo que el bodeguero puede cambiar de la planilla: productos (nombre, sección, orden, oculto) y columnas de salida por sección. */
function getConfigInventario(token) {
  auth_(token, ROLES_INV_);
  return { secciones: SECCIONES_INV.map(x => ({ id: x[0], nombre: x[1] })), destinos: invDestinos_(), distribuidores: CFG.DISTRIBUIDORES,
    productos: productosInv_(true).map(p => ({ codigo: p.codigo, nombre: p.nombre, seccion: p.seccion, unidad: p.unidad, oculto: p.oculto })) };
}
/** cfg: {productos:[{codigo, nombre, seccion, oculto}] en el orden deseado, destinos:{SECCION:[nombres]}} */
function guardarConfigInventario(token, cfg) {
  auth_(token, ROLES_INV_); cfg = cfg || {};
  return withLock_(() => {
    asegurarColsProductos_();
    const por = {}; read_('PRODUCTOS').forEach(p => por[codeKey_(p.codigo)] = p);
    const seq = {}, vistos = {};
    (cfg.productos || []).forEach(x => { const p = por[codeKey_(x.codigo)]; if (!p || !p.seccion) return;
      const sec = SECCIONES_INV.some(q => q[0] === x.seccion) ? x.seccion : p.seccion, nom = normTxt_(x.nombre);
      const clave = sec + '|' + claveInv_(nom || p.nombre_inv || p.nombre); if (vistos[clave]) throw new Error('«' + (nom || p.nombre_inv) + '» está repetido en la sección ' + sec + '.'); vistos[clave] = 1;
      const nuevo = { nombre_inv: nom || p.nombre_inv || p.nombre, seccion: sec, inv_oculto: x.oculto ? true : '', orden_inv: (seq[sec] = (seq[sec] || 0) + 1) * 10 };
      // v245: si el bodeguero cambió el nombre que ve, queda como nombre visible (Despacho, Inventario); el nombre de venta (Mi DTE) no se toca
      const actual = p.nombre_vis ? String(p.nombre_vis) : nombreVis_(p.nombre_inv || p.nombre);
      if (nom && claveInv_(nom) !== claveInv_(actual)) { nuevo.nombre_vis = nom; nuevo.nombre_inv = nom; }
      if (p.nombre_inv === nuevo.nombre_inv && String(p.nombre_vis || '') === String(nuevo.nombre_vis !== undefined ? nuevo.nombre_vis : (p.nombre_vis || '')) && p.seccion === sec && invOculto_(p) === !!x.oculto && String(p.orden_inv) === String(nuevo.orden_inv)) return;
      updateRow_('PRODUCTOS', p._row, Object.assign(p, nuevo)); });
    const dest = {}; ['TERMINADOS', 'CONGELADOS', 'LAMINADOS'].forEach(sec => { const v = ((cfg.destinos || {})[sec] || invDestinos_()[sec]).map(normTxt_).filter(x => x && x !== 'SUPERMERCADO');
      dest[sec] = v.filter((x, i) => v.indexOf(x) === i); });
    const props = PropertiesService.getScriptProperties(); props.setProperty('INV_DEST', JSON.stringify(dest)); props.setProperty('INV_DEST_V', String(Date.now()));
    limpiarCache_('PRODUCTOS');
    return { ok: true };
  });
}

const r3_ = x => Math.round(x * 1000) / 1000;

/** Calcula el inventario de un día para todos los productos (recorre la historia desde el último saldo o conteo). */
/** Destino de inventario de una fila de DESPACHO que no es de un vendedor: 'DIST:NOMBRE' (distribuidor), SALA, CONSUMO, supermercados. '' = vendedor normal. */
function destinoDesp_(v) {
  v = String(v || '');
  if (v.indexOf('DIST:') === 0) return v.slice(5).toUpperCase();
  return CFG.DESTINO_DE_VENDEDOR[v] || '';
}
function inventarioDia_(fecha) {
  const prods = productosInv_();
  const vend = vendedores_(), colVend = vend.filter(v => !CFG.DESTINO_DE_VENDEDOR[v.usuario]).map(v => v.usuario);
  const movs = read_('INVENTARIO_MOV').filter(m => m.fecha <= fecha);
  const desp = read_('DESPACHO').filter(d => d.fecha <= fecha);
  // por producto → por fecha
  const dia = {};
  const D = (c, f) => { const k = c + '|' + f; return dia[k] = dia[k] || { saldo: null, ingreso: 0, ingreso2: 0, cuad: 0, salVend: {}, retVend: {}, otras: {}, otrasMan: {}, conteo: null }; };
  const fechas = {};
  movs.forEach(m => { const c = codeKey_(m.codigo), x = D(c, m.fecha), q = num_(m.cantidad); fechas[m.fecha] = 1;
    if (m.tipo === 'SALDO_INICIAL') x.saldo = q;
    else if (m.tipo === 'INGRESO') { if (String(m.destino) === 'FAB2') x.ingreso2 += q; else if (String(m.destino) === 'CUAD') x.cuad += q; else x.ingreso += q; }
    else if (m.tipo === 'SALIDA') { x.otras[m.destino] = (x.otras[m.destino] || 0) + q; x.otrasMan[m.destino] = (x.otrasMan[m.destino] || 0) + q; }
    else if (m.tipo === 'CONTEO') x.conteo = q; });
  const pm = {}; prods.forEach(p => pm[p.codigo] = p);
  desp.forEach(d => { const c = codeKey_(d.codigo), x = D(c, d.fecha); fechas[d.fecha] = 1;
    let sal = num_(d.salida), ret = num_(d.retorno); const pr = pm[c];
    if (pr && pr.unidad === 'UN' && pr.unidadVenta !== 'UN') {      // el inventario cuenta unidades y el despacho se pesa en kilos: se usan SOLO las unidades anotadas (sin anotar = 0; no se estima dividiendo kilos)
      const est = (un, kg) => un !== undefined && un !== '' && un !== null ? num_(un) : 0;
      sal = est(d.salida_un, sal); ret = est(d.retorno_un, ret); }
    if (pr && pr.unidad === 'UN') {      // v348: lo que se cuenta en unidades no lleva decimales. Si llega un valor con decimales son kilos (jamón ahumado: 8,2 kg → 3 un) y se convierte con los kilos por unidad
      const aUn = v => v === Math.round(v) ? v : (pr.kgUn > 0 ? Math.round(v / pr.kgUn) : Math.round(v));
      sal = aUn(sal); ret = aUn(ret); }
    const dest = destinoDesp_(d.vendedor);
    if (dest) { x.otras[dest] = (x.otras[dest] || 0) + sal - ret; return; }
    x.salVend[d.vendedor] = (x.salVend[d.vendedor] || 0) + sal;
    x.retVend[d.vendedor] = (x.retVend[d.vendedor] || 0) + ret; });
  const orden = Object.keys(fechas).filter(f => f < fecha).sort();
  const sum = o => Object.keys(o).reduce((a, k) => a + o[k], 0);
  const cierre = x => { // devuelve [teórico, final] de un día dado su inicial
    return ini => { const t = ini - sum(x.salVend) - sum(x.otras) + x.ingreso + x.ingreso2 + x.cuad + sum(x.retVend); return [t, x.conteo !== null ? x.conteo : t]; };
  };
  const filas = prods.map(p => {
    let stock = 0, conHistoria = false;
    orden.forEach(f => { const x = dia[p.codigo + '|' + f]; if (!x) return;
      conHistoria = true;
      const ini = x.saldo !== null ? x.saldo : stock;
      stock = cierre(x)(ini)[1]; });
    const x = dia[p.codigo + '|' + fecha] || D(p.codigo, fecha);
    const inicial = x.saldo !== null ? x.saldo : stock;
    const [teorico, final] = cierre(x)(inicial);
    return Object.assign({}, p, { inicial: r3_(inicial), inicialManual: x.saldo !== null, conHistoria: conHistoria || x.saldo !== null,
      salVend: x.salVend, retVend: x.retVend, otras: x.otras, otrasManual: x.otrasMan, ingreso: r3_(x.ingreso), ingreso2: r3_(x.ingreso2), cuad: r3_(x.cuad), conteo: x.conteo,
      teorico: r3_(teorico), final: r3_(final), ajuste: x.conteo !== null ? r3_(x.conteo - teorico) : 0 });
  });
  return { fecha, vendedores: colVend.map(u => ({ usuario: u, nombre: (vend.find(v => v.usuario === u) || {}).nombre || u })),
    destinos: CFG.DESTINOS, destinosSec: invDestinos_(), distribuidores: CFG.DISTRIBUIDORES, secciones: SECCIONES_INV.map(x => ({ id: x[0], nombre: x[1] })), filas };
}

function getInventario(token, fecha) {
  const u = auth_(token, ['BODEGA','RENDICION','SUPERVISOR','GERENCIA','STOCK']);
  let r = conCache_('inv|' + fecha + '|' + invSello_(), ['INVENTARIO_MOV', 'DESPACHO', 'PRODUCTOS', 'USUARIOS'], () => inventarioDia_(fecha));
  if (u.rol === 'STOCK') {          // v217: consulta de stock, solo producto terminado y cámara de carnes
    const ok = { TERMINADOS: 1, CAMARA: 1 };
    r = Object.assign({}, r, { secciones: r.secciones.filter(x => ok[x.id]), filas: r.filas.filter(f => ok[f.seccion]) });
  }
  return Object.assign({}, r, { nominaPendiente: PropertiesService.getScriptProperties().getProperty('NOMINA_INV') !== NOMINA_INV_ });
}

/**
 * filas: [{codigo, inicial?, ingreso, otras:{destino: cantidad}, conteo}]  — reemplaza lo registrado ese día para esos productos.
 * inicial solo se guarda si viene informado (primer día o corrección del administrador).
 */
function guardarInventario(token, fecha, filas) {
  const u = auth_(token, ['BODEGA','RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const codigos = {}; filas.forEach(f => codigos[codeKey_(f.codigo)] = f);
    const quitar = read_('INVENTARIO_MOV').filter(m => m.fecha === fecha && codigos[codeKey_(m.codigo)] &&
      (m.tipo !== 'SALDO_INICIAL' || codigos[codeKey_(m.codigo)].inicial !== undefined)).map(m => m._row);
    deleteRows_('INVENTARIO_MOV', quitar);
    const nuevos = [], ts = now_();
    const add = (c, tipo, destino, q) => { if (q === '' || q === null || q === undefined || isNaN(num_(q))) return;
      if (tipo !== 'CONTEO' && tipo !== 'SALDO_INICIAL' && num_(q) === 0) return;
      nuevos.push({ key: [fecha, c, tipo, destino].join('|'), fecha, codigo: c, tipo, destino, cantidad: num_(q), obs: '', registrado_por: u.usuario, registrado: ts }); };
    filas.forEach(f => {
      const c = codeKey_(f.codigo);
      if (f.inicial !== undefined && f.inicial !== '') {
        if (u.rol === 'BODEGA' && inventarioDia_(fecha).filas.find(x => x.codigo === c && x.conHistoria && !x.inicialManual))
          throw new Error('El inventario inicial de ' + c + ' viene del día anterior. Si no calza, registra un conteo físico.');
        add(c, 'SALDO_INICIAL', '', f.inicial);
      }
      add(c, 'INGRESO', '', f.ingreso);
      add(c, 'INGRESO', 'FAB2', f.ingreso2);
      add(c, 'INGRESO', 'CUAD', f.cuad);       // v275: cuadratura de stock (+/−)
      Object.keys(f.otras || {}).forEach(d => add(c, 'SALIDA', normTxt_(d), f.otras[d]));
      add(c, 'CONTEO', '', f.conteo);
    });
    append_('INVENTARIO_MOV', nuevos);
    return inventarioDia_(fecha);
  });
}

function agregarProductoInv(token, p) {
  auth_(token, ['BODEGA','RENDICION','SUPERVISOR']);
  const sec = SECCIONES_INV.find(x => x[0] === p.seccion);
  if (!sec) throw new Error('Sección inválida.');
  const nombre = String(p.nombre || '').trim().toUpperCase();
  if (!nombre) throw new Error('Escribe el nombre del producto.');
  return withLock_(() => {
    const ex = read_('PRODUCTOS').find(x => x.seccion === p.seccion && claveInv_(x.nombre_inv || x.nombre) === claveInv_(nombre));
    asegurarColsProductos_();
    const fin = read_('PRODUCTOS').filter(x => x.seccion === p.seccion && x.orden_inv !== '').reduce((a, x) => Math.max(a, num_(x.orden_inv)), 0) + 10;
    if (ex) { ex.activo = true; ex.inv_oculto = ''; updateRow_('PRODUCTOS', ex._row, ex); return true; }
    const usados = {}; read_('PRODUCTOS').forEach(x => usados[codeKey_(x.codigo)] = 1);
    let codigo = (p.seccion === 'CAMARA' ? '?CAM-' : '?') + claveInv_(nombre).slice(0, 18), n = 2; const b0 = codigo;
    while (usados[codeKey_(codigo)]) codigo = b0 + n++;
    append_('PRODUCTOS', [{ codigo, nombre, categoria: p.seccion === 'CAMARA' ? 'MATERIA PRIMA' : p.seccion,
      unidad: p.unidad || sec[2], precio: '', orden: 900, activo: true, seccion: p.seccion, nombre_inv: nombre, orden_inv: fin, inv_oculto: '' }]);
    return true;
  });
}

/* ---------- planilla mensual de inventario, con el formato actual ---------- */

function carpetaInventario_() {
  if (CFG.INVENTARIO_FOLDER_ID) return DriveApp.getFolderById(CFG.INVENTARIO_FOLDER_ID);
  let base;
  base = carpetaBase_();
  return sub_(base, 'Inventario');
}
const MESES_ = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];

/** Crea o actualiza la hoja DD-MM del día en "INVENTARIO <MES> <AÑO>". */
function generarPlanillaInventario(token, fecha) {
  auth_(token, ['BODEGA','RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const [a, m, d] = fecha.split('-');
    const nombre = 'INVENTARIO ' + MESES_[Number(m) - 1] + ' ' + a;
    const carpeta = carpetaInventario_();
    const it = carpeta.getFilesByName(nombre);
    let ss;
    if (it.hasNext()) ss = SpreadsheetApp.openById(it.next().getId());
    else { ss = SpreadsheetApp.create(nombre); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
    const hoja = d + '-' + m;
    const vieja = ss.getSheetByName(hoja);
    // la hoja nueva se inserta en orden de fecha
    const hojas = ss.getSheets().map(h => h.getName()).filter(n => /^\d\d-\d\d$/.test(n) && n !== hoja);
    const pos = hojas.filter(n => n.split('-').reverse().join('') < m + d).length;
    // hoja del día anterior en el mismo archivo: el inicial se enlaza a su final, como en la planilla original
    const previa = hojas.filter(n => n.split('-').reverse().join('') < m + d).sort((x, y) => x.split('-').reverse().join('').localeCompare(y.split('-').reverse().join(''))).pop();
    const enlaces = previa ? mapaFinales_(ss.getSheetByName(previa)) : null;
    if (vieja) ss.deleteSheet(vieja);
    const sh = ss.insertSheet(hoja, pos);
    escribirHojaInventario_(sh, inventarioDia_(fecha), enlaces);
    // si ya existen días posteriores, se enlaza el siguiente a esta hoja (para que una corrección se arrastre)
    const siguiente = hojas.filter(n => n.split('-').reverse().join('') > m + d).sort((x, y) => x.split('-').reverse().join('').localeCompare(y.split('-').reverse().join('')))[0];
    if (siguiente) reenlazarInicial_(ss.getSheetByName(siguiente), mapaFinales_(sh));
    ['Hoja 1', 'Sheet1'].forEach(n => { const x = ss.getSheetByName(n); if (x && ss.getSheets().length > 1) ss.deleteSheet(x); });
    return { url: ss.getUrl() + '#gid=' + sh.getSheetId(), nombre, hoja };
  });
}

/** Lee una hoja de inventario y devuelve {hoja, celdas: {SECCION|clave producto: 'Y12'}} con la celda del final de cada producto. */
function mapaFinales_(sh) {
  const v = sh.getDataRange().getValues(), celdas = {};
  let sec = null, col = -1;
  v.forEach((row, i) => {
    const A = String(row[0] || '').trim().toUpperCase();
    const cabecera = t => row.map(x => String(x).trim().toUpperCase()).indexOf(t);
    if (A === 'PRODUCTOS') { sec = sec === null ? 'TERMINADOS' : sec === 'CAMARA' ? 'CONGELADOS' : 'LAMINADOS'; col = cabecera('INVENTARIO FINAL'); return; }
    if (A === 'CAMARA 1') { sec = 'CAMARA'; col = cabecera('STOCK FINAL'); return; }
    if (!A || !sec || col < 0 || A === 'FECHA' || A.indexOf('INVENTARIO DE') === 0) return;
    celdas[sec + '|' + claveInv_(A)] = colL_(col + 1) + (i + 1);
  });
  return { hoja: sh.getName(), celdas };
}
const refInicial_ = (enl, sec, nombre) => enl && enl.celdas[sec + '|' + claveInv_(nombre)] ? "='" + enl.hoja + "'!" + enl.celdas[sec + '|' + claveInv_(nombre)] : null;

/** Cambia la columna INVENTARIO INICIAL / STOCK INICIAL de una hoja existente para que apunte a la hoja anterior. */
function reenlazarInicial_(sh, enl) {
  const v = sh.getDataRange().getValues();
  let sec = null;
  v.forEach((row, i) => {
    const A = String(row[0] || '').trim().toUpperCase();
    if (A === 'PRODUCTOS') { sec = sec === null ? 'TERMINADOS' : sec === 'CAMARA' ? 'CONGELADOS' : 'LAMINADOS'; return; }
    if (A === 'CAMARA 1') { sec = 'CAMARA'; return; }
    if (!A || !sec || A === 'FECHA' || A.indexOf('INVENTARIO DE') === 0) return;
    const f = refInicial_(enl, sec, A);
    if (f) sh.getRange(i + 1, 2).setFormula(f);
  });
}

function escribirHojaInventario_(sh, inv, enlaces) {
  const rojo = '#FF0000', borde = SpreadsheetApp.BorderStyle.SOLID;
  const vend = inv.vendedores;
  const hayAjuste = inv.filas.some(f => f.conteo !== null && f.conteo !== undefined);
  const etiqueta = x => x === 'SUPERMERCADO' ? 'SALIDAS SUPERMERCADO' : x;
  const L = colL_;
  // v149: cada sección tiene sus propias columnas de salida (nómina del bodeguero) más lo que se haya usado ese día; supermercado al final
  const layout = sec => {
    const base = (inv.destinosSec && inv.destinosSec[sec]) || CFG.DEST_SECCION[sec] || [];
    const usados = {}; inv.filas.filter(f => f.seccion === sec).forEach(f => Object.keys(f.otras).forEach(k => { if (f.otras[k]) usados[k] = 1; }));
    const destinos = base.concat(Object.keys(usados).filter(x => base.indexOf(x) < 0 && x !== 'SUPERMERCADO'), ['SUPERMERCADO']);
    const head = ['PRODUCTOS', 'INVENTARIO INICIAL'].concat(vend.map(v => String(v.nombre).toUpperCase()), destinos.map(etiqueta),
      ['TOTAL SALIDA', 'TOTAL INICIAL - SALIDAS', 'INGRESO FABRICA'], vend.map(v => 'RETORNO ' + String(v.usuario).toUpperCase()),
      ['TOTAL RETORNO'], hayAjuste ? ['AJUSTE CONTEO'] : [], ['INVENTARIO FINAL']);
    const W = head.length, cSal0 = 3, cSal1 = 2 + vend.length + destinos.length, cTot = cSal1 + 1, cDif = cTot + 1, cIng = cDif + 1;
    const cRet0 = cIng + 1, cRet1 = cIng + vend.length, cTotR = cRet1 + 1, cAj = hayAjuste ? cTotR + 1 : 0;
    return { destinos, head, W, cSal0, cSal1, cTot, cDif, cIng, cRet0, cRet1, cTotR, cAj, cFin: W };
  };
  const W = Math.max(layout('TERMINADOS').W, layout('CONGELADOS').W, layout('LAMINADOS').W, 8);
  const g = [], ops = [];
  const fila = v => { const r = (v || []).slice(); while (r.length < W) r.push(''); g.push(r); return g.length; };
  const fechaD = new Date(inv.fecha + 'T12:00:00');
  let r = fila(['FECHA', fechaD]); ops.push([r, 1, 1, 2, x => x.setFontWeight('bold').setFontColor(rojo)]); ops.push([r, 2, 1, 1, x => x.setNumberFormat('dd-mm-yyyy')]);
  fila([]); fila([]);
  const v0 = x => x ? r3_(x) : '';
  const bloque = sec => {
    const Ly = layout(sec), Ws = Ly.W, destinos = Ly.destinos, filas = inv.filas.filter(f => f.seccion === sec);
    const h = fila(Ly.head); ops.push([h, 1, 1, Ws, x => x.setFontWeight('bold').setHorizontalAlignment('center').setWrap(true).setVerticalAlignment('middle')]);
    filas.forEach(f => {
      const n = g.length + 1;
      const row = [f.nombre, f.inicialManual ? f.inicial : (refInicial_(enlaces, sec, f.nombre) || f.inicial)]
        .concat(vend.map(v => v0(f.salVend[v.usuario])), destinos.map(dd => v0(f.otras[dd])),
          ['=SUM(' + L(Ly.cSal0) + n + ':' + L(Ly.cSal1) + n + ')', '=B' + n + '-' + L(Ly.cTot) + n, v0(r3_(f.ingreso + (f.ingreso2 || 0) + (f.cuad || 0)))],
          vend.map(v => v0(f.retVend[v.usuario])), ['=SUM(' + L(Ly.cRet0) + n + ':' + L(Ly.cRet1) + n + ')'],
          hayAjuste ? [f.conteo !== null && f.conteo !== undefined ? f.ajuste : ''] : [],
          ['=' + L(Ly.cDif) + n + '+' + L(Ly.cIng) + n + '+' + L(Ly.cTotR) + n + (hayAjuste ? '+' + L(Ly.cAj) + n : '')]);
      fila(row);
    });
    const ini = h + 1, fin = g.length;
    if (fin >= ini) {
      ops.push([ini, 2, fin - ini + 1, Ws - 1, x => x.setNumberFormat('0.00').setHorizontalAlignment('right')]);
      ops.push([ini, 2, fin - ini + 1, 1, x => x.setFontWeight('bold').setFontColor(rojo)]);
      ops.push([ini, Ly.cFin, fin - ini + 1, 1, x => x.setFontWeight('bold').setFontColor(rojo)]);
    }
    ops.push([h, 1, Math.max(fin, h) - h + 1, Ws, x => x.setBorder(true, true, true, true, true, true, '#000000', borde)]);
    fila([]);
  };
  bloque('TERMINADOS');
  // cámara de carnes
  r = fila(['INVENTARIO DE CARNES', fechaD]); ops.push([r, 1, 1, 2, x => x.setFontWeight('bold').setFontColor(rojo)]); ops.push([r, 2, 1, 1, x => x.setNumberFormat('dd-mm-yyyy')]);
  fila([]);
  const camH = ['CAMARA 1', 'STOCK INICIAL', 'SALIDA FABRICA', 'SALIDA VENDEDORES', 'INGRESO PRODUCTO'].concat(hayAjuste ? ['AJUSTE CONTEO'] : [], ['STOCK FINAL']);
  const hc = fila(camH); ops.push([hc, 1, 1, camH.length, x => x.setFontWeight('bold').setHorizontalAlignment('center').setWrap(true)]);
  inv.filas.filter(f => f.seccion === 'CAMARA').forEach(f => {
    const n = g.length + 1, sf = f.otras.FABRICA || 0, sv = f.otras.VENDEDORES || 0;
    fila([f.nombre, f.inicialManual ? f.inicial : (refInicial_(enlaces, 'CAMARA', f.nombre) || f.inicial), v0(sf), v0(sv), v0(r3_(f.ingreso + (f.ingreso2 || 0) + (f.cuad || 0)))].concat(hayAjuste ? [f.conteo !== null && f.conteo !== undefined ? f.ajuste : ''] : [],
      ['=B' + n + '-C' + n + '-D' + n + '+E' + n + (hayAjuste ? '+F' + n : '')]));
    ops.push([n, 2, 1, 1, x => x.setFontWeight('bold').setFontColor(rojo)]);
    ops.push([n, camH.length, 1, 1, x => x.setFontWeight('bold').setFontColor(rojo)]);
  });
  ops.push([hc, 1, g.length - hc + 1, camH.length, x => x.setBorder(true, true, true, true, true, true, '#000000', borde)]);
  fila([]);
  bloque('CONGELADOS');
  bloque('LAMINADOS');
  sh.getRange(1, 1, g.length, W).setValues(g);
  sh.getRange(1, 1, g.length, W).setFontFamily('Calibri').setFontSize(11);
  ops.forEach(o => o[4](sh.getRange(o[0], o[1], o[2], o[3])));
  sh.setColumnWidth(1, 150); for (let c = 2; c <= W; c++) sh.setColumnWidth(c, 78);
  sh.setFrozenColumns(1);
}

/**
 * Carga única, desde el editor de Apps Script: toma el INVENTARIO FINAL de una hoja de la planilla actual
 * (ej. "INVENTARIO SEPTIEMBRE", hoja "25-09") y lo deja como inventario inicial del día en que parte la app.
 * Ejemplo: cargarSaldoDesdePlanilla('1oU6LF2pfHlrVIBJmL89XaeBrF1IKXuGZJZyQ0HDb5y0', '25-09', '2026-09-28')
 */
function cargarSaldoDesdePlanilla(idPlanilla, nombreHoja, fechaInicio) {
  prepararProductosInventario_();
  const sh = SpreadsheetApp.openById(idPlanilla).getSheetByName(nombreHoja);
  if (!sh) throw new Error('No existe la hoja ' + nombreHoja);
  const v = sh.getDataRange().getValues();
  const prods = read_('PRODUCTOS');
  const buscar = (sec, nombre) => prods.find(p => p.seccion === sec && claveInv_(p.nombre_inv || p.nombre) === claveInv_(nombre));
  let sec = null, colFin = -1; const saldos = {}, faltan = [];
  // en la planilla hay dos filas "CARNE MOLIDA": la primera es la de 10% y la segunda la de 5%
  const repetidos = { 'CARNE MOLIDA': ['CARNE MOLIDA 10', 'CARNE MOLIDA 5'] }, vistos = {};
  v.forEach(row => {
    const a = String(row[0] || '').trim(), A = a.toUpperCase();
    if (A === 'PRODUCTOS') { sec = sec === null ? 'TERMINADOS' : sec === 'CAMARA' ? 'CONGELADOS' : 'LAMINADOS';
      colFin = row.map(x => String(x).trim().toUpperCase()).indexOf('INVENTARIO FINAL'); return; }
    if (A === 'CAMARA 1') { sec = 'CAMARA'; colFin = row.map(x => String(x).trim().toUpperCase()).indexOf('STOCK FINAL'); return; }
    if (!a || !sec || colFin < 0 || A.indexOf('INVENTARIO DE') === 0 || A === 'FECHA') return;
    let nom = a;
    if (repetidos[A]) { vistos[A] = (vistos[A] || 0) + 1; nom = repetidos[A][Math.min(vistos[A], repetidos[A].length) - 1]; }
    const p = buscar(sec, nom);
    const q = num_(row[colFin]);
    if (!p) { faltan.push(sec + ': ' + a); return; }
    saldos[codeKey_(p.codigo)] = (saldos[codeKey_(p.codigo)] || 0) + q;   // filas repetidas (ej. CARNE MOLIDA) se suman
  });
  deleteRows_('INVENTARIO_MOV', read_('INVENTARIO_MOV').filter(m => m.fecha === fechaInicio && m.tipo === 'SALDO_INICIAL').map(m => m._row));
  append_('INVENTARIO_MOV', Object.keys(saldos).map(c => ({ key: [fechaInicio, c, 'SALDO_INICIAL', ''].join('|'), fecha: fechaInicio, codigo: c,
    tipo: 'SALDO_INICIAL', destino: '', cantidad: r3_(saldos[c]), obs: 'Desde ' + nombreHoja, registrado_por: 'CARGA', registrado: now_() })));
  invalidarTodo_();
  Logger.log('Cargados ' + Object.keys(saldos).length + ' productos. No encontrados: ' + (faltan.join(' | ') || 'ninguno'));
  return { cargados: Object.keys(saldos).length, faltan };
}

/* ============================ SALDOS DE CLIENTES (CRÉDITO) ============================ */
// Deuda por cliente = facturas marcadas CREDITO en la rendición − pagos registrados en COBRANZA.
// Todo pago nuevo lleva folio y se descuenta de esa factura (el folio es obligatorio). Solo los registros antiguos sin folio, o el sobrante, se aplican a las facturas más antiguas del cliente.
// Lo que no se puede asociar a ninguna factura queda como "abono sin factura" del cliente.
function getSaldosClientes(token) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA']);
  return conCache_('saldos', ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'USUARIOS', 'CREDITOS_CARGA', 'CLIENTES', 'CHEQUES_ESTADO'], () => saldosClientes_());
}
/** v347: historial de créditos para la encargada: cada factura/boleta a crédito (pagadas y pendientes) con sus pagos, y la comparación
 *  con la planilla de control (CREDITOS_CARGA). Solo lectura, sale de lo mismo que Saldos de clientes. */
function historialCreditos(token) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA']);
  return conCache_('histcred', ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'USUARIOS', 'CREDITOS_CARGA', 'CLIENTES', 'CHEQUES_ESTADO'], () => historialCreditos_());
}
function historialCreditos_() {
  const r = conCache_('saldos', ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'USUARIOS', 'CREDITOS_CARGA', 'CLIENTES', 'CHEQUES_ESTADO'], () => saldosClientes_());
  const plan = {}; let cargado = '';
  read_('CREDITOS_CARGA').forEach(x => { plan[x.folio_key] = x; const c = x.cargado instanceof Date ? normFecha_(x.cargado) : String(x.cargado || ''); if (c > cargado) cargado = c; });
  const filas = [], vistos = {};
  const add = (lista, canal) => (lista || []).forEach(c => c.facturas.forEach(f => {
    const px = plan[f.folio_key]; vistos[f.folio_key] = 1;
    filas.push({ cliente: c.cliente, rut: c.rut, canal, folio_key: f.folio_key, tipo: f.tipo, folio: f.folio, fecha: f.fecha, dias: f.dias, vendedor: f.vendedorNombre,
      credito: Math.round(f.credito), pagado: Math.round(f.pagado), saldo: f.saldo, cheque: !!f.cheque, origen: f.origen === 'CARGA' ? 'CARGA' : 'APP',
      enPlanilla: !!px, montoPlanilla: px ? Math.round(num_(px.monto)) : 0, estadoPlanilla: px ? String(px.estado || '') : '', obs: f.obs || (px && px.obs) || '',
      pagos: (f.pagos || []).map(p => ({ fecha: p.fecha, monto: Math.round(p.monto), forma: p.forma })) });
  }));
  add(r.clientes, 'C'); add(r.supermercados, 'S'); add(r.distribuidores, 'D');
  // filas de la planilla que la app ya no ve como deuda (marcadas pagadas o cheque cobrado)
  const soloPlan = [];
  Object.keys(plan).forEach(k => { if (vistos[k]) return; const x = plan[k];
    soloPlan.push({ cliente: String(x.cliente_excel || ''), rut: x.rut || '', canal: 'C', folio_key: k, tipo: x.tipo, folio: String(x.folio), fecha: String(x.fecha), dias: 0, vendedor: String(x.vendedor || ''),
      credito: Math.round(num_(x.monto)), pagado: Math.round(num_(x.monto)), saldo: 0, cheque: false, origen: 'CARGA', enPlanilla: true, montoPlanilla: Math.round(num_(x.monto)),
      estadoPlanilla: String(x.estado || ''), obs: x.obs || '', pagos: [], soloPlanilla: true }); });
  const abonos = [r.clientes, r.supermercados, r.distribuidores].reduce((a, l) => a + (l || []).reduce((b, c) => b + c.abonos.reduce((d, x) => d + x.monto, 0), 0), 0);
  const enP = filas.filter(f => f.enPlanilla).concat(soloPlan);
  const plAbierta = enP.filter(f => String(f.estadoPlanilla) !== 'PAGADO');
  return { hoy: r.hoy, cargado, filas: filas.concat(soloPlan), abonos,
    planilla: { documentos: plAbierta.length, monto: plAbierta.reduce((a, f) => a + f.montoPlanilla, 0), saldoApp: plAbierta.reduce((a, f) => a + f.saldo, 0) } };
}

function saldosClientes_() {
  const docs = {}; read_('DOCUMENTOS').forEach(d => docs[d.folio_key] = d);
  const nombres = {}; vendedores_().forEach(v => nombres[v.usuario] = v.nombre);
  const hoy = hoy_(), dias = f => Math.max(0, Math.round((new Date(hoy + 'T12:00:00') - new Date(String(f) + 'T12:00:00')) / 864e5));
  const clientes = {};
  const clave = (rut, nom) => rut ? 'R' + String(rut).replace(/[^0-9kK]/g, '').toUpperCase() : 'N' + normTxt_(nom);
  const maestro = {}, aliasRut = {};
  read_('CLIENTES').forEach(c => { const k = rutNorm_(c.rut); if (!k) return; maestro[k] = c; lista_p_(c.alias).forEach(a => aliasRut[a] = k); aliasRut[normTxt_(c.razon_social)] = k; });
  const cli = (rut, nom) => { if (!rut) rut = aliasRut[normTxt_(nom)] || '';
    const k = clave(rut, nom), mc = rut ? maestro[rutNorm_(rut)] : null;
    return clientes[k] = clientes[k] || { clave: k, cliente: String((mc && mc.razon_social) || nom || 'SIN NOMBRE').trim(), rut: mc ? mc.rut : (rut ? rutFmt_(rut) : ''),
      condicion: mc ? num_(mc.condicion) : 0, facturas: [], abonos: [], vendedores: {} }; };
  // 1) facturas a crédito
  const cred = {};
  read_('PAGOS').filter(p => p.forma === 'CREDITO').forEach(p => cred[p.folio_key] = (cred[p.folio_key] || 0) + num_(p.monto));
  // v107: un cheque de venta sigue siendo deuda hasta marcarlo COBRADO (PROTESTADO sigue como deuda)
  const estCh = {}; read_('CHEQUES_ESTADO').forEach(e => estCh[e.clave] = String(e.estado));
  const conCheque = {};
  read_('PAGOS').filter(p => p.forma === 'CHEQUE' && estCh['V|' + p.id] !== 'COBRADO').forEach(p => { cred[p.folio_key] = (cred[p.folio_key] || 0) + num_(p.monto); conCheque[p.folio_key] = 1; });
  // v192: lo facturado a un supermercado es crédito desde que se importa (no se rinde ni se detalla). La nota de crédito baja la deuda.
  const superNC = [];
  read_('DOCUMENTOS').forEach(d => {
    const cn = canalDeDoc_(d);
    if (esGuia_(d.tipo) || (cn !== 'SUPERMERCADOS' && cn !== 'DISTRIBUIDORES')) return;     // v260: distribuidores igual que supermercados
    if (/cr[eé]dito/i.test(String(d.tipo))) { superNC.push(d); return; }
    if (!(cred[d.folio_key] > 0)) cred[d.folio_key] = num_(d.total);
  });
  const porFolio = {}, porKey = {};
  // v345: folio comparable (solo dígitos, sin ceros a la izquierda ni «.0»): lo que escribe el vendedor y el folio del documento calzan aunque difieran en formato
  const fNorm = f => String(f == null ? '' : f).trim().replace(/\.0+$/, '').replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
  Object.keys(cred).forEach(fk => {
    const d = docs[fk]; if (!d || cred[fk] <= 0) return;
    const c = cli(d.rut, d.cliente);
    const f = { folio_key: fk, fecha: d.fecha, tipo: d.tipo, folio: String(d.folio), total: num_(d.total), credito: cred[fk], pagado: 0, cheque: !!conCheque[fk],
      vendedor: d.vendedor, vendedorNombre: nombres[d.vendedor] || d.vendedor, pagos: [] };
    c.facturas.push(f); c.vendedores[f.vendedorNombre] = 1; porKey[fk] = { c, f };          // v345: también las ventas a crédito de la app se enlazan por folio_key
    (porFolio[fNorm(d.folio)] = porFolio[fNorm(d.folio)] || []).push({ c, f });
  });
  // 1b) créditos cargados desde la planilla de control (saldo inicial), salvo los que ya están como crédito en la app
  const vNom = {}; vendedores_().forEach(v => vNom[normTxt_(v.nombre)] = v);
  const chEst = {}; read_('CHEQUES_ESTADO').forEach(e => chEst[e.clave] = String(e.estado));
  read_('CREDITOS_CARGA').forEach(x => {
    if (cred[x.folio_key] > 0 || String(x.estado) === 'PAGADO') return;
    const ce = chEst['P|' + x.folio_key]; if (ce === 'COBRADO') return;            // cheque cobrado: la deuda quedó pagada
    const c = cli(x.rut, x.cliente_excel), v = vNom[normTxt_(x.vendedor)];
    if (x.condicion && !c.condicion) c.condicion = num_(x.condicion);
    const f = { folio_key: x.folio_key, fecha: String(x.fecha), tipo: x.tipo, folio: String(x.folio), total: num_(x.monto), credito: num_(x.monto), pagado: 0,
      vendedor: v ? v.usuario : String(x.vendedor || '').trim(), vendedorNombre: v ? v.nombre : String(x.vendedor || '').trim(), pagos: [], origen: 'CARGA',
      cheque: String(x.estado) === 'CHEQUE' && ce !== 'PROTESTADO', metodo: x.metodo || '', obs: x.obs || '', recepcion: x.recepcion instanceof Date ? normFecha_(x.recepcion) : String(x.recepcion || '') };
    c.facturas.push(f); c.vendedores[f.vendedorNombre] = 1; porKey[x.folio_key] = { c, f };
    (porFolio[fNorm(x.folio)] = porFolio[fNorm(x.folio)] || []).push({ c, f });
  });
  const buscarCliente = nom => {
    const n = normTxt_(nom); if (!n) return null;
    if (aliasRut[n] && clientes['R' + aliasRut[n]]) return clientes['R' + aliasRut[n]];
    const lista = Object.keys(clientes).map(k => clientes[k]);
    return lista.find(c => normTxt_(c.cliente) === n) || lista.find(c => { const m = normTxt_(c.cliente); return m.indexOf(n) >= 0 || n.indexOf(m) >= 0; }) || null;
  };
  const aplicar = (f, monto, pago) => { const q = Math.min(monto, f.credito - f.pagado); if (q <= 0) return 0; f.pagado += q; f.pagos.push({ fecha: pago.fecha, monto: q, forma: pago.forma }); return q; };
  superNC.forEach(d => { const c = cli(d.rut, d.cliente), m = Math.abs(num_(d.total)); if (m > 0) c.abonos.push({ fecha: d.fecha, monto: Math.round(m), forma: 'NOTA_CREDITO', folio: String(d.folio) }); });
  // 2) pagos: primero los que traen folio, después el resto (en orden de fecha)
  const cobros = read_('COBRANZA').map(x => ({ fecha: x.fecha, cliente: x.cliente, rut: x.rut, folio: fNorm(x.folio), folio_key: x.folio_key || '', monto: num_(x.monto), forma: x.forma }))
    .sort((a, b) => (a.folio ? 0 : 1) - (b.folio ? 0 : 1) || String(a.fecha).localeCompare(String(b.fecha)));
  cobros.forEach(p => {
    let resto = p.monto, c = null;
    // v345: el cliente del pago se busca primero por RUT (antes solo por nombre y un pago a mano con el nombre escrito distinto no calzaba)
    const cp = (p.rut && clientes['R' + rutNorm_(p.rut)]) || buscarCliente(p.cliente);
    if (p.folio_key && porKey[p.folio_key]) { c = porKey[p.folio_key].c; resto -= aplicar(porKey[p.folio_key].f, resto, p); }
    else if (p.folio && porFolio[p.folio]) {
      const cands = porFolio[p.folio];
      const m = cands.find(x => cp === x.c && x.f.pagado < x.f.credito) || cands.find(x => x.f.pagado < x.f.credito) || cands[0];
      c = m.c; resto -= aplicar(m.f, resto, p);
    }
    c = c || cp;
    if (!c) return;                                  // pago de un cliente sin créditos registrados en la app: no afecta saldos
    c.facturas.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach(f => { if (resto > 0) resto -= aplicar(f, resto, p); });
    if (resto > 0.5) c.abonos.push({ fecha: p.fecha, monto: Math.round(resto), forma: p.forma, folio: p.folio });
    c.ultimoPago = !c.ultimoPago || p.fecha > c.ultimoPago ? p.fecha : c.ultimoPago;
  });
  // 3) resumen por cliente
  const lista = Object.keys(clientes).map(k => {
    const c = clientes[k];
    c.facturas.forEach(f => { f.saldo = Math.round(f.credito - f.pagado); f.dias = dias(f.fecha); });
    const pend = c.facturas.filter(f => f.saldo > 0).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    const abonos = c.abonos.reduce((a, x) => a + x.monto, 0);
    return { clave: c.clave, cliente: c.cliente, rut: c.rut, condicion: c.condicion || 0, vendedores: Object.keys(c.vendedores),
      deuda: pend.reduce((a, f) => a + f.saldo, 0) - abonos, abonos: c.abonos, pendientes: pend.length, diasMax: pend.length ? pend[0].dias : 0,
      ultimoPago: c.ultimoPago || '', facturas: c.facturas.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))) };
  }).sort((a, b) => b.deuda - a.deuda);
  // v192: los supermercados van aparte (crédito de supermercados): no entran en `clientes` ni en el total
  // v274: los créditos de la planilla de control traen el nombre como lo escribe la encargada y a veces sin RUT, así que además del RUT y la
  // razón social exacta se compara por palabras (todas las del nombre de la lista dentro del de la planilla, mín. 2) y por el vendedor que
  // trae la planilla («DISTRIBUIDOR», «SUPERMERCADO»).
  const listaTok = Object.keys(CLI_TIPO_).map(k => ({ t: CLI_TIPO_[k][0], w: normTxt_(CLI_TIPO_[k][1]).split(' ').filter(x => x.length > 2) })).filter(x => x.w.length >= 2);
  const tipoC = c => {
    const e = tipoCliente_({ rut: c.rut, cliente: c.cliente }); if (e) return e[0];
    const ws = normTxt_(c.cliente).split(' ').filter(Boolean);
    const f = listaTok.find(x => x.w.every(w => ws.indexOf(w) >= 0) || (ws.length >= 2 && ws.every(w => x.w.indexOf(w) >= 0)));
    if (f) return f.t;
    const vs = (c.vendedores || []).map(normTxt_).join(' ');
    return /\bSUPERMERCADOS?\b/.test(vs) ? 'S' : /\bDISTRIBUIDOR(ES|A)?\b/.test(vs) ? 'D' : '';
  };
  const sup = lista.filter(c => tipoC(c) === 'S').map(c => Object.assign(c, { supermercado: true }));
  const dist = lista.filter(c => tipoC(c) === 'D').map(c => Object.assign(c, { distribuidor: true })), resto = lista.filter(c => tipoC(c) !== 'S' && tipoC(c) !== 'D');
  return { hoy, clientes: resto, total: resto.reduce((a, c) => a + Math.max(0, c.deuda), 0), sinRut: resto.filter(c => !c.rut && c.deuda > 0).length,
    supermercados: sup, totalSuper: sup.reduce((a, c) => a + Math.max(0, c.deuda), 0),
    distribuidores: dist, totalDist: dist.reduce((a, c) => a + Math.max(0, c.deuda), 0) };
}

/* ============================ CLIENTES (RUT) Y LISTA DE CRÉDITOS ============================ */
// El RUT es lo que une todo: el nombre que vale es la razón social del DTE (la más reciente por RUT). Los nombres que usa la planilla
// de control de crédito quedan como "alias" del RUT.
const rutNorm_ = r => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const rutFmt_ = r => { const n = rutNorm_(r); if (n.length < 2) return n; return n.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + n.slice(-1); };
const lista_p_ = v => String(v || '').split('|').map(x => x.trim()).filter(String);

/** Pone al día la hoja CLIENTES con los documentos del DTE: razón social por RUT. Solo guarda cambios. */
function actualizarClientes_(docs) {
  const nuevos = [], ahora = now_(), cambios = {};
  const ex = {}; read_('CLIENTES').forEach(c => ex[rutNorm_(c.rut)] = c);
  docs.slice().sort((a, b) => String(a.fecha) < String(b.fecha) ? -1 : 1).forEach(d => {
    const k = rutNorm_(d.rut); if (k.length < 7 || !String(d.cliente || '').trim()) return;
    const nom = String(d.cliente).trim(), c = ex[k];
    if (!c) { const o = { rut: rutFmt_(k), razon_social: nom, condicion: '', vendedor: '', alias: '', actualizado: ahora }; nuevos.push(o); ex[k] = o; }
    else if (c.razon_social !== nom) { c.razon_social = nom; c.actualizado = ahora; if (c._row) cambios[c._row] = c; }
  });
  Object.keys(cambios).slice(0, 60).forEach(r => updateRow_('CLIENTES', Number(r), cambios[r]));      // cambios de nombre: pocos; si fueran muchos, se actualizan en la siguiente importación
  if (nuevos.length) append_('CLIENTES', nuevos);
}

const tipoDoc_ = t => /bol/i.test(String(t)) ? 'Boleta Electrónica' : 'Factura Electrónica';

/** Intenta poner RUT a los créditos cargados que no lo tienen: por folio en los documentos del DTE y por nombre (alias / razón social). */
function resolverRut_() {
  const docs = {}; read_('DOCUMENTOS').forEach(d => { if (rutNorm_(d.rut)) docs[d.folio_key] = d; });
  const cl = {}, alias = {};
  read_('CLIENTES').forEach(c => { const k = rutNorm_(c.rut); if (!k) return; cl[k] = c; alias[normTxt_(c.razon_social)] = k; lista_p_(c.alias).forEach(a => alias[a] = k); });
  const nuevosAlias = {}; let n = 0;
  const aprender = (x, k) => { const a = normTxt_(x.cliente_excel);        // el nombre de la planilla queda como alias del RUT
    if (a && alias[a] !== k) { alias[a] = k; (nuevosAlias[k] = nuevosAlias[k] || {})[a] = 1; } };
  read_('CREDITOS_CARGA').forEach(x => {
    if (rutNorm_(x.rut)) { if (cl[rutNorm_(x.rut)]) aprender(x, rutNorm_(x.rut)); return; }
    const d = docs[x.folio_key], porNombre = alias[normTxt_(x.cliente_excel)];
    const k = d ? rutNorm_(d.rut) : porNombre;
    if (!k) return;
    x.rut = rutFmt_(k); updateRow_('CREDITOS_CARGA', x._row, x); n++; aprender(x, k);
  });
  Object.keys(nuevosAlias).forEach(k => { const c = cl[k]; if (!c || !c._row) return;
    c.alias = lista_p_(c.alias).concat(Object.keys(nuevosAlias[k])).filter((v, i, a) => a.indexOf(v) === i).join('|'); updateRow_('CLIENTES', c._row, c); });
  return n;
}

// folios que no son un número ("P", "182-183"): la clave incluye al cliente para no confundir documentos distintos
const claveCredito_ = (tipo, folio, cliente) => folioKey_(tipo, /^\d+$/.test(folio) ? folio : folio + '·' + normTxt_(cliente).slice(0, 24));
/** filas: [{tipo, cliente, condicion, folio, fecha, monto, estado:'CREDITO'|'CHEQUE', vendedor, recepcion, metodo, obs}] (solo los documentos abiertos de la planilla) */
function cargarCreditos(token, filas) {
  const u = auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const ex = {}; read_('CREDITOS_CARGA').forEach(x => ex[x.folio_key] = x);
    const docs = {}; read_('DOCUMENTOS').forEach(d => docs[d.folio_key] = d);
    const nuevos = [], vistos = {}; let actualizados = 0, saltados = 0, duplicados = 0;
    (filas || []).forEach(f => {
      const tipo = tipoDoc_(f.tipo), folio = String(f.folio || '').trim(), monto = Math.round(num_(f.monto));
      if (!folio || !(monto > 0)) { saltados++; return; }
      // folios que no son un número ("P", "182-183"): la clave incluye al cliente para no confundir documentos distintos
      const key = claveCredito_(tipo, folio, f.cliente), d = docs[key];
      if (vistos[key]) { duplicados++; return; }          // el mismo documento dos veces en el archivo: vale el primero
      vistos[key] = true;
      const o = { folio_key: key, rut: d && rutNorm_(d.rut) ? rutFmt_(d.rut) : '', cliente_excel: String(f.cliente || '').trim(), tipo, folio, fecha: String(f.fecha || ''),
        monto, condicion: num_(f.condicion) || '', vendedor: String(f.vendedor || '').trim(), estado: f.estado === 'CHEQUE' ? 'CHEQUE' : 'CREDITO',
        recepcion: String(f.recepcion || '').slice(0, 10), metodo: String(f.metodo || ''), obs: String(f.obs || ''), cargado: now_() };
      const p = ex[key];
      if (p) { if (rutNorm_(p.rut)) o.rut = p.rut; if (String(p.estado) === 'PAGADO') return; o.cargado = p.cargado; updateRow_('CREDITOS_CARGA', p._row, o); actualizados++; }
      else { nuevos.push(o); ex[key] = o; }
    });
    if (nuevos.length) append_('CREDITOS_CARGA', nuevos);
    planillaSucia_();
    const resueltos = resolverRut_();
    const todos = read_('CREDITOS_CARGA'), sin = todos.filter(x => !rutNorm_(x.rut) && String(x.estado) !== 'PAGADO');
    return { nuevos: nuevos.length, actualizados, saltados, duplicados, conRut: todos.length - sin.length, sinRut: sin.length, resueltos, sinRutClientes: sinRutClientes_(sin) };
  });
}
function sinRutClientes_(sin) {
  const m = {};
  sin.forEach(x => { const k = normTxt_(x.cliente_excel); const o = m[k] = m[k] || { alias: k, cliente: x.cliente_excel, docs: 0, monto: 0 }; o.docs++; o.monto += num_(x.monto); });
  return Object.keys(m).map(k => m[k]).sort((a, b) => b.monto - a.monto);
}

/** Vincula a mano un nombre de la planilla con un RUT (queda como alias y se aplica a todos sus documentos). */
function vincularRut(token, alias, rut, razon) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  const k = rutNorm_(rut);
  if (k.length < 8) throw new Error('El RUT no parece válido.');
  return withLock_(() => {
    const a = normTxt_(alias); let c = read_('CLIENTES').find(x => rutNorm_(x.rut) === k);
    if (!c) { append_('CLIENTES', [{ rut: rutFmt_(k), razon_social: String(razon || alias).trim(), condicion: '', vendedor: '', alias: a, actualizado: now_() }]); }
    else { c.alias = lista_p_(c.alias).concat([a]).filter((v, i, z) => z.indexOf(v) === i).join('|'); updateRow_('CLIENTES', c._row, c); }
    let n = 0; read_('CREDITOS_CARGA').forEach(x => { if (!rutNorm_(x.rut) && normTxt_(x.cliente_excel) === a) { x.rut = rutFmt_(k); updateRow_('CREDITOS_CARGA', x._row, x); n++; } });
    return { documentos: n };
  });
}
function reintentarRut(token) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => { const n = resolverRut_(); const sin = read_('CREDITOS_CARGA').filter(x => !rutNorm_(x.rut) && String(x.estado) !== 'PAGADO');
    return { resueltos: n, sinRut: sin.length, sinRutClientes: sinRutClientes_(sin) }; });
}
// Clientes disponibles para vincular (razón social del DTE) — para el buscador de la pantalla
function listaClientesRut_() { return read_('CLIENTES').map(c => ({ rut: c.rut, razon: c.razon_social })); }

/** Lo que hay por cobrar, para la pantalla de Cobranza. El vendedor ve solo sus facturas. */
/** Lista de clientes (razón social del DTE) para elegir en vez de escribir el nombre. */
function listarClientes(token) {
  auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR','ADMIN']);
  return conCache_('clientes_lista', ['CLIENTES'], () => read_('CLIENTES').filter(c => String(c.razon_social || '').trim())
    .map(c => ({ rut: String(c.rut || ''), nombre: String(c.razon_social).trim() })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
}

function porCobrar(token) {
  const u = auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR']);
  const r = conCache_('saldos', ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'USUARIOS', 'CREDITOS_CARGA', 'CLIENTES', 'CHEQUES_ESTADO'], () => saldosClientes_());
  const out = [];
  r.clientes.concat(u.rol === 'VENDEDOR' ? [] : (r.supermercados || []).concat(r.distribuidores || [])).forEach(c => {
    const fs = c.facturas.filter(f => f.saldo > 0 && (u.rol !== 'VENDEDOR' || f.vendedor === u.usuario));
    if (!fs.length) return;
    out.push({ clave: c.clave, cliente: c.cliente, rut: c.rut, condicion: c.condicion, supermercado: !!c.supermercado, distribuidor: !!c.distribuidor, deuda: fs.reduce((a, f) => a + f.saldo, 0),
      facturas: fs.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).map(f => ({ folio_key: f.folio_key, tipo: f.tipo, folio: f.folio, fecha: f.fecha, saldo: f.saldo, total: f.credito,
        dias: f.dias, vendedor: f.vendedorNombre, cheque: !!f.cheque, venc: f.fecha && c.condicion ? sumarDias_(f.fecha, c.condicion) : '' })) });
  });
  return { hoy: r.hoy, clientes: out.sort((a, b) => a.cliente.localeCompare(b.cliente)) };
}
function sumarDias_(iso, n) { const d = new Date(String(iso) + 'T12:00:00'); d.setDate(d.getDate() + num_(n)); return Utilities.formatDate(d, 'America/Santiago', 'yyyy-MM-dd'); }

/** Registra un cobro de un cliente repartido entre sus facturas. items: [{folio_key, folio, monto}], pago: {forma, banco, cheque_numero, cheque_fecha, cheque_titular}, cli: {cliente, rut} */
function guardarCobro(token, fecha, cli, pago, items) {
  const u = auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR']);
  assertAbierta_(fecha);
  if (!items || !items.length) throw new Error('Elige al menos una factura.');
  // v135: `pago` puede ser una lista de formas {forma, monto, banco?, cheque…} (pago mixto) o un solo objeto (formato antiguo).
  const lista = Array.isArray(pago) ? pago : [pago];
  if (!lista.length) throw new Error('Indica cómo pagó.');
  const montos = items.map(i => { const m = Math.round(num_(i.monto)); if (!(m > 0)) throw new Error('Hay un monto en cero.'); return m; });
  const total = montos.reduce((a, b) => a + b, 0);
  const lineas = lista.map(p => {
    const forma = String((p || {}).forma || '');
    if (FORMAS.indexOf(forma) < 0 || forma === 'CREDITO' || forma === 'NOTA_CREDITO') throw new Error('Forma de pago no válida.');
    if ((forma === 'TRANSFERENCIA' || forma === 'DEP_EFECTIVO') && BANCOS.indexOf(p.banco) < 0) throw new Error('Indica el banco.');
    const m = lista.length === 1 ? total : Math.round(num_(p.monto));
    if (!(m > 0)) throw new Error('Hay un pago sin monto.');
    return { p, forma, resto: m, ch: forma === 'CHEQUE' ? datosCheque_(p) : {} };
  });
  if (lineas.reduce((a, l) => a + l.resto, 0) !== total) throw new Error('Los pagos no suman lo que se cobra (' + total + ').');
  return withLock_(() => {
    const vend = u.rol === 'VENDEDOR' ? u.usuario : String((lista[0] || {}).vendedor || '');
    const filas = [];
    items.forEach((i, k) => {                      // cada factura se reparte entre las formas de pago, en orden
      let falta = montos[k];
      lineas.forEach(l => {
        const m = Math.min(l.resto, falta); if (!(m > 0)) return; l.resto -= m; falta -= m;
        filas.push(Object.assign({ id: uid_(), fecha, vendedor: vend, cliente: String(cli.cliente || '').trim(), folio: String(i.folio || ''), folio_key: String(i.folio_key || ''), rut: String(cli.rut || ''),
          monto: m, forma: l.forma, banco: l.p.banco || '', referencia: l.forma === 'CHEQUE' ? 'Cheque N° ' + (l.ch.cheque_numero || '') : '',
          registrado_por: u.usuario, registrado: now_() }, l.ch));
      });
    });
    append_('COBRANZA', filas); planillaSucia_();
    return { id: filas[0].id, ids: filas.map(f => f.id), total };
  });
}

/** Planilla única de cuentas por cobrar: crédito + cheques en cartera, por RUT y con la razón social del DTE. */
function generarPlanillaPorCobrar(token) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const r = saldosClientes_(), hoy = r.hoy, ft = hoy.split('-').reverse().join('-');
    const nombre = 'Por cobrar ' + ft;
    const ss = SpreadsheetApp.create(nombre), file = DriveApp.getFileById(ss.getId());
    try {
      const root = carpetaBase_(), dest = sub_(root, 'Cuentas por cobrar');
      const prev = dest.getFilesByName(nombre); while (prev.hasNext()) prev.next().setTrashed(true);
      file.moveTo(dest);
    } catch (e) { /* queda en Mi unidad */ }
    const fx = iso => iso ? String(iso).split('-').reverse().join('-') : '';
    const cls = r.clientes.filter(c => c.deuda > 0 || c.facturas.some(f => f.saldo > 0));
    const pend = c => c.facturas.filter(f => f.saldo > 0);
    // 1) resumen por cliente
    const A = new Hoja_(ss, 'POR CLIENTE', 11); A.titulo('CUENTAS POR COBRAR ' + ft, 'Crédito y cheques en cartera, por RUT · razón social según el DTE · Cecinas Naranjo');
    A.tabla('', [{ h: 'RUT' }, { h: 'RAZÓN SOCIAL (DTE)' }, { h: 'VENDEDOR' }, { h: 'COND. (DÍAS)' }, { h: 'DOCS', sum: 1 }, { h: 'CRÉDITO', t: '$', sum: 1 }, { h: 'EN CHEQUE', t: '$', sum: 1 },
      { h: 'TOTAL', t: '$', sum: 1 }, { h: 'DÍAS MÁX.' }, { h: 'ÚLTIMO PAGO' }, { h: 'AVISO' }],
      cls.map(c => { const p = pend(c), ch = p.filter(f => f.cheque).reduce((a, f) => a + f.saldo, 0), tot = p.reduce((a, f) => a + f.saldo, 0);
        return [c.rut || 'SIN RUT', c.cliente, c.vendedores.join(', '), c.condicion || '', p.length, tot - ch, ch, tot, c.diasMax, fx(c.ultimoPago), c.rut ? '' : 'Falta RUT']; }));
    A.escribir([100, 300, 150, 80, 55, 100, 100, 100, 75, 95, 80]);
    // 2) detalle de documentos
    const B = new Hoja_(ss, 'DETALLE', 12); B.titulo('DETALLE DE DOCUMENTOS POR COBRAR ' + ft);
    const filas = [];
    cls.forEach(c => pend(c).forEach(f => filas.push([c.rut || 'SIN RUT', c.cliente, f.tipo.replace(' Electrónica', ''), Number(f.folio) || f.folio, fx(f.fecha),
      f.fecha && c.condicion ? fx(sumarDias_(f.fecha, c.condicion)) : '', f.dias, f.credito, f.saldo, f.vendedorNombre, f.cheque ? 'Cheque en cartera' : 'Crédito', f.obs || f.metodo || ''])));
    B.tabla('', [{ h: 'RUT' }, { h: 'RAZÓN SOCIAL (DTE)' }, { h: 'DOCUMENTO' }, { h: 'FOLIO' }, { h: 'FECHA' }, { h: 'VENCE' }, { h: 'DÍAS' }, { h: 'MONTO', t: '$', sum: 1 },
      { h: 'SALDO', t: '$', sum: 1 }, { h: 'VENDEDOR' }, { h: 'ESTADO' }, { h: 'OBSERVACIÓN' }], filas);
    B.escribir([100, 300, 80, 75, 85, 85, 55, 95, 95, 130, 120, 200]);
    // 3) cheques en cartera: los de la planilla de control (ya incluidos arriba) y los recibidos desde la app en los últimos 60 días
    const C = new Hoja_(ss, 'CHEQUES EN CARTERA', 10); C.titulo('CHEQUES EN CARTERA ' + ft, 'Cheques que se cobran en el banco: mientras no se cobren siguen siendo crédito');
    const ch = chequesTodos_().filter(x => x.estado === 'CARTERA').sort((p, q) => (p.fechaCheque || p.recibido || '').localeCompare(q.fechaCheque || q.recibido || ''))
      .map(x => [x.rut || 'SIN RUT', x.cliente, x.documento, x.monto, x.numero, x.banco, fx(x.recibido), fx(x.fechaCheque), x.origen, x.fechaCheque ? (x.aFecha ? 'A fecha' : 'Al día') : (x.obs || '')]);
    C.tabla('', [{ h: 'RUT' }, { h: 'RAZÓN SOCIAL (DTE)' }, { h: 'DOCUMENTO' }, { h: 'MONTO', t: '$', sum: 1 }, { h: 'N° CHEQUE' }, { h: 'BANCO' }, { h: 'RECIBIDO' }, { h: 'FECHA CHEQUE' }, { h: 'ORIGEN' }, { h: 'ESTADO' }], ch);
    C.escribir([100, 300, 130, 95, 85, 110, 85, 95, 150, 90]);
    try { ss.deleteSheet(ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1')); } catch (e) {}
    return { url: ss.getUrl(), clientes: cls.length, documentos: filas.length, total: filas.reduce((a, f) => a + f[8], 0) };
  });
}


/* ============================ PLANILLA ÚNICA DE CRÉDITOS ============================ */
// Un solo Google Sheets, siempre el mismo ("Cuentas por cobrar (planilla única)" en la carpeta Cuentas por cobrar). La app lo escribe (pagado y saldo al día)
// y también lo lee: lo que una persona edite en las filas ORIGEN = CARGA (RUT, cliente, fecha, monto, condición, vendedor, estado, observación) o las filas
// nuevas que agregue al final pasan a la app, al editar (disparador onEdit) o al presionar "Actualizar planilla". Las filas ORIGEN = APP son ventas a crédito
// registradas en la app: se ven pero se corrigen en la app.
const PLANILLA_NOMBRE_ = 'Cuentas por cobrar (planilla única)';
const PLANILLA_HOJA_ = 'POR COBRAR';
const PLANILLA_COLS_ = ['CLAVE', 'ORIGEN', 'RUT', 'CLIENTE', 'TIPO', 'FOLIO', 'FECHA (AAAA-MM-DD)', 'MONTO', 'PAGADO', 'SALDO', 'COND. (DÍAS)', 'VENDEDOR', 'ESTADO (CREDITO / CHEQUE / PAGADO)', 'OBSERVACIÓN', 'HUELLA'];
function planillaSucia_() { try { PropertiesService.getScriptProperties().setProperty('PLANILLA_SUCIA', '1'); } catch (e) {} }
function planillaCreditos_() {
  const props = PropertiesService.getScriptProperties(), id = props.getProperty('PLANILLA_CREDITOS_ID');
  if (id) { try { if (!DriveApp.getFileById(id).isTrashed()) return SpreadsheetApp.openById(id); } catch (e) {} }
  const dest = sub_(carpetaBase_(), 'Cuentas por cobrar');
  const it = dest.getFilesByName(PLANILLA_NOMBRE_); let ss;
  if (it.hasNext()) ss = SpreadsheetApp.openById(it.next().getId());
  else { ss = SpreadsheetApp.create(PLANILLA_NOMBRE_); DriveApp.getFileById(ss.getId()).moveTo(dest); }
  props.setProperty('PLANILLA_CREDITOS_ID', ss.getId());
  props.setProperty('PLANILLA_SUCIA', '1');
  try {
    ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'alEditarPlanillaCreditos').forEach(t => ScriptApp.deleteTrigger(t));
    ScriptApp.newTrigger('alEditarPlanillaCreditos').forSpreadsheet(ss).onEdit().create();
  } catch (e) { /* sin permiso para disparadores: queda el botón Actualizar planilla */ }
  return ss;
}
function asegurarDisparadorHorario_() {
  try { if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'planillaCreditosCadaHora')) ScriptApp.newTrigger('planillaCreditosCadaHora').timeBased().everyHours(1).create(); } catch (e) {}
}
const huellaCredito_ = c => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
  [String(c[0]).trim(), String(c[1]).trim(), String(c[2]).trim(), Math.round(num_(c[3])), num_(c[4]) || '', String(c[5]).trim(), String(c[6]).trim(), String(c[7]).trim()].join('¦'))).slice(0, 14);
const estadoCredito_ = v => { const s = String(v || '').toUpperCase(); return /PAG/.test(s) ? 'PAGADO' : /CHEQ/.test(s) ? 'CHEQUE' : 'CREDITO'; };

/** Pasa a la app lo que la gente cambió en la planilla. Va dentro de withLock_. */
function importarPlanilla_(ss, escribirMarcas) {
  const sh = ss.getSheetByName(PLANILLA_HOJA_), res = { actualizados: 0, nuevos: 0 };
  if (!sh || sh.getLastRow() < 2) return res;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 15).getValues();
  const ex = {}; read_('CREDITOS_CARGA').forEach(x => ex[x.folio_key] = x);
  const marcas = [], nuevos = [];
  vals.forEach((r, i) => {
    const clave = String(r[0]).trim(), origen = String(r[1]).trim().toUpperCase(), tipo = tipoDoc_(r[4]), folio = String(r[5]).trim();
    const campos = [r[2], r[3], r[6] instanceof Date ? normFecha_(r[6]) : String(r[6]).trim(), r[7], r[10], r[11], estadoCredito_(r[12]), r[13]];
    if (!clave) {
      const monto = Math.round(num_(r[7])), cliente = String(r[3]).trim();
      if (!folio || !(monto > 0) || !cliente) return;                              // fila a medio llenar: se ignora
      const key = claveCredito_(tipo, folio, cliente);
      if (!ex[key]) {
        const o = { folio_key: key, rut: rutValido_(r[2]) ? rutFmt_(r[2]) : '', cliente_excel: cliente, tipo, folio, fecha: campos[2], monto, condicion: num_(r[10]) || '',
          vendedor: String(r[11]).trim(), estado: campos[6] === 'PAGADO' ? 'PAGADO' : campos[6], recepcion: '', metodo: '', obs: String(r[13] || ''), cargado: now_() };
        nuevos.push(o); ex[key] = o; res.nuevos++;
      }
      marcas.push([i + 2, key, huellaCredito_(campos)]);
      return;
    }
    if (origen !== 'CARGA') return;
    const x = ex[clave]; if (!x || x._row === undefined) return;
    const h = huellaCredito_(campos); if (h === String(r[14])) return;               // no la tocaron
    const rut = String(r[2]).trim(), monto = Math.round(num_(r[7]));
    if (!(monto > 0)) return;
    x.rut = !rut ? '' : (rutValido_(rut) ? rutFmt_(rut) : x.rut);
    x.cliente_excel = String(r[3]).trim() || x.cliente_excel; x.fecha = campos[2] || x.fecha; x.monto = monto; x.condicion = num_(r[10]) || '';
    x.vendedor = String(r[11]).trim(); x.estado = campos[6]; x.obs = String(r[13] || '');
    updateRow_('CREDITOS_CARGA', x._row, x); res.actualizados++;
    marcas.push([i + 2, clave, h]);
  });
  if (nuevos.length) append_('CREDITOS_CARGA', nuevos);
  if (res.nuevos || res.actualizados) { resolverRut_(); planillaSucia_(); }
  if (escribirMarcas) marcas.forEach(m => { sh.getRange(m[0], 1).setValue(m[1]); sh.getRange(m[0], 2).setValue('CARGA'); sh.getRange(m[0], 15).setValue(m[2]); });
  return res;
}

/** Escribe en la planilla lo que hay en la app (pagado y saldo al día). Va dentro de withLock_. */
function exportarPlanilla_(ss) {
  const r = saldosClientes_(), porKey = {};
  r.clientes.forEach(c => c.facturas.forEach(f => porKey[f.folio_key] = f));
  const filas = [];
  read_('CREDITOS_CARGA').forEach(x => {
    const f = porKey[x.folio_key], monto = Math.round(num_(x.monto)), pag = f ? f.pagado : monto, sal = f ? f.saldo : 0;
    const campos = [x.rut || '', x.cliente_excel, String(x.fecha instanceof Date ? normFecha_(x.fecha) : x.fecha || ''), monto, num_(x.condicion) || '', x.vendedor || '', estadoCredito_(x.estado), x.obs || ''];
    filas.push([x.folio_key, 'CARGA', campos[0], campos[1], x.tipo, x.folio, campos[2], monto, Math.round(pag), Math.round(sal), campos[4], campos[5], campos[6], campos[7], huellaCredito_(campos)]);
  });
  r.clientes.forEach(c => c.facturas.forEach(f => { if (f.origen === 'CARGA' || !(f.saldo > 0)) return;
    filas.push([f.folio_key, 'APP', c.rut || '', c.cliente, f.tipo, f.folio, f.fecha, Math.round(f.credito), Math.round(f.pagado), f.saldo, c.condicion || '', f.vendedorNombre, 'CREDITO', '', '']); }));
  filas.sort((p, q) => String(p[3]).localeCompare(String(q[3])) || String(p[6]).localeCompare(String(q[6])));
  let sh = ss.getSheetByName(PLANILLA_HOJA_) || ss.insertSheet(PLANILLA_HOJA_, 0);
  sh.clear();
  const n = filas.length, h = Math.max(n + 300, 300);
  if (sh.getMaxRows() < h + 1) sh.insertRowsAfter(sh.getMaxRows(), h + 1 - sh.getMaxRows());
  sh.getRange(1, 1, h, 15).setNumberFormat('@');
  ['H', 'I', 'J', 'K'].forEach(c => sh.getRange(c + '2:' + c + (h + 1)).setNumberFormat(c === 'K' ? '0' : '#,##0'));
  sh.getRange(1, 1, 1, 15).setValues([PLANILLA_COLS_]).setFontWeight('bold').setBackground('#2A1F1A').setFontColor('#ffffff').setWrap(true);
  if (n) {
    sh.getRange(2, 1, n, 15).setValues(filas);
    const grises = ['A', 'B', 'E', 'F', 'I', 'J', 'O'];
    grises.forEach(c => sh.getRange(c + '2:' + c + (n + 1)).setBackground('#EFEDEA'));
    filas.forEach((f, i) => { if (f[1] === 'APP') sh.getRange(i + 2, 1, 1, 15).setBackground('#EFEDEA'); });
  }
  sh.setFrozenRows(1); sh.setFrozenColumns(4);
  [220, 70, 110, 280, 130, 70, 110, 100, 100, 100, 70, 130, 150, 220].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.hideColumns(15); sh.setRowHeight(1, 48);
  sh.getRange('B1').setNote('CARGA: se puede editar y la app lo lee. APP: venta a crédito hecha en la app (gris), se corrige en la app.');
  sh.getRange('G1').setNote('Formato AAAA-MM-DD, por ejemplo 2026-09-30.');
  sh.getRange('I1').setNote('Pagado y saldo los calcula la app con los pagos de Cobranza: no se editan aquí.');
  // pagos registrados desde la app
  let pg = ss.getSheetByName('PAGOS REGISTRADOS') || ss.insertSheet('PAGOS REGISTRADOS');
  pg.clear();
  const nom = {}; vendedores_().forEach(v => nom[v.usuario] = v.nombre);
  const pagos = read_('COBRANZA').sort((p, q) => String(q.fecha).localeCompare(String(p.fecha))).map(x => [String(x.fecha), x.cliente, x.folio, num_(x.monto), x.forma, x.banco || '', x.referencia || '', nom[x.vendedor] || x.vendedor, x.registrado_por]);
  pg.getRange(1, 1, 1, 9).setValues([['FECHA', 'CLIENTE', 'FOLIO', 'MONTO', 'FORMA', 'BANCO', 'REFERENCIA', 'VENDEDOR', 'REGISTRADO POR']]).setFontWeight('bold').setBackground('#2A1F1A').setFontColor('#ffffff');
  if (pagos.length) { pg.getRange(2, 1, pagos.length, 9).setValues(pagos); pg.getRange(2, 4, pagos.length, 1).setNumberFormat('#,##0'); }
  pg.setFrozenRows(1); [90, 280, 70, 100, 120, 120, 160, 130, 110].forEach((w, i) => pg.setColumnWidth(i + 1, w));
  let lm = ss.getSheetByName('LEEME') || ss.insertSheet('LEEME');
  lm.clear();
  lm.getRange(1, 1, 7, 1).setValues([['PLANILLA ÚNICA DE CUENTAS POR COBRAR — Cecinas Naranjo'],
    ['• Es siempre el mismo archivo. La app lo mantiene al día (pagado y saldo).'],
    ['• Puedes corregir las filas ORIGEN = CARGA (RUT, cliente, fecha, monto, condición, vendedor, estado, observación): la app se actualiza sola al editar.'],
    ['• Para agregar un crédito, escribe una fila nueva al final de la hoja POR COBRAR (cliente, tipo, folio, fecha, monto) y deja CLAVE vacía.'],
    ['• Para dar por pagado un documento, pon ESTADO = PAGADO. No borres filas.'],
    ['• Las filas grises no se editan aquí (ventas a crédito de la app, pagado y saldo).'],
    ['• Los pagos que se registran en la app (Cobranza) quedan en la hoja PAGOS REGISTRADOS.']]);
  lm.getRange('A1').setFontWeight('bold').setFontSize(13); lm.setColumnWidth(1, 760);
  try { ['Hoja 1', 'Sheet1', 'Hoja1'].forEach(nm => { const d = ss.getSheetByName(nm); if (d && ss.getSheets().length > 1) ss.deleteSheet(d); }); ss.setActiveSheet(sh); } catch (e) {}
  PropertiesService.getScriptProperties().deleteProperty('PLANILLA_SUCIA');
  return { filas: n, saldo: filas.reduce((s, f) => s + (f[9] || 0), 0) };
}

/** Botón "Actualizar planilla": primero trae los cambios hechos en la planilla, después la deja al día. */
function sincronizarPlanillaCreditos(token) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const ss = planillaCreditos_(); asegurarDisparadorHorario_();
    const imp = importarPlanilla_(ss, false);
    const exp = exportarPlanilla_(ss);
    return { url: ss.getUrl(), actualizados: imp.actualizados, nuevos: imp.nuevos, documentos: exp.filas, total: exp.saldo };
  });
}
/** Disparador al editar la planilla: la app recibe el cambio al tiro. */
function alEditarPlanillaCreditos(e) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) return;
  try {
    if (e && e.range && e.range.getSheet().getName() !== PLANILLA_HOJA_) return;
    FRESCO_ = true; MEMO_ = {}; SLICE_ = {}; VER_ = {}; TOCADAS_ = {};
    importarPlanilla_(e && e.source ? e.source : planillaCreditos_(), true);
    cerrarPeticion_();
  } finally { lock.releaseLock(); }
}
/** Cada hora: si hubo pagos o cargas desde la última vez, se actualiza la planilla (antes se traen los cambios que hicieron en ella). */
function planillaCreditosCadaHora() {
  if (!PropertiesService.getScriptProperties().getProperty('PLANILLA_SUCIA')) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try { FRESCO_ = true; MEMO_ = {}; SLICE_ = {}; VER_ = {}; TOCADAS_ = {};
    const ss = planillaCreditos_(); importarPlanilla_(ss, false); exportarPlanilla_(ss); cerrarPeticion_();
  } finally { lock.releaseLock(); }
}

/* ============================ CHEQUES EN CARTERA ============================ */
// Un cheque es crédito hasta que se cobra. Salen de tres lugares: ventas con cheque (PAGOS), cobranza con cheque (COBRANZA) y los cheques de la
// planilla de control (CREDITOS_CARGA). Su estado (CARTERA → COBRADO / PROTESTADO) se guarda en CHEQUES_ESTADO con la clave 'V|id', 'C|id' o 'P|folio_key'.
function chequesTodos_() {
  const hoy = hoy_(), est = {}; read_('CHEQUES_ESTADO').forEach(e => est[e.clave] = e);
  const docs = {}; read_('DOCUMENTOS').forEach(d => docs[d.folio_key] = d);
  const maestro = {}; read_('CLIENTES').forEach(c => maestro[rutNorm_(c.rut)] = c);
  const nom = {}; vendedores_().forEach(v => nom[v.usuario] = v.nombre);
  const razon = (rut, otro) => { const m = rut ? maestro[rutNorm_(rut)] : null; return m ? m.razon_social : (otro || ''); };
  const out = [];
  const poner = (clave, o) => { const e = est[clave] || {}; o.clave = clave; o.estado = e.estado || 'CARTERA'; o.fechaEstado = e.fecha || ''; o.obsEstado = e.obs || '';
    o.fechaCheque = o.fechaCheque ? String(o.fechaCheque).slice(0, 10) : ''; o.monto = Math.round(num_(o.monto));
    o.aFecha = !!(o.fechaCheque && o.fechaCheque > hoy); out.push(o); };
  read_('PAGOS').filter(x => x.forma === 'CHEQUE').forEach(x => { const d = docs[x.folio_key] || {};
    poner('V|' + x.id, { origen: 'Venta', rut: d.rut ? rutFmt_(d.rut) : '', cliente: razon(d.rut, d.cliente), documento: ((d.tipo || '').replace(' Electrónica', '') + ' ' + (d.folio || '')).trim(),
      monto: x.monto, numero: x.cheque_numero || '', banco: x.banco || '', recibido: String(x.fecha), fechaCheque: x.cheque_fecha, vendedor: nom[x.vendedor] || x.vendedor, titular: x.cheque_titular || '' }); });
  read_('COBRANZA').filter(x => x.forma === 'CHEQUE').forEach(x => { const d = docs[x.folio_key] || {}, rut = x.rut || d.rut || '';
    poner('C|' + x.id, { origen: 'Cobranza', rut: rut ? rutFmt_(rut) : '', cliente: razon(rut, x.cliente), documento: x.folio ? 'Folio ' + x.folio : 'Cobranza',
      monto: x.monto, numero: x.cheque_numero || '', banco: x.banco || '', recibido: String(x.fecha), fechaCheque: x.cheque_fecha, vendedor: nom[x.vendedor] || x.vendedor, titular: x.cheque_titular || '' }); });
  read_('CREDITOS_CARGA').filter(x => String(x.estado) === 'CHEQUE').forEach(x => {
    poner('P|' + x.folio_key, { origen: 'Planilla de control', rut: x.rut ? rutFmt_(x.rut) : '', cliente: razon(x.rut, x.cliente_excel), documento: (String(x.tipo || '').replace(' Electrónica', '') + ' ' + x.folio).trim(),
      monto: x.monto, numero: '', banco: '', recibido: x.recepcion instanceof Date ? normFecha_(x.recepcion) : String(x.recepcion || ''), fechaCheque: '', vendedor: x.vendedor || '', titular: '', obs: x.metodo || '' }); });
  return out;
}
function listarCheques(token) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA']);
  return conCache_('cheques', ['PAGOS', 'COBRANZA', 'CREDITOS_CARGA', 'DOCUMENTOS', 'CLIENTES', 'CHEQUES_ESTADO', 'USUARIOS'], () => {
    const hoy = hoy_(), desde = sumarDias_(hoy, -45);
    // los cobrados se muestran solo los últimos 45 días
    const xs = chequesTodos_().filter(c => c.estado !== 'COBRADO' || String(c.fechaEstado) >= desde);
    xs.sort((p, q) => (p.fechaCheque || p.recibido || '').localeCompare(q.fechaCheque || q.recibido || ''));
    return { hoy, cheques: xs };
  });
}
/** Marca cheques como COBRADO o PROTESTADO (o los devuelve a CARTERA). `fecha` = día en que se cobró. */
function marcarCheque(token, claves, estado, fecha, obs) {
  const u = auth_(token, ['RENDICION','SUPERVISOR']);
  estado = String(estado || '').toUpperCase();
  if (['COBRADO','PROTESTADO','CARTERA'].indexOf(estado) < 0) throw new Error('Estado de cheque no válido.');
  claves = (claves || []).map(String).filter(String); if (!claves.length) throw new Error('Marca al menos un cheque.');
  return withLock_(() => {
    const ex = {}; read_('CHEQUES_ESTADO').forEach(e => ex[e.clave] = e);
    const nuevos = [], borrar = [];
    claves.forEach(k => {
      const fila = { clave: k, estado, fecha: fecha || hoy_(), registrado_por: u.usuario, registrado: now_(), obs: String(obs || '') };
      if (estado === 'CARTERA') { if (ex[k]) borrar.push(ex[k]._row); return; }
      if (ex[k]) updateRow_('CHEQUES_ESTADO', ex[k]._row, fila); else nuevos.push(fila);
    });
    if (nuevos.length) append_('CHEQUES_ESTADO', nuevos);
    if (borrar.length) deleteRows_('CHEQUES_ESTADO', borrar);
    return { ok: true, cantidad: claves.length };
  });
}


/* ============ NOTAS DE CRÉDITO POR EMITIR (v127) ============
 * Las notas de crédito se anotan por monto en el detalle del folio (línea «Nota de crédito») y se emiten en Mi DTE a fin de mes.
 * Esta lista junta todas las líneas NOTA_CREDITO de PAGOS del período, por razón social y folio, para saber cuáles emitir.
 * La clave es estable aunque el folio se vuelva a detallar: folio_key|monto|n° de repetición. */
/* ============ COBRANZA DE SUPERMERCADOS (v259) ============
 * La encargada de créditos de supermercados lleva su propia planilla (COBRANZA SUPERMERCADOS.xlsx). Se sube completa desde la app:
 * el cliente la lee y manda solo las facturas PENDIENTES (tipo FACTURA) y un resumen por cliente de lo pagado (tipo CLIENTE).
 * Cada carga reemplaza lo anterior. Es solo para mirar cómo van las facturas: no toca saldos ni cobranza de la app. */
function asegurarSuperCreditosRaw_() {
  if (MEMO_.__supcr) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('SUPER_CREDITOS')) {
    const sh = ss.insertSheet('SUPER_CREDITOS'), head = SCHEMA.SUPER_CREDITOS;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.SUPER_CREDITOS = null;
  }
  MEMO_.__supcr = true;
}
function cargarSuperCreditos(token, datos) {
  const u = auth_(token, ['RENDICION', 'SUPERVISOR']);
  const fac = (datos && datos.facturas) || [], cli = (datos && datos.clientes) || [];
  if (!cli.length) throw new Error('El archivo no trae clientes. Revisa que sea la planilla de cobranza de supermercados.');
  if (fac.length > 3000 || cli.length > 200) throw new Error('El archivo trae demasiados datos.');
  return withLock_(() => {
    asegurarSuperCreditos_();
    const viejas = read_('SUPER_CREDITOS').map(x => x._row);
    const ahora = now_(), hasta = String(datos.hasta || '').slice(0, 10), por = u.nombre || u.usuario;
    const filas = [];
    cli.forEach(c => filas.push({ tipo: 'CLIENTE', cliente: String(c.cliente || '').trim(), rut: String(c.rut || ''), folio: '', fecha: '', total: '', nota: '',
      pagadas_n: Math.round(num_(c.pagadas_n)), pagadas_monto: Math.round(num_(c.pagadas_monto)), dias_prom: Math.round(num_(c.dias_prom) * 10) / 10, cargado: ahora, cargado_por: por, hasta }));
    fac.forEach(f => filas.push({ tipo: 'FACTURA', cliente: String(f.cliente || '').trim(), rut: String(f.rut || ''), folio: String(f.folio || ''), fecha: String(f.fecha || '').slice(0, 10),
      total: Math.round(num_(f.total)), nota: String(f.nota || '').slice(0, 60), pagadas_n: '', pagadas_monto: '', dias_prom: '', cargado: ahora, cargado_por: por, hasta }));
    if (viejas.length) deleteRows_('SUPER_CREDITOS', viejas);
    append_('SUPER_CREDITOS', filas);
    return { clientes: cli.length, facturas: fac.length };
  });
}
function getSuperCreditos(token) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
  asegurarSuperCreditos_();
  const rows = read_('SUPER_CREDITOS'), hoy = hoy_(), por = {};
  let cargado = '', hasta = '', cargadoPor = '';
  const dias = f => { const a = new Date(f + 'T12:00:00'), b = new Date(hoy + 'T12:00:00'); return Math.round((b - a) / 864e5); };
  rows.forEach(r => { if (!cargado) { cargado = String(r.cargado || ''); hasta = String(r.hasta || ''); cargadoPor = String(r.cargado_por || ''); }
    const k = String(r.cliente || ''); const o = por[k] = por[k] || { cliente: k, rut: '', pagadas_n: 0, pagadas_monto: 0, dias_prom: 0, pendientes: 0, pendiente: 0, mas60: 0, mas60n: 0, facturas: [] };
    if (String(r.tipo) === 'CLIENTE') { o.rut = String(r.rut || ''); o.pagadas_n = num_(r.pagadas_n); o.pagadas_monto = num_(r.pagadas_monto); o.dias_prom = num_(r.dias_prom); }
    else { const f = String(r.fecha || ''), d = f ? dias(f) : 0, t = num_(r.total);
      o.pendientes++; o.pendiente += t; if (d > 60) { o.mas60 += t; o.mas60n++; }
      o.facturas.push({ folio: String(r.folio || ''), fecha: f, total: t, dias: d, nota: String(r.nota || '') }); if (!o.rut) o.rut = String(r.rut || ''); } });
  const clientes = Object.keys(por).map(k => { const o = por[k]; o.facturas.sort((a, b) => a.fecha < b.fecha ? -1 : 1); return o; }).sort((a, b) => b.pendiente - a.pendiente);
  return { cargado, hasta, cargadoPor, clientes, hoy,
    total: clientes.reduce((t, c) => t + c.pendiente, 0), mas60: clientes.reduce((t, c) => t + c.mas60, 0), facturas: clientes.reduce((t, c) => t + c.pendientes, 0) };
}

function asegurarNcEmitidasRaw_() {
  if (MEMO_.__ncem) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('NC_EMITIDAS')) {
    const sh = ss.insertSheet('NC_EMITIDAS'), head = SCHEMA.NC_EMITIDAS;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.NC_EMITIDAS = null;
  }
  MEMO_.__ncem = true;
}
/* ============ ARCHIVO PARA NUBOX (v341) ============ */
// Plantilla «Carga de ventas» de Nubox (conciliación bancaria): una fila por documento (facturas, boletas, notas de crédito) con las mismas
// 30 columnas de la plantilla. Las guías de despacho no entran (la app no las guarda como documentos). El Excel lo arma el cliente.
function dvRut_(n) { let s = 0, m = 2; String(n).split('').reverse().forEach(c => { s += Number(c) * m; m = m === 7 ? 2 : m + 1; }); const r = 11 - (s % 11); return r === 11 ? '0' : r === 10 ? 'K' : String(r); }
/** RUT con guion y dígito verificador («8882270-6»). Mi DTE a veces lo trae sin dígito: se calcula. '' si no es válido. */
function rutNubox_(rut) {
  const t = String(rut || '').replace(/[.\s]/g, '').toUpperCase();
  if (/^\d{1,9}-[\dK]$/.test(t)) return t;
  if (/^\d{1,9}$/.test(t)) return t + '-' + dvRut_(t);
  return '';
}
/** Código SII del documento: 33 factura, 34 factura exenta, 39 boleta, 41 boleta exenta, 56 nota de débito, 61 nota de crédito. 0 = no reconocido. */
function tipoNubox_(t) {
  const s = String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/nota de cred/.test(s)) return 61;
  if (/nota de deb/.test(s)) return 56;
  if (/boleta/.test(s)) return /exent/.test(s) ? 41 : 39;
  if (/factura/.test(s)) return /exent/.test(s) ? 34 : 33;
  return 0;
}
function datosNubox(token, desde, hasta) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
  desde = normFecha_(desde); hasta = normFecha_(hasta);
  if (!desde || !hasta || desde > hasta) throw new Error('Elige un período válido.');
  if (sumarDias_(desde, 400) < hasta) throw new Error('El período puede ser de hasta 13 meses.');
  const todos = read_('DOCUMENTOS');
  const digs = r => String(r || '').replace(/[^0-9]/g, '').replace(/^0+/, '').slice(0, 8);   // RUT sin dígito, para comparar
  // facturas de todo el historial por RUT: sirven para sugerir a qué factura corresponde cada nota de crédito
  const facts = {};
  todos.forEach(d => { const t = tipoNubox_(d.tipo); if (t !== 33 && t !== 34) return; const k = digs(d.rut); if (k) (facts[k] = facts[k] || []).push({ tipo: t, folio: d.folio, fecha: normFecha_(d.fecha), total: Math.round(num_(d.total)) }); });
  const filas = [], sinRut = [], sinTipo = []; let primera = '', ultima = '';
  todos.forEach(d => {
    const f = normFecha_(d.fecha); if (!f || f < desde || f > hasta) return;
    const tipo = tipoNubox_(d.tipo), total = Math.round(num_(d.total));
    if (!tipo) { sinTipo.push({ tipo: String(d.tipo || ''), folio: d.folio, total }); return; }
    const boleta = tipo === 39 || tipo === 41, afecto = tipo !== 34 && tipo !== 41;
    const rutDoc = rutNubox_(d.rut), generica = boleta && (!rutDoc || /^66666666-/.test(rutDoc));   // boleta al público = 66666666-6; si se indicó a quién corresponde (v207), va con su RUT
    const rut = generica ? '66666666-6' : rutDoc;
    if (!rut) sinRut.push({ tipo: String(d.tipo || ''), folio: d.folio, cliente: String(d.cliente || ''), total });
    const neto = afecto ? Math.round(total / 1.19) : total, iva = afecto ? total - neto : 0;
    const fo = String(d.folio).trim(), fil = { rut, cliente: generica ? '' : String(d.cliente || '').trim(), tipo, folio: /^\d+$/.test(fo) ? Number(fo) : fo, fecha: f, total, neto, iva, afecto: afecto ? 1 : 0, refTipo: '', refFolio: '', sugerida: false };
    if (tipo === 61 || tipo === 56) {     // referencia: factura del mismo cliente con el mismo total, la más reciente hasta la fecha de la nota
      const c = (facts[digs(d.rut)] || []).filter(x => x.total === total && x.fecha <= f).sort((a, b) => a.fecha < b.fecha ? 1 : -1)[0];
      if (c) { fil.refTipo = c.tipo; fil.refFolio = c.folio; fil.sugerida = true; }
    }
    if (!primera || f < primera) primera = f; if (f > ultima) ultima = f;
    filas.push(fil);
  });
  filas.sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.tipo - b.tipo || (Number(a.folio) || 0) - (Number(b.folio) || 0));
  return { desde, hasta, filas, sinRut, sinTipo, primera, ultima };
}

function listarNotasCredito(token, desde, hasta) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
  desde = normFecha_(desde); hasta = normFecha_(hasta);
  if (!desde || !hasta || desde > hasta) throw new Error('Elige un período válido.');
  if (sumarDias_(desde, 400) < hasta) throw new Error('El período puede ser de hasta 13 meses.');
  asegurarNcEmitidas_();
  const docs = {}; read_('DOCUMENTOS').forEach(d => docs[d.folio_key] = d);
  const nom = {}; read_('USUARIOS').forEach(u => nom[u.usuario] = u.nombre || u.usuario);
  const em = {}; read_('NC_EMITIDAS').forEach(e => em[e.clave] = e);
  const rep = {}, filas = [];
  read_('PAGOS').filter(p => p.forma === 'NOTA_CREDITO').forEach(p => {
    const f = normFecha_(p.fecha), monto = Math.round(num_(p.monto));
    const base = p.folio_key + '|' + monto, n = rep[base] = (rep[base] || 0) + 1;      // n-ésima línea igual del mismo folio
    if (f < desde || f > hasta) return;
    const d = docs[p.folio_key] || {}, clave = 'NC|' + base + '|' + n, e = em[clave];
    filas.push({ clave, fecha: f, vendedor: nom[p.vendedor] || p.vendedor || '', documento: d.tipo || '', folio: d.folio || '', rut: d.rut || '',
      cliente: d.cliente || '(sin cliente)', monto, nota: p.referencia || '', estado: e ? 'EMITIDA' : 'POR_EMITIR', ncFolio: e ? String(e.nc_folio || '') : '', fechaEmision: e ? normFecha_(e.fecha) : '' });
  });
  filas.sort((a, b) => String(a.cliente).localeCompare(String(b.cliente)) || a.fecha.localeCompare(b.fecha) || String(a.folio).localeCompare(String(b.folio)));
  return { desde, hasta, filas };
}
/** Marca notas de crédito como emitidas en Mi DTE (con el N° de la NC) o las devuelve a «por emitir» (ncFolio vacío). */
function marcarNotaEmitida(token, claves, ncFolio, fecha) {
  const u = auth_(token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
  claves = (claves || []).map(String).filter(String); if (!claves.length) throw new Error('Marca al menos una nota de crédito.');
  ncFolio = String(ncFolio || '').replace(/\D/g, '').replace(/^0+/, '');
  return withLock_(() => {
    asegurarNcEmitidas_();
    const ex = {}; read_('NC_EMITIDAS').forEach(e => ex[e.clave] = e);
    const nuevos = [], borrar = [];
    claves.forEach(k => {
      if (!ncFolio) { if (ex[k]) borrar.push(ex[k]._row); return; }
      const fila = { clave: k, nc_folio: ncFolio, fecha: normFecha_(fecha) || hoy_(), registrado_por: u.usuario, registrado: now_() };
      if (ex[k]) updateRow_('NC_EMITIDAS', ex[k]._row, fila); else nuevos.push(fila);
    });
    if (nuevos.length) append_('NC_EMITIDAS', nuevos);
    if (borrar.length) deleteRows_('NC_EMITIDAS', borrar);
    return { ok: true, cantidad: claves.length };
  });
}

/* ============ CAJA CHICA (v148) ============
 * El gasto del día se resta de lo que el vendedor entrega. Al otro día la caja chica lo repone: esa REPOSICIÓN se anota con la fecha del gasto
 * (fecha_gasto) y aparece en la rendición de ese día. La caja chica lleva su saldo: INGRESO (plata que entra al fondo) − REPOSICION (plata que sale).
 * Hoja CAJA_CHICA: id, fecha (cuándo se anotó), tipo (INGRESO|REPOSICION), fecha_gasto, vendedor (responsable del gasto), monto, obs, registrado_por, registrado. */
function asegurarCajaChicaRaw_() {
  if (MEMO_.__cc) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('CAJA_CHICA')) {
    const sh = ss.insertSheet('CAJA_CHICA'), head = SCHEMA.CAJA_CHICA;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.CAJA_CHICA = null;
  } else {   // v195: la caja chica se saca con el detalle de billetes (cantidades por tipo)
    const sh = ss.getSheetByName('CAJA_CHICA'), h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]; let n = h.filter(String).length, hecho = false;
    ['b20000','b10000','b5000','b2000','b1000'].forEach(c => { if (h.indexOf(c) < 0) { sh.getRange(1, ++n).setValue(c).setFontWeight('bold'); hecho = true; } });
    if (hecho) { MEMO_.CAJA_CHICA = null; SLICE_ = {}; }
  }
  MEMO_.__cc = true;
}
/** Gastos de `fecha` del vendedor ya repuestos desde la caja chica (para el vendedor que rinde con el día anterior suma también la víspera). */
function reposDe_(fecha, v) {
  asegurarCajaChica_();
  const fs = [fecha]; if (ventanaRA_(fecha).trae[v]) fs.push(sumarDias_(fecha, -1));
  // v172: un día cerrado no cambia: las reposiciones hechas DESPUÉS del cierre no entran a su rendición (se ven en Caja chica con la fecha en que se hicieron)
  const corte = {}; fs.forEach(f => { const r = read_('RENDICIONES').find(y => y.fecha === f); corte[f] = r && r.estado === 'CERRADA' ? normFecha_(r.cerrado) : ''; });
  return read_('CAJA_CHICA').filter(x => { const f = normFecha_(x.fecha_gasto); return x.tipo === 'REPOSICION' && x.vendedor === v && fs.indexOf(f) >= 0 && (!corte[f] || normFecha_(x.fecha) <= corte[f]); }).reduce((a, x) => a + Math.round(num_(x.monto)), 0);
}
/** v150: caja chica sacada del efectivo de un día (INGRESO con esa fecha). */
function ccDia_(fecha) {
  asegurarCajaChica_();
  return read_('CAJA_CHICA').filter(x => x.tipo === 'INGRESO' && normFecha_(x.fecha) === fecha).reduce((a, x) => a + Math.round(num_(x.monto)), 0);
}
/** v195: billetes (cantidades por tipo) que la caja chica sacó del efectivo de un día. */
function ccBilletesDia_(fecha) {
  asegurarCajaChica_();
  const o = {}; ['20000','10000','5000','2000','1000'].forEach(b => o[b] = 0);
  read_('CAJA_CHICA').filter(x => x.tipo === 'INGRESO' && normFecha_(x.fecha) === fecha).forEach(x => Object.keys(o).forEach(b => o[b] += Math.round(num_(x['b' + b]))));
  return o;
}
/** v195: billetes contados ese día en «Efectivo del día» (suma de todos los vendedores; las monedas no entran). */
function billetesContadosDia_(fecha) {
  const o = {}; ['20000','10000','5000','2000','1000'].forEach(b => o[b] = 0);
  byFecha_('CONTEO_EFECTIVO', fecha).filter(x => x.vendedor !== 'GENERAL').forEach(x => Object.keys(o).forEach(b => o[b] += Math.round(num_(x['b' + b]))));
  return o;
}
/** v150/v195: billetes contados ese día, lo que ya sacó la caja chica y lo que queda disponible, por tipo de billete. */
function efectivoDiaCC_(fecha) {
  const con = billetesContadosDia_(fecha), sac = ccBilletesDia_(fecha), billetes = {}; let total = 0, disponible = 0;
  Object.keys(con).forEach(b => { billetes[b] = Math.max(0, con[b] - sac[b]); total += con[b] * Number(b); disponible += billetes[b] * Number(b); });
  return { total, ya: ccDia_(fecha), disponible, billetes, contados: con, contado: total > 0 };
}
/** v171: detalle de los gastos de un día y una persona (concepto, monto, nota), para ver en qué se gastó. */
function gastosDetalle_(fecha, v) {
  return read_('GASTOS').filter(g => normFecha_(g.fecha) === fecha && g.responsable === v).map(g => ({ concepto: String(g.concepto || ''), monto: Math.round(num_(g.monto)), obs: String(g.obs || '') }));
}
function getCajaChica(token) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
  asegurarCajaChica_();
  const nom = {}; read_('USUARIOS').forEach(u => nom[u.usuario] = u.nombre || u.usuario); nom.GENERAL = 'General planta';
  const movs = read_('CAJA_CHICA').map(x => ({ id: String(x.id), fecha: normFecha_(x.fecha), tipo: x.tipo, fechaGasto: normFecha_(x.fecha_gasto), vendedor: x.vendedor || '', nombre: nom[x.vendedor] || x.vendedor || '',
    monto: Math.round(num_(x.monto)), obs: x.obs || '', por: nom[x.registrado_por] || x.registrado_por || '', registrado: x.registrado || '',
    billetes: x.tipo === 'INGRESO' ? { 20000: Math.round(num_(x.b20000)), 10000: Math.round(num_(x.b10000)), 5000: Math.round(num_(x.b5000)), 2000: Math.round(num_(x.b2000)), 1000: Math.round(num_(x.b1000)) } : null }));
  movs.forEach(x => { if (x.tipo === 'REPOSICION') x.detalle = gastosDetalle_(x.fechaGasto, x.vendedor); });
  const suma = t => movs.filter(x => x.tipo === t).reduce((a, x) => a + x.monto, 0);
  const ingresos = suma('INGRESO'), repuesto = suma('REPOSICION'), gastosCaja = suma('GASTO');
  const rep = {}; movs.filter(x => x.tipo === 'REPOSICION').forEach(x => { const k = x.fechaGasto + '|' + x.vendedor; rep[k] = (rep[k] || 0) + x.monto; });
  const desde = sumarDias_(hoy_(), -60), gas = {};
  read_('GASTOS').forEach(g => { const f = normFecha_(g.fecha); if (f < desde || !g.responsable) return; const k = f + '|' + g.responsable; gas[k] = (gas[k] || 0) + Math.round(num_(g.monto)); });
  const pendientes = Object.keys(gas).map(k => { const [f, v] = k.split('|'); return { fecha: f, vendedor: v, nombre: nom[v] || v, gastos: gas[k], repuesto: rep[k] || 0, falta: gas[k] - (rep[k] || 0), estado: estadoDia_(f), detalle: gastosDetalle_(f, v) }; })
    .filter(x => x.falta > 0).sort((a, b) => b.fecha.localeCompare(a.fecha) || a.nombre.localeCompare(b.nombre));
  movs.sort((a, b) => String(b.registrado).localeCompare(String(a.registrado)));
  return { saldo: ingresos - repuesto - gastosCaja, ingresos, repuesto, gastosCaja, pendientes, movimientos: movs.slice(0, 80) };
}
/** tipo GASTO: {fecha, monto, obs} (obs = en qué se gastó). tipo INGRESO: {fecha, monto, obs}. tipo REPOSICION: {fechaGasto, vendedor, monto, obs} (se suma a la rendición de la fecha del gasto). */
function guardarCajaChica(token, tipo, datos) {
  const u = auth_(token, ['RENDICION', 'SUPERVISOR']);
  tipo = String(tipo || '').toUpperCase(); datos = datos || {};
  if (tipo !== 'INGRESO' && tipo !== 'REPOSICION' && tipo !== 'GASTO') throw new Error('Tipo de movimiento no válido.');
  let monto = Math.round(num_(datos.monto)), bil = null;
  if (tipo === 'INGRESO') {   // v195: se saca con el detalle de billetes; el monto es la suma
    bil = {}; monto = 0;
    ['20000','10000','5000','2000','1000'].forEach(b => { const c = Math.round(num_((datos.billetes || {})[b])); if (c < 0) throw new Error('Cantidad de billetes no válida.'); bil[b] = c; monto += c * Number(b); });
  }
  if (!(monto > 0)) throw new Error(tipo === 'INGRESO' ? 'Indica cuántos billetes de cada tipo saca la caja chica.' : 'Escribe un monto mayor a cero.');
  return withLock_(() => {
    asegurarCajaChica_();
    const o = { id: uid_(), fecha: hoy_(), tipo, fecha_gasto: '', vendedor: '', monto, obs: String(datos.obs || '').trim(), registrado_por: u.usuario, registrado: now_() };
    let aviso = '';
    if (tipo === 'INGRESO') {
      // v150: la caja chica se saca de lo recaudado en efectivo de un día cualquiera (no tiene que ser hoy)
      o.fecha = normFecha_(datos.fecha) || hoy_();
      const e = efectivoDiaCC_(o.fecha);
      if (!e.contado) throw new Error('Primero cuenta y guarda los billetes de ese día en Efectivo del día: la caja chica se saca de los billetes contados.');
      ['20000','10000','5000','2000','1000'].forEach(b => { if (bil[b] > e.billetes[b]) throw new Error('Ese día solo quedan ' + e.billetes[b] + ' billete(s) de $' + Number(b).toLocaleString('es-CL') + ' disponibles (contados ' + e.contados[b] + (e.contados[b] > e.billetes[b] ? ', ya sacados ' + (e.contados[b] - e.billetes[b]) : '') + ').'); });
      ['20000','10000','5000','2000','1000'].forEach(b => o['b' + b] = bil[b]);
      if (estadoDia_(o.fecha) === 'CERRADA') throw new Error('El día ' + o.fecha + ' ya está cerrado (su efectivo ya se contó y depositó). Saca la caja chica de un día abierto, o pide a la encargada de rendición o a un administrador que lo reabra.');
    }
    else if (tipo === 'GASTO') {
      // v171: gasto pagado directamente con la caja chica (no es de un vendedor): baja el saldo
      if (!o.obs) throw new Error('Escribe en qué se gastó.');
      o.fecha_gasto = normFecha_(datos.fecha) || hoy_();
    }
    else {
      const fg = normFecha_(datos.fechaGasto), v = String(datos.vendedor || ''); if (!fg || !v) throw new Error('Elige el día del gasto y quién lo hizo.');
      const gastado = read_('GASTOS').filter(g => normFecha_(g.fecha) === fg && g.responsable === v).reduce((a, g) => a + Math.round(num_(g.monto)), 0);
      const ya = read_('CAJA_CHICA').filter(x => x.tipo === 'REPOSICION' && x.vendedor === v && normFecha_(x.fecha_gasto) === fg).reduce((a, x) => a + Math.round(num_(x.monto)), 0);
      if (!gastado) throw new Error('Ese día no hay gastos registrados para esa persona.');
      if (monto > gastado - ya) throw new Error('Se pueden reponer como máximo $' + (gastado - ya).toLocaleString('es-CL') + ' (lo que falta de ese día).');
      o.fecha_gasto = fg; o.vendedor = v;
      if (estadoDia_(fg) === 'CERRADA') aviso = 'El día ' + fg + ' ya está cerrado: la reposición queda anotada con la fecha de hoy y el saldo baja. La rendición cerrada no cambia.';
    }
    append_('CAJA_CHICA', [o]);
    return { ok: true, id: o.id, aviso };
  });
}
/** v150: efectivo recaudado de un día y caja chica ya sacada (para anotar caja chica "de ese día"). */
function efectivoCajaChica(token, fecha) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
  fecha = normFecha_(fecha) || hoy_();
  return Object.assign({ fecha }, efectivoDiaCC_(fecha));
}
function borrarCajaChica(token, id) {
  auth_(token, ['RENDICION', 'SUPERVISOR']);
  return withLock_(() => {
    asegurarCajaChica_();
    const x = read_('CAJA_CHICA').find(y => String(y.id) === String(id)); if (!x) throw new Error('No se encontró el movimiento.');
    deleteRows_('CAJA_CHICA', [x._row]); return { ok: true };
  });
}

/* ============ POZO DE MONEDAS (v171) ============
 * Las monedas que se cuentan en «Efectivo del día» no se depositan: van a un pozo. Pozo = monedas contadas (todos los días) − depósitos de monedas.
 * Hoja POZO_MONEDAS: id, fecha, tipo (DEPOSITO), monto, banco, operacion, obs, registrado_por, registrado. */
function asegurarPozoRaw_() {
  if (MEMO_.__pz) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('POZO_MONEDAS')) {
    const sh = ss.insertSheet('POZO_MONEDAS'), head = SCHEMA.POZO_MONEDAS;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.POZO_MONEDAS = null;
  }
  MEMO_.__pz = true;
}
function pozoDatos_() {
  asegurarPozo_();
  const por = {};
  read_('CONTEO_EFECTIVO').forEach(x => { if (x.vendedor === 'GENERAL') return; const m = Math.round(num_(x.monedas)); if (m > 0) { const f = normFecha_(x.fecha); por[f] = (por[f] || 0) + m; } });
  const entradas = Object.keys(por).sort().reverse().map(f => ({ fecha: f, monto: por[f] }));
  const nom = {}; read_('USUARIOS').forEach(u => nom[u.usuario] = u.nombre || u.usuario);
  const deps = read_('POZO_MONEDAS').filter(x => x.tipo === 'DEPOSITO').map(x => ({ id: String(x.id), fecha: normFecha_(x.fecha), monto: Math.round(num_(x.monto)), banco: x.banco || '', operacion: x.operacion || '', obs: x.obs || '',
    por: nom[x.registrado_por] || x.registrado_por || '', registrado: x.registrado || '' }));
  const entro = entradas.reduce((a, x) => a + x.monto, 0), depositado = deps.reduce((a, x) => a + x.monto, 0);
  deps.sort((a, b) => String(b.registrado).localeCompare(String(a.registrado)));
  return { saldo: entro - depositado, entro, depositado, entradas: entradas.slice(0, 60), depositos: deps.slice(0, 60) };
}
function getPozoMonedas(token) { auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']); return pozoDatos_(); }
/** datos: {fecha, monto, banco, operacion, obs} — depósito de monedas: baja el pozo. */
function guardarDepositoMonedas(token, datos) {
  const u = auth_(token, ['RENDICION', 'SUPERVISOR']); datos = datos || {};
  const monto = Math.round(num_(datos.monto)); if (!(monto > 0)) throw new Error('Escribe un monto mayor a cero.');
  return withLock_(() => {
    const p = pozoDatos_();
    if (monto > p.saldo) throw new Error('En el pozo solo hay $' + p.saldo.toLocaleString('es-CL') + ' en monedas.');
    const o = { id: uid_(), fecha: normFecha_(datos.fecha) || hoy_(), tipo: 'DEPOSITO', monto, banco: String(datos.banco || '').toUpperCase(), operacion: String(datos.operacion || '').trim(), obs: String(datos.obs || '').trim(), registrado_por: u.usuario, registrado: now_() };
    append_('POZO_MONEDAS', [o]); return { ok: true, id: o.id };
  });
}
function borrarDepositoMonedas(token, id) {
  auth_(token, ['RENDICION', 'SUPERVISOR']);
  return withLock_(() => {
    asegurarPozo_();
    const x = read_('POZO_MONEDAS').find(y => String(y.id) === String(id)); if (!x) throw new Error('No se encontró el depósito.');
    deleteRows_('POZO_MONEDAS', [x._row]); return { ok: true };
  });
}


/* ============ INVENTARIO DE HELADOS (v215) ============
 * Helados Kreems / Maca (cajas). Independiente del DTE y de Despacho: todo se anota a mano.
 * Hoja HELADOS_MOV: id, lote, fecha, tipo (INICIAL|INGRESO|SALIDA|AJUSTE), codigo, cantidad, documento, obs, registrado_por, registrado.
 * Stock = INICIAL + INGRESO + AJUSTE (con signo) − SALIDA. Un «lote» = un documento (factura recibida, guía o conteo) con varios productos.
 * Al crear la hoja se carga la planilla de Excel: stock inicial del 5-oct y una salida «Histórico» (hasta el 25-nov) que deja el stock final de la planilla. */
const HELADOS_DESDE_ = '2026-10-05', HELADOS_HASTA_HIST_ = '2026-11-25';
const HELADOS_ITEMS_ = [
  ["CR-6x20", "COOKIES & CREAM 20 x125g", "Paleta Cremosa", 247, 59],
  ["FR-1x20", "FRAMBUESA 20 x130g", "Paletas Frutales", 161, 34],
  ["RE-4x20", "FRAMBUESA CON LECHE CONDENSADA 20 x135g", "Paleta Rellena", 161, 37],
  ["CR-1x20", "CHOCOLATE BROWNIE 20 x125g", "Paleta Cremosa", 185, 66],
  ["FR-2x20", "FRUTILLA 20 x135g", "Paletas Frutales", 124, 47],
  ["RE-7x20", "MARACUYA CON LECHE CONDENSADA 20 x135g", "Paleta Rellena", 115, 38],
  ["FR-4x20", "MARACUYA 20 x130g", "Paletas Frutales", 122, 49],
  ["FR-5x20", "PINA 20 x135g", "Paletas Frutales", 67, 14],
  ["CR-4x20", "MANJAR BROWNIE 20 x130g", "Paleta Cremosa", 95, 44],
  ["CR-2x20", "CHOCOLATE CON ALMENDRAS 20 x125g", "Paleta Cremosa", 120, 75],
  ["RE-3x20", "COCO CREMA DE AVELLANAS CACAO 20 x115g", "Paleta Rellena", 60, 18],
  ["RE-8x20", "PLATANO CON MANJAR 20 x125g", "Paleta Rellena", 61, 21],
  ["GNY-13", "GALLETA NY Chocolate Nutella 140x12g", "Galletas Rellenas", 60, 21],
  ["GNY-4", "GALLETA NY Oreo Manjar 140x12g", "Galletas Rellenas", 54, 19],
  ["GNY-11", "GALLETA NY Red Velvet 140x12g", "Galletas Rellenas", 53, 18],
  ["CR-7x20", "YOGURT GRIEGO 20 x125g", "Paleta Cremosa", 45, 19],
  ["CR-3x20", "FRUTILLA A LA CREMA 20 x110g", "Paleta Cremosa", 66, 41],
  ["CR-10x20", "CHOCOLATE COOKIES CREAM 20 x125g", "Paleta Cremosa", 63, 40],
  ["GNY-10", "GALLETA NY Chocolate Chip 110x12g", "Galletas Simples", 35, 15],
  ["GNY-12", "GALLETA NY Pie de limón 140x12g", "Galletas Rellenas", 27, 16],
  ["GNY-7", "GALLETA NY Chocolate Mantequilla de Mani Crunchy 140x12g", "Galletas Rellenas", 26, 15],
  ["GNY-3", "GALLETA NY Chocolate Almendras Manjar 140x12g", "Galletas Rellenas", 31, 21],
  ["GNY-2", "GALLETA NY Cheesecake de maracuya 140x12g", "Galletas Rellenas", 14, 4],
  ["GNY-1", "GALLETA NY Frambuesa con Leche Condensada 140x12g", "Galletas Rellenas", 15, 8],
  ["GNY-9", "GALLETA NY Cumpleanera Chips 110x12g", "Galletas Simples", 13, 9],
  ["GNY-6", "GALLETA NY Coco Nutella 140x12g", "Galletas Rellenas", 7, 6],
  ["GNY-5", "GALLETA NY Limon Glaseado 110x12g", "Galletas Simples", 3, 3]
];
function asegurarHeladosRaw_() {
  if (MEMO_.__hel) return;
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName('HELADOS_MOV')) {
    const sh = ss.insertSheet('HELADOS_MOV'), head = SCHEMA.HELADOS_MOV;
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1);
    MEMO_.HELADOS_MOV = null;
    const filas = [], ahora = now_();
    HELADOS_ITEMS_.forEach(x => {
      filas.push({ id: uid_(), lote: 'INI', fecha: HELADOS_DESDE_, tipo: 'INICIAL', codigo: x[0], cantidad: x[3], documento: 'Stock inicial planilla', obs: '', registrado_por: 'SISTEMA', registrado: ahora });
      if (x[3] - x[4] !== 0) filas.push({ id: uid_(), lote: 'HIST', fecha: HELADOS_HASTA_HIST_, tipo: x[3] - x[4] > 0 ? 'SALIDA' : 'INGRESO', codigo: x[0], cantidad: Math.abs(x[3] - x[4]), documento: 'HISTORICO', obs: 'Ventas y guías del 5-oct al 25-nov según la planilla', registrado_por: 'SISTEMA', registrado: ahora });
    });
    append_('HELADOS_MOV', filas);
  }
  MEMO_.__hel = true;
}
function heladosDatos_() {
  asegurarHelados_();
  const nom = {}; read_('USUARIOS').forEach(u => nom[u.usuario] = u.nombre || u.usuario);
  const movs = read_('HELADOS_MOV'), info = {}; HELADOS_ITEMS_.forEach(x => info[x[0]] = x);
  const ac = {}; HELADOS_ITEMS_.forEach(x => ac[x[0]] = { ini: 0, ing: 0, sal: 0, aju: 0 });
  movs.forEach(m => { const a = ac[m.codigo]; if (!a) return; const c = num_(m.cantidad);
    if (m.tipo === 'INICIAL') a.ini += c; else if (m.tipo === 'INGRESO') a.ing += c; else if (m.tipo === 'SALIDA') a.sal += c; else if (m.tipo === 'AJUSTE') a.aju += c; });
  const semanas = Math.max(1, diasEntre_(HELADOS_DESDE_, hoy_()) / 7);
  const totVend = HELADOS_ITEMS_.reduce((s, x) => s + ac[x[0]].sal, 0);
  const prods = HELADOS_ITEMS_.map(x => { const a = ac[x[0]], stock = a.ini + a.ing + a.aju - a.sal, porSemana = a.sal / semanas;
    const pct = totVend > 0 ? a.sal / totVend : 0;
    return { codigo: x[0], nombre: x[1], categoria: x[2], inicial: a.ini, ingresos: a.ing, salidas: a.sal, ajustes: a.aju, stock, vendido: a.sal, porSemana: Math.round(porSemana * 10) / 10, pct,
      alcanza: porSemana > 0 ? Math.round(stock / porSemana * 10) / 10 : null, semaforo: pct >= 0.05 ? 'VERDE' : pct >= 0.02 ? 'AMARILLO' : 'ROJO' }; });
  const orden = prods.slice().sort((p, q) => q.vendido - p.vendido); orden.forEach((p, i) => p.ranking = (i && orden[i - 1].vendido === p.vendido) ? orden[i - 1].ranking : i + 1);
  const lotes = {};
  movs.filter(m => m.lote !== 'INI' && m.lote !== 'HIST').forEach(m => { const k = String(m.lote), l = lotes[k] || (lotes[k] = { lote: k, fecha: normFecha_(m.fecha), tipo: m.tipo, documento: m.documento || '', obs: m.obs || '', por: nom[m.registrado_por] || m.registrado_por || '', registrado: m.registrado || '', items: [] });
    l.items.push({ codigo: m.codigo, nombre: info[m.codigo] ? info[m.codigo][1] : m.codigo, cantidad: num_(m.cantidad) }); });
  const hist = Object.keys(lotes).map(k => lotes[k]).sort((a, b) => String(b.registrado).localeCompare(String(a.registrado))).slice(0, 80);
  return { productos: prods, semanas: Math.round(semanas * 10) / 10, desde: HELADOS_DESDE_, stock: prods.reduce((s, p) => s + p.stock, 0), vendido: totVend, ingresos: prods.reduce((s, p) => s + p.ingresos, 0), movimientos: hist };
}
function getHelados(token) { auth_(token, ['BODEGA', 'RENDICION', 'SUPERVISOR', 'GERENCIA']); return heladosDatos_(); }
/** datos: {fecha, tipo: INGRESO|SALIDA|AJUSTE, documento, obs, items:[{codigo, cantidad}]}. En AJUSTE la cantidad lleva signo (conteo − stock). */
function guardarHelados(token, datos) {
  const u = auth_(token, ['BODEGA', 'RENDICION', 'SUPERVISOR']); datos = datos || {};
  const tipo = String(datos.tipo || '').toUpperCase(); if (['INGRESO', 'SALIDA', 'AJUSTE'].indexOf(tipo) < 0) throw new Error('Tipo de movimiento no válido.');
  const items = (datos.items || []).map(i => ({ codigo: String(i.codigo || ''), cantidad: Math.round(num_(i.cantidad)) })).filter(i => i.codigo && i.cantidad !== 0);
  if (!items.length) throw new Error('Anota la cantidad de al menos un producto.');
  if (tipo !== 'AJUSTE' && items.some(i => i.cantidad < 0)) throw new Error('Las cantidades deben ser positivas.');
  const documento = String(datos.documento || '').trim(); if (tipo !== 'AJUSTE' && !documento) throw new Error(tipo === 'INGRESO' ? 'Escribe el N° de la factura recibida.' : 'Escribe el N° de la guía, factura o a quién se vendió.');
  return withLock_(() => {
    const d = heladosDatos_(), st = {}; d.productos.forEach(p => st[p.codigo] = p);
    items.forEach(i => { if (!st[i.codigo]) throw new Error('Producto desconocido: ' + i.codigo);
      if (tipo === 'SALIDA' && i.cantidad > st[i.codigo].stock) throw new Error(st[i.codigo].nombre + ': solo hay ' + st[i.codigo].stock + ' en stock.');
      if (tipo === 'AJUSTE' && st[i.codigo].stock + i.cantidad < 0) throw new Error(st[i.codigo].nombre + ': el stock no puede quedar negativo.'); });
    const lote = uid_(), f = normFecha_(datos.fecha) || hoy_(), ahora = now_();
    append_('HELADOS_MOV', items.map(i => ({ id: uid_(), lote, fecha: f, tipo, codigo: i.codigo, cantidad: i.cantidad, documento: tipo === 'AJUSTE' ? (documento || 'Conteo físico') : documento, obs: String(datos.obs || '').trim(), registrado_por: u.usuario, registrado: ahora })));
    return { ok: true, lote };
  });
}
function borrarHelados(token, lote) {
  auth_(token, ['BODEGA', 'RENDICION', 'SUPERVISOR']);
  return withLock_(() => {
    asegurarHelados_(); if (lote === 'INI' || lote === 'HIST') throw new Error('Ese registro viene de la planilla y no se borra.');
    const xs = read_('HELADOS_MOV').filter(m => String(m.lote) === String(lote)); if (!xs.length) throw new Error('No se encontró el registro.');
    deleteRows_('HELADOS_MOV', xs.map(x => x._row)); return { ok: true };
  });
}

/* ============================ DEPÓSITOS DE EFECTIVO ============================ */

const lista_ = v => String(v || '').split(',').map(x => x.trim()).filter(String);

/** Efectivo del día de un vendedor (folios y cobranza) y los depósitos ya registrados. */
function efectivoParaDepositar(token, fecha, vendedor) {
  const u = auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR']);
  const v = u.rol === 'VENDEDOR' ? u.usuario : vendedor;
  cargarDia_(fecha, ['DEPOSITOS', 'PAGOS', 'DESCUENTOS', 'DOCUMENTOS', 'COBRANZA', 'GASTOS', 'DEVOLUCIONES']);
  const deps = byFecha_('DEPOSITOS', fecha).filter(d => d.vendedor === v);
  const enDep = {}; deps.forEach(d => { lista_(d.folios).forEach(k => enDep[k] = d.id); lista_(d.cobranzas).forEach(k => enDep['C:' + k] = d.id); });
  const folios = docsDelDia_(fecha, v).map(d => ({ key: d.folio_key, folio: d.folio, cliente: d.cliente,
    efectivo: d.pagos.filter(p => p.forma === 'EFECTIVO').reduce((a, p) => a + p.monto, 0), deposito: enDep[d.folio_key] || '' }))
    .filter(x => x.efectivo > 0);
  const cobranzas = byFecha_('COBRANZA', fecha).filter(c => c.vendedor === v && c.forma === 'EFECTIVO')
    .map(c => ({ key: c.id, folio: c.folio, cliente: c.cliente, efectivo: num_(c.monto), deposito: enDep['C:' + c.id] || '' }));
  // el depósito ya no se asocia a folios: se compara en plata (efectivo del día) contra lo depositado. Los gastos SÍ se descuentan (v148)
  const gastos = byFecha_('GASTOS', fecha).filter(g => g.responsable === v).reduce((a, g) => a + num_(g.monto), 0);
  const efV = folios.reduce((a, x) => a + x.efectivo, 0), efC = cobranzas.reduce((a, x) => a + x.efectivo, 0), depositado = deps.reduce((a, d) => a + num_(d.monto), 0);
  const dev = byFecha_('DEVOLUCIONES', fecha).filter(x => x.origen === v).reduce((a, x) => a + Math.round(num_(x.monto)), 0);   // v139
  return { vendedor: v, estadoDia: estadoDia_(fecha), folios, cobranzas,
    resumen: { efectivoVentas: efV, efectivoCobranza: efC, gastos, devoluciones: dev, disponible: efV + efC - dev - gastos, depositado, saldo: efV + efC - dev - gastos - depositado },
    depositos: deps.map(d => ({ id: d.id, por: nomUsuario_(d.registrado_por), banco: d.banco, monto: num_(d.monto), referencia: d.referencia,
      folios: lista_(d.folios), cobranzas: lista_(d.cobranzas), incluido: incluidoDep_(d, folios, cobranzas), adjuntos: adjuntosDe_(d) })) };
}
function nomUsuario_(u) { const x = read_('USUARIOS').find(y => y.usuario === u); return x ? x.nombre : (u || ''); }
function incluidoDep_(d, folios, cobranzas) {
  const f = lista_(d.folios), c = lista_(d.cobranzas);
  return folios.filter(x => f.indexOf(x.key) >= 0).reduce((a, x) => a + x.efectivo, 0) +
    cobranzas.filter(x => c.indexOf(x.key) >= 0).reduce((a, x) => a + x.efectivo, 0);
}

function guardarDeposito(token, fecha, dep) {
  const u = auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR']);
  assertAbierta_(fecha);
  const v = u.rol === 'VENDEDOR' ? u.usuario : dep.vendedor;
  if (!v) throw new Error('Elige el vendedor.');
  if (BANCOS.indexOf(dep.banco) < 0) throw new Error('Elige el banco del depósito.');
  if (num_(dep.monto) <= 0) throw new Error('Ingresa el monto depositado.');
  return withLock_(() => {
    const ocupados = {};
    byFecha_('DEPOSITOS', fecha).filter(d => d.vendedor === v).forEach(d => { lista_(d.folios).forEach(k => ocupados[k] = 1); lista_(d.cobranzas).forEach(k => ocupados['C:' + k] = 1); });
    const rep = (dep.folios || []).filter(k => ocupados[k]).concat((dep.cobranzas || []).filter(k => ocupados['C:' + k]));
    if (rep.length) throw new Error('Algunos folios ya están en otro depósito: ' + rep.join(', '));
    const o = { id: uid_(), fecha, vendedor: v, banco: dep.banco, monto: num_(dep.monto), referencia: dep.referencia || '',
      folios: (dep.folios || []).join(','), cobranzas: (dep.cobranzas || []).join(','), obs: dep.obs || '', registrado_por: u.usuario, registrado: now_() };
    append_('DEPOSITOS', [o]); return o;
  });
}

function borrarDeposito(token, id) {
  const u = auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const d = read_('DEPOSITOS').find(x => x.id === id);
    if (!d) return true;
    assertAbierta_(d.fecha);
    if (u.rol === 'VENDEDOR' && d.vendedor !== u.usuario) throw new Error('Solo puedes borrar tus depósitos.');
    deleteRows_('DEPOSITOS', [d._row]); return true;
  });
}

/* ============================ DEVOLUCIONES (mermas y reprocesos) ============================ */
// Producto que vuelve a la bodega y no se puede vender: MERMA (se descarta) o REPROCESO (vuelve a producción).
// v139: la anota el bodeguero al recibir el retorno (solo producto, cantidad y tipo). El valor se calcula (cantidad × precio de lista) y se
// DESCUENTA de la rendición del vendedor del día en que vuelve (origen). El vendedor después indica de qué cliente es; la N° de la nota de
// crédito y el monto exacto los completa la encargada cuando se emite la NC.
const DEV_ROLES = ['BODEGA','RENDICION','SUPERVISOR'];
const DEV_TIPOS = ['MERMA','REPROCESO'];

/** Agrega la columna `rut` a DEVOLUCIONES si la hoja es de una versión anterior. */
function asegurarColsDevolucionesRaw_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('DEVOLUCIONES'); if (!sh) return;
  const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]; let n = h.filter(String).length, hecho = false;
  SCHEMA.DEVOLUCIONES.forEach(c => { if (h.indexOf(c) < 0) { sh.getRange(1, ++n).setValue(c).setFontWeight('bold'); hecho = true; } });
  if (hecho) { MEMO_.DEVOLUCIONES = null; SLICE_ = {}; }
}
/** Valor en pesos de una devolución: cantidad × precio de lista (PRODUCTOS.precio). 0 si el producto no tiene precio. */
function valorDevolucion_(p, cantidad, fecha, origen) {
  // v152: al precio con que Mi DTE facturó ese producto ese día (del vendedor de la ruta si se sabe); si no se facturó, el precio de lista
  let pr = 0;
  try { const pk = preciosKg_(byFecha_('VENTAS_DETALLE', fecha).filter(x => !esGuiaFlag_(x.es_guia))), c = codeKey_(p.codigo); pr = pk[(origen || '') + '|' + c] || pk[c] || 0; } catch (e) {}
  return Math.round(num_(cantidad) * (pr > 0 ? pr : num_(p.precio)));
}

function listarDevoluciones(token, fecha) {
  const u = auth_(token, DEV_ROLES.concat(['VENDEDOR']));
  return byFecha_('DEVOLUCIONES', fecha).filter(r => u.rol !== 'VENDEDOR' || r.origen === u.usuario)
    .map(r => { delete r._row; r.cantidad = num_(r.cantidad); r.monto = num_(r.monto); r.adjuntos = adjuntosDe_(r); return r; })
    .sort((a, b) => String(a.registrado) < String(b.registrado) ? 1 : -1);
}

/** o: {tipo, codigo, cantidad, origen (usuario del vendedor o ''), motivo, obs}. Opcionales: cliente, rut, nota_credito, monto (si no viene se calcula). */
function guardarDevolucion(token, fecha, o) {
  const u = auth_(token, DEV_ROLES);
  assertAbierta_(fecha);
  const tipo = String(o.tipo || '').toUpperCase();
  if (DEV_TIPOS.indexOf(tipo) < 0) throw new Error('Indica si es merma o reproceso.');
  const cantidad = num_(o.cantidad);
  if (!(cantidad > 0)) throw new Error('Ingresa la cantidad.');
  const p = read_('PRODUCTOS').find(x => codeKey_(x.codigo) === codeKey_(o.codigo));
  if (!p) throw new Error('Elige el producto.');
  return withLock_(() => {
    asegurarColsDevoluciones_();
    const monto = Math.round(num_(o.monto)) > 0 ? Math.round(num_(o.monto)) : valorDevolucion_(p, cantidad, fecha, String(o.origen || ''));
    const r = { id: uid_(), fecha, tipo, monto, origen: String(o.origen || ''), cliente: String(o.cliente || '').trim(), rut: String(o.rut || '').trim(), codigo: codeKey_(p.codigo), producto: p.nombre,
      unidad: p.unidad, cantidad, nota_credito: String(o.nota_credito || '').trim(), motivo: String(o.motivo || '').trim(), obs: String(o.obs || '').trim(), registrado_por: u.usuario, registrado: now_() };
    append_('DEVOLUCIONES', [r]); return r;
  });
}

/** El vendedor (o la oficina) indica de qué cliente es la devolución, para corregir su factura. Solo el vendedor dueño puede asignar la suya. */
function asignarDevolucionCliente(token, id, cliente, rut) {
  const u = auth_(token, ['VENDEDOR','RENDICION','SUPERVISOR']);
  const nom = String(cliente || '').trim(); if (!nom) throw new Error('Elige el cliente.');
  return withLock_(() => {
    asegurarColsDevoluciones_();
    const r = read_('DEVOLUCIONES').find(x => String(x.id) === String(id)); if (!r) throw new Error('No se encontró la devolución. Actualiza la pantalla e inténtalo de nuevo.');
    if (u.rol === 'VENDEDOR' && r.origen !== u.usuario) throw new Error('Esta devolución no es tuya.');
    assertAbierta_(r.fecha);
    const k = rutNorm_(rut), mc = k ? read_('CLIENTES').find(c => rutNorm_(c.rut) === k) : null;
    r.cliente = mc ? mc.razon_social : nom; r.rut = mc ? mc.rut : String(rut || '').trim();
    updateRow_('DEVOLUCIONES', r._row, r); return true;
  });
}

/** La encargada completa N° de nota de crédito y/o corrige el monto (cambia el descuento de la rendición de ese día). */
function completarDevolucion(token, id, datos) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    asegurarColsDevoluciones_();
    const r = read_('DEVOLUCIONES').find(x => String(x.id) === String(id)); if (!r) throw new Error('No se encontró la devolución. Actualiza la pantalla e inténtalo de nuevo.');
    assertAbierta_(r.fecha);
    if (datos.nota_credito !== undefined) r.nota_credito = String(datos.nota_credito || '').trim();
    if (datos.monto !== undefined && datos.monto !== '') { const m = Math.round(num_(datos.monto)); if (m < 0) throw new Error('El monto no puede ser negativo.'); r.monto = m; }
    updateRow_('DEVOLUCIONES', r._row, r); return true;
  });
}

function borrarDevolucion(token, id) {
  auth_(token, DEV_ROLES);
  return withLock_(() => {
    const r = read_('DEVOLUCIONES').find(x => String(x.id) === String(id));
    if (!r) return true;
    assertAbierta_(r.fecha);
    deleteRows_('DEVOLUCIONES', [r._row]); return true;
  });
}

/** v152: PRECIO DE MI DTE. Precio por kilo = total facturado / kilos facturados ese día (Informe de ventas), así un descuento del día se toma tal cual.
 * Claves del resultado: «codigo» = promedio del día para ese producto; «vendedor|codigo» = promedio de ESE vendedor (sus clientes pueden tener otro precio).
 * Quien lo usa busca primero «vendedor|codigo» y si no hay, «codigo». Si ese día no se facturó el producto, queda el precio de la lista (PRODUCTOS.precio). */
function preciosKg_(detV) {
  const t = {}, q = {}, tv = {}, qv = {};
  detV.forEach(x => { const c = codeKey_(x.codigo), k = x.vendedor + '|' + c, cant = num_(x.cantidad), tot = num_(x.total);
    t[c] = (t[c] || 0) + tot; q[c] = (q[c] || 0) + cant; tv[k] = (tv[k] || 0) + tot; qv[k] = (qv[k] || 0) + cant; });
  const p = {};
  read_('PRODUCTOS').forEach(x => { const c = codeKey_(x.codigo); p[c] = q[c] > 0 ? t[c] / q[c] : num_(x.precio); });
  Object.keys(q).forEach(c => { if (!(c in p)) p[c] = q[c] > 0 ? t[c] / q[c] : 0; });
  Object.keys(qv).forEach(k => { if (qv[k] > 0) p[k] = tv[k] / qv[k]; });
  return p;
}
/** Kilos de un vendedor: salida − retorno vs facturado, por producto, con 2 decimales, y la diferencia valorizada en pesos
 *  (positivo = salió y no volvió ni se facturó: informativo). */
function kilosDe_(v, desp, detV, unidad, precios, anul) {
  const m = {};
  const it = (c, nombre) => m[c] = m[c] || { codigo: c, producto: nombre, salida: 0, retorno: 0, facturado: 0 };
  desp.filter(x => x.vendedor === v && x.unidad !== 'UN').forEach(x => { const o = it(codeKey_(x.codigo), x.producto); o.salida += num_(x.salida); o.retorno += num_(x.retorno); });
  detV.filter(x => x.vendedor === v && unidad[codeKey_(x.codigo)] !== 'UN').forEach(x => { it(codeKey_(x.codigo), x.producto).facturado += num_(x.cantidad); });
  (anul || []).filter(x => x.vendedor === v).forEach(x => { it(x.codigo, x.producto).facturado -= x.kg; });     // kilos de folios anulados (aprobados): no se vendieron
  const r2 = n => Math.round(n * 100) / 100, L = Object.keys(m).map(c => m[c]);
  const detalle = L.map(o => { const dif = o.salida - o.retorno - o.facturado, pr = precios[v + '|' + o.codigo] || precios[o.codigo] || 0;
    return { codigo: o.codigo, producto: nombreVis_(o.producto), salida: r2(o.salida), retorno: r2(o.retorno), facturado: r2(o.facturado), diferencia: r2(dif), precio: Math.round(pr), monto: Math.round(dif * pr) }; });
  const salida = L.reduce((a, o) => a + o.salida, 0), retorno = L.reduce((a, o) => a + o.retorno, 0), fact = L.reduce((a, o) => a + o.facturado, 0);
  return { salida: r2(salida), retorno: r2(retorno), vendido: r2(salida - retorno), facturado: r2(fact), diferencia: r2(salida - retorno - fact),
    diferenciaPesos: detalle.reduce((a, d) => a + d.monto, 0), detalle: detalle.filter(d => Math.abs(d.diferencia) >= 0.005) };
}

/* ============================ PRECIOS DE LISTA (v122) ============================ */
// Precio de lista de cada producto (hoja PRODUCTOS, columna precio). Lo usa la diferencia de kilos en plata (preciosKg_).
function listarPrecios(token) {
  auth_(token, ['ADMIN', 'SUPERVISOR']);
  return read_('PRODUCTOS').filter(p => String(p.activo).toUpperCase() !== 'FALSE' && p.seccion !== 'CAMARA' && p.categoria !== 'REVISAR')
    .sort((a, b) => (a.orden || 999) - (b.orden || 999))
    .map(p => ({ codigo: codeKey_(p.codigo), nombre: p.nombre, categoria: p.categoria || '', unidad: p.unidad === 'KG' ? 'KG' : 'UN', precio: num_(p.precio) }));
}
/** cambios: [{codigo, precio}]. Solo cambia el precio de los productos indicados. */
function guardarPrecios(token, cambios) {
  const u = auth_(token, ['ADMIN', 'SUPERVISOR']);
  cambios = (cambios || []).slice(0, 500);
  if (!cambios.length) throw new Error('No hay cambios para guardar.');
  return withLock_(() => {
    const por = {}; read_('PRODUCTOS').forEach(p => por[codeKey_(p.codigo)] = p);
    let n = 0; const log = [];
    cambios.forEach(c => {
      const p = por[codeKey_(c.codigo)]; if (!p) return;
      const v = Math.round(Number(String(c.precio).replace(',', '.')) * 100) / 100;
      if (!(v >= 0) || v > 100000000) throw new Error('Precio no válido en ' + p.nombre + '.');
      if (num_(p.precio) === v) return;
      log.push(p.nombre + ': ' + num_(p.precio) + ' → ' + v); p.precio = v; updateRow_('PRODUCTOS', p._row, p); n++;
    });
    if (log.length) Logger.log('Precios cambiados por ' + u.usuario + ' (' + now_() + '): ' + log.join(' | '));
    limpiarCache_('PRODUCTOS');
    return { cambiados: n };
  });
}

/* ============================ CONTEO DE EFECTIVO Y DEPÓSITO ============================ */
// La encargada cuenta el efectivo de cada vendedor: billetes y monedas por denominación (las monedas no se depositan).
// A depositar = billetes contados − caja chica. Esperado = efectivo de ventas + cobranza − lo que el vendedor ya depositó.
const BILLETES = [20000, 10000, 5000, 2000, 1000];
const MONEDAS = [500, 100, 50, 10];   // v132: monedas por denominación; `monedas` sigue siendo el total en $ (lo usan todos los cálculos)
function asegurarColsConteoRaw_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('CONTEO_EFECTIVO'); if (!sh) return;
  const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]; let n = h.filter(String).length, hecho = false;
  MONEDAS.forEach(m => { const c = 'm' + m; if (h.indexOf(c) < 0) { sh.getRange(1, ++n).setValue(c).setFontWeight('bold'); hecho = true; } });
  if (hecho) { MEMO_.CONTEO_EFECTIVO = null; SLICE_ = {}; }
}

/** v309: cobranza en EFECTIVO del día pagada por distribuidores (no se rinden como vendedor): se cuenta aparte con billetes. */
const DIST_COB = 'DIST_COBRANZA', DIST_COB_NOMBRE = 'Cobranza de distribuidores (efectivo)';
function efectivoCobDist_(fecha) {
  const rutFolio = {}; byFecha_('DOCUMENTOS', fecha).forEach(d => { if (d.rut) rutFolio[String(d.folio).replace(/\D/g, '')] = d.rut; });
  return byFecha_('COBRANZA', fecha).filter(c => c.forma === 'EFECTIVO').reduce((a, c) => {
    const e = tipoCliente_({ rut: c.rut || rutFolio[String(c.folio || '').replace(/\D/g, '')] || '', cliente: c.cliente });
    return a + (e && e[0] === 'D' ? Math.round(num_(c.monto)) : 0); }, 0);
}
/** v310: alerta si el efectivo cobrado a distribuidores no está contado con billetes (o no cuadra). */
function alertaConteoDist_(fecha) {
  const esp = efectivoCobDist_(fecha); if (esp <= 0) return [];
  const x = byFecha_('CONTEO_EFECTIVO', fecha).filter(c => c.vendedor === DIST_COB)[0];
  const money = n => '$' + Math.abs(n).toLocaleString('es-CL');
  if (!x) return [DIST_COB_NOMBRE + ': falta detallar el conteo de billetes (' + money(esp) + ')'];
  let tot = Math.round(num_(x.monedas)); BILLETES.forEach(b => tot += b * Math.round(num_(x['b' + b])));
  const d = tot - esp;
  return d ? [DIST_COB_NOMBRE + ': efectivo ' + (d < 0 ? 'FALTA' : 'SOBRA') + ' ' + money(d)] : [];
}
function getConteoEfectivo(token, fecha) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  const r = resumen_(fecha);
  const nombres = {}; read_('USUARIOS').forEach(u => nombres[u.usuario] = u.nombre);
  const guardado = {}; byFecha_('CONTEO_EFECTIVO', fecha).forEach(x => guardado[x.vendedor] = x);
  const fila = x => { const o = {}; BILLETES.forEach(b => o['b' + b] = Math.round(num_((x || {})['b' + b]))); o.monedas = Math.round(num_((x || {}).monedas)); let cm = 0; MONEDAS.forEach(m => { o['m' + m] = Math.round(num_((x || {})['m' + m])); cm += o['m' + m] * m; }); o.monedasOtras = Math.max(0, o.monedas - cm); return o; };
  const g = guardado.GENERAL || {}, efDist = efectivoCobDist_(fecha);
  return { fecha, estado: r.estado,
    vendedores: r.porVendedor.map(t => Object.assign({ usuario: t.vendedor, nombre: t.nombre || nombres[t.vendedor] || t.vendedor, esperado: t.efectivoEntregar, guardado: !!guardado[t.vendedor] }, fila(guardado[t.vendedor])))
      .concat(efDist > 0 || guardado[DIST_COB] ? [Object.assign({ usuario: DIST_COB, nombre: DIST_COB_NOMBRE, esperado: efDist, guardado: !!guardado[DIST_COB] }, fila(guardado[DIST_COB]))] : []),
    cajaChicaConteo: Math.round(num_(g.caja_chica)), cajaChicaBil: ccBilletesDia_(fecha), cajaChicaDia: ccDia_(fecha), cajaChica: Math.round(num_(g.caja_chica)) + ccDia_(fecha), efectivoRecaudado: r.porVendedor.reduce((a, t) => a + Math.max(0, Math.round(num_(t.efectivoEntregar))), 0), obs: g.obs || '' };
}

/** datos: {filas:[{vendedor, b20000, b10000, b5000, b2000, b1000, monedas}], cajaChica, obs} */
function guardarConteoEfectivo(token, fecha, datos) {
  const u = auth_(token, ['RENDICION','SUPERVISOR']);
  assertAbierta_(fecha);
  const n = x => { const v = Math.round(num_(x)); if (v < 0) throw new Error('Las cantidades no pueden ser negativas.'); return v; };
  return withLock_(() => {
    asegurarColsConteo_();
    const previo = {}; read_('CONTEO_EFECTIVO').filter(x => x.fecha === fecha).forEach(x => previo[x.vendedor] = x);
    const nuevas = [];
    const poner = o => { const p = previo[o.vendedor]; o.key = fecha + '|' + o.vendedor; o.fecha = fecha; o.registrado_por = u.usuario; o.registrado = now_();
      if (p) updateRow_('CONTEO_EFECTIVO', p._row, o); else nuevas.push(o); };
    (datos.filas || []).forEach(f => { const o = { vendedor: String(f.vendedor), caja_chica: '', obs: '' }; BILLETES.forEach(b => o['b' + b] = n(f['b' + b]));
      let mt = n(f.monedasOtras); MONEDAS.forEach(m => { o['m' + m] = n(f['m' + m]); mt += o['m' + m] * m; }); o.monedas = mt; poner(o); });
    const g = { vendedor: 'GENERAL', monedas: 0, m500: 0, m100: 0, m50: 0, m10: 0, caja_chica: n(datos.cajaChica), obs: String(datos.obs || '').trim() }; BILLETES.forEach(b => g['b' + b] = 0); poner(g);
    if (nuevas.length) append_('CONTEO_EFECTIVO', nuevas);
    return true;
  });
}

/* ============================ RESUMEN / RENDICIÓN ============================ */

/** v108: efectivo contado por vendedor (billetes + monedas de CONTEO_EFECTIVO). Solo incluye a quien ya tiene conteo. */
function contadoPorVendedor_(fecha) {
  const m = {};
  byFecha_('CONTEO_EFECTIVO', fecha).forEach(x => {
    if (!x.vendedor || x.vendedor === 'GENERAL') return;
    m[x.vendedor] = BILLETES.reduce((a, b) => a + b * num_(x['b' + b]), 0) + num_(x.monedas);
  });
  return m;
}
function resumen_(fecha) {
  cargarDia_(fecha, ['DOCUMENTOS', 'PAGOS', 'DESCUENTOS', 'DESPACHO', 'VENTAS_DETALLE', 'COBRANZA', 'GASTOS', 'DEPOSITOS', 'PROVEEDORES', 'CONSUMO', 'DEVOLUCIONES']);
  const docs = docsDelDia_(fecha);
  const devs = byFecha_('DEVOLUCIONES', fecha);
  const desp = byFecha_('DESPACHO', fecha);
  const detV = remapDetV_(byFecha_('VENTAS_DETALLE', fecha).filter(r => !esGuiaFlag_(r.es_guia)), docs);
  const unidad = {}; read_('PRODUCTOS').forEach(p => unidad[codeKey_(p.codigo)] = p.unidad);
  const hayDetalle = detV.length > 0;
  const precios = preciosKg_(detV);
  const cob = byFecha_('COBRANZA', fecha), gas = byFecha_('GASTOS', fecha), deps = byFecha_('DEPOSITOS', fecha);
  const prov = byFecha_('PROVEEDORES', fecha), cons = byFecha_('CONSUMO', fecha);
  const vend = rendidores_(docs).map(v => v.usuario);

  const contados = contadoPorVendedor_(fecha);
  const porVendedor = vend.map(v => {
    const ds = docs.filter(d => d.vendedor === v);
    const tot = { vendedor: v, nombre: nombreRend_(v), documentos: ds.length, pendientes: ds.filter(d => d.estado !== 'DETALLADO').length,
      venta: 0, contado: 0, credito: 0, descuentos: 0, descPendientes: 0 };
    FORMAS.forEach(f => tot[f] = 0);
    ds.forEach(d => {
      tot.venta += d.total; tot.descuentos += d.descAprob;
      d.descuentos.filter(x => x.estado === 'PENDIENTE').forEach(x => tot.descPendientes += x.monto);
      d.pagos.forEach(p => { tot[p.forma] += p.monto; });
    });
    tot.bancos = {}; BANCOS.forEach(b => tot.bancos[b] = 0);
    ds.forEach(d => d.pagos.filter(p => p.forma === 'TRANSFERENCIA' || p.forma === 'DEP_EFECTIVO')
      .forEach(p => { const b = BANCOS.indexOf(p.banco) >= 0 ? p.banco : 'BICE'; tot.bancos[b] += p.monto; }));
    const dvv = devs.filter(x => x.origen === v);      // v139: mermas/devoluciones que trajo el vendedor: se descuentan de su rendición de ese día
    tot.devoluciones = dvv.reduce((a, x) => a + Math.round(num_(x.monto)), 0); tot.devolucionesN = dvv.length; tot.devSinCliente = dvv.filter(x => !String(x.cliente || '').trim()).length;
    tot.nc = tot.NOTA_CREDITO; tot.ventaDocs = tot.venta; tot.venta = tot.venta - tot.nc - tot.devoluciones;     // v130: la venta documentada ya viene sin las notas de crédito (y v139 sin devoluciones)
    // v107: un cheque de venta es crédito hasta que se cobra
    tot.creditoVenta = tot.CREDITO; tot.creditoCheque = tot.CHEQUE; tot.credito = tot.creditoVenta + tot.creditoCheque;
    tot.contado = tot.venta - tot.credito - tot.descuentos;
    const c = cob.filter(x => x.vendedor === v);
    tot.cobranza = c.reduce((a, x) => a + num_(x.monto), 0);
    tot.cobranzaEfectivo = c.filter(x => x.forma === 'EFECTIVO').reduce((a, x) => a + num_(x.monto), 0);
    tot.gastos = gas.filter(x => x.responsable === v).reduce((a, x) => a + num_(x.monto), 0);
    const dv = deps.filter(x => x.vendedor === v);
    tot.depositos = dv.reduce((a, x) => a + num_(x.monto), 0);
    const dvF = dv.filter(x => lista_(x.folios).length || lista_(x.cobranzas).length);       // depósitos antiguos asociados a folios
    tot.depositoExceso = Math.max(0, tot.depositos - (tot.EFECTIVO + tot.cobranzaEfectivo - tot.devoluciones - tot.gastos));
    if (dvF.length) {
      const ef = {}; ds.forEach(d => ef[d.folio_key] = d.pagos.filter(p => p.forma === 'EFECTIVO').reduce((a, p) => a + p.monto, 0));
      const efc = {}; c.filter(x => x.forma === 'EFECTIVO').forEach(x => efc[x.id] = num_(x.monto));
      const incl = dvF.reduce((a, d) => a + lista_(d.folios).reduce((s, k) => s + (ef[k] || 0), 0) + lista_(d.cobranzas).reduce((s, k) => s + (efc[k] || 0), 0), 0);
      tot.depositoDif = dvF.reduce((a, x) => a + num_(x.monto), 0) - incl;
    } else tot.depositoDif = 0;
    tot.efectivoEntregar = tot.EFECTIVO + tot.cobranzaEfectivo - tot.devoluciones - tot.gastos - tot.depositos;   // v148: el gasto baja lo que se entrega (lo repone la caja chica al otro día); v139: la devolución baja lo que se cobra
    tot.debeEntregar = tot.efectivoEntregar + tot.gastos;   // v194: lo que debía entregar ANTES de cubrir gastos con la plata de la ruta (no cambia por los gastos)
    tot.reposicion = reposDe_(fecha, v);   // v148: gastos de este día ya repuestos desde la caja chica (informativo: no cambia lo que se entrega)
    tot.gastoPorReponer = Math.max(0, tot.gastos - tot.reposicion);   // v194: gasto cubierto con plata de la ruta que la caja chica aún no repone
    // v108: lo contado en la pestaña Efectivo contra lo que debe entregar (solo aviso)
    tot.efectivoContado = contados[v] === undefined ? null : contados[v];
    tot.efectivoDif = tot.efectivoContado === null ? 0 : tot.efectivoContado - tot.efectivoEntregar;
    const k = desp.filter(x => x.vendedor === v);
    tot.kilos = kilosDe_(v, desp, detV, unidad, precios, anulKg_(fecha));
    tot.sinRetorno = k.filter(x => x.salida !== '' && x.retorno === '').length;
    // la diferencia de kilos solo se evalúa cuando ya se registró todo el retorno
    tot.kilos.alerta = hayDetalle && tot.kilos.salida > 0 && tot.sinRetorno === 0 && Math.abs(tot.kilos.diferencia) > CFG.TOLERANCIA_KG;
    return tot;
  }).filter(t => t.documentos || t.kilos.salida || t.cobranza || t.gastos || t.depositos || t.devoluciones);

  const sinAsignar = docs.filter(d => !d.vendedor);
  const sum = (arr) => arr.reduce((a, x) => a + num_(x.monto), 0);
  return {
    fecha, estado: estadoDia_(fecha), porVendedor, hayDetalle,
    sinAsignar: sinAsignar.map(d => ({ folio_key: d.folio_key, tipo: d.tipo, folio: d.folio, cliente: d.cliente, total: d.total, terminal: d.terminal })),
    totales: {
      venta: porVendedor.reduce((a, t) => a + t.venta, 0), nc: porVendedor.reduce((a, t) => a + t.nc, 0),
      credito: porVendedor.reduce((a, t) => a + t.credito, 0),
      efectivo: porVendedor.reduce((a, t) => a + t.efectivoEntregar, 0),
      devoluciones: devs.length,
      cobranza: sum(cob), proveedores: sum(prov), consumo: sum(cons), gastos: sum(gas), depositos: sum(deps)
    },
    alertas: []
      .concat(sinAsignar.length ? [sinAsignar.length + ' documento(s) sin vendedor asignado'] : [])
      .concat(porVendedor.filter(t => t.pendientes).map(t => t.vendedor + ': ' + t.pendientes + ' folio(s) sin detallar'))
      .concat(porVendedor.filter(t => t.descPendientes).map(t => t.vendedor + ': descuentos por autorizar'))
      .concat(porVendedor.filter(t => t.depositoDif).map(t => t.vendedor + ': el depósito ' + (t.depositoDif > 0 ? 'supera' : 'no alcanza') +
        ' el efectivo de los folios que incluye (diferencia $' + Math.abs(t.depositoDif).toLocaleString('es-CL') + ')'))
      .concat(porVendedor.filter(t => t.depositoExceso).map(t => t.vendedor + ': depositó $' + t.depositoExceso.toLocaleString('es-CL') + ' más que el efectivo del día'))
      .concat(porVendedor.filter(t => t.efectivoContado !== null && t.efectivoDif).map(t => t.vendedor + ': efectivo ' + (t.efectivoDif < 0 ? 'FALTA' : 'SOBRA') + ' $' + Math.abs(t.efectivoDif).toLocaleString('es-CL')))
      .concat(porVendedor.filter(t => t.efectivoContado === null && !t.pendientes && t.efectivoEntregar > 0).map(t => t.vendedor + ': falta contar el efectivo'))
      .concat(fecha ? alertaConteoDist_(fecha) : [])
      .concat(porVendedor.filter(t => t.devSinCliente).map(t => t.vendedor + ': ' + t.devSinCliente + ' devolución(es) sin cliente asignado'))
      .concat(porVendedor.filter(t => t.sinRetorno).map(t => t.vendedor + ': falta registrar retorno de ' + t.sinRetorno + ' producto(s)'))
      .concat(porVendedor.filter(t => t.kilos.alerta).map(t => t.vendedor + ': ' + Math.abs(t.kilos.diferencia).toFixed(2).replace('.', ',') + ' kg ($' + Math.abs(t.kilos.diferenciaPesos).toLocaleString('es-CL') + ') ' +
        (t.kilos.diferencia > 0 ? 'salieron y no volvieron ni se facturaron' : 'facturados de más respecto a lo que salió')))
      .concat(fecha && !hayDetalle && desp.length ? ['Falta importar el Informe de ventas (kilos por producto) para cruzar kilos'] : [])
  };
}

function getResumen(token, fecha) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA']);
  return resumen_(fecha);
}

/**
 * Inspección final por vendedor: todo lo que la encargada revisa antes de recibir el efectivo.
 * Mismas cuentas que la hoja del vendedor en el archivo de rendición. vendedor = '' → todos los que tuvieron movimiento.
 */
/** v110: desglose por día real cuando una rendición junta varios días (vendedor que rinde con el día anterior). Devuelve [] si es un solo día. */
function porDia_(ds, cs, gs) {
  const m = {}; const o = f => m[f] = m[f] || { fecha: f, documentos: 0, venta: 0, efVentas: 0, credito: 0, efCob: 0, gastos: 0 };
  ds.forEach(d => { const x = o(d.fecha); x.documentos++; x.venta += num_(d.total) - num_(d.descAprob); (d.pagos || []).forEach(p => { if (p.forma === 'EFECTIVO') x.efVentas += p.monto; else if (p.forma === 'CREDITO' || p.forma === 'CHEQUE') x.credito += p.monto; }); });
  cs.forEach(c => { if (c.forma === 'EFECTIVO') o(c.fecha).efCob += num_(c.monto); else o(c.fecha); });
  gs.forEach(g => { o(g.fecha).gastos += num_(g.monto); });
  const l = Object.keys(m).sort().map(k => m[k]);
  return l.length > 1 ? l : [];
}
function getInspeccion(token, fecha, vendedor) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA']);
  cargarDia_(fecha, ['DOCUMENTOS', 'PAGOS', 'DESCUENTOS', 'COBRANZA', 'GASTOS', 'DEPOSITOS', 'DESPACHO', 'VENTAS_DETALLE', 'DEVOLUCIONES']);
  const docsI = docsDelDia_(fecha);
  const detV = remapDetV_(byFecha_('VENTAS_DETALLE', fecha).filter(r => !esGuiaFlag_(r.es_guia)), docsI);
  const unidadP = {}; read_('PRODUCTOS').forEach(p => unidadP[codeKey_(p.codigo)] = p.unidad);
  const precios = preciosKg_(detV);
  const docs = docsDelDia_(fecha), cob = byFecha_('COBRANZA', fecha), gas = byFecha_('GASTOS', fecha), deps = byFecha_('DEPOSITOS', fecha);
  const desp = byFecha_('DESPACHO', fecha);
  const rutFolio = {}, rutNombre = {};
  read_('DOCUMENTOS').forEach(d => { if (!d.rut) return; rutFolio[String(d.folio).replace(/\D/g, '')] = d.rut; rutNombre[normTxt_(d.cliente)] = d.rut; });
  const rutCob = c => rutFolio[String(c.folio || '').replace(/\D/g, '')] || rutNombre[normTxt_(c.cliente)] || '';
  const doc = d => d.tipo.replace(' Electrónica', '') + ' ' + d.folio;
  const bancoTr = b => BANCOS.indexOf(b) >= 0 ? b : 'BICE';     // igual que en el archivo de rendición
  const momentoCh = f => f && f > fecha ? 'A fecha' : 'Al día';       // cheque al día o a fecha
  const contados = contadoPorVendedor_(fecha), devsDia = byFecha_('DEVOLUCIONES', fecha);
  const lista = rendidores_(docs).filter(v => !vendedor || v.usuario === vendedor);
  const out = lista.map(v => {
    const ds = docs.filter(d => d.vendedor === v.usuario), cs = cob.filter(c => c.vendedor === v.usuario);
    const gs = gas.filter(g => g.responsable === v.usuario), dps = deps.filter(d => d.vendedor === v.usuario);
    if (!ds.length && !cs.length && !gs.length && !dps.length && !desp.some(x => x.vendedor === v.usuario) && vendedor !== v.usuario) return null;
    const transf = {}; BANCOS.forEach(b => transf[b] = []);
    const cheques = [], creditos = [], cobranza = [];
    let venta = 0, credito = 0, nc = 0, desc = 0, efVentas = 0, chequesVenta = 0;
    ds.forEach(d => {
      venta += num_(d.total); desc += num_(d.descAprob);
      d.pagos.forEach(p => {
        const base = { cliente: d.cliente, rut: d.rut || '', origen: doc(d), tipo: 'Venta', monto: p.monto };
        if (p.forma === 'EFECTIVO') efVentas += p.monto;
        else if (p.forma === 'TRANSFERENCIA' || p.forma === 'DEP_EFECTIVO') transf[bancoTr(p.banco)].push(base);
        else if (p.forma === 'CHEQUE') { chequesVenta += p.monto; cheques.push(Object.assign(base, { numero: p.cheque_numero || '', banco: p.banco, fechaCheque: p.cheque_fecha || '', momento: momentoCh(p.cheque_fecha), titular: p.cheque_titular || '' })); }
        else if (p.forma === 'CREDITO') { credito += p.monto; creditos.push(base); }
        else if (p.forma === 'NOTA_CREDITO') nc += p.monto;
      });
    });
    let efCob = 0;
    cs.forEach(c => {
      const m = num_(c.monto), rut = rutCob(c), origen = 'Cobranza' + (c.folio ? ' folio ' + c.folio : '');
      cobranza.push({ cliente: c.cliente, rut, folio: c.folio || '', forma: c.forma, banco: c.banco || '', numero: c.cheque_numero || '', monto: m });
      if (c.forma === 'EFECTIVO') efCob += m;
      else if (c.forma === 'TRANSFERENCIA' || c.forma === 'DEP_EFECTIVO') transf[bancoTr(c.banco)].push({ cliente: c.cliente, rut, origen, tipo: 'COBRANZA', monto: m });
      else if (c.forma === 'CHEQUE') cheques.push({ cliente: c.cliente, rut, origen, tipo: 'COBRANZA', monto: m, numero: c.cheque_numero || '', banco: c.banco, fechaCheque: c.cheque_fecha || '', momento: momentoCh(c.cheque_fecha), titular: c.cheque_titular || '' });
    });
    const gastos = gs.map(g => ({ concepto: g.concepto, respaldo: g.respaldo || '', monto: num_(g.monto) }));
    const depositos = dps.map(d => ({ banco: d.banco, referencia: d.referencia || '', monto: num_(d.monto) }));
    const tGas = gastos.reduce((a, x) => a + x.monto, 0), tDep = depositos.reduce((a, x) => a + x.monto, 0);
    const devoluciones = devsDia.filter(x => x.origen === v.usuario).map(x => ({ id: x.id, tipo: x.tipo, producto: x.producto, cantidad: num_(x.cantidad), unidad: x.unidad, cliente: x.cliente || '', rut: x.rut || '', nota_credito: x.nota_credito || '', monto: Math.round(num_(x.monto)) }));
    const tDev = devoluciones.reduce((a, x) => a + x.monto, 0);
    return {
      usuario: v.usuario, nombre: v.nombre, terminal: v.terminales || '',
      documentos: ds.length, detallados: ds.filter(d => d.estado === 'DETALLADO').length,
      docsEfectivo: ds.filter(d => d.pagos.some(p => p.forma === 'EFECTIVO')).length,
      totales: { venta: venta - nc - tDev, ventaDocs: venta, credito, chequesVenta, creditoTotal: credito + chequesVenta, nc, devoluciones: tDev, devolucionesN: devoluciones.length, devSinCliente: devoluciones.filter(x => !x.cliente).length, descuentos: desc, contado: venta - nc - tDev - credito - chequesVenta - desc, efVentas, efCob, gastos: tGas, depositos: tDep,
        efContado: contados[v.usuario] === undefined ? null : contados[v.usuario],
        entregar: efVentas + efCob - tDev - tGas - tDep, debeEntregar: efVentas + efCob - tDev - tDep, porReponer: Math.max(0, tGas - reposDe_(fecha, v.usuario)), reposicion: reposDe_(fecha, v.usuario), cheques: cheques.reduce((a, x) => a + x.monto, 0) },
      transf, cheques, cobranza, gastos, depositos, devoluciones, creditos, porDia: porDia_(ds, cs, gs),
      kilos: kilosDe_(v.usuario, desp, detV, unidadP, precios, anulKg_(fecha)), sinRetorno: desp.filter(x => x.vendedor === v.usuario && x.salida !== '' && x.retorno === '').length,
      folios: ds.map(d => ({ folio_key: d.folio_key, folio: d.folio, tipo: d.tipo.replace(' Electrónica', ''), cliente: d.cliente, rut: d.rut || '',
        total: num_(d.total), estado: d.estado, descAprob: num_(d.descAprob), detalladoPor: d.detalladoPor || '',
        descPend: d.descuentos.some(x => x.estado === 'PENDIENTE'),
        pagos: d.pagos.map(p => ({ forma: p.forma, banco: p.banco, monto: p.monto, numero: p.cheque_numero || '' })) }))
    };
  }).filter(Boolean);
  return { fecha, vendedores: out, generado: Utilities.formatDate(new Date(), CFG.TZ || 'America/Santiago', 'dd-MM-yyyy HH:mm') };
}

function cerrarRendicion(token, fecha, forzar) {
  const u = auth_(token, ['RENDICION','SUPERVISOR']);
  return withLock_(() => {
    const r = resumen_(fecha);
    if (r.estado === 'CERRADA') throw new Error('Esta rendición ya está cerrada.');
    if (r.alertas.length && !forzar) return { ok: false, alertas: r.alertas };
    const url = generarArchivo_(fecha, r);
    const reg = read_('RENDICIONES').find(x => x.fecha === fecha);
    const obj = { fecha, estado: 'CERRADA', cerrado_por: u.usuario, cerrado: now_(), archivo_url: url,
      resumen_json: JSON.stringify(r.totales) };
    reg ? updateRow_('RENDICIONES', reg._row, obj) : append_('RENDICIONES', [obj]);
    return { ok: true, url };
  });
}

/** Genera el archivo tal como quedaría, sin cerrar el día. */
function vistaPreviaRendicion(token, fecha) {
  auth_(token, ['RENDICION','SUPERVISOR']);
  // v159: sin el candado (solo lee la app y escribe en la planilla de Drive; con el candado bloqueaba los guardados de todos).
  FRESCO_ = true; MEMO_ = {}; SLICE_ = {};
  const reg = read_('RENDICIONES').find(x => x.fecha === fecha);
  if (reg && reg.estado === 'CERRADA' && reg.archivo_url) return { url: reg.archivo_url };      // día cerrado: ya está el definitivo
  return { url: generarArchivo_(fecha, resumen_(fecha), true) };
}

/** v180: ¿ya existe la planilla de este día? Devuelve su enlace sin generar nada ({url:'', ...} si no hay). */
function archivoRendicion(token, fecha) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA','ADMIN']);
  const reg = read_('RENDICIONES').find(x => x.fecha === fecha);
  if (reg && reg.estado === 'CERRADA' && reg.archivo_url) return { url: reg.archivo_url, cerrada: true };
  const id = PropertiesService.getScriptProperties().getProperty('ARCH_' + fecha);
  if (!id) return { url: '', cerrada: false };
  return { url: 'https://docs.google.com/spreadsheets/d/' + id + '/edit', cerrada: false };   // v325: sin openById (se colgaba ~1 min con la planilla ocupada)
}

/* ============================ INFORME DE VENTA DIARIO MENSUAL (v241) ============================ */
// Planilla del mes con el formato de «NOVIEMBRE_2026» (hoja BASE DE INGRESO VENDEDORES): una columna por día y 7 líneas por bloque
// (T1..T5 = vendedores por orden de terminal NARANJOT#, Supermercado = terminal SUPERMERCADO, Distribuidor = terminal BODEGA).
// Paso 1: lo que sale de Mi DTE (venta neta, kilos, folios, RUT, propios/terceros). Retorno, crédito y cobranza quedan como bloques vacíos.
const INF_BLOQUES_ = [   // [clave, título, fila de los días de la semana, líneas, formato]
  ['venta', 'Venta Valorizada ( todos los productos)', 1, 7, 'm'], ['ventaAnt', 'Venta Valorizada mes pasado ', 13, 7, 'm'],
  ['kilos', 'Venta en kilos', 26, 7, 'k'], ['kilosAnt', 'Venta en kilos mes pasado ', 39, 7, 'k'],
  ['retorno', 'Retorno kilos', 52, 5, 'k'], ['retornoPct', 'Retorno % solo cecinas', 63, 5, 'p'],
  ['credito', 'CRÉDITO (neto)', 74, 7, 'm'], ['cobranza', 'RECAUDACION / COBRANZA', 88, 7, 'm'],
  ['folF', 'Folios Facturas', 101, 7, 'n'], ['folB', 'Folios Boletas', 114, 7, 'n'],
  ['propios', 'PROPIOS', 126, 7, 'm'], ['terceros', 'TERCEROS ', 138, 7, 'm'],
  ['rutF', 'Rut  Facturas', 153, 7, 'n'], ['rutB', 'Rut Boletas', 166, 7, 'n']];
const INF_DIAS_ = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
const INF_MESES_ = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

/** Líneas del informe: vendedores de ruta ordenados por su terminal NARANJOT# (T1..), Supermercado y Distribuidor. */
function infLineas_() {
  const rutas = [];
  vendedores_().forEach(u => {
    const ts = String(u.terminales || '').split(',').map(x => x.trim().toUpperCase()).filter(x => /^NARANJOT\d+$/.test(x));
    if (ts.length) rutas.push({ nombre: u.nombre, ts, n: Math.min.apply(null, ts.map(t => Number(t.slice(8)))) });
  });
  rutas.sort((a, b) => a.n - b.n);
  const term = {}, nombres = [];
  rutas.forEach((r, i) => { r.ts.forEach(t => term[t] = i); nombres.push(['T' + (i + 1), r.nombre]); });
  term.SUPERMERCADO = rutas.length; nombres.push(['', 'Supermercado']);
  term.BODEGA = rutas.length + 1; nombres.push(['', 'Distribuidor']);
  return { term, nombres, n: nombres.length, rutas: rutas.length };
}
/** Días del mes que van como columna: lunes a viernes, más sábado/domingo solo si hubo venta. */
function infDias_(mes, conVenta) {
  const [a, m] = mes.split('-').map(Number), ult = new Date(a, m, 0).getDate(), out = [];
  for (let d = 1; d <= ult; d++) {
    const iso = mes + '-' + String(d).padStart(2, '0'), dow = new Date(a, m - 1, d).getDay();
    if ((dow >= 1 && dow <= 5) || conVenta[iso]) out.push(iso);
  }
  return out;
}
/** Cifras de Mi DTE por día y línea entre dos fechas (inclusive). Se lee por día con `byFecha_`, así quien «rinde con el día anterior»
 *  (Javier, José) cuenta en su día de rendir con los dos días juntos, igual que su rendición. */
function infDatos_(desde, hasta, L) {
  const z = () => Array(L.n).fill(0), por = {}, nc = { venta: z(), kilos: z(), propios: z() };
  const dia = f => por[f] = por[f] || { venta: z(), kilos: z(), folF: z(), folB: z(), valF: z(), valB: z(), prod: {}, propios: z(), rutF: Array.from({ length: L.n }, () => ({})), rutB: Array.from({ length: L.n }, () => ({})) };
  const esNC = t => /cr[eé]dito/i.test(String(t));
  for (let f = desde; f <= hasta; f = sumarDias_(f, 1)) {
    byFecha_('DOCUMENTOS', f).forEach(d => {
      if (esGuia_(d.tipo)) return;
      const i = L.term[String(d.terminal || '').trim().toUpperCase()]; if (i === undefined) return;
      const neto = num_(d.total) / 1.19;
      if (esNC(d.tipo)) { nc.venta[i] += Math.abs(neto); return; }
      const x = dia(f); x.venta[i] += neto;
      const rut = String(d.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() || ('N' + normTxt_(d.cliente));
      if (/boleta/i.test(String(d.tipo))) { x.folB[i]++; x.valB[i] += neto; x.rutB[i][rut] = 1; }
      else if (/factura/i.test(String(d.tipo))) { x.folF[i]++; x.valF[i] += neto; x.rutF[i][rut] = 1; }
    });
    byFecha_('VENTAS_DETALLE', f).forEach(r => {
      if (esGuiaFlag_(r.es_guia)) return;
      const i = L.term[String(r.terminal || '').trim().toUpperCase()]; if (i === undefined) return;
      const neto = num_(r.neto) || num_(r.total) / 1.19, kg = num_(r.cantidad), prop = String(r.categoria || '').toUpperCase() === 'PROPIOS';
      if (esNC(r.tipo)) { nc.kilos[i] += Math.abs(kg); if (prop) nc.propios[i] += Math.abs(neto); return; }
      const x = dia(f); x.kilos[i] += kg; if (prop) x.propios[i] += neto;
      const kp = normTxt_(r.producto); x.prod[kp] = (x.prod[kp] || 0) + kg;
    });
  }
  Object.keys(por).forEach(f => { por[f].rutF = por[f].rutF.map(o => Object.keys(o).length); por[f].rutB = por[f].rutB.map(o => Object.keys(o).length); });
  return { por, nc };
}

function informeVentaDiario(token, mes, fecha, diaVenta) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : '';
  if (fecha) mes = fecha.slice(0, 7);
  mes = /^\d{4}-\d{2}$/.test(String(mes || '')) ? String(mes) : hoy_().slice(0, 7);
  FRESCO_ = true; MEMO_ = {}; SLICE_ = {};                    // sin candado: solo lee la app y escribe en Drive
  const [A, M] = mes.split('-').map(Number), ant = M === 1 ? (A - 1) + '-12' : A + '-' + String(M - 1).padStart(2, '0');
  const ultimo = m => { const [a, mm] = m.split('-').map(Number); return m + '-' + String(new Date(a, mm, 0).getDate()).padStart(2, '0'); };
  const L = infLineas_(), D = infDatos_(mes + '-01', ultimo(mes), L);
  if (fecha) {   // v250: la planilla base se busca sola (el informe del mes, el del mes anterior, la fijada a mano o una del Drive por nombre)
    const plantillaId = infBaseDe_(mes);
    if (!plantillaId) throw new Error('No encontré la planilla del mes anterior (p. ej. «' + INF_MESES_[(M + 10) % 12] + ' ' + (M === 1 ? A - 1 : A) + '») en el Drive. Compártela con la cuenta que publica la app o pega su enlace en «Planilla base».');
    return informeDesdePlantilla_(mes, fecha, L, D, plantillaId, diaVenta);
  }   // v243: copia de la planilla base, solo se completa el día
  const P = infDatos_(ant + '-01', ultimo(ant), L);
  const dias = infDias_(mes, D.por), diasAnt = infDias_(ant, P.por);
  const ncol = Math.max(dias.length, diasAnt.length, 21), COL_AD = Math.max(30, 4 + ncol + 1), COL_AF = COL_AD + 2, filas = 177, cols = COL_AF + 1;
  const g = Array.from({ length: filas }, () => Array(cols).fill('')), cl = colL_;
  const fechaDe = iso => { const p = iso.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const fmtRango = [];                                              // [fila, desde, hasta, formato]
  const FM = { m: '$ #,##0;-$ #,##0;"-"', k: '#,##0.00;-#,##0.00;"-"', n: '#,##0;-#,##0;"-"', p: '0.0%;-0.0%;"-"' };
  INF_BLOQUES_.forEach(([k, titulo, fw, nl, fmt]) => {
    const fd = fw + 1, ft = fw + 2, f1 = fw + 3, ftot = f1 + nl;     // semana, fecha, título, primera línea, total
    const esAnt = k === 'ventaAnt' || k === 'kilosAnt', lista = esAnt ? diasAnt : dias, datos = esAnt ? P : D;
    g[ft - 1][2] = titulo;
    lista.forEach((iso, j) => { const c = 3 + j; g[fw - 1][c] = INF_DIAS_[fechaDe(iso).getDay()]; g[fd - 1][c] = fechaDe(iso); g[ft - 1][c] = j + 1; });
    const base = esAnt ? (k === 'ventaAnt' ? 'venta' : 'kilos') : k;
    for (let i = 0; i < nl; i++) {
      const fila = f1 + i - 1;
      g[fila][1] = L.nombres[i][0]; g[fila][2] = L.nombres[i][1];
      if (['venta', 'ventaAnt', 'kilos', 'kilosAnt', 'folF', 'folB', 'propios', 'rutF', 'rutB'].indexOf(k) >= 0)
        lista.forEach((iso, j) => { const x = datos.por[iso]; g[fila][3 + j] = x ? (Math.round(x[base][i] * 100) / 100 || 0) : 0; });
      if (k === 'terceros') lista.forEach((iso, j) => { const c = cl(4 + j); g[fila][3 + j] = '=' + c + (4 + i) + '-' + c + (129 + i); });
      // acumulado y notas de crédito (como la planilla: propios y kilos restan sus NC)
      const rest = k === 'kilos' || k === 'propios';
      g[fila][COL_AD - 1] = '=SUM(D' + (f1 + i) + ':' + cl(COL_AD - 1) + (f1 + i) + ')' + (rest ? '-' + cl(COL_AF) + (f1 + i) : '');
      if (k === 'venta') g[fila][COL_AF - 1] = Math.round(D.nc.venta[i]);
      if (rest) g[fila][COL_AF - 1] = Math.round(D.nc[k][i] * 100) / 100;
      if (k === 'terceros') g[fila][COL_AD - 1] = '=SUM(D' + (f1 + i) + ':' + cl(COL_AD - 1) + (f1 + i) + ')';
    }
    if (k !== 'retornoPct') {
      for (let j = 0; j < ncol; j++) { const c = cl(4 + j); g[ftot - 1][3 + j] = '=SUM(' + c + f1 + ':' + c + (f1 + nl - 1) + ')'; }
      g[ftot - 1][COL_AD - 1] = '=SUM(' + cl(COL_AD) + f1 + ':' + cl(COL_AD) + (f1 + nl - 1) + ')';
    }
    g[ft - 1][COL_AD - 1] = 'Acumulado';
    if (k === 'venta' || k === 'kilos' || k === 'propios' || k === 'terceros') g[ft - 1][COL_AF - 1] = k === 'terceros' ? '' : 'NOTA DE CREDITO';
    fmtRango.push([f1, ftot, fmt]);
  });
  g[148 + 1][2] = 'Total (propios + terceros)'; for (let j = 0; j < ncol; j++) { const c = cl(4 + j); g[149][3 + j] = '=' + c + '136+' + c + '148'; }
  // nota para quien lea la planilla
  g[0][0] = 'Generado por la app el ' + hoy_() + '. Retorno, crédito y cobranza se agregarán en el siguiente paso.';

  const props = PropertiesService.getScriptProperties(), clave = 'INFVTA_' + mes, nombre = 'REPORTE DE VENTA ' + INF_MESES_[M - 1] + ' ' + A;
  let ss = null;
  const idPrev = props.getProperty(clave);
  if (idPrev) { try { ss = SpreadsheetApp.openById(idPrev); } catch (e) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create(nombre); props.setProperty(clave, ss.getId());
    try { DriveApp.getFileById(ss.getId()).moveTo(sub_(carpetaBase_(), 'Reporte de venta')); } catch (e) { /* queda en Mi unidad */ } }
  let sh = ss.getSheetByName('BASE DE INGRESO VENDEDORES');
  if (!sh) { sh = ss.getSheets()[0]; sh.setName('BASE DE INGRESO VENDEDORES'); }
  sh.clear(); sh.clearFormats();
  if (sh.getMaxRows() < filas) sh.insertRowsAfter(sh.getMaxRows(), filas - sh.getMaxRows());
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
  sh.getRange(1, 1, filas, cols).setValues(g).setFontFamily('Calibri');
  fmtRango.forEach(([a, b, f]) => sh.getRange(a, 4, b - a + 1, cols - 3).setNumberFormat(FM[f]));
  INF_BLOQUES_.forEach(([k, t, fw, nl]) => {
    sh.getRange(fw + 1, 4, 1, cols - 3).setNumberFormat('dd/mm/yy');
    sh.getRange(fw, 1, 3, cols).setFontWeight('bold').setHorizontalAlignment('center');
    sh.getRange(fw + 2, 3).setHorizontalAlignment('left');
    sh.getRange(fw + 3 + nl, 1, 1, cols).setFontWeight('bold').setBorder(true, null, null, null, null, null);
  });
  sh.setColumnWidth(1, 10); sh.setColumnWidth(3, 190); sh.setFrozenColumns(3);
  ss.rename(nombre);
  return { url: ss.getUrl(), mes, dias: dias.length, lineas: L.nombres.map(n => n[1]) };
}

/** v243: planilla base. El informe diario se arma COPIANDO la planilla del mes (con su formato, hojas y fórmulas) y completando solo el día elegido. */
function fijarPlantillaInforme(token, ref) {
  auth_(token, ['SUPERVISOR', 'ADMIN']);
  const m = String(ref || '').match(/\/d\/([\w-]{20,})/) || String(ref || '').trim().match(/^([\w-]{20,})$/);
  if (!m) throw new Error('Pega el enlace de la planilla de Google Sheets.');
  let ss; try { ss = SpreadsheetApp.openById(m[1]); } catch (e) { throw new Error('No puedo abrir esa planilla. Compártela con la cuenta que publica la app (basta «Lector»).'); }
  ['Resumen', 'BASE DE INGRESO VENDEDORES', 'BASE ACUMULADO POR KILOS'].forEach(n => { if (!hojaDe_(ss, n)) throw new Error('A esa planilla le falta la hoja «' + n + '».'); });
  PropertiesService.getScriptProperties().setProperty('INFVTA_PLANTILLA', m[1]);
  return { nombre: ss.getName(), url: ss.getUrl() };
}
/** v250: id de la planilla desde la que se arma el informe de `mes`: 1) el informe de ese mes si ya existe; 2) el del mes anterior que armó la app
 *  (hasta 12 meses atrás); 3) la fijada a mano; 4) una Google Sheet del Drive cuyo nombre lleve el mes anterior y el año (la más reciente). */
/** Busca una hoja por nombre sin importar mayúsculas, tildes ni espacios sobrantes. */
function hojaDe_(ss, nombre) {
  const n = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const t = n(nombre); return ss.getSheets().filter(h => n(h.getName()) === t)[0] || null;
}
function hojaReq_(ss, nombre) {
  const h = hojaDe_(ss, nombre);
  if (!h) throw new Error('A la planilla «' + ss.getName() + '» le falta la hoja «' + nombre + '». Hojas que tiene: ' + ss.getSheets().map(x => x.getName()).join(', '));
  return h;
}
const INF_HOJAS_ = ['Resumen', 'BASE DE INGRESO VENDEDORES', 'BASE ACUMULADO POR KILOS'];
function infBaseDe_(mes) {
  const props = PropertiesService.getScriptProperties(), abre = id => { try { if (id) { const s = SpreadsheetApp.openById(id); if (INF_HOJAS_.every(n => hojaDe_(s, n))) return id; } } catch (e) { /* no se puede abrir */ } return ''; };
  let r = abre(props.getProperty('INFVTA_' + mes)); if (r) return r;
  let [A, M] = mes.split('-').map(Number);
  for (let i = 0; i < 12; i++) { M--; if (M < 1) { M = 12; A--; } r = abre(props.getProperty('INFVTA_' + A + '-' + String(M).padStart(2, '0'))); if (r) return r; }
  r = abre(props.getProperty('INFVTA_PLANTILLA')); if (r) return r;
  [A, M] = mes.split('-').map(Number);
  const pm = M - 1 < 1 ? 12 : M - 1, pa = M - 1 < 1 ? A - 1 : A;   // v253: busca el mes anterior y, si no, el mismo mes (p. ej. «NOVIEMBRE 2026»); solo vale una planilla con las hojas del informe
  for (const [mm, aa] of [[pm, pa], [M, A]]) {
    try {
      const it = DriveApp.searchFiles("mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false and title contains '" + INF_MESES_[mm - 1] + "' and title contains '" + aa + "'");
      const L = []; while (it.hasNext()) L.push(it.next());
      L.sort((x, y) => y.getLastUpdated() - x.getLastUpdated());
      for (const f of L) { r = abre(f.getId()); if (r) return r; }
    } catch (e) { /* sin acceso a la búsqueda */ }
  }
  return '';
}
function plantillaInforme(token) {
  auth_(token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
  const id = infBaseDe_(hoy_().slice(0, 7)); if (!id) return { fijada: false };
  try { const ss = SpreadsheetApp.openById(id); return { fijada: true, nombre: ss.getName(), url: ss.getUrl() }; } catch (e) { return { fijada: false, error: 'No se puede abrir la planilla base.' }; }
}
/** v247: pasa una copia del informe de un mes al mes siguiente: lo del mes cerrado queda como «mes pasado», se borran los datos diarios
 *  y se escriben los días hábiles del mes nuevo (lunes a viernes). No toca fórmulas con referencias ni el formato. */
function infRodarMes_(ss, mes) {
  const [A, M] = mes.split('-').map(Number), DS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
  const dias = infDias_(mes, {}), n = dias.length, W = 26;
  const fechas = dias.map(f => new Date(A, M - 1, Number(f.slice(8)))), pad = (a, v) => a.concat(Array(Math.max(0, W - a.length)).fill(v));
  const cab = [pad(fechas.map(d => DS[d.getDay()]), ''), pad(fechas, ''), pad(fechas.map((d, i) => i + 1), '')];
  const esConst = f => !/\$?[A-Z]{1,3}\$?\d/.test(f);   // fórmula sin referencias a celdas (p. ej. =925845/1.19): dato digitado
  const limpiar = (sh, f, c, nf, nc) => {   // borra constantes y fórmulas-constante del rango, deja las demás
    const r = sh.getRange(f, c, nf, nc), v = r.getValues(), fo = r.getFormulas(), L = [];
    for (let i = 0; i < nf; i++) for (let j = 0; j < nc; j++) {
      const fx = fo[i][j]; if ((fx ? esConst(fx) : v[i][j] !== '')) L.push(colL_(c + j) + (f + i));
    }
    if (L.length) sh.getRangeList(L).clearContent();
  };
  const bv = hojaDe_(ss, 'BASE DE INGRESO VENDEDORES'), bk = hojaDe_(ss, 'BASE ACUMULADO POR KILOS'), br = hojaDe_(ss, 'Base de ingreso Resumen');
  const bl = k => INF_BLOQUES_.find(b => b[0] === k)[2];
  // Valores del mes que se cierra (antes de borrar nada)
  const cur = {};
  if (bv) [['venta', 'ventaAnt'], ['kilos', 'kilosAnt']].forEach(([a, b]) => {
    const fa = bl(a), fb = bl(b);
    cur[a] = { cab: bv.getRange(fa, 4, 3, W).getValues(), datos: bv.getRange(fa + 3, 4, 7, W).getValues(), nc: bv.getRange(fa + 3, 32, 7, 1).getValues(), fb };
  });
  let brCur = null;
  if (br) brCur = { filas: [6, 12, 19, 27, 34].map(r => br.getRange(r, 4, 1, W).getValues()[0]), nc: [6, 12, 27].map(r => br.getRange(r, 32).getValue()) };
  // 1) BASE DE INGRESO VENDEDORES
  if (bv) {
    Object.keys(cur).forEach(a => {
      const c = cur[a], fb = c.fb;
      bv.getRange(fb, 4, 3, W).setValues(c.cab); bv.getRange(fb + 3, 4, 7, W).setValues(c.datos); bv.getRange(fb + 3, 32, 7, 1).setValues(c.nc);
      const fs = []; for (let j = 0; j < W; j++) fs.push('=SUM(' + colL_(4 + j) + (fb + 3) + ':' + colL_(4 + j) + (fb + 9) + ')');
      bv.getRange(fb + 10, 4, 1, W).setFormulas([fs]);
    });
    INF_BLOQUES_.forEach(([k, , fw, nl]) => {
      if (k === 'ventaAnt' || k === 'kilosAnt') return;
      if (typeof bv.getRange(fw + 2, 4).getValue() === 'number') bv.getRange(fw, 4, 3, W).setValues(cab);
      limpiar(bv, fw + 3, 4, nl, W); limpiar(bv, fw + 3, 32, nl, 1);
    });
  }
  // 2) BASE ACUMULADO POR KILOS (si el mes tiene más días que columnas, se agregan antes de la columna de reserva W)
  if (bk) {
    const extra = Math.max(0, n - 22);
    if (extra > 0) { bk.insertColumnsBefore(23, extra); bk.getRange(1, 22, 76, 1).copyTo(bk.getRange(1, 23, 76, extra)); }
    const ancho = Math.max(22, n), cb = [cab[0].slice(0, n), cab[1].slice(0, n), cab[2].slice(0, n)].map(r => r.concat(Array(ancho - n).fill('')));
    bk.getRange(1, 2, 3, ancho).setValues(cb);
    limpiar(bk, 4, 2, 72, ancho); limpiar(bk, 4, 25 + extra, 72, 1);
  }
  // 3) Base de ingreso Resumen: mes anterior = lo que era «en curso»; fórmulas del mes nuevo hasta su último día
  if (br && brCur) {
    [4, 10, 17, 25, 32].forEach(r => { br.getRange(r - 2, 4, 3, W).setValues(cab); });
    [5, 11, 18, 26, 33].forEach((r, i) => br.getRange(r, 4, 1, W).setValues([brCur.filas[i]]));
    [5, 11, 26].forEach((r, i) => br.getRange(r, 32).setValue(brCur.nc[i]));
    const BV = "'BASE DE INGRESO VENDEDORES'!", linea = (r, fn) => { const fs = []; for (let j = 0; j < W; j++) fs.push(j < n ? fn(colL_(4 + j)) : ''); br.getRange(r, 4, 1, W).setFormulas([fs]); };
    linea(6, c => '=+' + BV + c + '11'); linea(12, c => '=+' + BV + c + '36'); linea(19, c => '=+' + BV + c + '60');
    linea(27, c => '=' + c + '6-' + c + '34'); linea(34, c => '=+' + BV + c + '84');
    [[5, ''], [6, '-AF6'], [11, ''], [12, '-AF12'], [18, ''], [19, ''], [26, ''], [27, '-AF27'], [33, ''], [34, '']].forEach(([r, m]) => br.getRange(r, 30).setFormula('=SUM(D' + r + ':AC' + r + ')' + m));
  }
  SpreadsheetApp.flush();
}
function informeDesdePlantilla_(mes, fecha, L, D, plantillaId, diaVenta) {
  const x = D.por[fecha];
  if (!x) throw new Error('No hay ventas importadas de Mi DTE para el ' + fecha.split('-').reverse().join('-') + '.');
  const props = PropertiesService.getScriptProperties(), clave = 'INFVTA_' + mes, [A, M] = mes.split('-').map(Number);
  const nombre = 'REPORTE DE VENTA ' + INF_MESES_[M - 1] + ' ' + A;
  const isoDe = (ss, v) => v instanceof Date ? Utilities.formatDate(v, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : '';
  const fechasDe = ss => (hojaReq_(ss, 'BASE DE INGRESO VENDEDORES')).getRange(2, 4, 1, 26).getValues()[0].map(v => isoDe(ss, v));
  let ss = null; const idPrev = props.getProperty(clave);
  if (idPrev) { try { ss = SpreadsheetApp.openById(idPrev); } catch (e) { ss = null; } }
  if (!ss) {
    const base = SpreadsheetApp.openById(plantillaId);
    const mesesBase = fechasDe(base).filter(f => f).map(f => f.slice(0, 7)), mesBase = mesesBase[0] || '';
    if (!mesBase || mesBase > mes) throw new Error('La planilla base es de un mes posterior o no tiene fechas. Fija como base la planilla de ' + INF_MESES_[M - 1] + ' ' + A + ' o la de un mes anterior.');
    const copia = DriveApp.getFileById(plantillaId).makeCopy(nombre);
    try { copia.moveTo(sub_(carpetaBase_(), 'Reporte de venta')); } catch (e) { /* queda en Mi unidad */ }
    ss = SpreadsheetApp.openById(copia.getId()); props.setProperty(clave, copia.getId());
    if (mesBase < mes) infRodarMes_(ss, mes);   // v247: la base es de un mes anterior → se pasa al mes nuevo
  }
  const bv = hojaReq_(ss, 'BASE DE INGRESO VENDEDORES'), bk = hojaReq_(ss, 'BASE ACUMULADO POR KILOS'), res = hojaReq_(ss, 'Resumen');
  const idx = fechasDe(ss).indexOf(fecha), dv = Math.floor(Number(diaVenta) || 0);
  if (!dv && idx < 0) throw new Error('El ' + fecha.split('-').reverse().join('-') + ' no tiene columna en la planilla base (¿es feriado o fin de semana?). Escribe el «Día de venta» a mano.');
  if (dv && (dv < 1 || dv > 26)) throw new Error('El día de venta debe estar entre 1 y 26.');
  const j = dv || idx + 1, cv = 3 + j, ck = 1 + j, fechaD = new Date(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)) - 1, Number(fecha.slice(8, 10)));
  if (dv) {   // v249: la encargada fija el N.º de día de venta: esa columna toma la fecha elegida en todos los encabezados
    const sem = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'][fechaD.getDay()], BV = "'BASE DE INGRESO VENDEDORES'!";
    INF_BLOQUES_.forEach(([k, , fw]) => { if (k === 'ventaAnt' || k === 'kilosAnt') return; if (typeof bv.getRange(fw + 2, 4).getValue() === 'number') bv.getRange(fw, cv, 3, 1).setValues([[sem], [fechaD], [j]]); });
    bk.getRange(1, ck, 3, 1).setValues([[sem], [fechaD], [j]]);
    const br = hojaDe_(ss, 'Base de ingreso Resumen');
    if (br) {
      [2, 8, 15, 23, 30].forEach(r => br.getRange(r, cv, 3, 1).setValues([[sem], [fechaD], [j]]));
      const c = colL_(cv); br.getRange(6, cv).setFormula('=+' + BV + c + '11'); br.getRange(12, cv).setFormula('=+' + BV + c + '36'); br.getRange(19, cv).setFormula('=+' + BV + c + '60');
      br.getRange(27, cv).setFormula('=' + c + '6-' + c + '34'); br.getRange(34, cv).setFormula('=+' + BV + c + '84');
    }
  }
  const r2 = n => Math.round(n * 100) / 100;
  // 1) BASE DE INGRESO VENDEDORES: la columna del día
  INF_BLOQUES_.forEach(([k, t, fw, nl]) => {
    if (['venta', 'kilos', 'folF', 'folB', 'propios', 'rutF', 'rutB'].indexOf(k) < 0) return;
    bv.getRange(fw + 3, cv, nl, 1).setValues(Array.from({ length: nl }, (_, i) => [r2(x[k][i] || 0)]));
    if (['venta', 'kilos', 'propios'].indexOf(k) >= 0 && D.nc[k] && D.nc[k].some(v => v > 0))
      bv.getRange(fw + 3, 32, nl, 1).setValues(Array.from({ length: nl }, (_, i) => [r2(D.nc[k][i] || 0)]));
  });
  // 2) BASE ACUMULADO POR KILOS: kilos por producto en la columna del día
  const lab = bk.getRange(1, 1, 75, 1).getValues().map(r => normTxt_(r[0])), cel = bk.getRange(1, ck, 75, 1), vals = cel.getValues(), fors = cel.getFormulas();
  const filaDe = {}; lab.forEach((n, i) => { if (i >= 3 && n && !/^TOTAL/.test(n)) filaDe[n] = i; });
  const elegibles = []; for (let i = 3; i < 75; i++) if (lab[i] && !fors[i][0] && typeof vals[i][0] === 'number') elegibles.push(i);
  const nuevo = {}, sinFila = [];
  Object.keys(x.prod).forEach(k => {
    let i = filaDe[k]; if (i === undefined && /^P\.?LAM|^PACK ENVASADO|LAMINAD/.test(k)) i = filaDe['LAMINADO'];
    if (i === undefined) { if (Math.abs(x.prod[k]) > 0.0001) sinFila.push({ producto: k, kilos: r2(x.prod[k]) }); return; }
    nuevo[i] = (nuevo[i] || 0) + x.prod[k];
  });
  elegibles.forEach(i => bk.getRange(i + 1, ck).setValue(r2(nuevo[i] || 0)));
  // 3) Resumen: fecha, día en curso, enlaces al día y facturación/clientes
  const bc = colL_(cv), kc = colL_(ck), sum = a => a.reduce((s, v) => s + v, 0), BIR = "'Base de ingreso Resumen'!", BAK = "'BASE ACUMULADO POR KILOS'!";
  res.getRange('D4').setValue(fechaD); res.getRange('D6').setValue(j);
  res.getRange('D12').setFormula('=+' + BIR + bc + '6'); res.getRange('D13').setFormula('=+' + BIR + bc + '12'); res.getRange('D19').setFormula('=+' + BIR + bc + '19');
  for (let i = 0; i < 12; i++) res.getRange(49 + i, 5).setFormula('=+' + BAK + kc + (4 + i));
  [[67, 33], [68, 51], [69, 64], [70, 73]].forEach(([f, o]) => res.getRange(f, 5).setFormula('=+' + BAK + kc + o));
  res.getRange('E40:G41').setValues([[sum(x.folF), sum(x.rutF), sum(x.valF)], [sum(x.folB), sum(x.rutB), sum(x.valB)]]);
  try { res.getRange('C26').setValue(fechaD); res.getRange('H26').setValue(fechaD); } catch (e) { /* sin esas celdas */ }
  const rv = hojaDe_(ss, 'Resumen vendedores'); if (rv) { rv.getRange('C4').setValue(fechaD); rv.getRange('C6').setValue(j); }
  ss.setActiveSheet(res); SpreadsheetApp.flush();
  return { url: ss.getUrl(), mes, fecha, dia: j, sinFila: sinFila.slice(0, 20), plantilla: true };
}

function reabrirRendicion(token, fecha) {
  const u = auth_(token, ['ADMIN', 'SUPERVISOR', 'RENDICION']);
  Logger.log('Reabre rendición ' + fecha + ': ' + (u && (u.nombre || u.usuario) || '?'));
  return withLock_(() => {
    const reg = read_('RENDICIONES').find(x => x.fecha === fecha);
    if (reg) { reg.estado = 'REABIERTA'; updateRow_('RENDICIONES', reg._row, reg); }
    return true;
  });
}

/* ============================ ARCHIVO DE RENDICIÓN ============================ */

const EST = { font: 'Calibri', gris: '#D9D9D9', grisClaro: '#F2F2F2', cobre: '#C2571A', cobreClaro: '#FBE9DD',
  amarillo: '#FFF2CC', borde: '#A6A6A6', dinero: '$ #,##0;-$ #,##0;"-"', kilos: '#,##0.00;-#,##0.00;"-"' };
// Fórmula de enlace a los respaldos: "Ver" o "Ver (2)"
function linkAdj_(r) { const a = lista_(r.adjuntos); if (!a.length) return '';
  return '=HYPERLINK("https://drive.google.com/file/d/' + a[0] + '/view","Ver' + (a.length > 1 ? ' (' + a.length + ')' : '') + '")'; }
const colL_ = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/**
 * Arma una hoja en memoria (valores + formato) y la escribe de una vez.
 * Cada tabla devuelve la fila de totales para que la cuadratura use fórmulas.
 */
function Hoja_(ss, nombre, ancho) {
  this.sh = ss.insertSheet(nombre.slice(0, 99)); this.W = ancho; this.g = []; this.ops = [];
}
Hoja_.prototype.fila = function (vals) { const r = (vals || []).slice(0, this.W); while (r.length < this.W) r.push(''); this.g.push(r); return this.g.length; };
Hoja_.prototype.op = function (r, c, nr, nc, f) { this.ops.push({ r, c, nr, nc, f }); };
Hoja_.prototype.titulo = function (txt, sub) {
  const r = this.fila([txt]); this.op(r, 1, 1, this.W, g => g.merge().setFontSize(14).setFontWeight('bold').setFontColor('#FFFFFF').setBackground(EST.cobre));
  if (sub) { const r2 = this.fila([sub]); this.op(r2, 1, 1, this.W, g => g.merge().setFontColor('#595959')); }
  this.fila([]);
};
Hoja_.prototype.seccion = function (txt, ancho) {
  const r = this.fila([txt]); this.op(r, 1, 1, ancho || this.W, g => g.merge().setFontWeight('bold').setBackground(EST.cobreClaro).setFontColor('#7A3A12'));
};
/** cols: [{h, w?, t:'txt'|'$'|'kg'|'n', sum?:true}] ; filas: arreglos de valores (pueden ser fórmulas con {r} = fila actual) */
Hoja_.prototype.tabla = function (titulo, cols, filas, vacio) {
  const n = cols.length;
  if (titulo) this.seccion(titulo, n);
  const h = this.fila(cols.map(c => c.h));
  this.op(h, 1, 1, n, g => g.setFontWeight('bold').setBackground(EST.gris).setWrap(true).setVerticalAlignment('middle'));
  const ini = this.g.length + 1;
  if (!filas.length) { const r = this.fila([vacio || 'Sin registros']); this.op(r, 1, 1, n, g => g.merge().setFontStyle('italic').setFontColor('#7F7F7F')); }
  filas.forEach(v => { const r = this.g.length + 1; this.fila(v.map(x => typeof x === 'string' ? x.replace(/\{r\}/g, r) : x)); });
  const fin = this.g.length;
  let tot = null;
  if (cols.some(c => c.sum)) {
    tot = this.fila(cols.map((c, i) => i === 0 ? 'TOTAL' : c.sum ? (filas.length ? '=SUM(' + colL_(i + 1) + ini + ':' + colL_(i + 1) + fin + ')' : 0) : ''));
    this.op(tot, 1, 1, n, g => g.setFontWeight('bold').setBackground(EST.grisClaro).setBorder(true, null, null, null, null, null, '#595959', SpreadsheetApp.BorderStyle.SOLID));
  }
  const last = tot || fin;
  this.op(h, 1, last - h + 1, n, g => g.setBorder(true, true, true, true, true, true, EST.borde, SpreadsheetApp.BorderStyle.SOLID));
  cols.forEach((c, i) => { if (c.t === '$' || c.t === 'kg') this.op(ini, i + 1, last - ini + 1, 1, g => g.setNumberFormat(c.t === '$' ? EST.dinero : EST.kilos)); });
  this.fila([]);
  return { ini, fin, tot, col: i => colL_(i + 1) };
};
/** v151: setValues interpreta las fórmulas con el idioma de la planilla. En es_CL (y otros con coma decimal) el separador de argumentos es «;» y
 * los decimales llevan coma, así que =ROUND(B1-C1,2) o =IF(..,"",..) daban #ERROR!. Se adapta cada fórmula al idioma del archivo. */
function comaDecimal_(ss) {
  try { return /^(es|pt|de|fr|it|nl|ru|pl|tr|da|sv|nb|no|fi|cs|id|vi|el|hu|ro|uk|bg|hr|sk|sl|sr|lt|lv|et)/i.test(String(ss.getSpreadsheetLocale() || '')); } catch (e) { return false; }
}
function formulaLocal_(f) {
  let out = '', q = false;
  for (let i = 0; i < f.length; i++) {
    const c = f[i];
    if (c === '"') { q = !q; out += c; continue; }
    if (q) { out += c; continue; }
    if (c === ',') out += ';';
    else if (c === '.' && /\d/.test(f[i - 1] || '') && /\d/.test(f[i + 1] || '')) out += ',';
    else out += c;
  }
  return out;
}
Hoja_.prototype.escribir = function (anchos) {
  const sh = this.sh;
  if (this.g.length && comaDecimal_(sh.getParent())) this.g = this.g.map(r => r.map(x => typeof x === 'string' && x.charAt(0) === '=' ? formulaLocal_(x) : x));
  if (this.g.length) sh.getRange(1, 1, this.g.length, this.W).setValues(this.g);
  sh.getRange(1, 1, Math.max(this.g.length, 1), this.W).setFontFamily(EST.font).setFontSize(10);
  this.ops.forEach(o => o.f(sh.getRange(o.r, o.c, o.nr, o.nc)));
  (anchos || []).forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.setHiddenGridlines(true);
  return sh;
};

/** Rendición de un vendedor: cuadratura arriba, luego kilos, ventas, cobranza, gastos y depósitos. */
function fechaLargaTxt_(f) { const d = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'][diaSem_(f)]; return d + ' ' + f.split('-').reverse().join('-'); }
function hojaVendedor_(ss, fecha, t, u, datos) {
  const H = new Hoja_(ss, String(t.vendedor).indexOf('DIST:') === 0 ? (t.nombre || t.vendedor) : t.vendedor, 15);
  const fechaTxt = fecha.split('-').reverse().join('-');
  H.titulo('RENDICIÓN ' + (u ? u.nombre : (t.nombre || t.vendedor)).toUpperCase(), 'Fecha: ' + fechaTxt + (u && u.terminales ? '    Terminal Mi DTE: ' + u.terminales : '') + '    Cecinas Naranjo');

  // espacio reservado para la cuadratura (se llena al final, cuando se conocen las filas de totales)
  H.seccion('CUADRATURA', 5);
  const cuadIni = H.g.length + 1, CUAD = 19;
  for (let i = 0; i < CUAD; i++) H.fila([]);
  H.fila([]);

  // DESGLOSE POR DÍA (v110): solo si la rendición junta varios días
  { const pd = porDia_(datos.docs.filter(d => d.vendedor === t.vendedor), datos.cob.filter(c => c.vendedor === t.vendedor), datos.gas.filter(x => x.responsable === t.vendedor));
    if (pd.length) { H.tabla('DESGLOSE POR DÍA (todo se rinde hoy)', [{ h: 'DÍA' }, { h: 'DOCUMENTOS', sum: 1 }, { h: 'VENTA', t: '$', sum: 1 }, { h: 'EFECTIVO VENTAS', t: '$', sum: 1 }, { h: 'CRÉDITO + CHEQUES', t: '$', sum: 1 }, { h: 'COBRANZA EFECTIVO', t: '$', sum: 1 }, { h: 'GASTOS', t: '$', sum: 1 }],
      pd.map(x => [fechaLargaTxt_(x.fecha), x.documentos, x.venta, x.efVentas, x.credito, x.efCob, x.gastos])); H.fila([]); } }
  // KILOS
  const kil = datos.kilos.filter(k => k.vendedor === t.vendedor);
  if (kil.length) {
    H.tabla('KILOS', [{ h: 'PRODUCTO' }, { h: 'SALIDA', t: 'kg', sum: 1 }, { h: 'RETORNO', t: 'kg', sum: 1 }, { h: 'VENDIDO', t: 'kg', sum: 1 },
      { h: 'FACTURADO', t: 'kg', sum: 1 }, { h: 'DIFERENCIA', t: 'kg', sum: 1 }, { h: 'PRECIO KG', t: '$' }, { h: 'DIFERENCIA $', t: '$', sum: 1 }],
      kil.map(k => [k.producto, k.salida, k.retorno, '=ROUND(B{r}-C{r},2)', k.facturado, '=ROUND(D{r}-E{r},2)', k.precio, '=ROUND(F{r}*G{r},0)']));
  }
  // LIQUIDACIÓN como la planilla manual (v121): venta por kilos a precio de lista + cobranza = lo que debería haber; contra el dinero recibido + crédito
  if (kil.length) {
    const ventaKilos = Math.round(kil.reduce((a, k) => a + (k.salida - k.retorno) * k.precio, 0));
    const cobV = datos.cob.filter(c => c.vendedor === t.vendedor), cobT = cobV.reduce((a, c) => a + num_(c.monto), 0);
    const cobTr = cobV.filter(c => c.forma === 'TRANSFERENCIA').reduce((a, c) => a + num_(c.monto), 0), cobCh = cobV.filter(c => c.forma === 'CHEQUE').reduce((a, c) => a + num_(c.monto), 0);
    const trV = (t.bancos.BICE || 0) + (t.bancos.ESTADO || 0) + (t.bancos.SANTANDER || 0);
    const esperado = ventaKilos + cobT, cx = datos.conteo[t.vendedor];
    const cont = cx ? BILLETES.reduce((a, b) => a + b * num_(cx['b' + b]), 0) + num_(cx.monedas) : null;
    const recibido = cont == null ? null : cont + trV + cobTr + cobCh + t.credito;
    H.tabla('LIQUIDACIÓN (como la planilla manual)', [{ h: 'CONCEPTO' }, { h: 'MONTO', t: '$' }], [
      ['Venta por kilos (salida − retorno, a precio de lista)', ventaKilos], ['(+) Cobranza', cobT], ['TOTAL ESPERADO', esperado],
      ['Efectivo contado (billetes + monedas)', cont == null ? 'sin contar' : cont], ['(+) Transferencias (ventas + cobranza)', trV + cobTr], ['(+) Cheques de cobranza', cobCh], ['(+) Crédito total del día', t.credito],
      ['TOTAL RECIBIDO + CRÉDITO', recibido == null ? 'sin contar' : recibido], ['DIFERENCIA (recibido − esperado; negativo = falta)', recibido == null ? 'sin contar' : recibido - esperado]]);
    H.fila([]);
  }
  // VENTAS
  const docs = datos.docs.filter(d => d.vendedor === t.vendedor);
  const s = (d, f, b) => d.pagos.filter(p => p.forma === f && (!b || p.banco === b)).reduce((a, p) => a + p.monto, 0);
  const tr = (d, b) => d.pagos.filter(p => (p.forma === 'TRANSFERENCIA' || p.forma === 'DEP_EFECTIVO') && (p.banco === b || (b === 'BICE' && BANCOS.indexOf(p.banco) < 0))).reduce((a, p) => a + p.monto, 0);
  const V = H.tabla('VENTAS DEL DÍA', [{ h: 'CLIENTE' }, { h: 'RUT' }, { h: 'DOCUMENTO' }, { h: 'FOLIO' }, { h: 'MONTO', t: '$', sum: 1 }, { h: 'CONDICIÓN' },
    { h: 'EFECTIVO', t: '$', sum: 1 }, { h: 'TRANSF. BICE', t: '$', sum: 1 }, { h: 'TRANSF. ESTADO', t: '$', sum: 1 }, { h: 'TRANSF. SANTANDER', t: '$', sum: 1 },
    { h: 'CHEQUE', t: '$', sum: 1 }, { h: 'CRÉDITO', t: '$', sum: 1 }, { h: 'NOTA CRÉDITO', t: '$', sum: 1 }, { h: 'DESCUENTO', t: '$', sum: 1 }, { h: 'DEPOSITADO EN' }],
    docs.map(d => {
      const cr = s(d, 'CREDITO');
      return [d.cliente, d.rut || '', d.tipo.replace(' Electrónica', ''), Number(d.folio) || d.folio, d.total, cr >= d.total ? 'Crédito' : cr ? 'Mixto' : 'Contado',
        s(d, 'EFECTIVO'), tr(d, 'BICE'), tr(d, 'ESTADO'), tr(d, 'SANTANDER'), s(d, 'CHEQUE'), cr, s(d, 'NOTA_CREDITO'), d.descAprob, datos.depDe[d.folio_key] || ''];
    }), 'Sin documentos');
  // COBRANZA
  const cob = datos.cob.filter(c => c.vendedor === t.vendedor);
  const cm = (c, f, b) => c.forma === f && (!b || c.banco === b) ? num_(c.monto) : 0;
  const C = H.tabla('COBRANZA (pagos de créditos anteriores)', [{ h: 'CLIENTE' }, { h: 'RUT' }, { h: 'FOLIO' }, { h: 'EFECTIVO', t: '$', sum: 1 }, { h: 'TRANSF. BICE', t: '$', sum: 1 },
    { h: 'TRANSF. ESTADO', t: '$', sum: 1 }, { h: 'TRANSF. SANTANDER', t: '$', sum: 1 }, { h: 'CHEQUE', t: '$', sum: 1 }, { h: 'DEPOSITADO EN' }, { h: 'COMPROBANTE' }],
    cob.map(c => [c.cliente, c.rut, c.folio, cm(c, 'EFECTIVO'), cm(c, 'TRANSFERENCIA', 'BICE') + cm(c, 'DEP_EFECTIVO', 'BICE'), cm(c, 'TRANSFERENCIA', 'ESTADO') + cm(c, 'DEP_EFECTIVO', 'ESTADO'),
      cm(c, 'TRANSFERENCIA', 'SANTANDER') + cm(c, 'DEP_EFECTIVO', 'SANTANDER'), cm(c, 'CHEQUE'), datos.depDe['C:' + c.id] || '', linkAdj_(c)]));
  // GASTOS
  const gas = datos.gas.filter(x => x.responsable === t.vendedor);
  const G = H.tabla('GASTOS', [{ h: 'CONCEPTO' }, { h: 'N° BOLETA' }, { h: 'MONTO', t: '$', sum: 1 }, { h: 'OBSERVACIÓN' }, { h: 'FOTO / ARCHIVO' }],
    gas.map(x => [x.concepto, x.respaldo, num_(x.monto), x.obs, linkAdj_(x)]));
  // DEPÓSITOS
  const dep = datos.deps.filter(x => x.vendedor === t.vendedor);
  const D = H.tabla('DEPÓSITOS DE EFECTIVO A LA EMPRESA', [{ h: 'BANCO' }, { h: 'N° OPERACIÓN' }, { h: 'MONTO DEPOSITADO', t: '$', sum: 1 },
    { h: 'EFECTIVO QUE INCLUYE', t: '$', sum: 1 }, { h: 'DIFERENCIA', t: '$', sum: 1 }, { h: 'FOLIOS INCLUIDOS' }, { h: 'COMPROBANTE' }],
    dep.map(x => x.tieneFolios ? [x.banco, x.referencia, num_(x.monto), x.incluido, '=C{r}-D{r}', x.foliosTxt, x.link]
      : [x.banco, x.referencia, num_(x.monto), '', '', 'Depósito general (no se asocia a folios)', x.link]));
  // CHEQUES recibidos (ventas y cobranza), con los datos para depositarlos o cobrarlos
  const fch = f => f ? String(f).split('-').reverse().join('-') : '';
  const cheques = [];
  docs.forEach(d => d.pagos.filter(p => p.forma === 'CHEQUE').forEach(p => cheques.push([d.cliente, d.rut || '', 'Folio ' + d.folio, p.cheque_numero, p.banco,
    fch(p.cheque_fecha), p.cheque_fecha && p.cheque_fecha > fecha ? 'A fecha' : 'Al día', p.cheque_titular, p.monto])));
  cob.filter(c => c.forma === 'CHEQUE').forEach(c => cheques.push([c.cliente, c.rut, 'Cobranza' + (c.folio ? ' folio ' + c.folio : ''), c.cheque_numero, c.banco,
    fch(c.cheque_fecha), c.cheque_fecha && c.cheque_fecha > fecha ? 'A fecha' : 'Al día', c.cheque_titular, num_(c.monto)]));
  if (cheques.length) H.tabla('CHEQUES RECIBIDOS', [{ h: 'CLIENTE' }, { h: 'RUT' }, { h: 'ORIGEN' }, { h: 'N° CHEQUE' }, { h: 'BANCO' }, { h: 'FECHA DEL CHEQUE' },
    { h: 'TIPO' }, { h: 'TITULAR / RUT' }, { h: 'MONTO', t: '$', sum: 1 }], cheques);

  // CUADRATURA con fórmulas hacia los totales de cada tabla
  const ref = (T, i) => T.tot ? colL_(i + 1) + T.tot : '0';
  const cxEf = datos.conteo && datos.conteo[t.vendedor];   // v124: lo contado en la pestaña Efectivo llena «Efectivo recibido»
  const contEf = cxEf ? BILLETES.reduce((a, b) => a + b * num_(cxEf['b' + b]), 0) + num_(cxEf.monedas) : null;
  const lineas = [
    ['Venta documentada', '=' + ref(V, 4)],
    ['(−) Notas de crédito', '=' + ref(V, 12)],
    ['(−) Crédito y cheques de ventas', '=' + ref(V, 11) + '+' + ref(V, 10)],
    ['(−) Descuentos autorizados', '=' + ref(V, 13)],
    ['Venta contado', '=D{0}-D{1}-D{2}-D{3}-D{11}'],
    ['Transferencias BICE', '=' + ref(V, 7) + '+' + ref(C, 4)],
    ['Transferencias Estado', '=' + ref(V, 8) + '+' + ref(C, 5)],
    ['Transferencias Santander', '=' + ref(V, 9) + '+' + ref(C, 6)],
    ['Cheques', '=' + ref(V, 10) + '+' + ref(C, 7)],
    ['Efectivo de ventas', '=' + ref(V, 6)],
    ['(+) Efectivo de cobranza', '=' + ref(C, 3)],
    ['(−) Devoluciones (merma / reproceso)', num_(t.devoluciones)],
    ['(−) Gastos del día (cubiertos con la plata de la ruta)', '=' + ref(G, 2)],
    ['(−) Depositado a la empresa', '=' + ref(D, 2)],
    ['EFECTIVO A ENTREGAR (en mano, después de gastos)', '=D{9}+D{10}-D{11}-D{12}-D{13}'],
    ['Efectivo recibido', contEf != null ? contEf : (datos.recibidoManual && datos.recibidoManual[t.vendedor] !== undefined ? datos.recibidoManual[t.vendedor] : '')],
    ['DIFERENCIA', '=IF(D{15}="","",D{15}-D{14})'],
    ['Falta reponer gastos desde caja chica (repuesto: $' + Math.round(num_(t.reposicion)).toLocaleString('es-CL') + ')', Math.max(0, num_(t.gastos) - num_(t.reposicion))],
    ['Firma vendedor: ____________________        Firma recibe: ____________________', '']
  ];
  lineas.forEach((l, i) => {
    const f = typeof l[1] === 'number' ? l[1] : String(l[1]).replace(/\{(\d+)\}/g, (_, k) => cuadIni + Number(k));
    H.g[cuadIni - 1 + i] = [l[0], '', '', f].concat(Array(H.W - 4).fill(''));
    const r = cuadIni + i;
    if (i === 18) { H.op(r, 1, 1, 8, g => g.merge().setFontColor('#595959').setVerticalAlignment('bottom')); return; }
    H.op(r, 1, 1, 3, g => g.merge());
    H.op(r, 4, 1, 1, g => g.setNumberFormat(EST.dinero));
    if ([4, 14, 16].indexOf(i) >= 0) H.op(r, 1, 1, 4, g => g.setFontWeight('bold').setBackground(i === 14 ? EST.gris : EST.grisClaro));
    if (i === 14) H.op(r, 4, 1, 1, g => g.setBackground(EST.amarillo).setNote('Se llena con el conteo de la pestaña Efectivo; si no hay conteo, anotar el efectivo contado al recibir la rendición'));
  });
  H.op(cuadIni, 1, 18, 4, g => g.setBorder(true, true, true, true, null, true, EST.borde, SpreadsheetApp.BorderStyle.SOLID));
  H.op(cuadIni + 18, 1, 1, 1, g => g.setFontSize(10));
  H.escribir([260, 95, 95, 70, 95, 80, 90, 95, 105, 120, 85, 90, 95, 85, 110]);
}

/** Crea el archivo de rendición: una hoja por vendedor y luego las hojas generales (formato de la planilla actual). */
function generarArchivo_(fecha, r, borrador) {
  const f = fecha.split('-'), nombre = (borrador ? 'BORRADOR ' : '') + 'Rendición ' + f[2] + '-' + f[1] + '-' + f[0];
  // v107: UNA sola planilla por día (id en la propiedad ARCH_<fecha>): se reutiliza la misma URL, se borran las hojas y se rearman.
  const props = PropertiesService.getScriptProperties(), idPrev = props.getProperty('ARCH_' + fecha);
  let ss = null, reusado = false; const recibidoManual = {};
  if (idPrev) {
    try {
      ss = SpreadsheetApp.openById(idPrev); reusado = true;
      ss.getSheets().forEach(sh => {                        // se rescata lo anotado a mano en «Efectivo recibido» de cada vendedor
        try { const vals = sh.getRange(1, 1, Math.min(sh.getLastRow(), 40), 4).getValues();
          for (let i = 0; i < vals.length; i++) if (String(vals[i][0]).trim() === 'Efectivo recibido') { if (vals[i][3] !== '' && !isNaN(Number(vals[i][3]))) recibidoManual[sh.getName()] = Number(vals[i][3]); break; } } catch (e) {}
      });
      const tmp = ss.insertSheet('tmp_' + Date.now());
      ss.getSheets().forEach(sh => { if (sh.getSheetId() !== tmp.getSheetId()) ss.deleteSheet(sh); });
      ss.rename(nombre);
    } catch (e) { ss = null; reusado = false; }
  }
  if (!ss) { ss = SpreadsheetApp.create(nombre); props.setProperty('ARCH_' + fecha, ss.getId()); }
  const file = DriveApp.getFileById(ss.getId());
  try {
    file.setName(nombre);
    const root = carpetaBase_();
    let destino;
    if (borrador) {            // los borradores van aparte
      destino = sub_(sub_(root, 'Rendiciones'), 'Borradores');
      if (!reusado) { const prev = destino.getFilesByName(nombre); while (prev.hasNext()) { const f0 = prev.next(); if (f0.getId() !== ss.getId()) f0.setTrashed(true); } }
    } else destino = sub_(sub_(sub_(root, 'Rendiciones'), f[0]), f[1] + ' ' + ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(f[1]) - 1]);
    file.moveTo(destino);
  } catch (e) { /* si no hay acceso a la carpeta queda en Mi unidad */ }

  const docs = docsDelDia_(fecha);
  const cob = byFecha_('COBRANZA', fecha), gas = byFecha_('GASTOS', fecha), depsRaw = byFecha_('DEPOSITOS', fecha);
  const usuarios = {}; read_('USUARIOS').forEach(u => usuarios[u.usuario] = u);
  // qué depósito cubre cada folio / cobranza
  const depDe = {}, efFolio = {}, efCob = {};
  docs.forEach(d => efFolio[d.folio_key] = d.pagos.filter(p => p.forma === 'EFECTIVO').reduce((a, p) => a + p.monto, 0));
  cob.forEach(c => efCob[c.id] = c.forma === 'EFECTIVO' ? num_(c.monto) : 0);
  const folioTxt = {}; docs.forEach(d => folioTxt[d.folio_key] = d.folio);
  const deps = depsRaw.map(d => {
    const et = d.banco + (d.referencia ? ' #' + d.referencia : '');
    lista_(d.folios).forEach(k => depDe[k] = et); lista_(d.cobranzas).forEach(k => depDe['C:' + k] = et);
    return { vendedor: d.vendedor, banco: d.banco, referencia: d.referencia, monto: num_(d.monto),
      tieneFolios: lista_(d.folios).length + lista_(d.cobranzas).length > 0,
      incluido: lista_(d.folios).reduce((a, k) => a + (efFolio[k] || 0), 0) + lista_(d.cobranzas).reduce((a, k) => a + (efCob[k] || 0), 0),
      foliosTxt: lista_(d.folios).map(k => folioTxt[k] || k).concat(lista_(d.cobranzas).map(() => 'cobranza')).join(', '), bancoDe: d.banco, link: linkAdj_(d) };
  });
  const bancoDep = {}; depsRaw.forEach(d => { lista_(d.folios).forEach(k => bancoDep[k] = d.banco); lista_(d.cobranzas).forEach(k => bancoDep['C:' + k] = d.banco); });
  const preciosK = preciosKg_(remapDetV_(byFecha_('VENTAS_DETALLE', fecha).filter(x => !esGuiaFlag_(x.es_guia)), docs));
  const fact = {};
  remapDetV_(byFecha_('VENTAS_DETALLE', fecha).filter(x => !esGuiaFlag_(x.es_guia)), docs).forEach(x => {
    const k = x.vendedor + '|' + codeKey_(x.codigo); fact[k] = (fact[k] || 0) + num_(x.cantidad); });
  const kilos = byFecha_('DESPACHO', fecha).map(k => ({ vendedor: k.vendedor, producto: k.producto, salida: num_(k.salida), retorno: num_(k.retorno),
    facturado: Math.round((fact[k.vendedor + '|' + codeKey_(k.codigo)] || 0) * 100) / 100, precio: Math.round(preciosK[k.vendedor + '|' + codeKey_(k.codigo)] || preciosK[codeKey_(k.codigo)] || 0) }));
  // Productos facturados por kilo que NO tienen salida anotada en Despacho: también van en la tabla (salida 0), para que cuadre con el RESUMEN
  { const vistos = {}; kilos.forEach(k => vistos[k.vendedor + '|' + k.producto] = 1);
    const uni = {}; read_('PRODUCTOS').forEach(p => uni[codeKey_(p.codigo)] = p.unidad);
    const vistoC = {}; byFecha_('DESPACHO', fecha).forEach(k => vistoC[k.vendedor + '|' + codeKey_(k.codigo)] = 1);
    const sinSalida = {};
    byFecha_('VENTAS_DETALLE', fecha).filter(x => !esGuiaFlag_(x.es_guia) && uni[codeKey_(x.codigo)] !== 'UN').forEach(x => {
      const k = x.vendedor + '|' + codeKey_(x.codigo); if (!vistoC[k]) sinSalida[k] = { vendedor: x.vendedor, producto: x.producto, codigo: codeKey_(x.codigo) }; });
    Object.keys(sinSalida).forEach(k => { const o = sinSalida[k];
      kilos.push({ vendedor: o.vendedor, producto: o.producto + ' (sin salida anotada)', salida: 0, retorno: 0, facturado: Math.round((fact[k] || 0) * 100) / 100, precio: Math.round(preciosK[k] || preciosK[o.codigo] || 0) }); }); }
  // RUT de los clientes de cobranza: por el folio que pagan y, si no, por el nombre del cliente
  const rutFolio = {}, rutNombre = {};
  read_('DOCUMENTOS').forEach(d => { if (!d.rut) return; rutFolio[String(d.folio).replace(/\D/g, '')] = d.rut; rutNombre[normTxt_(d.cliente)] = d.rut; });
  cob.forEach(c => c.rut = rutFolio[String(c.folio || '').replace(/\D/g, '')] || rutNombre[normTxt_(c.cliente)] || '');
  const conteo = {}; byFecha_('CONTEO_EFECTIVO', fecha).forEach(x => { if (x.vendedor !== 'GENERAL') conteo[x.vendedor] = x; });
  const datos = { docs, cob, gas, deps, depDe, kilos, conteo, recibidoManual };

  // 1) Una hoja por vendedor
  r.porVendedor.forEach(t => hojaVendedor_(ss, fecha, t, usuarios[t.vendedor], datos));

  // 2) Resumen del día
  const fechaTxt = f[2] + '-' + f[1] + '-' + f[0];
  const R = new Hoja_(ss, 'RESUMEN', 17);
  R.titulo('RESUMEN RENDICIÓN ' + fechaTxt, 'Cecinas Naranjo');
  R.tabla('', [{ h: 'VENDEDOR' }, { h: 'DOCS', sum: 1 }, { h: 'VENTA', t: '$', sum: 1 }, { h: 'CRÉDITO TOTAL (incl. cheques)', t: '$', sum: 1 }, { h: 'DESCUENTOS', t: '$', sum: 1 },
    { h: 'EFECTIVO', t: '$', sum: 1 }, { h: 'TRANSF. BICE', t: '$', sum: 1 }, { h: 'TRANSF. ESTADO', t: '$', sum: 1 }, { h: 'TRANSF. SANTANDER', t: '$', sum: 1 },
    { h: '· EN CHEQUE', t: '$', sum: 1 }, { h: 'COBRANZA', t: '$', sum: 1 }, { h: 'GASTOS', t: '$', sum: 1 }, { h: 'DEPÓSITOS', t: '$', sum: 1 },
    { h: 'EFECTIVO A ENTREGAR', t: '$', sum: 1 }, { h: 'KG VENDIDOS', t: 'kg', sum: 1 }, { h: 'KG FACTURADOS', t: 'kg', sum: 1 }, { h: 'DIF. KILOS $', t: '$', sum: 1 }],
    r.porVendedor.map(t => [(usuarios[t.vendedor] || {}).nombre || t.nombre || t.vendedor, t.documentos, t.venta, t.credito, t.descuentos, t.EFECTIVO,
      t.bancos.BICE, t.bancos.ESTADO, t.bancos.SANTANDER, t.CHEQUE, t.cobranza, t.gastos, t.depositos, t.efectivoEntregar, t.kilos.vendido, t.kilos.facturado, t.kilos.diferenciaPesos]));
  const sumM = a => a.reduce((x, y) => x + num_(y.monto), 0);
  const prov = byFecha_('PROVEEDORES', fecha), cons = byFecha_('CONSUMO', fecha);
  R.tabla('OTROS MOVIMIENTOS', [{ h: 'CONCEPTO' }, { h: 'MONTO', t: '$', sum: 0 }], [['Proveedores', sumM(prov)], ['Consumo (venta en bodega)', sumM(cons)], ['Gastos generales', sumM(gas.filter(x => x.responsable === 'GENERAL'))]]);
  R.escribir([150, 55, 100, 100, 90, 100, 100, 105, 120, 90, 95, 85, 95, 120, 90, 100, 130]);

  // 3) Proveedores, consumo y gastos generales
  const P = new Hoja_(ss, 'PROVEEDORES', 7); P.titulo('PROVEEDORES ' + fechaTxt);
  P.tabla('', [{ h: 'PROVEEDOR' }, { h: 'DOCUMENTO' }, { h: 'FOLIO' }, { h: 'MONTO', t: '$', sum: 1 }, { h: 'FORMA DE PAGO' }, { h: 'OBSERVACIÓN' }, { h: 'ARCHIVO' }],
    prov.map(x => [x.proveedor, x.documento, x.folio, num_(x.monto), etiquetaForma_(x.forma), x.obs, linkAdj_(x)]));
  P.escribir([220, 110, 80, 100, 130, 220, 80]);
  const K = new Hoja_(ss, 'CONSUMO', 5); K.titulo('CONSUMO (VENTAS EN BODEGA) ' + fechaTxt);
  K.tabla('', [{ h: 'CLIENTE' }, { h: 'FOLIO' }, { h: 'MONTO', t: '$', sum: 1 }, { h: 'FORMA DE PAGO' }, { h: 'OBSERVACIÓN' }],
    cons.map(x => [x.cliente, x.folio, num_(x.monto), etiquetaForma_(x.forma), x.obs]));
  K.escribir([220, 80, 100, 130, 220]);
  const dvs = byFecha_('DEVOLUCIONES', fecha);
  if (dvs.length) {
    const DV = new Hoja_(ss, 'DEVOLUCIONES', 10); DV.titulo('DEVOLUCIONES (MERMAS Y REPROCESOS) ' + fechaTxt);
    DV.tabla('', [{ h: 'TIPO' }, { h: 'PRODUCTO' }, { h: 'CANTIDAD', t: 'kg', sum: 0 }, { h: 'UNIDAD' }, { h: 'VIENE DE' }, { h: 'CLIENTE' }, { h: 'N° NOTA DE CRÉDITO' }, { h: 'MONTO (DESCUENTO)', t: '$', sum: 1 }, { h: 'MOTIVO' }, { h: 'FOTO NC' }],
      dvs.map(x => [x.tipo, x.producto, num_(x.cantidad), x.unidad, x.origen ? ((usuarios[x.origen] || {}).nombre || x.origen) : 'Cliente / otro', x.cliente, x.nota_credito, num_(x.monto), x.motivo, linkAdj_(x)]));
    DV.escribir([90, 220, 80, 70, 150, 200, 140, 100, 200, 80]);
  }
  const cef = byFecha_('CONTEO_EFECTIVO', fecha);
  if (cef.length) {
    const nom = u => u === DIST_COB ? DIST_COB_NOMBRE : (usuarios[u] || {}).nombre || u, esp = {}; r.porVendedor.forEach(t => esp[t.vendedor] = t.efectivoEntregar); esp[DIST_COB] = efectivoCobDist_(fecha);
    const vs = cef.filter(x => x.vendedor !== 'GENERAL'), gen = cef.find(x => x.vendedor === 'GENERAL') || {};
    const bil = x => BILLETES.reduce((a, b) => a + b * num_(x['b' + b]), 0);
    const totBil = vs.reduce((a, x) => a + bil(x), 0), cc = num_(gen.caja_chica) + ccDia_(fecha);
    const EF = new Hoja_(ss, 'EFECTIVO A DEPOSITAR', 12); EF.titulo('CONTEO DE EFECTIVO Y DEPÓSITO ' + fechaTxt);
    EF.tabla('', [{ h: 'VENDEDOR' }, { h: 'ESPERADO', t: '$', sum: 1 }, { h: '$20.000' }, { h: '$10.000' }, { h: '$5.000' }, { h: '$2.000' }, { h: '$1.000' },
      { h: 'BILLETES', t: '$', sum: 1 }, { h: 'MONEDAS', t: '$', sum: 1 }, { h: 'CONTADO', t: '$', sum: 1 }, { h: 'DIFERENCIA', t: '$', sum: 1 }],
      vs.map(x => [nom(x.vendedor), esp[x.vendedor] || 0, num_(x.b20000), num_(x.b10000), num_(x.b5000), num_(x.b2000), num_(x.b1000), bil(x), num_(x.monedas), bil(x) + num_(x.monedas), bil(x) + num_(x.monedas) - (esp[x.vendedor] || 0)]));
    const ccb = ccBilletesDia_(fecha), conB = {}; BILLETES.forEach(b => conB[b] = vs.reduce((a, x) => a + num_(x['b' + b]), 0));
    EF.tabla('BILLETES A DEPOSITAR (contados − caja chica)', [{ h: 'BILLETE' }, { h: 'CONTADOS' }, { h: 'CAJA CHICA' }, { h: 'A DEPOSITAR' }, { h: 'MONTO A DEPOSITAR', t: '$', sum: 1 }],
      BILLETES.map(b => [b, conB[b], num_(ccb[b]), conB[b] - num_(ccb[b]), (conB[b] - num_(ccb[b])) * b]));
    EF.tabla('A DEPOSITAR', [{ h: 'CONCEPTO' }, { h: 'MONTO', t: '$', sum: 0 }],
      [['Billetes contados', totBil], ['(−) Caja chica' + (gen.obs ? ' · ' + gen.obs : ''), -cc], ['EFECTIVO A DEPOSITAR (las monedas no se depositan)', totBil - cc]]);
    EF.escribir([150, 100, 70, 70, 70, 70, 70, 100, 90, 100, 100, 10]);
  }
  const GG = new Hoja_(ss, 'GASTOS', 6); GG.titulo('GASTOS ' + fechaTxt);
  GG.tabla('', [{ h: 'RESPONSABLE' }, { h: 'CONCEPTO' }, { h: 'N° BOLETA' }, { h: 'MONTO', t: '$', sum: 1 }, { h: 'OBSERVACIÓN' }, { h: 'FOTO / ARCHIVO' }],
    gas.map(x => [(usuarios[x.responsable] || {}).nombre || (x.responsable === 'GENERAL' ? 'General planta' : x.responsable), x.concepto, x.respaldo, num_(x.monto), x.obs, linkAdj_(x)]));
  GG.escribir([150, 200, 120, 100, 220, 100]);

  // 4) Hojas para copiar al RESUMEN RENDICION histórico (mismas columnas y orden que la planilla actual)
  const lbl = { EFECTIVO: 'EFECTIVO', TRANSFERENCIA: 'TRANSFERENCIA', DEP_EFECTIVO: 'DEP. EFECTIVO', CHEQUE: 'CHEQUE', CREDITO: 'CREDITO', NOTA_CREDITO: 'NC' };
  const VC = new Hoja_(ss, 'VENTA Y CREDITO', 17);
  VC.tabla('', ['CLIENTES','DOCUMENTO','FOLIO','FECHA','MONTO','CONDICION','CONTADO','CREDITO','N.CREDITO','FORMA DE PAGO','NC CREDITOS','EFECTIVO','TRANSFERENCIA','CHEQUE','VENDEDOR','DESCUENTO','RUT']
    .map((h, i) => ({ h, t: [4, 6, 7, 8, 10, 11, 12, 13, 15].indexOf(i) >= 0 ? '$' : '' })),
    docs.map(d => {
      const sm = k => d.pagos.filter(p => p.forma === k).reduce((a, p) => a + p.monto, 0);
      const cred = sm('CREDITO'), nc = sm('NOTA_CREDITO'), dep = bancoDep[d.folio_key];
      const ef = sm('EFECTIVO');
      const formas = d.pagos.map(p => (p.forma === 'EFECTIVO' && dep ? 'DEP. EFECTIVO ' + dep : lbl[p.forma] + (p.banco ? ' ' + p.banco : '')) +
        (d.pagos.length > 1 ? ' (' + p.monto + ')' : '')).join(' Y ');
      return [d.cliente, d.tipo, Number(d.folio) || d.folio, fechaTxt, d.total, cred >= d.total ? 'Crédito' : (cred ? 'Mixto' : 'Contado'),
        d.total - cred - sm('CHEQUE'), cred, nc, formas, 0, dep ? 0 : ef, sm('TRANSFERENCIA') + sm('DEP_EFECTIVO') + (dep ? ef : 0), sm('CHEQUE'), d.vendedor, d.descAprob, d.rut || ''];
    }));
  VC.escribir([260, 130, 70, 85, 90, 80, 90, 90, 80, 170, 80, 90, 105, 85, 100, 85, 95]);
  const CO = new Hoja_(ss, 'COBRANZA', 10);
  CO.tabla('', ['FECHA','CLIENTE','FOLIO','MONTO','FORMA DE PAGO','EFECTIVO','TRANSFERENCIA','CHEQUE','VENDEDOR','RUT'].map((h, i) => ({ h, t: [3, 5, 6, 7].indexOf(i) >= 0 ? '$' : '' })),
    cob.map(c => { const dep = bancoDep['C:' + c.id], m = num_(c.monto);
      return [fechaTxt, c.cliente, c.folio, m, dep ? 'DEP. EFECTIVO ' + dep : lbl[c.forma] + (c.banco ? ' ' + c.banco : ''),
        c.forma === 'EFECTIVO' && !dep ? m : 0, (c.forma === 'TRANSFERENCIA' || c.forma === 'DEP_EFECTIVO' || dep) ? m : 0, c.forma === 'CHEQUE' ? m : 0, c.vendedor, c.rut]; }));
  CO.escribir([85, 260, 70, 90, 170, 90, 105, 85, 100, 95]);

  ss.getSheets().filter(sh => /^(Hoja 1|Sheet1|tmp_\d+)$/.test(sh.getName())).forEach(sh => { try { ss.deleteSheet(sh); } catch (e) {} });
  ss.setActiveSheet(ss.getSheets()[0]);
  return ss.getUrl();
}
function etiquetaForma_(f) { return ({ EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', DEP_EFECTIVO: 'Depósito en efectivo', CHEQUE: 'Cheque', CREDITO: 'Crédito', NOTA_CREDITO: 'Nota de crédito' })[f] || f || ''; }

/** Carpeta madre «Cecinas Naranjo» (v126). Si CFG.RENDICIONES_FOLDER_ID tiene un ID válido se usa; si no, se busca/crea en el Drive de quien publica
 *  el script y se recuerda el ID en la propiedad RENDICIONES_ID. Todo lo demás (Borradores, Informes, Respaldos, Inventario, Cuentas por cobrar) cuelga de ella. */
function carpetaBase_() {
  const P = PropertiesService.getScriptProperties();
  const ids = [CFG.RENDICIONES_FOLDER_ID, P.getProperty('RENDICIONES_ID')].filter(Boolean);
  for (const id of ids) { try { return DriveApp.getFolderById(id); } catch (e) { /* no existe o sin acceso: se sigue */ } }
  const it = DriveApp.getRootFolder().getFoldersByName('Cecinas Naranjo');
  const f = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder('Cecinas Naranjo');
  P.setProperty('RENDICIONES_ID', f.getId());
  return f;
}

function sub_(folder, name) {
  const it = folder.getFoldersByName(name);
  return it.hasNext() ? it.next() : folder.createFolder(name);
}

function historial(token) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA']);
  return read_('RENDICIONES').map(x => ({ fecha: x.fecha, estado: x.estado, cerrado_por: x.cerrado_por, url: x.archivo_url }))
    .sort((a, b) => a.fecha < b.fecha ? 1 : -1).slice(0, 60);
}


/* ============================ DATOS PARA DECIDIR (solo ADMIN) ============================ */
// Indicadores de un período: ventas, crédito y cobranza, kilos y mermas, control. Solo lee; se calcula sobre lo ya guardado.
const diasEntre_ = (a, b) => Math.round((new Date(String(b) + 'T12:00:00') - new Date(String(a) + 'T12:00:00')) / 864e5);

/* ============================ CANALES: SUPERMERCADOS Y DISTRIBUIDORES (v182, v192: por cliente) ============================ */
// v192: la clasificación se rige por la lista de la empresa "CLIENTES Y QUÉ SON" (solo los que NO son de ruta; los de ruta salen con el terminal
// NARANJOT# de su vendedor). RUT sin dígito verificador → [S|D|B, nombre, tarjeta]. S = supermercado (no se rinde: va a créditos de supermercados),
// D = distribuidor (tarjeta propia en la rendición, la clave es el 3.er dato), B = venta en bodega. Para sumar o mover un cliente, editar esta lista.
const CLI_TIPO_ = {'77349320':['S',"COMERCIAL AMAR HERMANOS Y COMPAÑIA LTDA"],'76279855':['S',"COMERCIAL SUPERUNICO ANGOL LTDA"],'76278969':['S',"COMERCIAL SUPERUNICO LAJA LTDA"],'76128330':['S',"COMERCIAL SUPERUNICO STA BARBARA LTDA"],'76062357':['S',"DISTRIBUIDORA Y MAYORISTA CRISTIAN MORENO SPA"],'77180289':['S',"DISTRIBUIDORA Y SUPERMERCADOS SUPEROFERTA SPA"],'81096600':['S',"KUNCAR Y CIA LTDA."],'78006381':['S',"OPERADORA DE COMERCIO"],'78007363':['D',"ANBA SPA",'ANBA'],'10967967':['D',"CESAR RICARDO CAMPOS MORA",'CESAR'],'78390639':['D',"COMERCIALIZADORA AAMF SUR SPA",'AAMF'],'77228386':['D',"COMERCIALIZADORA PATRICIO MONTES INOSTROZA E.I.R.L",'PATRICIO'],'10594880':['D',"JUAN CARLOS SILVA AYALA",'JUAN CARLOS'],'15651662':['D',"OSCAR ELADIO LAGOS LAGOS",'OSCAR'],'76965456':['D',"SOCIEDAD CECINAS PICHIHUILLINCO LIMITADA",'PICHIHUILLINCO'],'20645043':['B',"ADRIELA ESCARLETH CÁRDENAS RODRÍGUEZ"],'27531771':['B',"BRIAN JOSE DIAZ FLORES"],'19923028':['B',"CARLA LEIVA"],'21255436':['B',"CARLOS GONZALES ISLA"],'16389061':['B',"ELICEO ANDRES RIOS BRIONES"],'77822839':['B',"INVERSIONES Y COMERCIALIZADORA LUCAR SPA"],'6467072':['B',"JAIME ULISES PARADA CANCINO"],'19198892':['B',"JAVIER ROBLES CANARIO"],'14219974':['B',"JOEL LEIVA VARAS"],'10240346':['B',"JUAN GATICA VEGA"],'27038200':['B',"JUAN MEJIA"],'18727612':['B',"LEONARDO ANDRES SAN MARTIN PEREZ"],'8571343':['B',"LUIS ANDRES SAEZ THIELEMANN"],'14299882':['B',"MANUEL ALBERTO CAMPOMANES GUTIERREZ"],'16707893':['B',"MARIA TERESA TRONCOSO RIVERA"],'12990206':['B',"MIGUEL FERNANDEZ SAEZ"],'20947573':['B',"RODOLFO ISLA"],'11603891':['B',"RODRIGO ROLANDO FIGUEROA MANRIQUEZ"],'20872678':['B',"SAMUEL BENJAMIN RUBILAR MUÑOZ"],'77759355':['B',"SCHNEEBERGER EVENTOS Y PRODUCCIONES SPA"],'21143098':['B',"SERGIO CERNA ARANCIBIA"],'14076345':['B',"SIMON ZAPATA SANHUEZA"],'27004862':['B',"YORMAN RAFAEL MORENO DIAZ"]};
const CLI_TIPO_NOMBRE_ = (() => { const m = {}; Object.keys(CLI_TIPO_).forEach(k => m[normTxt_(CLI_TIPO_[k][1])] = k); return m; })();
const EQUIPO_OFICINA_ = /^(DESKTOP|PC-|OFICINA)/;
/** Entrada de la lista para un documento (por RUT; si no, por razón social exacta). null = no está (cliente de ruta o desconocido). */
function tipoCliente_(d) {
  const rut = String(d.rut || '').replace(/[^0-9kK]/g, '').toUpperCase().replace(/[0-9K]$/, '').replace(/^0+/, '');
  return CLI_TIPO_[rut] || CLI_TIPO_[CLI_TIPO_NOMBRE_[normTxt_(d.cliente)]] || null;
}
/** 'SUPERMERCADOS' | 'DISTRIBUIDORES' | '' (vendedor o venta en bodega). Solo cuenta lo emitido desde oficina/bodega: lo de un NARANJOT# es del vendedor. */
const esOficina_ = d => { const t = String(d.terminal || '').trim().toUpperCase(); return t === '' || t === 'SUPERMERCADO' || t === 'BODEGA' || EQUIPO_OFICINA_.test(t); };
/** Boleta al público (RUT genérico 66666666): sin terminal NARANJOT# es venta en bodega. */
const esBoletaGenerica_ = d => /^66666666/.test(String(d.rut || '').replace(/[^0-9kK]/g, '')) || normTxt_(d.cliente) === 'CLIENTE BOLETA';
function canalDeDoc_(d) {
  const t = String(d.terminal || '').trim().toUpperCase();
  if (!esOficina_(d)) return '';
  const e = tipoCliente_(d);
  if (e) return e[0] === 'S' ? 'SUPERMERCADOS' : e[0] === 'D' ? 'DISTRIBUIDORES' : '';
  return t === 'SUPERMERCADO' ? 'SUPERMERCADOS' : '';
}
/* v183: los distribuidores se rinden como un "vendedor" cada uno (usuario virtual DIST:<NOMBRE>), igual que en Despacho. */
function distNombre_(d) {
  const e = tipoCliente_(d);
  return 'DIST:' + ((e && e[2]) || 'OTROS');
}
const NO_REND_ = { SUPERMERCADOS: 1, DISTRIBUIDOR: 1 };      // v192: los supermercados no se rinden
/** v260: tampoco se rinden los distribuidores (DIST:<tarjeta>): todo lo facturado a ellos es crédito y se cobra aparte. */
const noRend_ = u => !!NO_REND_[u] || String(u || '').indexOf('DIST:') === 0;
function vendedorRend_(d) {
  const c = canalDeDoc_(d);
  if (c === 'DISTRIBUIDORES') return distNombre_(d);
  if (c === 'SUPERMERCADOS') return 'SUPERMERCADOS';
  // v193: un cliente de oficina que no está en la lista (ni es la boleta al público) NO se manda a venta en bodega: queda "Sin clasificar"
  if (esOficina_(d) && !tipoCliente_(d) && !esBoletaGenerica_(d) && !esGuia_(d.tipo)) return 'SIN_CLASIFICAR';
  return d.vendedor;
}
function nombreRend_(u) {
  if (u === 'SIN_CLASIFICAR') return 'Sin clasificar';
  if (String(u).indexOf('DIST:') === 0) { const n = String(u).slice(5); return n === 'OTROS' ? 'Otros distribuidores' : n === 'AAMF' ? 'Distribuidor AAMF' : 'Distribuidor ' + n.toLowerCase().replace(/(^| )(\S)/g, (m, a, c) => a + c.toUpperCase()); }
  const x = vendedores_().filter(v => v.usuario === u)[0]; return x ? x.nombre : u;
}
/** Vendedores + distribuidores (usuarios virtuales) para Resumen, Inspección y archivo de rendición. */
function rendidores_(docs) {
  const base = vendedores_().filter(v => !NO_REND_[v.usuario]).map(v => ({ usuario: v.usuario, nombre: v.nombre }));
  const vistos = {}; base.forEach(v => vistos[v.usuario] = 1); Object.keys(NO_REND_).forEach(k => vistos[k] = 1);
  (docs || []).forEach(d => { if (d.vendedor && !noRend_(d.vendedor) && !vistos[d.vendedor]) { vistos[d.vendedor] = 1; base.push({ usuario: d.vendedor, nombre: nombreRend_(d.vendedor), virtual: true }); } });
  return base;
}
/** Las líneas del Informe de ventas heredan el vendedor del documento (para que los kilos de un distribuidor no queden en SALA). */
function remapDetV_(detV, docs) {
  const m = {}; docs.forEach(d => { if (d.vendedor) m[d.folio_key] = d.vendedor; });
  return detV.map(r => m[r.folio_key] && m[r.folio_key] !== r.vendedor ? Object.assign({}, r, { vendedor: m[r.folio_key] }) : r);
}
function getCanal(token, canal, desde, hasta) {
  auth_(token, ['RENDICION','SUPERVISOR','GERENCIA','ADMIN']);
  canal = canal === 'DISTRIBUIDORES' ? 'DISTRIBUIDORES' : 'SUPERMERCADOS';
  const iso = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  hasta = iso(hasta) ? String(hasta) : hoy_();
  desde = iso(desde) ? String(desde) : sumarDias_(hasta, -29);
  if (desde > hasta) { const t = desde; desde = hasta; hasta = t; }
  if (diasEntre_(desde, hasta) > 400) throw new Error('Elige un período de hasta 13 meses.');
  return conCache_('canal|' + canal + '|' + desde + '|' + hasta, TABLAS_KPI_, () => canal_(canal, desde, hasta));
}
function canal_(canal, desde, hasta) {
  const r0 = n => Math.round(Number(n) || 0), en = f => f >= desde && f <= hasta;
  const esNC = d => /cr[eé]dito/i.test(String(d.tipo)), signo = d => esNC(d) ? -Math.abs(num_(d.total)) : num_(d.total);
  const docs = read_('DOCUMENTOS').filter(d => en(d.fecha) && !esGuia_(d.tipo) && canalDeDoc_(d) === canal);
  const keys = {}; docs.forEach(d => keys[d.folio_key] = d);
  // clientes (por RUT; si no hay, por nombre)
  const cli = {}, kc = d => String(d.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() || ('N' + normTxt_(d.cliente));
  const serieM = {};
  docs.forEach(d => {
    const k = kc(d), c = cli[k] = cli[k] || { cliente: d.cliente, rut: d.rut || '', docs: 0, venta: 0, nc: 0, credito: 0, deuda: 0, vencida: 0, ultima: '', documentos: [] };
    if (esNC(d)) c.nc += Math.abs(num_(d.total)); else c.docs++;
    c.venta += signo(d); if (d.fecha > c.ultima) c.ultima = d.fecha;
    c.documentos.push({ fecha: d.fecha, tipo: String(d.tipo || '').replace(' Electrónica', ''), folio: d.folio, total: r0(signo(d)), estado: d.estado, condicion: d.condicion_dte || '' });
    serieM[d.fecha] = (serieM[d.fecha] || 0) + signo(d);
  });
  // forma de pago de lo ya detallado
  const formas = { EFECTIVO: 0, TRANSFERENCIA: 0, CHEQUE: 0, CREDITO: 0, NOTA_CREDITO: 0 };
  read_('PAGOS').forEach(p => { const d = keys[p.folio_key]; if (!d) return; const f = p.forma === 'DEP_EFECTIVO' ? 'EFECTIVO' : p.forma;
    if (formas[f] !== undefined) formas[f] += num_(p.monto); if (p.forma === 'CREDITO' || p.forma === 'CHEQUE') cli[kc(d)].credito += num_(p.monto); });
  const sinDetallar = docs.filter(d => !esNC(d) && d.estado !== 'DETALLADO').length;
  // deuda actual de estos clientes (a hoy, no del período)
  const sal = conCache_('saldos', ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'USUARIOS', 'CREDITOS_CARGA', 'CLIENTES', 'CHEQUES_ESTADO'], () => saldosClientes_());
  const plazoPol = neto => neto > 300000 ? 28 : neto > 120000 ? 21 : neto > 60000 ? 14 : 7;
  const porRut = {}; Object.keys(cli).forEach(k => { if (k[0] !== 'N') porRut[k] = cli[k]; });
  let deuda = 0, vencida = 0;
  sal.clientes.concat(sal.supermercados || []).forEach(sc => {
    const k = String(sc.rut || '').replace(/[^0-9kK]/g, '').toUpperCase(), c = porRut[k]; if (!c) return;
    sc.facturas.forEach(f => { if (f.saldo <= 0) return;
      const plazo = sc.condicion > 0 ? sc.condicion : plazoPol(f.credito / 1.19); c.deuda += f.saldo; deuda += f.saldo;
      if (f.dias - plazo > 0) { c.vencida += f.saldo; vencida += f.saldo; } });
  });
  // productos facturados (sin guías; las notas de crédito restan)
  const unidad = {}, nombreP = {}; read_('PRODUCTOS').forEach(p => { unidad[codeKey_(p.codigo)] = p.unidad; nombreP[codeKey_(p.codigo)] = p.nombre; });
  const pr = {}; let kilosFact = 0;
  read_('VENTAS_DETALLE').forEach(l => { if (esGuiaFlag_(l.es_guia)) return; const d = keys[l.folio_key]; if (!d) return;
    const k = codeKey_(l.codigo), sg = esNC(d) ? -1 : 1, o = pr[k] = pr[k] || { producto: nombreP[k] || l.producto, unidad: unidad[k] || '', cantidad: 0, total: 0 };
    o.cantidad += sg * num_(l.cantidad); o.total += sg * num_(l.total); if (o.unidad === 'KG') kilosFact += sg * num_(l.cantidad); });
  // lo que sale de bodega para este canal (Despacho)
  const esDesp = v => canal === 'SUPERMERCADOS' ? (v === 'SUPERMERCADOS' || v === 'DISTRIBUIDOR') : /^DIST:/.test(String(v));
  const dp = {}, kp = {}; let kSal = 0, kRet = 0;
  // v312: kilos por producto (facturado vs lo que salió en Despacho)
  Object.keys(pr).forEach(k => { if (pr[k].unidad === 'KG') kp[k] = { producto: pr[k].producto, facturado: pr[k].cantidad, salida: 0, retorno: 0 }; });
  read_('DESPACHO').forEach(x => { if (!en(x.fecha) || !esDesp(x.vendedor)) return;
    const k = codeKey_(x.codigo); if ((unidad[k] || x.unidad) !== 'KG') return;
    const kk = kp[k] = kp[k] || { producto: nombreP[k] || x.producto || x.codigo, facturado: 0, salida: 0, retorno: 0 }; kk.salida += num_(x.salida); kk.retorno += num_(x.retorno);
    const quien = canal === 'DISTRIBUIDORES' ? String(x.vendedor).replace(/^DIST:/, '') : 'Supermercados', o = dp[quien] = dp[quien] || { nombre: quien, salida: 0, retorno: 0 };
    o.salida += num_(x.salida); o.retorno += num_(x.retorno); kSal += num_(x.salida); kRet += num_(x.retorno); });
  const nDias = diasEntre_(desde, hasta) + 1, serie = []; for (let i = 0; i < nDias; i++) { const f = sumarDias_(desde, i); serie.push([f, r0(serieM[f])]); }
  const venta = docs.reduce((a, d) => a + signo(d), 0), nDocs = docs.filter(d => !esNC(d)).length;
  const clientes = Object.keys(cli).map(k => { const c = cli[k]; c.documentos.sort((a, b) => a.fecha < b.fecha ? 1 : -1);
    return Object.assign(c, { venta: r0(c.venta), nc: r0(c.nc), credito: r0(c.credito), deuda: r0(c.deuda), vencida: r0(c.vencida) }); }).sort((a, b) => b.venta - a.venta);
  return { canal, desde, hasta, venta: r0(venta), docs: nDocs, nClientes: clientes.length, ticket: nDocs ? r0(venta / nDocs) : 0, sinDetallar,
    formas: { efectivo: r0(formas.EFECTIVO), transferencia: r0(formas.TRANSFERENCIA), cheque: r0(formas.CHEQUE), credito: r0(formas.CREDITO) },
    deuda: r0(deuda), vencida: r0(vencida), serie, clientes,
    productos: Object.keys(pr).map(k => pr[k]).map(o => ({ producto: o.producto, unidad: o.unidad, cantidad: Math.round(o.cantidad * 100) / 100, total: r0(o.total) })).sort((a, b) => b.total - a.total).slice(0, 25),
    kilosProd: Object.keys(kp).map(k => kp[k]).map(o => ({ producto: nombreVis_(o.producto), facturado: Math.round(o.facturado * 100) / 100, salida: Math.round(o.salida * 100) / 100, retorno: Math.round(o.retorno * 100) / 100 }))
      .filter(o => o.facturado || o.salida || o.retorno).sort((a, b) => Math.max(b.salida, b.facturado) - Math.max(a.salida, a.facturado)),
    kilos: { facturados: Math.round(kilosFact * 100) / 100, salida: Math.round(kSal * 100) / 100, retorno: Math.round(kRet * 100) / 100, despachados: Math.round((kSal - kRet) * 100) / 100,
      porDestino: Object.keys(dp).map(k => dp[k]).map(o => ({ nombre: o.nombre, salida: Math.round(o.salida * 100) / 100, retorno: Math.round(o.retorno * 100) / 100 })).sort((a, b) => b.salida - a.salida) } };
}

const TABLAS_KPI_ = ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'DESCUENTOS', 'VENTAS_DETALLE', 'DESPACHO', 'DEVOLUCIONES', 'PRODUCTOS', 'USUARIOS', 'CREDITOS_CARGA',
  'CLIENTES', 'CHEQUES_ESTADO', 'RENDICIONES', 'GASTOS', 'CONTEO_EFECTIVO', 'DEPOSITOS'];
function getKpis(token, desde, hasta) {
  auth_(token, ['ADMIN','GERENCIA']);
  const iso = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  hasta = iso(hasta) ? String(hasta) : hoy_();
  desde = iso(desde) ? String(desde) : sumarDias_(hasta, -29);
  if (desde > hasta) { const t = desde; desde = hasta; hasta = t; }
  if (diasEntre_(desde, hasta) > 400) throw new Error('Elige un período de hasta 13 meses.');
  return conCache_('kpi|' + desde + '|' + hasta, TABLAS_KPI_, () => kpis_(desde, hasta));
}
function kpis_(desde, hasta) {
  const hoy = hoy_(), en = f => f >= desde && f <= hasta, r0 = n => Math.round(Number(n) || 0);
  const nombres = {}; read_('USUARIOS').forEach(u => nombres[u.usuario] = u.nombre);
  const nom = u => nombres[u] || u || 'Sin asignar';
  const esNC = d => /cr[eé]dito/i.test(String(d.tipo));
  const signo = d => esNC(d) ? -Math.abs(num_(d.total)) : num_(d.total);
  const docsTodos = read_('DOCUMENTOS');
  const nDias = diasEntre_(desde, hasta) + 1, ant1 = sumarDias_(desde, -1), ant0 = sumarDias_(desde, -nDias);
  const delta = (a, b) => b ? Math.round((a - b) / Math.abs(b) * 1000) / 10 : null;
  const ventaDe = (a, b) => docsTodos.reduce((s, d) => d.fecha >= a && d.fecha <= b ? s + signo(d) : s, 0);
  const docs = docsTodos.filter(d => en(d.fecha)), docsVenta = docs.filter(d => !esNC(d));

  // ---- ventas
  const venta = ventaDe(desde, hasta), ventaAnt = ventaDe(ant0, ant1);
  const serieM = {}; docs.forEach(d => serieM[d.fecha] = (serieM[d.fecha] || 0) + signo(d));
  const serie = []; for (let i = 0; i < nDias; i++) { const f = sumarDias_(desde, i); serie.push([f, r0(serieM[f])]); }
  const pv = {}, V = u => pv[u] = pv[u] || { usuario: u, nombre: nom(u), venta: 0, docs: 0, credito: 0, descuentos: 0, cobranza: 0, kilos: 0 };
  docs.forEach(d => { const o = V(d.vendedor); o.venta += signo(d); if (!esNC(d)) o.docs++; });
  const formas = { EFECTIVO: 0, TRANSFERENCIA: 0, CHEQUE: 0, CREDITO: 0, NOTA_CREDITO: 0 };
  read_('PAGOS').filter(p => en(p.fecha)).forEach(p => {
    const f = p.forma === 'DEP_EFECTIVO' ? 'EFECTIVO' : p.forma;
    if (formas[f] !== undefined) formas[f] += num_(p.monto);
    if (p.forma === 'CREDITO') V(p.vendedor).credito += num_(p.monto);
  });
  const totPagos = formas.EFECTIVO + formas.TRANSFERENCIA + formas.CHEQUE + formas.CREDITO;
  const descuentos = {}; read_('DESCUENTOS').filter(x => en(x.fecha)).forEach(x => {
    const e = String(x.estado || 'PENDIENTE'), o = descuentos[e] = descuentos[e] || { n: 0, monto: 0 };
    o.n++; o.monto += num_(x.monto); if (e === 'APROBADO') V(x.vendedor).descuentos += num_(x.monto);
  });

  // ---- cobranza
  const cobAll = read_('COBRANZA'), cob = cobAll.filter(x => en(x.fecha));
  const cobT = cob.reduce((a, x) => a + num_(x.monto), 0), cobAnt = cobAll.filter(x => x.fecha >= ant0 && x.fecha <= ant1).reduce((a, x) => a + num_(x.monto), 0);
  const cobForma = {}; cob.forEach(x => { const f = x.forma || 'OTRA'; cobForma[f] = (cobForma[f] || 0) + num_(x.monto); V(x.vendedor).cobranza += num_(x.monto); });

  // ---- crédito (antigüedad y vencido; plazo = el del cliente o, si no tiene, el de la política por monto neto)
  const sal = conCache_('saldos', ['DOCUMENTOS', 'PAGOS', 'COBRANZA', 'USUARIOS', 'CREDITOS_CARGA', 'CLIENTES', 'CHEQUES_ESTADO'], () => saldosClientes_());
  const plazoPol = neto => neto > 300000 ? 28 : neto > 120000 ? 21 : neto > 60000 ? 14 : 7;
  const tramos = [['0 a 7 días', 0, 7], ['8 a 14 días', 8, 14], ['15 a 30 días', 15, 30], ['31 a 60 días', 31, 60], ['Más de 60 días', 61, 1e9]];
  const aging = tramos.map(t => ({ tramo: t[0], monto: 0, facturas: 0 }));
  let deuda = 0, vencida = 0, sumaDias = 0, nFact = 0; const dv = {}, topC = [];
  sal.clientes.forEach(c => {
    let cv = 0, cd = 0, atrasoMax = 0;
    c.facturas.forEach(f => {
      if (f.saldo <= 0) return;
      const plazo = c.condicion > 0 ? c.condicion : plazoPol(f.credito / 1.19), atraso = f.dias - plazo;
      cd += f.saldo; deuda += f.saldo; sumaDias += f.saldo * f.dias; nFact++;
      const i = tramos.findIndex(t => f.dias >= t[1] && f.dias <= t[2]); aging[i < 0 ? aging.length - 1 : i].monto += f.saldo; aging[i < 0 ? aging.length - 1 : i].facturas++;
      const o = dv[f.vendedorNombre] = dv[f.vendedorNombre] || { vendedor: f.vendedorNombre, deuda: 0, vencida: 0 };
      o.deuda += f.saldo;
      if (atraso > 0) { cv += f.saldo; vencida += f.saldo; o.vencida += f.saldo; atrasoMax = Math.max(atrasoMax, atraso); }
    });
    if (cd > 0) topC.push({ cliente: c.cliente, rut: c.rut, deuda: r0(cd), vencida: r0(cv), atraso: atrasoMax, ultimoPago: c.ultimoPago || '' });
  });
  let sm = 0, sd = 0;
  sal.clientes.forEach(c => c.facturas.forEach(f => (f.pagos || []).forEach(p => {
    if (!en(String(p.fecha))) return; const d = diasEntre_(f.fecha, p.fecha); if (!isFinite(d)) return;
    sm += p.monto; sd += p.monto * Math.max(0, d);
  })));
  const ch = chequesTodos_().filter(c => c.estado === 'CARTERA'), en7 = sumarDias_(hoy, 7), sumaCh = xs => r0(xs.reduce((a, c) => a + c.monto, 0));

  // ---- kilos y mermas
  const unidad = {}; read_('PRODUCTOS').forEach(p => unidad[codeKey_(p.codigo)] = p.unidad);
  const det = read_('VENTAS_DETALLE').filter(x => en(x.fecha) && !esGuiaFlag_(x.es_guia));
  let kilosT = 0; const kp = {};
  det.forEach(x => {
    if (unidad[codeKey_(x.codigo)] === 'UN') return;
    const q = num_(x.cantidad); kilosT += q; V(x.vendedor).kilos += q;
    const o = kp[x.producto] = kp[x.producto] || { producto: x.producto, kilos: 0, monto: 0 }; o.kilos += q; o.monto += num_(x.total);
  });
  const desp = read_('DESPACHO').filter(x => en(x.fecha)), despDia = {}, detDia = {};
  desp.forEach(x => (despDia[x.fecha] = despDia[x.fecha] || []).push(x));
  det.forEach(x => (detDia[x.fecha] = detDia[x.fecha] || []).push(x));
  let falta = 0, sobra = 0, diasConDif = 0; const kvd = {};
  Object.keys(despDia).forEach(f => {
    const dd = detDia[f] || []; if (!dd.length) return;
    const pr = preciosKg_(dd), vs = {}; despDia[f].forEach(x => vs[x.vendedor] = 1);
    Object.keys(vs).forEach(v => {
      if (destinoDesp_(v)) return;                                                                     // distribuidores, consumo y sala no se cruzan con facturado
      if (despDia[f].some(x => x.vendedor === v && x.salida !== '' && x.retorno === '')) return;        // aún falta registrar el retorno
      const k = kilosDe_(v, despDia[f], dd, unidad, pr, anulKg_(f)); if (!(k.salida > 0)) return;
      if (k.diferenciaPesos > 0) falta += k.diferenciaPesos; else sobra += -k.diferenciaPesos;
      if (Math.abs(k.diferencia) > CFG.TOLERANCIA_KG) diasConDif++;
      const o = kvd[v] = kvd[v] || { vendedor: nom(v), kilos: 0, pesos: 0 }; o.kilos += k.diferencia; o.pesos += k.diferenciaPesos;
    });
  });
  const mer = { MERMA: { n: 0, monto: 0 }, REPROCESO: { n: 0, monto: 0 } }, mp = {};
  read_('DEVOLUCIONES').filter(x => en(x.fecha)).forEach(x => {
    const t = String(x.tipo || '').toUpperCase(), o = mer[t] = mer[t] || { n: 0, monto: 0 }; o.n++; o.monto += num_(x.monto);
    const p = mp[x.producto] = mp[x.producto] || { producto: x.producto, cantidad: 0, n: 0, tipo: t }; p.cantidad += num_(x.cantidad); p.n++;
  });
  const merMonto = Object.keys(mer).reduce((a, k) => a + mer[k].monto, 0);

  // ---- control
  const sinDet = docsVenta.filter(d => d.fecha < hoy && d.estado !== 'DETALLADO'), sdv = {};
  sinDet.forEach(d => { const o = sdv[nom(d.vendedor)] = sdv[nom(d.vendedor)] || { vendedor: nom(d.vendedor), n: 0, monto: 0 }; o.n++; o.monto += num_(d.total); });
  const cerradas = {}; read_('RENDICIONES').filter(r => r.estado === 'CERRADA').forEach(r => cerradas[r.fecha] = true);
  const diasAbiertos = {}; docsVenta.forEach(d => { if (d.fecha < hoy && !cerradas[d.fecha]) diasAbiertos[d.fecha] = 1; });
  const cont = read_('CONTEO_EFECTIVO').filter(x => en(x.fecha) && x.vendedor !== 'GENERAL');
  const fechasC = Object.keys(cont.reduce((m, x) => (m[x.fecha] = 1, m), {})).sort().reverse().slice(0, 31);
  let cN = 0, cOk = 0, cFalta = 0, cSobra = 0; const cv = {}, cMalos = [];
  fechasC.forEach(f => {
    let r; try { r = resumen_(f); } catch (e) { return; }
    cont.filter(x => x.fecha === f).forEach(x => {
      const t = r.porVendedor.find(p => p.vendedor === x.vendedor); if (!t) return;
      const contado = BILLETES.reduce((a, b) => a + b * num_(x['b' + b]), 0) + num_(x.monedas), dif = r0(contado - t.efectivoEntregar);
      cN++; if (dif === 0) cOk++; else { if (dif < 0) cFalta += -dif; else cSobra += dif; const o = cv[nom(x.vendedor)] = cv[nom(x.vendedor)] || { vendedor: nom(x.vendedor), falta: 0, sobra: 0, dias: 0 }; o.dias++; if (dif < 0) o.falta += -dif; else o.sobra += dif; cMalos.push({ fecha: f, vendedor: nom(x.vendedor), dif }); }
    });
  });
  const gas = read_('GASTOS').filter(x => en(x.fecha)), gc = {};
  gas.forEach(x => gc[x.concepto || 'Sin concepto'] = (gc[x.concepto || 'Sin concepto'] || 0) + num_(x.monto));
  const top = (o, k, n) => Object.keys(o).map(x => o[x]).sort((a, b) => b[k] - a[k]).slice(0, n);

  return {
    desde, hasta, hoy, dias: nDias, generado: now_(),
    ventas: { total: r0(venta), anterior: r0(ventaAnt), delta: delta(venta, ventaAnt), docs: docsVenta.length, ticket: docsVenta.length ? r0(venta / docsVenta.length) : 0,
      promedioDia: r0(venta / nDias), serie,
      porVendedor: Object.keys(pv).map(k => pv[k]).filter(o => o.venta || o.docs).sort((a, b) => b.venta - a.venta)
        .map(o => ({ nombre: o.nombre, venta: r0(o.venta), docs: o.docs, ticket: o.docs ? r0(o.venta / o.docs) : 0, credito: r0(o.credito), creditoPct: o.venta > 0 ? Math.round(o.credito / o.venta * 1000) / 10 : 0, descuentos: r0(o.descuentos), cobranza: r0(o.cobranza), kilos: Math.round(o.kilos * 10) / 10 })),
      formas: Object.keys(formas).map(k => ({ forma: k, monto: r0(formas[k]) })), contadoPct: totPagos > 0 ? Math.round((totPagos - formas.CREDITO) / totPagos * 1000) / 10 : 0 },
    credito: { deuda: r0(deuda), vencida: r0(vencida), vencidaPct: deuda > 0 ? Math.round(vencida / deuda * 1000) / 10 : 0, facturas: nFact, clientes: topC.length,
      clientesVencidos: topC.filter(c => c.vencida > 0).length, diasPromedioDeuda: deuda > 0 ? Math.round(sumaDias / deuda) : 0, diasCobro: sm > 0 ? Math.round(sd / sm) : null,
      aging: aging.map(a => ({ tramo: a.tramo, monto: r0(a.monto), facturas: a.facturas })),
      topDeudores: topC.sort((a, b) => b.deuda - a.deuda).slice(0, 10), topAtrasados: topC.filter(c => c.vencida > 0).sort((a, b) => b.atraso - a.atraso || b.vencida - a.vencida).slice(0, 10),
      porVendedor: top(dv, 'deuda', 20).map(o => ({ vendedor: o.vendedor, deuda: r0(o.deuda), vencida: r0(o.vencida) })),
      cheques: { cartera: sumaCh(ch), n: ch.length, alDia: sumaCh(ch.filter(c => !c.aFecha)), aFecha: sumaCh(ch.filter(c => c.aFecha)), proximos7: sumaCh(ch.filter(c => c.aFecha && c.fechaCheque <= en7)) } },
    cobranza: { total: r0(cobT), anterior: r0(cobAnt), delta: delta(cobT, cobAnt), creditoOtorgado: r0(formas.CREDITO), porForma: Object.keys(cobForma).map(k => ({ forma: k, monto: r0(cobForma[k]) })) },
    kilos: { total: Math.round(kilosT * 10) / 10, precioPromedio: kilosT > 0 ? r0(det.filter(x => unidad[codeKey_(x.codigo)] !== 'UN').reduce((a, x) => a + num_(x.total), 0) / kilosT) : 0,
      productos: top(kp, 'kilos', 8).map(o => ({ producto: o.producto, kilos: Math.round(o.kilos * 10) / 10, monto: r0(o.monto) })),
      faltante: r0(falta), sobrante: r0(sobra), diasConDiferencia: diasConDif, porVendedor: top(kvd, 'pesos', 12).map(o => ({ vendedor: o.vendedor, kilos: Math.round(o.kilos * 100) / 100, pesos: r0(o.pesos) })) },
    mermas: { monto: r0(merMonto), pctVenta: venta > 0 ? Math.round(merMonto / venta * 1000) / 10 : 0, porTipo: Object.keys(mer).map(k => ({ tipo: k, n: mer[k].n, monto: r0(mer[k].monto) })),
      productos: top(mp, 'cantidad', 6).map(o => ({ producto: o.producto, cantidad: Math.round(o.cantidad * 100) / 100, n: o.n, tipo: o.tipo })) },
    control: { descuentos: Object.keys(descuentos).map(k => ({ estado: k, n: descuentos[k].n, monto: r0(descuentos[k].monto) })),
      descuentoPct: venta > 0 ? Math.round(((descuentos.APROBADO || { monto: 0 }).monto) / venta * 1000) / 10 : 0,
      sinDetallar: { n: sinDet.length, monto: r0(sinDet.reduce((a, d) => a + num_(d.total), 0)), porVendedor: top(sdv, 'n', 8).map(o => ({ vendedor: o.vendedor, n: o.n, monto: r0(o.monto) })) },
      diasSinCerrar: Object.keys(diasAbiertos).sort().reverse().slice(0, 15), nDiasSinCerrar: Object.keys(diasAbiertos).length,
      efectivo: { contados: cN, cuadran: cOk, falta: r0(cFalta), sobra: r0(cSobra), porVendedor: top(cv, 'falta', 8).map(o => ({ vendedor: o.vendedor, dias: o.dias, falta: r0(o.falta), sobra: r0(o.sobra) })), recientes: cMalos.slice(0, 6) },
      gastos: { total: r0(gas.reduce((a, x) => a + num_(x.monto), 0)), porConcepto: top(Object.keys(gc).reduce((m, k) => (m[k] = { concepto: k, monto: gc[k] }, m), {}), 'monto', 6).map(o => ({ concepto: o.concepto, monto: r0(o.monto) })) } }
  };
}


/* ============================ SUGERENCIA DE CARGA (v53) ============================ */
// Qué debería llevar un vendedor un día de venta: lo que vendió en promedio por día de venta el mes anterior (de lo facturado).
// Las cecinas (PROPIOS por kilo) se dan también en unidades (CFG.KG_POR_UNIDAD).
function kgUnidad_(p) {
  const cu = cfgUn_(p); if (cu && cu.kgUn) return cu.kgUn;                  // v164: kilos por unidad definidos con el bodeguero
  if (p.seccion === 'TERMINADOS' && unidadInv_(p) === 'KG') return 0;      // se cuenta en kilos: sin conversión
  if (String(p.categoria).toUpperCase() !== 'PROPIOS' || String(p.unidad).toUpperCase() === 'UN') return 0;
  const c = CFG.KG_POR_UNIDAD, k = codeKey_(p.codigo);
  if (CFG.SOLO_KILOS.indexOf(k) >= 0 || /LONGANIZA|PATE/i.test(String(p.nombre))) return 0;
  if (c.porCodigo[k]) return c.porCodigo[k];
  return /CERVECERO/i.test(String(p.nombre)) ? 1.8 : c.porDefecto;
}
function getSugerido(token, fecha, vendedor) {
  auth_(token, ['BODEGA', 'RENDICION', 'SUPERVISOR']);
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  return conCache_('sug|' + vendedor + '|' + fecha, ['VENTAS_DETALLE', 'PRODUCTOS'], () => sugerido_(fecha, String(vendedor || '')));
}
function sugerido_(fecha, vendedor) {
  // Método de la planilla: se toman los últimos 8 mismos días de la semana (p. ej. los 8 últimos lunes) en que el vendedor facturó;
  // por producto se descarta el día más bajo de venta, se promedian los demás y al promedio se le suma un 20 %.
  // Si ese día de la semana tiene menos de 2 ventas, se usan sus últimos 8 días de venta (cualquier día).
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const N = CFG.SUG_DIAS, COL = CFG.SUG_COLCHON;
  const dow = f => new Date(f + 'T12:00:00').getDay(), dia = dow(fecha);
  const todas = read_('VENTAS_DETALLE').filter(x => x.vendedor === vendedor && !esGuiaFlag_(x.es_guia) && x.fecha < fecha);
  const fechasDe = d => Object.keys(d.reduce((o, x) => (o[x.fecha] = 1, o), {})).sort().reverse();   // más reciente primero
  let det = todas.filter(x => dow(x.fecha) === dia), base = 'dia';
  let fechas = fechasDe(det).slice(0, N);
  if (fechas.length < 2) { base = 'general'; fechas = fechasDe(todas).slice(0, N); }
  if (!fechas.length) return { sinHistoria: true, vendedor };
  const usa = {}; fechas.forEach(f => usa[f] = 1); det = todas.filter(x => usa[x.fecha]);
  const porDia = {};   // codigo → fecha → cantidad
  det.forEach(x => { const c = codeKey_(x.codigo), o = porDia[c] = porDia[c] || {}; o[x.fecha] = (o[x.fecha] || 0) + num_(x.cantidad); });
  const items = {}; let totalKg = 0, totalUn = 0;
  read_('PRODUCTOS').forEach(p => {
    const c = codeKey_(p.codigo), d = porDia[c]; if (!d || !vigente_(p)) return;
    const vals = fechas.map(f => d[f] || 0), ult = vals[0];
    if (vals.length >= 3) vals.splice(vals.indexOf(Math.min.apply(null, vals)), 1);          // se descarta el día más bajo
    const prom = vals.reduce((a, v) => a + v, 0) / vals.length * (1 + COL);
    const kgU = kgUnidad_(p), esUN = String(p.unidad).toUpperCase() === 'UN';
    if (esUN) {
      const fp = modoDe_(p) === 'PACK_VENTA' || modoDe_(p) === 'PACK_ANOTA' ? packDe_(p) : 1;                // v164: Mi DTE vende por pack y la bodega cuenta unidades
      const un = Math.round(prom * fp); if (un > 0) { items[c] = { un, kg: 0, kgUn: 0, ult: Math.round(ult * fp) }; totalUn += un; } return; }
    if (kgU) { const un = Math.round(prom / kgU), kg = Math.round(un * kgU * 10) / 10; if (un > 0) { items[c] = { un, kg, kgUn: kgU, ult: Math.round(ult / kgU) }; totalKg += kg; totalUn += un; } return; }
    const kg = Math.round(prom * 2) / 2; if (kg > 0) { items[c] = { un: 0, kg, kgUn: 0, ult: Math.round(ult * 10) / 10 }; totalKg += kg; }
  });
  return { vendedor, base, diaNombre: DIAS[dia], nDias: fechas.length, desde: fechas[fechas.length - 1], hasta: fechas[0], items,
    totalKg: Math.round(totalKg * 10) / 10, totalUn };
}

/** Las funciones asegurar*_ revisan encabezados/hojas con varias llamadas a la planilla (cada una tarda cientos de ms). Se hacen una vez cada 6 h (y al cambiar de versión de la planilla no hace falta repetirlas). */
function unaVez_(clave, fn) {
  if (UNA_VEZ_[clave]) return; 
  const c = CacheService.getScriptCache();
  try { if (c.get('ok_' + BUILD_ + clave)) { UNA_VEZ_[clave] = 1; return; } } catch (e) {}
  fn(); UNA_VEZ_[clave] = 1;
  try { c.put('ok_' + BUILD_ + clave, '1', 21600); } catch (e) {}
}
const UNA_VEZ_ = {}, BUILD_ = 'v352';
function asegurarColsProductos_() { unaVez_('asegurarColsProductos_', asegurarColsProductosRaw_); }
function asegurarColsDespacho_() { unaVez_('asegurarColsDespacho_', asegurarColsDespachoRaw_); }
function asegurarAdelantos_() { unaVez_('asegurarAdelantos_', asegurarAdelantosRaw_); }
function asegurarAnulaciones_() { unaVez_('asegurarAnulaciones_', asegurarAnulacionesRaw_); }
function asegurarReemplazos_() { unaVez_('asegurarReemplazos_', asegurarReemplazosRaw_); }
function asegurarSuperCreditos_() { unaVez_('asegurarSuperCreditos_', asegurarSuperCreditosRaw_); }
function asegurarNcEmitidas_() { unaVez_('asegurarNcEmitidas_', asegurarNcEmitidasRaw_); }
function asegurarCajaChica_() { unaVez_('asegurarCajaChica_', asegurarCajaChicaRaw_); }
function asegurarPozo_() { unaVez_('asegurarPozo_', asegurarPozoRaw_); }
function asegurarHelados_() { unaVez_('asegurarHelados_', asegurarHeladosRaw_); }
function asegurarColsDevoluciones_() { unaVez_('asegurarColsDevoluciones_', asegurarColsDevolucionesRaw_); }
function asegurarColsConteo_() { unaVez_('asegurarColsConteo_', asegurarColsConteoRaw_); }
