# Prueba del bloque 1 (importar Mi DTE + folios del día). Requiere el servidor de prueba (ver probar_servidor.py) con la semilla ya cargada.
import json, urllib.request
B='http://127.0.0.1:8099/'
def post(url,obj):
    r=urllib.request.Request(B+url,data=json.dumps(obj).encode(),headers={'Content-Type':'text/plain'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,'body':e.read().decode()[:300]}
def api(fn,*a): return post('api.php',{'fn':fn,'args':list(a)})
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
for t in json.load(open('/tmp/prueba/semilla.json')):
    t['clave']='clave-de-prueba'; t['reemplazar']=True; post('importar.php',t)
tok=api('login','ADMIN','Clave2026')['data']['token']
r=api('login','IVAN','1234'); tiv=r['data']['token']
dte=[
 {'Documento':'Factura Electrónica','Folio':'1001','Fecha':'12-12-2026','Total':119000,'Condicion':'Contado','Nombre Cliente':'CLIENTE UNO','RUT':'76123456-7','Emitido en':'NARANJOT2'},
 {'Documento':'Boleta Electrónica','Folio':'1001','Fecha':'12-12-2026','Total':'5000','Condicion':'Contado','Nombre Cliente':'CLIENTE BOLETA','RUT':'66666666-6','Emitido en':'NARANJOT2'},
 {'Documento':'Factura Electrónica','Folio':'1002','Fecha':'12-12-2026','Total':'50000','Condicion':'Crédito','Nombre Cliente':'JAVIER ROBLES CANARIO','RUT':'19198892-0','Emitido en':'DESKTOP-XYZ'},
 {'Documento':'Factura Electrónica','Folio':'1003','Fecha':'12-12-2026','Total':'80000','Condicion':'Crédito','Nombre Cliente':'KUNCAR Y CIA LTDA.','RUT':'81096600-3','Emitido en':'DESKTOP-XYZ'},
 {'Documento':'Factura Electrónica','Folio':'1004','Fecha':'12-12-2026','Total':'60000','Condicion':'Crédito','Nombre Cliente':'CESAR RICARDO CAMPOS MORA','RUT':'10967967-1','Emitido en':'DESKTOP-XYZ'},
 {'Documento':'Factura Electrónica','Folio':'1005','Fecha':'12-12-2026','Total':'70000','Condicion':'Crédito','Nombre Cliente':'DON DESCONOCIDO','RUT':'11222333-4','Emitido en':'DESKTOP-XYZ'},
 {'Documento':'Guía de despacho','Folio':'55','Fecha':'12-12-2026','Total':'0','Nombre Cliente':'X','RUT':'1-9','Emitido en':'NARANJOT2'},
 {'Documento':'Factura Electrónica','Folio':'1006','Fecha':'12-12-2026','Total':'9000','Nombre Cliente':'SIN TERMINAL','RUT':'5-1','Emitido en':'NARANJOT99'},
 {'Documento':'','Folio':'','Total':'1'},
]
r=api('importarDTE',tiv,dte); chk('vendedor no puede importar',not r['ok'])
r=api('importarDTE',tok,dte); chk('importarDTE ok',r['ok'],r); d=r['data']
chk('7 nuevos, 1 guía',d['importados']==7 and d['guias']==1,d)
chk('1 sin vendedor (NARANJOT99)',d['sinVendedor']>=1 and 'NARANJOT99' in d['terminalesSinAsignar'],d)
chk('fecha normalizada',d['fechas']==['2026-12-12'],d['fechas'])
r=api('importarDTE',tok,dte); chk('reimportar no duplica',r['data']['importados']==0 and r['data']['repetidos']==7,r)
# folio con otra fecha (no detallado) se corrige
d2=[dict(dte[0],Fecha='13-12-2026')]
r=api('importarDTE',tok,d2); chk('corrige fecha de folio pendiente',r['data']['corregidos']==1,r)
r=api('importarDTE',tok,[dict(dte[0],Fecha='12/12/2026')]); chk('vuelve la fecha (dd/mm/aaaa)',r['data']['corregidos']==1,r)
# listado del día
r=api('misDocumentos',tok,'2026-12-12',''); docs=r['data']['docs']
chk('estadoDia ABIERTA',r['data']['estadoDia']=='ABIERTA')
ks={x['folio_key']:x for x in docs}
chk('admin ve sólo lo que se rinde (Iván, Sin vendedor, Sin clasificar, Javier-bodega)',sorted(ks)==sorted(['FAC-1001','BOL-1001','FAC-1002','FAC-1005','FAC-1006']),sorted(ks))
chk('boleta genérica de IVAN queda con IVAN',ks['BOL-1001']['vendedor']=='IVAN')
chk('cliente fuera de lista y de oficina → SIN_CLASIFICAR',ks['FAC-1005']['vendedor']=='SIN_CLASIFICAR',ks.get('FAC-1005'))
chk('venta en bodega de la lista → vendedor del terminal (vacío)',ks['FAC-1002']['vendedor']=='',ks['FAC-1002']['vendedor'])
chk('total numérico y estado',ks['FAC-1001']['total']==119000 and ks['FAC-1001']['estado']=='PENDIENTE')
r=api('misDocumentos',tiv,'2026-12-12','JAVIER'); chk('vendedor sólo ve lo suyo',sorted(x['folio_key'] for x in r['data']['docs'])==['BOL-1001','FAC-1001'],r)
# login trae misDocumentos para vendedor
r=api('login','IVAN','1234'); chk('login vendedor trae lote misDocumentos',[x['fn'] for x in r['data']['lote']]==['catalogo','misDocumentos'],r['data'].get('lote') and [x['fn'] for x in r['data']['lote']])
# clientes
cl=json.loads(urllib.request.urlopen(urllib.request.Request(B+'importar.php',data=json.dumps({'clave':'clave-de-prueba','tabla':'CLIENTES','cols':['rut','razon_social','condicion','vendedor','alias','actualizado'],'filas':[]}).encode())).read()) if False else None
# detalle
det=[
 {'Codigo':'1','Descripcion':'LONGANIZA','Cantidad':'3,5','Precio':'3000','Nombre':'Factura Electrónica','Folio':'1001','Pago':'Contado','Equipo':'NARANJOT2','Fecha':'12-12-2026','TOTAL':'10500','NETO':'8824','PRODUCTOS':'PROPIOS'},
 {'Codigo':'999','Descripcion':'PRODUCTO NUEVO RARO','Cantidad':'2','Precio':'1000','Nombre':'Factura Electrónica','Folio':'1001','Pago':'Contado','Equipo':'NARANJOT2','Fecha':'12-12-2026','TOTAL':'2000','NETO':'1681','PRODUCTOS':'OTROS'},
 {'Codigo':'1','Descripcion':'LONGANIZA','Cantidad':'4','Precio':'3000','Nombre':'Guía de despacho','Folio':'55','Pago':'','Equipo':'NARANJOT2','Fecha':'12-12-2026','TOTAL':'12000','NETO':'10084','PRODUCTOS':'GUIA'},
]
r=api('importarDetalle',tok,det); chk('importarDetalle',r['ok'] and r['data']['lineas']==2 and r['data']['guias']==1 and r['data']['productosNuevos']==['PRODUCTO NUEVO RARO'],r)
r=api('importarDetalle',tok,det); chk('reimportar detalle: todo omitido',r['data']['lineas']==0 and r['data']['omitidas']==3,r)
r=api('importarDetalle',tok,[dict(det[0],Fecha='14-12-2026')]); chk('corrige fecha de líneas',r['data']['corregidas']==1,r)
# terminales
r=api('listarTerminales',tok,['2026-12-12']); t={x['terminal']:x for x in r['data']}
chk('terminales con conteo por día',t['NARANJOT2']['porFecha'].get('2026-12-12')==2 and t['NARANJOT2']['vendedor']=='IVAN',t.get('NARANJOT2'))
r=api('listarTerminales',tok,[]); chk('terminales sin fechas',r['ok'])
r=api('asignarTerminal',tok,'NARANJOT99','JAVIER'); chk('asignarTerminal reasigna',r['ok'] and r['data']['documentosReasignados']==1,r)
r=api('misDocumentos',tok,'2026-12-12','JAVIER'); chk('el folio ya es de Javier',[x['folio_key'] for x in r['data']['docs']]==['FAC-1006'],r)
# batch
r=api('batch',[['misDocumentos',[tok,'2026-12-12','IVAN']],['listarTerminales',[tok,[]]]]); chk('batch con lecturas nuevas',r['ok'] and all(x['ok'] for x in r['data']),r)
print('TODO OK' if ok else 'HAY FALLAS')
