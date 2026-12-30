# Prueba de la papelera (v476): borrar y recuperar un adelanto y un gasto. Usa fechas de 2027.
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
F='2027-04-05'
r=api('adelantarFolio',tiv,F,'Factura','88001',15000,[{'forma':'EFECTIVO','monto':15000}]); chk('anota adelanto',r['ok'],r); aid=r['data']['id']
chk('vendedor borra su adelanto',api('borrarAdelanto',tiv,aid)['ok'])
chk('ya no está en la lista',not any(x['id']==aid for x in api('listarAdelantos',tiv,F)['data']))
chk('vendedor no ve la papelera',not api('listarBorrados',tiv)['ok'])
l=api('listarBorrados',tok)['data']; it=[x for x in l if x['tipo']=='Folio anotado' and '88001' in x['detalle']]
chk('papelera lista el adelanto con quién y cuándo',len(it)==1 and it[0]['quien']=='Iván Aguilera' and '15.000' in it[0]['detalle'],l)
r=api('recuperarBorrado',tok,it[0]['clave']); chk('se recupera',r['ok'] and r['data']['tipo']=='Folio anotado',r)
a=[x for x in api('listarAdelantos',tiv,F)['data'] if x['folio']=='88001']; chk('vuelve a la lista del vendedor',len(a)==1 and a[0]['monto']==15000 and a[0]['vendedor']=='IVAN',a)
chk('no se recupera dos veces',not api('recuperarBorrado',tok,it[0]['clave'])['ok'])
# gasto
r=api('guardarMov',tiv,'GASTOS',F,{'concepto':'Peaje PAP','monto':3500,'responsable':'IVAN'}); chk('gasto guardado',r['ok'],r)
l=api('listarMov',tiv,'GASTOS',F)['data']; gid=[x for x in l if x['concepto']=='Peaje PAP'][0]['id']
chk('borra gasto',api('borrarMov',tiv,'GASTOS',gid)['ok'])
it=[x for x in api('listarBorrados',tok)['data'] if x['tipo']=='Gasto' and 'Peaje PAP' in x['detalle']]; chk('gasto en papelera',len(it)==1,it)
chk('recupera gasto',api('recuperarBorrado',tok,it[0]['clave'])['ok'])
l=api('listarMov',tiv,'GASTOS',F)['data']; chk('gasto de vuelta con su monto',any(x['concepto']=='Peaje PAP' and x['monto']==3500 for x in l),l)
api('borrarAdelanto',tiv,a[0]['id']); api('borrarMov',tiv,'GASTOS',[x for x in l if x['concepto']=='Peaje PAP'][0]['id'])
print('TODO OK' if ok else 'HAY FALLAS')
