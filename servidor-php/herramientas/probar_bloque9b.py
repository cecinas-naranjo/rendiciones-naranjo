# Prueba del bloque 9b (historial, supermercados y distribuidores, cobranza de supermercados).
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
h=api('historial',tok); chk('historial',h['ok'] and isinstance(h['data'],list),h)
chk('vendedor no ve historial',not api('historial',tiv)['ok'])
s=api('getCanal',tok,'SUPERMERCADOS','2026-12-01','2026-12-31'); chk('canal supermercados',s['ok'] and s['data']['canal']=='SUPERMERCADOS' and s['data']['docs']>=1 and any('KUNCAR' in c['cliente'] for c in s['data']['clientes']),s)
d=api('getCanal',tok,'DISTRIBUIDORES','2026-12-01','2026-12-31'); chk('canal distribuidores',d['ok'] and d['data']['canal']=='DISTRIBUIDORES' and d['data']['venta']>0 and len(d['data']['serie'])==31,d)
chk('deuda del supermercado se calcula',s['data']['deuda']>=80000,s['data']['deuda'])
chk('período mayor a 13 meses',not api('getCanal',tok,'SUPERMERCADOS','2024-01-01','2026-12-31')['ok'])
chk('vendedor no ve canal',not api('getCanal',tiv,'SUPERMERCADOS')['ok'])
r=api('cargarSuperCreditos',tok,{'facturas':[],'clientes':[]}); chk('sin clientes error',not r['ok'])
r=api('cargarSuperCreditos',tok,{'hasta':'2026-12-10','clientes':[{'cliente':'AMAR','rut':'77349320-3','pagadas_n':5,'pagadas_monto':900000,'dias_prom':31.26}],
  'facturas':[{'cliente':'AMAR','rut':'77349320-3','folio':'123','fecha':'2026-09-01','total':500000,'nota':'x'},{'cliente':'AMAR','folio':'124','fecha':'2026-12-01','total':100000}]}); chk('cargar planilla',r['ok'] and r['data']['facturas']==2,r)
g=api('getSuperCreditos',tok); c=g['data']['clientes'][0] if g['ok'] else {}
chk('super créditos: total 600.000, >60 días 500.000',g['ok'] and g['data']['total']==600000 and g['data']['mas60']==500000 and c['pagadas_n']==5 and c['dias_prom']==31.3,g)
api('cargarSuperCreditos',tok,{'clientes':[{'cliente':'AMAR'}],'facturas':[]}); chk('recarga reemplaza',api('getSuperCreditos',tok)['data']['total']==0)
print('TODO OK' if ok else 'HAY FALLAS')
