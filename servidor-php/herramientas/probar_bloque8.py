# Prueba del bloque 8 (caja chica y pozo de monedas). Usa fechas de 2027.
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
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite'); F='2027-02-01'
chk('vendedor no ve caja chica',not api('getCajaChica',tiv)['ok'])
r=api('guardarCajaChica',tok,'INGRESO',{'caja':'BODEGA','fecha':F,'billetes':{'20000':1}}); chk('sin conteo no se saca caja chica',not r['ok'] and 'Primero cuenta' in r['error'],r)
fila={'vendedor':'IVAN','b20000':5,'b10000':2,'b5000':0,'b2000':0,'b1000':0,'m500':10,'m100':0,'m50':0,'m10':0}
api('guardarConteoEfectivo',tok,F,{'filas':[fila],'cajaChica':0,'obs':''})
e=api('efectivoCajaChica',tok,F)['data']; chk('efectivo del día: 120.000 contados en billetes',e['total']==120000 and e['disponible']==120000 and e['billetes']['20000']==5,e)
r=api('guardarCajaChica',tok,'INGRESO',{'caja':'BODEGA','fecha':F,'billetes':{'20000':6}}); chk('no deja sacar más billetes de los contados',not r['ok'] and 'solo quedan 5' in r['error'],r)
r=api('guardarCajaChica',tok,'INGRESO',{'caja':'BODEGA','fecha':F,'billetes':{}}); chk('sin billetes error',not r['ok'])
r=api('guardarCajaChica',tok,'INGRESO',{'caja':'BODEGA','fecha':F,'billetes':{'20000':2,'10000':1},'obs':'caja'}); chk('sacar 50.000',r['ok'],r)
e=api('efectivoCajaChica',tok,F)['data']; chk('quedan 70.000 y 3 billetes de 20',e['disponible']==70000 and e['billetes']['20000']==3 and e['ya']==50000,e)
# v445: monedas en el retiro de caja chica
p0=api('getPozoMonedas',tok)['data']['saldo']
r=api('guardarCajaChica',tok,'INGRESO',{'caja':'BODEGA','fecha':F,'monedas':{'500':11}}); chk('no deja sacar más monedas de las contadas',not r['ok'] and 'solo quedan 10' in r['error'],r)
r=api('guardarCajaChica',tok,'INGRESO',{'caja':'BODEGA','fecha':F,'monedas':{'500':3},'obs':'monedas'}); chk('sacar 3 monedas de $500',r['ok'],r)
e=api('efectivoCajaChica',tok,F)['data']; chk('monedas disponibles 7×500 y billetes igual',e['monedas']['500']==7 and e['ya']==50000 and e['yaMonedas']==1500,e)
chk('el pozo baja 1.500',api('getPozoMonedas',tok)['data']['saldo']==p0-1500)
cc=api('getConteoEfectivo',tok,F)['data']; chk('el depósito no cambia por las monedas (caja chica de billetes 50.000)',cc['cajaChicaDia']==50000 and cc['cajaChicaMon']['500']==3,cc)
for m in api('getCajaChica',tok)['data']['movimientos']:
    if m['obs']=='monedas': api('borrarCajaChica',tok,m['id'])
# gasto de un vendedor y reposición
G='2027-02-02'
db.execute("INSERT INTO GASTOS (id,fecha,concepto,monto,responsable,registrado_por) VALUES ('g9',?,'Peaje',8000,'IVAN','IVAN')",(G,)); db.commit()
c=api('getCajaChica',tok)['data']; p=[x for x in c['pendientes'] if x['fecha']==G]
chk('gasto pendiente de reponer',c['saldo']==50000 and p and p[0]['falta']==8000 and p[0]['detalle'][0]['concepto']=='Peaje',c['pendientes'])
r=api('guardarCajaChica',tok,'REPOSICION',{'caja':'BODEGA','fechaGasto':G,'vendedor':'IVAN','monto':9000}); chk('no repone más de lo gastado',not r['ok'] and 'máximo $8.000' in r['error'],r)
r=api('guardarCajaChica',tok,'REPOSICION',{'caja':'BODEGA','fechaGasto':G,'vendedor':'IVAN','monto':8000}); chk('reponer sin detalle se rechaza',not r['ok'] and 'sumar' in r['error'],r)
r=api('guardarCajaChica',tok,'REPOSICION',{'caja':'BODEGA','fechaGasto':G,'vendedor':'IVAN','monto':8000,'billetes':{'5000':2}}); chk('billetes de más se rechazan',not r['ok'],r)
r=api('guardarCajaChica',tok,'REPOSICION',{'caja':'BODEGA','fechaGasto':G,'vendedor':'IVAN','monto':8000,'billetes':{'5000':1,'2000':1}}); chk('monedas que no suman se rechazan',not r['ok'],r)
r=api('guardarCajaChica',tok,'REPOSICION',{'caja':'BODEGA','fechaGasto':G,'vendedor':'IVAN','monto':8000,'billetes':{'5000':1,'2000':1},'monedas':{'500':2}}); chk('reponer con billetes y monedas',r['ok'],r)
cg=api('getConteoEfectivo',tok,G)['data']; chk('monedas de la reposición se descuentan del depósito (8.000 − 7.000 en billetes = 1.000)',cg['reposMonedas']==1000,cg.get('reposMonedas'))
c=api('getCajaChica',tok)['data']; chk('saldo 42.000 y sin pendiente',c['saldo']==42000 and not [x for x in c['pendientes'] if x['fecha']==G] and c['repuesto']>=8000,c['saldo'])
rep=[m for m in c['movimientos'] if m['tipo']=='REPOSICION' and m['fechaGasto']==G][0]; chk('reposición trae detalle',rep['detalle'][0]['monto']==8000)
r=api('guardarCajaChica',tok,'GASTO',{'caja':'BODEGA','fecha':G,'monto':2000}); chk('gasto de caja pide concepto',not r['ok'])
r=api('guardarCajaChica',tok,'GASTO',{'caja':'BODEGA','fecha':G,'monto':2000,'obs':'Bolsas'}); c=api('getCajaChica',tok)['data']; chk('gasto de caja baja saldo',r['ok'] and c['saldo']==40000 and c['gastosCaja']>=2000,c['saldo'])
r=api('guardarCajaChica',tok,'GASTO',{'fecha':G,'monto':1000,'obs':'Sin caja'}); chk('sin caja se rechaza',not r['ok'] and 'Bodega o Fábrica' in r['error'],r)
r=api('guardarCajaChica',tok,'GASTO',{'caja':'FABRICA','fecha':G,'monto':3000,'obs':'Insumo fabrica'}); c=api('getCajaChica',tok)['data']
chk('cajas separadas: bodega 40.000 y fábrica -3.000',r['ok'] and c['cajas']['BODEGA']['saldo']==40000 and c['cajas']['FABRICA']['saldo']==-3000 and c['saldo']==37000,c['cajas'])
r=api('guardarCajaChica',tok,'GASTO',{'caja':'OTRA','fecha':G,'monto':1000,'obs':'x'}); chk('caja inválida se rechaza',not r['ok'])
for m in c['movimientos']:
    if m['obs'] in ('Bolsas','caja','monedas','Insumo fabrica') or m['tipo']=='REPOSICION' and m['fechaGasto']==G: api('borrarCajaChica',tok,m['id'])
chk('borrar movimientos',api('borrarCajaChica',tok,'no-existe')['ok']==False)
# pozo
p=api('getPozoMonedas',tok)['data']; chk('pozo suma monedas contadas (10×500)',p['saldo']>=5000 and any(x['fecha']==F and x['monto']==5000 for x in p['entradas']),p)
s0=p['saldo']; r=api('guardarDepositoMonedas',tok,{'monto':s0+1}); chk('no deposita más que el pozo',not r['ok'])
r=api('guardarDepositoMonedas',tok,{'monto':3000,'banco':'estado','operacion':'123','fecha':F}); chk('deposito monedas',r['ok'],r)
p=api('getPozoMonedas',tok)['data']; chk('pozo baja 3.000',p['saldo']==s0-3000 and p['depositos'][0]['banco']=='ESTADO',p)
chk('borrar depósito',api('borrarDepositoMonedas',tok,p['depositos'][0]['id'])['ok'] and api('getPozoMonedas',tok)['data']['saldo']==s0)
chk('vendedor no deposita monedas',not api('guardarDepositoMonedas',tiv,{'monto':1})['ok'])
db.execute("DELETE FROM GASTOS WHERE id='g9'"); db.commit()
print('TODO OK' if ok else 'HAY FALLAS')
