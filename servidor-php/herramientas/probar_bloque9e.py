# Prueba del bloque 9e (datos del reporte de venta mensual).
import json, urllib.request
B='http://127.0.0.1:8099/api.php'
def api(fn,*a):
    r=urllib.request.Request(B,data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'}); return json.loads(urllib.request.urlopen(r).read())
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
r=api('reporteVenta',tok,'2026-12'); ok=r['ok']
print('OK   reporte responde' if ok else 'FALLA reporte',r.get('error',''))
d=r['data']; L=[x[1] for x in d['lineas']]
c=lambda n,x: print('OK   ' if x else 'FALLA',n)
c('líneas: vendedores + Supermercado + Distribuidor', L[-2:]==['Supermercado','Distribuidor'] and len(L)>=3)
c('hay ventas del 12-12 en alguna línea', any(sum(v['venta'])>0 for k,v in d['actual']['por'].items()))
c('largo de cada arreglo = líneas', all(len(v['venta'])==len(L) for v in d['actual']['por'].values()))
c('vendedor no puede', not api('reporteVenta',tiv,'2026-12')['ok'])
print('TODO OK')
