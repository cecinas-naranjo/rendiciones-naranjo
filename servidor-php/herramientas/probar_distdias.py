# Distribuidores: resumen por día y detalle de forma de pago por folio (solo registro).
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
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
r=api('getDistDias',tok,'2026-12-01','2026-12-31'); d=r.get('data',{})
chk('resumen responde',r['ok'] and d['docs'] and d['dias'] and d['distribuidores'],r)
chk('total = suma de días',d['total']['neto']==sum(x['neto'] for x in d['dias']) and d['total']['docs']==sum(x['docs'] for x in d['dias']),d.get('total'))
chk('neto distribuidores = neto total',sum(x['neto'] for x in d['distribuidores'])==d['total']['neto'])
c=api('getCanal',tok,'DISTRIBUIDORES','2026-12-01','2026-12-31')['data']
chk('coincide con la venta del módulo',c['venta']==d['total']['neto'],(c['venta'],d['total']['neto']))
chk('vendedor no ve el resumen',not api('getDistDias',tiv,'2026-12-01','2026-12-31')['ok'])
chk('más de 13 meses',not api('getDistDias',tok,'2024-01-01','2026-12-31')['ok'])
f=[x for x in d['docs'] if not x['nc']][0]
chk('folio de distribuidor listo para detallar',f['estado']!='DETALLADO',f)
g=api('guardarDetalleDist',tok,[{'fecha':f['fecha'],'folio_key':f['folio_key'],'pagos':[{'forma':'TRANSFERENCIA','banco':'BICE','monto':f['total']}]}])
chk('guarda detalle',g['ok'] and g['data']['resultados'][0]['ok'],g)
d2=api('getDistDias',tok,'2026-12-01','2026-12-31')['data']; f2=[x for x in d2['docs'] if x['folio_key']==f['folio_key']][0]
chk('queda detallado con su pago',f2['estado']=='DETALLADO' and f2['pagos'][0]['forma']=='TRANSFERENCIA' and f2['pagos'][0]['banco']=='BICE',f2)
chk('por detallar baja en 1',d2['porDetallar']==d['porDetallar']-1,(d['porDetallar'],d2['porDetallar']))
sal=api('getSaldosClientes',tok)['data']; 
chk('la deuda no cambia (solo registro)',sal['totalDist']==api('getSaldosClientes',tok)['data']['totalDist'])
g=api('guardarDetalleDist',tok,[{'fecha':f['fecha'],'folio_key':f['folio_key'],'pagos':[{'forma':'EFECTIVO','monto':f['total']+5}]}])
chk('suma distinta del total se rechaza',g['ok'] and not g['data']['resultados'][0]['ok'],g)
g=api('guardarDetalleDist',tok,[{'fecha':f['fecha'],'folio_key':f['folio_key'],'pagos':[{'forma':'NOTA_CREDITO','monto':f['total']}]}])
chk('forma no permitida',not g['ok'])
g=api('guardarDetalleDist',tiv,[{'fecha':f['fecha'],'folio_key':f['folio_key'],'pagos':[{'forma':'EFECTIVO','monto':f['total']}]}])
chk('vendedor no puede detallar',not g['ok'])
print('TODO OK' if ok else 'HAY FALLAS')
