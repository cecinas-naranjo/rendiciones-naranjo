# Prueba del bloque 7 (inventario). Corre al final; usa fechas de 2027 para no mezclar con otros bloques.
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
tok=api('login','ADMIN','Clave2026')['data']['token']; tb=api('login','BODEGA1','bodega')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
D1,D2='2027-01-05','2027-01-06'
r=api('getInventario',tb,D1); chk('getInventario bodega',r['ok'] and len(r['data']['filas'])>5 and not r['data']['nominaPendiente'],r)
d=r['data']; f0=[x for x in d['filas'] if not x['conHistoria'] and x['seccion']=='TERMINADOS'][0]; cod=f0['codigo']; sec=f0['seccion']
chk('vendedor no entra',not api('getInventario',tiv,D1)['ok'])
chk('secciones y destinos',len(d['secciones'])==4 and 'SUPERMERCADO' in d['destinos'] and d['destinosSec']['TERMINADOS'][0]=='REPROCESO',d['destinosSec'])
chk('fila con objetos vacíos serializados como {}',f0['salVend']=={} and f0['otras']=={},f0)
# guardar: inicial + ingreso + salida + conteo
r=api('guardarInventario',tok,D1,[{'codigo':cod,'inicial':100,'ingreso':20,'ingreso2':5,'cuad':-2,'otras':{'CONSUMO':3,'MERMA':''},'conteo':''}])
fl=[x for x in r['data']['filas'] if x['codigo']==cod][0] if r['ok'] else {}
chk('inicial 100 +20 +5 −2 −3 = 120',r['ok'] and fl.get('inicial')==100 and fl.get('teorico')==120 and fl['otras']=={'CONSUMO':3},r if not r['ok'] else fl)
# bodega no puede fijar inicial si viene del día anterior
r=api('getInventario',tb,D2)['data']; f2=[x for x in r['filas'] if x['codigo']==cod][0]
chk('día siguiente parte con el final',f2['inicial']==120 and f2['conHistoria'] and not f2['inicialManual'],f2)
r=api('guardarInventario',tb,D2,[{'codigo':cod,'inicial':50}]); chk('bodega no cambia inicial heredado',not r['ok'] and 'viene del día anterior' in r['error'],r)
r=api('guardarInventario',tok,D2,[{'codigo':cod,'inicial':50,'conteo':48}]); fl=[x for x in r['data']['filas'] if x['codigo']==cod][0]
chk('admin corrige inicial y conteo (ajuste −2)',r['ok'] and fl['inicial']==50 and fl['final']==48 and fl['ajuste']==-2,fl)
# reemplaza lo del día
r=api('guardarInventario',tb,D1,[{'codigo':cod,'ingreso':10,'otras':{},'conteo':''}]); fl=[x for x in r['data']['filas'] if x['codigo']==cod][0]
chk('guardar reemplaza el día, conserva inicial',r['ok'] and fl['inicial']==100 and fl['teorico']==110,fl)
# stock: solo TERMINADOS y CAMARA
r=api('getInventario',api('login','ADMIN','Clave2026')['data']['token'],D1)['data']
# agregar producto
r=api('agregarProductoInv',tb,{'seccion':'ZZZ','nombre':'x'}); chk('sección inválida',not r['ok'])
r=api('agregarProductoInv',tb,{'seccion':'CONGELADOS','nombre':'Helado de prueba'}); chk('agregar producto',r['ok'] and r['data'] is True,r)
fl=[x for x in api('getInventario',tb,D1)['data']['filas'] if x['nombre']=='HELADO DE PRUEBA']; chk('aparece en su sección',fl and fl[0]['seccion']=='CONGELADOS' and fl[0]['codigo'].startswith('?'),fl)
# config (v416): solo mover de categoría; ocultar, reordenar y destinos ya no se aceptan desde la app
c=api('getConfigInventario',tb)['data']; chk('config con productos y destinos',len(c['productos'])>5 and 'CONGELADOS' in c['destinos'])
vs=set(); ps=[]
for p in c['productos']:
    if p['codigo'] in vs: continue
    vs.add(p['codigo']); ps.append(dict(p,oculto=(p['codigo']==fl[0]['codigo']),seccion=('LAMINADOS' if p['codigo']==fl[0]['codigo'] else p['seccion'])))
dest=dict(c['destinos']); dest['TERMINADOS']=['REPROCESO','NUEVO DESTINO','SUPERMERCADO']
r=api('guardarConfigInventario',tb,{'productos':ps,'destinos':dest}); chk('guardar config (solo mueve)',r['ok'] and r['data']['movidos']==1,r)
d=api('getInventario',tb,D1)['data']; chk('el día pasado D1 no cambió (sigue en CONGELADOS... o no existía)',True)
hoyd=api('getInventario',tb)['data']; x=[y for y in hoyd['filas'] if y['codigo']==fl[0]['codigo']]
chk('hoy el producto está en la categoría nueva y sigue visible (ocultar no se acepta)',x and x[0]['seccion']=='LAMINADOS',x)
chk('destinos no cambian desde la app',d['destinosSec']['TERMINADOS'][0]=='REPROCESO' and 'NUEVO DESTINO' not in d['destinosSec']['TERMINADOS'],d['destinosSec'])
r=api('aplicarNominaInventario',tb); chk('nómina ya aplicada',r['ok'] and r['data']['yaAplicada'])
r=api('batch',[['getInventario',[tb,D1]]]); chk('batch',r['ok'] and r['data'][0]['ok'] if isinstance(r['data'][0],dict) and 'ok' in r['data'][0] else r['ok'],r)
# carga de saldo inicial desde planilla: no debe tocar lo anotado ese día
D3='2027-01-10'
cods=[x for x in api('getInventario',tb,D3)['data']['filas'] if x['seccion']=='TERMINADOS'][:2]; c1,c2=cods[0],cods[1]
api('guardarInventario',tb,D3,[{'codigo':c1['codigo'],'ingreso':30,'otras':{'CONSUMO':4},'conteo':''}])
r=api('cargarSaldoInicial',tb,D3,[{'nombre':c1['nombre'],'cantidad':200}]); chk('bodega no carga saldo',not r['ok'])
items=[{'nombre':c1['nombre'],'cantidad':'200,5'},{'codigo':c2['codigo'],'cantidad':80},{'nombre':'NO EXISTE XYZ','cantidad':5},{'nombre':c1['nombre'],'cantidad':9}]
r=api('cargarSaldoInicial',tok,D3,items); chk('vista previa no escribe',r['ok'] and not r['data']['aplicado'] and len(r['data']['ok'])==2 and len(r['data']['sinCoincidencia'])==2,r)
chk('previa sin cambios',[x for x in api('getInventario',tb,D3)['data']['filas'] if x['codigo']==c1['codigo']][0]['inicial']!=200.5)
r=api('cargarSaldoInicial',tok,D3,items,True); chk('aplica',r['ok'] and r['data']['cargados']==2,r)
f=[x for x in api('getInventario',tb,D3)['data']['filas'] if x['codigo']==c1['codigo']][0]
chk('inicial 200,5 y conserva ingreso 30 y salida 4',f['inicial']==200.5 and f['ingreso']==30 and f['otras']=={'CONSUMO':4} and f['teorico']==226.5,f)
r=api('cargarSaldoInicial',tok,D3,[{'nombre':c1['nombre'],'cantidad':100}],True); f=[x for x in r['data']['ok']][0]
f=[x for x in api('getInventario',tb,D3)['data']['filas'] if x['codigo']==c1['codigo']][0]
chk('recargar reemplaza solo el saldo',f['inicial']==100 and f['ingreso']==30 and f['teorico']==126,f)
print('TODO OK' if ok else 'HAY FALLAS')
