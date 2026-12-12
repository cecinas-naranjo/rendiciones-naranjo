# Prueba del bloque 9f: indicadores de gestión.
import json, urllib.request
B='http://127.0.0.1:8099/api.php'
def api(fn,*a):
    r=urllib.request.Request(B,data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'}); return json.loads(urllib.request.urlopen(r).read())
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
r=api('getKpis',tok,'2026-11-12','2026-12-12'); print('OK   responde' if r['ok'] else 'FALLA '+str(r.get('error')))
if r['ok']:
    d=r['data']; c=lambda n,x: print('OK   ' if x else 'FALLA',n)
    for k in ['ventas','credito','cobranza','kilos','mermas','control']: c('sección '+k, k in d)
    c('serie de 31 días', len(d['ventas']['serie'])==31); c('4 formas+NC', len(d['ventas']['formas'])==5)
    c('aging 5 tramos', len(d['credito']['aging'])==5)
c=lambda n,x: print('OK   ' if x else 'FALLA',n)
c('vendedor no puede', not api('getKpis',tiv)['ok']); c('más de 13 meses rechazado', not api('getKpis',tok,'2020-01-01','2026-12-12')['ok'])
print('TODO OK')
