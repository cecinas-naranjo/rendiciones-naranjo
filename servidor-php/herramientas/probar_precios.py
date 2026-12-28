# v459: últimos precios por categoría.
import json, urllib.request
B='http://127.0.0.1:8099/'
def api(fn,*a):
    r=urllib.request.Request(B+'api.php',data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'})
    return json.loads(urllib.request.urlopen(r).read())
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
r=api('ultimosPrecios',tok); d=r.get('data',{})
chk('responde con productos',r['ok'] and len(d['productos'])>0,r)
con=[p for p in d['productos'] if p['ultimo']!='']
chk('hay productos con último precio y fecha',len(con)>0 and all(p['fecha'] for p in con),con[:1])
chk('ordenado por categoría',[p['categoria'] for p in d['productos']]==sorted(p['categoria'] for p in d['productos']))
chk('vendedor no puede',not api('ultimosPrecios',tiv)['ok'])
print('TODO OK' if ok else 'HAY FALLAS')
