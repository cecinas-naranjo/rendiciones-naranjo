# Prueba del bloque 5 (resumen, inspección, conteo de efectivo, avance, cierre/reapertura). Corre después de probar_bloque4.py.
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
import sys
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
dias=[r[0] for r in db.execute("SELECT fecha FROM DOCUMENTOS GROUP BY fecha ORDER BY COUNT(*) DESC LIMIT 3")]
F='2026-12-12'
tbo=api('login','BODEGA1','bodega')['data']['token']
r=api('getResumen',tiv,F); chk('vendedor no ve el Resumen',not r['ok'])
r=api('getResumen',tok,F); chk('getResumen responde',r['ok'],r); R=r['data']
iv=[v for v in R['porVendedor'] if v['vendedor']=='IVAN'][0]
chk('hay vendedores y alertas',len(R['porVendedor'])>=2 and isinstance(R['alertas'],list))
chk('venta = docs - NC - devoluciones',iv['venta']==iv['ventaDocs']-iv['nc']-iv['devoluciones'] and iv['nc']==30000,iv)
chk('contado = venta - crédito - descuentos',iv['contado']==iv['venta']-iv['credito']-iv['descuentos'],iv)
chk('a entregar = efectivo + cobranza ef - dev - gastos - depósitos',iv['efectivoEntregar']==iv['EFECTIVO']+iv['cobranzaEfectivo']-iv['devoluciones']-iv['gastos']-iv['depositos'] and iv['debeEntregar']==iv['efectivoEntregar']+iv['gastos'],iv)
chk('totales suman los vendedores',R['totales']['venta']==sum(v['venta'] for v in R['porVendedor']) and R['totales']['efectivo']==sum(v['efectivoEntregar'] for v in R['porVendedor']))
# kilos: salida 10, retorno 2, facturado 3,5 - 1 anulado = 2,5 (de bloque 4) → diferencia 5,5 y alerta
api('saveDespacho',tbo,F,'IVAN',[{'codigo':'1','salida':'10','retorno':'2'}])
R=api('getResumen',tok,F)['data']; iv=[v for v in R['porVendedor'] if v['vendedor']=='IVAN'][0]; k=iv['kilos']
chk('kilos: salida 10, retorno 2, facturado 2,5, diferencia 5,5',k['salida']==10 and k['retorno']==2 and k['facturado']==2.5 and k['diferencia']==5.5 and k['alerta'] is True,k)
chk('kilos en plata al precio de Mi DTE (3000/kg)',k['diferenciaPesos']==16500 and k['detalle'][0]['precio']==3000,k)
chk('venta valorizada según mercadería = (10-2) x 3000',k['valorizada']==24000 and k['sinPrecio']==[],k)
chk('alerta de kilos con coma',any('5,50 kg' in a and 'salieron y no volvieron' in a for a in R['alertas']),R['alertas'])
# inspección
r=api('getInspeccion',tok,F,'IVAN'); chk('inspección de un vendedor',r['ok'] and len(r['data']['vendedores'])==1,r)
I=r['data']['vendedores'][0]; t=I['totales']
chk('inspección = resumen (venta, crédito, a entregar, cobranza)',t['venta']==iv['venta'] and t['credito']==iv['credito'] and t['entregar']==iv['efectivoEntregar'] and t['debeEntregar']==iv['debeEntregar'] and t['efCob']==iv['cobranzaEfectivo'],(t,iv))
chk('inspección: contado, gastos y depósitos',t['contado']==iv['contado'] and t['gastos']==iv['gastos'] and t['depositos']==iv['depositos'])
tr=sum(x['monto'] for b in I['transf'].values() for x in b)+sum(c['monto'] for c in I['cobranza'] if c['forma']=='TRANSFERENCIA')*0
chk('inspección trae folios, cobranza y kilos',len(I['folios'])==I['documentos'] and len(I['cobranza'])>=1 and I['kilos']['salida']==10,I['documentos'])
todos=api('getInspeccion',tok,F,'')['data']['vendedores']; chk('inspección de todos incluye a IVAN y JAVIER',{'IVAN','JAVIER'}<=set(x['usuario'] for x in todos),[x['usuario'] for x in todos])
# conteo de efectivo
esp=iv['efectivoEntregar']
r=api('getConteoEfectivo',tok,F); chk('getConteoEfectivo lista a IVAN con lo esperado',r['ok'] and [x for x in r['data']['vendedores'] if x['usuario']=='IVAN'][0]['esperado']==esp,r)
r=api('guardarConteoEfectivo',tiv,F,{'filas':[]}); chk('vendedor no cuenta efectivo',not r['ok'])
fila={'vendedor':'IVAN','b20000':20,'b10000':2,'b5000':1,'b2000':0,'b1000':3,'m500':4,'m100':5,'m50':0,'m10':0}
total=20*20000+2*10000+5000+3000+4*500+5*100
r=api('guardarConteoEfectivo',tok,F,{'filas':[fila],'cajaChica':0,'obs':'prueba'}); chk('guardar conteo',r['ok'] and r['data'] is True,r)
r=api('guardarConteoEfectivo',tok,F,{'filas':[fila],'cajaChica':0,'obs':'prueba'}); n=db.execute("SELECT COUNT(*) FROM CONTEO_EFECTIVO WHERE fecha=?",(F,)).fetchone()[0]
chk('guardar dos veces no duplica filas (IVAN + GENERAL)',n==2,n)
c=[x for x in api('getConteoEfectivo',tok,F)['data']['vendedores'] if x['usuario']=='IVAN'][0]
chk('conteo guardado vuelve igual (billetes y monedas)',c['guardado'] and c['b20000']==20 and c['b1000']==3 and c['m500']==4 and c['monedas']==2500,c)
R=api('getResumen',tok,F)['data']; iv=[v for v in R['porVendedor'] if v['vendedor']=='IVAN'][0]
chk('resumen usa lo contado: contado y diferencia',iv['efectivoContado']==total and iv['efectivoDif']==total-esp,iv)
chk('alerta FALTA/SOBRA de efectivo',any(a.startswith('IVAN: efectivo ') for a in R['alertas']) and not any('IVAN: falta contar' in a for a in R['alertas']),R['alertas'])
# descuento en Mi DTE: el total del documento queda $10.000 bajo la suma de sus líneas
_r=db.execute("SELECT d.folio_key,d.total FROM DOCUMENTOS d JOIN VENTAS_DETALLE v ON v.folio_key=d.folio_key AND v.fecha=d.fecha WHERE d.fecha=? AND d.vendedor='IVAN' LIMIT 1",(F,)).fetchone()
if _r:
    _lin=db.execute("SELECT SUM(CAST(total AS REAL)) FROM VENTAS_DETALLE WHERE folio_key=? AND fecha=?",(_r[0],F)).fetchone()[0]
    db.execute("UPDATE DOCUMENTOS SET total=? WHERE folio_key=?",(str(int(_lin)-10000),_r[0])); _orig=_r[1]; db.commit()
    _d=api('getInspeccion',tok,F,'IVAN')['data']['vendedores'][0].get('descuentoDTE',{})
    chk('detecta el descuento hecho en Mi DTE ($10.000)',_d.get('total')==10000,_d)
    _l=(_d.get('lista') or [{}])[0]; _pr=_l.get('productos',[])
    chk('el descuento viene repartido por producto y suma lo mismo',bool(_pr) and sum(x['descuento'] for x in _pr)==10000 and sum(x['final'] for x in _pr)==_l.get('total'),_l)
    db.execute("UPDATE DOCUMENTOS SET total=? WHERE folio_key=?",(str(_orig),_r[0])); db.commit()
else: chk('hay documento con líneas para probar descuento',False)
# v480: precio único por producto y día; una línea más barata es descuento y no mueve el precio del día
def _ins(k,cant,tot):
    db.execute("INSERT INTO VENTAS_DETALLE (linea_key,fecha,folio_key,tipo,folio,codigo,producto,cantidad,precio,total,neto,terminal,vendedor,categoria,pago,es_guia,importado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (k,F,'FAC-2001','Factura Electrónica','2001','1','LONGANIZA',cant,tot/cant,tot,tot/1.19,'NARANJOT2','IVAN','PROPIOS','','FALSE','2026-12-30 00:00:00'))
_ins('T480#1',10,30000); _ins('T480#2',10,28500); db.commit()
_i=api('getInspeccion',tok,F,'IVAN')['data']['vendedores'][0]; _dd=_i.get('descuentoDTE',{})
chk('la línea más barata cuenta como descuento ($1.500) y no hay otros',_dd.get('total')==1500,_dd)
_p=[x for l in _dd.get('lista',[]) for x in l['productos'] if x['descuento']]
chk('el descuento va en el producto y su precio de lista es 3.000',len(_p)==1 and _p[0]['descuento']==1500 and _p[0]['precio']==3000 and _p[0]['final']==28500,_p)
db.execute("DELETE FROM VENTAS_DETALLE WHERE linea_key LIKE 'T480#%'"); db.commit()
chk('inspección trae la venta valorizada',api('getInspeccion',tok,F,'IVAN')['data']['vendedores'][0]['kilos']['valorizada']==24000)
ins=api('getInspeccion',tok,F,'IVAN')['data']['vendedores'][0]; chk('inspección trae efectivo contado',ins['totales']['efContado']==total)
# avance
r=api('getAvance',tok,F); av={v['usuario']:v for v in r['data']['vendedores']}
chk('avance: folios y cobranza de IVAN',r['ok'] and av['IVAN']['documentos']>=1 and av['IVAN']['cobranza']>=1 and av['IVAN']['detallados']+av['IVAN']['pendientes']==av['IVAN']['documentos'],av.get('IVAN'))
chk('avance no incluye supermercados ni bodega',not any(u in av for u in ('SUPERMERCADOS','SALA','CONSUMO')),list(av))
# cierre
r=api('cerrarRendicion',tiv,F,False); chk('vendedor no cierra',not r['ok'])
r=api('cerrarRendicion',tok,F,False); chk('con alertas y sin forzar no cierra: devuelve las alertas',r['ok'] and r['data']['ok'] is False and len(r['data']['alertas'])>0,r)
r=api('cerrarRendicion',tok,F,True); chk('forzado cierra el día',r['ok'] and r['data']['ok'] is True,r)
chk('estado CERRADA en resumen y en el registro',api('getResumen',tok,F)['data']['estado']=='CERRADA' and db.execute("SELECT estado,cerrado_por FROM RENDICIONES WHERE fecha=?",(F,)).fetchone()[0]=='CERRADA')
r=api('cerrarRendicion',tok,F,True); chk('no se cierra dos veces',not r['ok'] and 'ya está cerrada' in r['error'],r)
r=api('guardarConteoEfectivo',tok,F,{'filas':[]}); chk('día cerrado bloquea el conteo',not r['ok'] and 'cerrada' in r['error'],r)
r=api('archivoRendicion',tok,F); chk('archivoRendicion informa que está cerrada',r['ok'] and r['data']['cerrada'] is True,r)
r=api('vistaPreviaRendicion',tok,F); chk('borrador Excel: devuelve enlace (día cerrado = definitivo)',r['ok'] and 'descargar.php' in r['data']['url'],r)
r=api('reabrirRendicion',tiv,F); chk('vendedor no reabre',not r['ok'])
r=api('reabrirRendicion',tok,F); chk('reabrir',r['ok'] and r['data'] is True and api('getResumen',tok,F)['data']['estado']=='REABIERTA',r)
r=api('guardarConteoEfectivo',tok,F,{'filas':[fila],'cajaChica':0}); chk('reabierto permite contar de nuevo',r['ok'],r)
# batch: lo que pide la pantalla Resumen en una sola llamada
r=api('batch',[['getResumen',[tok,F]],['getAvance',[tok,F]]]); chk('batch del Resumen',r['ok'] and r['data'][0]['ok'] and r['data'][1]['ok'],r)
print('TODO OK' if ok else 'HAY FALLAS'); sys.exit(0 if ok else 1)
