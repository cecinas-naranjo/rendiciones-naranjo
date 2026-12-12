# Prueba del bloque 9c (helados y archivo para Nubox).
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
h=api('getHelados',tb); chk('getHelados 27 productos',h['ok'] and len(h['data']['productos'])==27,h)
cod=h['data']['productos'][0]['codigo']; s0=h['data']['productos'][0]['stock']
chk('vendedor no ve helados',not api('getHelados',tiv)['ok'])
r=api('guardarHelados',tb,{'tipo':'INGRESO','documento':'F-1','items':[{'codigo':cod,'cantidad':20}]}); chk('ingreso',r['ok'],r); lote=r['data']['lote']
r=api('guardarHelados',tb,{'tipo':'SALIDA','documento':'G-2','items':[{'codigo':cod,'cantidad':s0+21}]}); chk('salida mayor al stock rechazada',not r['ok'] and 'solo hay' in r['error'],r)
r=api('guardarHelados',tb,{'tipo':'SALIDA','documento':'','items':[{'codigo':cod,'cantidad':1}]}); chk('salida pide documento',not r['ok'])
r=api('guardarHelados',tb,{'tipo':'SALIDA','documento':'G-2','items':[{'codigo':cod,'cantidad':5}]}); chk('salida',r['ok'],r)
r=api('guardarHelados',tb,{'tipo':'AJUSTE','items':[{'codigo':cod,'cantidad':-2}]}); chk('ajuste con signo, sin documento',r['ok'],r)
p=[x for x in api('getHelados',tb)['data']['productos'] if x['codigo']==cod][0]; chk('stock = ini +20 −5 −2',p['stock']==s0+13,p)
chk('producto desconocido',not api('guardarHelados',tb,{'tipo':'INGRESO','documento':'x','items':[{'codigo':'ZZZ','cantidad':1}]})['ok'])
d=api('getHelados',tb)['data']; chk('movimientos listados',len(d['movimientos'])==3,len(d['movimientos']))
chk('borrar lote',api('borrarHelados',tb,lote)['ok']); chk('no borra INI',not api('borrarHelados',tb,'INI')['ok'])
# nubox
r=api('datosNubox',tok,'2026-12-01','2026-12-31'); chk('nubox con filas',r['ok'] and len(r['data']['filas'])>3,r)
f=r['data']['filas']; chk('neto + iva = total y tipos válidos',all(x['neto']+x['iva']==x['total'] for x in f) and all(x['tipo'] in (33,34,39,41,56,61) for x in f))
chk('rut con dígito',all('-' in x['rut'] for x in f if x['rut']),[x['rut'] for x in f][:5])
chk('periodo inválido',not api('datosNubox',tok,'2026-12-31','2026-12-01')['ok'])
chk('vendedor no',not api('datosNubox',tiv,'2026-12-01','2026-12-31')['ok'])
print('TODO OK' if ok else 'HAY FALLAS')
