# Prueba del bloque 4 (despacho, retornos, carga sugerida, devoluciones). Corre después de probar_bloque3.py (usa el día 12-12-2026: LONGANIZA código 1 de IVAN).
import json, sqlite3, urllib.request
B='http://127.0.0.1:8099/'
def post(url,obj):
    r=urllib.request.Request(B+url,data=json.dumps(obj).encode(),headers={'Content-Type':'text/plain'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,'body':e.read().decode()[:300]}
def api(fn,*a): return post('api.php',{'fn':fn,'args':list(a)})
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
F='2026-12-12'
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']; tbo=api('login','BODEGA1','bodega')['data']['token']
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
# permisos
r=api('getDespacho',tiv,F,'IVAN'); chk('vendedor no ve Despacho',not r['ok'])
r=api('saveDespacho',tiv,F,'IVAN',[]); chk('vendedor no guarda Despacho',not r['ok'])
# facturado y guías (de importarDetalle del bloque 1; una línea fue movida a otro día, así que se agrega una del día)
db.execute("INSERT INTO VENTAS_DETALLE (fecha,vendedor,codigo,producto,cantidad,total,folio_key,folio,es_guia) VALUES (?,'IVAN','1','LONGANIZA',3.5,10500,'FAC-1001','1001','FALSE')",(F,)); db.commit()
r=api('getDespacho',tbo,F,'IVAN'); d=r.get('data',{})
chk('getDespacho: facturado y guías',r['ok'] and d['facturado'].get('1')==3.5 and d['hayDetalle'] and d['guias'][0]['folio']=='55' and d['guias'][0]['lineas']['1']==4 and d['filas']==[],r)
# guardar salida
r=api('saveDespacho',tbo,F,'IVAN',[{'codigo':'1','salida':'10','retorno':'','obs':''},{'codigo':'2','salida':'','retorno':''}]); chk('guardar salida',r['ok'] and r['data'] is True,r)
f=api('getDespacho',tbo,F,'IVAN')['data']['filas']; chk('una sola fila (la vacía no se crea)',len(f)==1 and f[0]['codigo']=='1' and f[0]['salida']==10,f)
# retorno + unidades
r=api('saveDespacho',tbo,F,'IVAN',[{'codigo':'1','salida':'10','retorno':'2,5'.replace(',','.'),'salidaUn':4,'retornoUn':1}]); 
f=api('getDespacho',tbo,F,'IVAN')['data']['filas'][0]; chk('retorno y unidades guardados',f['retorno']==2.5 and f['salidaUn']==4 and f['retornoUn']==1,f)
# si el cliente no manda unidades se conservan
api('saveDespacho',tbo,F,'IVAN',[{'codigo':'1','salida':'11','retorno':2.5}]); f=api('getDespacho',tbo,F,'IVAN')['data']['filas'][0]
chk('unidades se conservan si no vienen',f['salida']==11 and f['salidaUn']==4 and f['retornoUn']==1,f)
# vaciar todo borra la fila (v161)
api('saveDespacho',tbo,F,'IVAN',[{'codigo':'1','salida':'','retorno':'','salidaUn':'','retornoUn':''}])
chk('vaciar borra la fila',api('getDespacho',tbo,F,'IVAN')['data']['filas']==[])
# anulación aprobada resta kilos facturados
db.execute("INSERT INTO ANULACIONES (id,fecha,vendedor,tipo,folio,folio_key,modo,lineas,monto,estado,vuelve) VALUES ('a1',?,'IVAN','Factura Electrónica','1001','FAC-1001','PARCIAL',?,1000,'APROBADA','SI')",(F,json.dumps([{'codigo':'1','producto':'LONGANIZA','unidad':'KG','cantidad':1,'monto':1000}]))); db.commit()
d=api('getDespacho',tbo,F,'IVAN')['data']; chk('anulación aprobada resta kilos y avisa que vuelve',d['facturado']['1']==2.5 and d['vuelven'][0]['cantidad']==1,d)
# día cerrado
db.execute("INSERT OR REPLACE INTO RENDICIONES (fecha,estado) VALUES ('2026-12-09','CERRADA')"); db.commit()
r=api('saveDespacho',tbo,'2026-12-09','IVAN',[{'codigo':'1','salida':'1'}]); chk('día cerrado bloquea Despacho',not r['ok'] and 'cerrada' in r['error'],r)
# rinde con el día anterior: JAVIER tiene VI → el viernes 11-12 ve jueves+viernes; el jueves el retorno está bloqueado
J='2026-12-03'; V='2026-12-04'
r=api('saveDespacho',tbo,J,'JAVIER',[{'codigo':'1','salida':'20','retorno':'5'}]);
f=api('getDespacho',tbo,J,'JAVIER')['data']; chk('jueves: retorno bloqueado, no se guarda',f['retornoBloqueado'] is True and f['filas'][0]['salida']==20 and f['filas'][0]['retorno']=='',f)
r=api('saveDespacho',tbo,V,'JAVIER',[{'codigo':'1','salida':'20','retorno':'4'}])
f=api('getDespacho',tbo,V,'JAVIER')['data']; chk('viernes: ve salida del jueves + retorno',not f['retornoBloqueado'] and f['filas'][0]['salida']==20 and f['filas'][0]['retorno']==4,f)
fil=db.execute("SELECT fecha,salida,retorno FROM DESPACHO WHERE vendedor='JAVIER' ORDER BY fecha").fetchall()
chk('lo guardado conserva su fecha real (jueves salida, viernes retorno)',fil==[('2026-12-03',20.0,None),('2026-12-04',None,4.0)] or fil==[('2026-12-03',20.0,''),('2026-12-04','',4.0)],fil)
# sugerido
r=api('getSugerido',tbo,F,'IVAN'); chk('getSugerido responde',r['ok'] and ('sinHistoria' in r['data'] or 'items' in r['data']),r)
r=api('getSugerido',tbo,'2026-12-20','IVAN'); chk('sugerido con historia (usa días anteriores)',r['ok'] and not r['data'].get('sinHistoria') and '1' in r['data']['items'],r)
r=api('getSugerido',tbo,F,'NADIE'); chk('sugerido sin historia',r['ok'] and r['data'].get('sinHistoria'),r)
# devoluciones
r=api('guardarDevolucion',tbo,F,{'tipo':'OTRA','codigo':'1','cantidad':1}); chk('devolución: tipo inválido',not r['ok'])
r=api('guardarDevolucion',tbo,F,{'tipo':'MERMA','codigo':'1','cantidad':0}); chk('devolución: cantidad obligatoria',not r['ok'])
r=api('guardarDevolucion',tbo,F,{'tipo':'MERMA','codigo':'zzzz','cantidad':1}); chk('devolución: producto inexistente',not r['ok'])
r=api('guardarDevolucion',tbo,F,{'tipo':'MERMA','codigo':'1','cantidad':2,'origen':'IVAN','motivo':'quebrada'}); dv=r.get('data',{})
chk('guardar devolución valorada al precio de Mi DTE (3000/kg)',r['ok'] and dv['monto']==6000 and dv['producto']=='LONGANIZA',r)
r=api('guardarDevolucion',tbo,F,{'tipo':'REPROCESO','codigo':'1','cantidad':1,'origen':''}); dv2=r['data']
chk('sin precio facturado de ese origen usa el promedio del día',dv2['monto']==3000,dv2)
lst=api('listarDevoluciones',tbo,F)['data']; chk('listar devoluciones (más reciente primero, con adjuntos)',len(lst)==2 and 'adjuntos' in lst[0] and '_row' not in lst[0],lst)
lv=api('listarDevoluciones',tiv,F)['data']; chk('vendedor ve solo las suyas',len(lv)==1 and lv[0]['origen']=='IVAN',lv)
r=api('asignarDevolucionCliente',tiv,dv2['id'],'C D','76123456-7'); chk('vendedor no asigna devolución ajena',not r['ok'])
r=api('asignarDevolucionCliente',tiv,dv['id'],'C D','76123456-7'); lv=api('listarDevoluciones',tiv,F)['data']
chk('vendedor asigna cliente a la suya (razón social del DTE)',r['ok'] and lv[0]['cliente']=='C D' and lv[0]['rut'],lv)
r=api('completarDevolucion',tiv,dv['id'],{'nota_credito':'5'}); chk('vendedor no completa',not r['ok'])
r=api('completarDevolucion',tok,dv['id'],{'nota_credito':'123','monto':'7000'}); l=[x for x in api('listarDevoluciones',tok,F)['data'] if x['id']==dv['id']][0]
chk('encargada completa NC y monto',r['ok'] and l['nota_credito']=='123' and l['monto']==7000,l)
r=api('completarDevolucion',tok,dv['id'],{'monto':-1}); chk('monto negativo rechazado',not r['ok'])
r=api('completarDevolucion',tok,'noexiste',{'monto':1}); chk('devolución inexistente',not r['ok'] and 'No se encontró' in r['error'],r)
r=api('guardarDevolucion',tbo,'2026-12-09',{'tipo':'MERMA','codigo':'1','cantidad':1}); chk('día cerrado bloquea devolución',not r['ok'])
for x in (dv,dv2): api('borrarDevolucion',tbo,x['id'])
chk('borrar devoluciones',api('listarDevoluciones',tbo,F)['data']==[])
chk('borrar una que no existe no falla',api('borrarDevolucion',tbo,'nada')['ok'])
r=api('batch',[['getDespacho',[tbo,F,'IVAN']],['listarDevoluciones',[tbo,F]],['getSugerido',[tbo,F,'IVAN']]]); chk('lecturas en batch',r['ok'] and all(x['ok'] for x in r['data']),r)
r=api('batch',[['saveDespacho',[tbo,F,'IVAN',[]]]]); chk('saveDespacho no entra en batch',r['ok'] and not r['data'][0]['ok'])
print('TODO OK' if ok else 'HAY FALLAS')
