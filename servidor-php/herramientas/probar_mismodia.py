# Prueba v455: marcar un día como «se rinde el mismo día» (corre con correr_pruebas.sh). JAVIER tiene VI.
import json, urllib.request, sqlite3
B='http://127.0.0.1:8099/'
def api(fn,*a):
    r=urllib.request.Request(B+'api.php',data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'})
    return json.loads(urllib.request.urlopen(r).read())
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
d=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
J='2026-12-17'; V='2026-12-18'   # jueves y viernes
d.execute("insert into GASTOS(id,fecha,responsable,concepto,monto,registrado_por) values('md1',?,'JAVIER','Peaje',3000,'JAVIER')",(J,)); d.commit()
ids=lambda f: [x['id'] for x in api('listarMov',tok,'GASTOS',f)['data']]
l=api('listarMov',tok,'GASTOS',J)['data']; chk('jueves normal: el gasto sale con «se rinde el viernes»',[x.get('rinde') for x in l if x['id']=='md1']==[V],l)
chk('viernes normal: lo trae',  'md1' in ids(V))
r=api('getMismoDia',tok,J)['data']; chk('estado: hay vendedores que rinden con el día anterior y no está marcado',r['hay'] and not r['activo'],r)
chk('un vendedor no puede marcar',not api('marcarMismoDia',tiv,J,True)['ok'])
r=api('marcarMismoDia',tok,J,True); chk('marcar el jueves',r['ok'] and r['data']['activo'],r)
l=api('listarMov',tok,'GASTOS',J)['data']; chk('jueves marcado: el gasto sale SIN «se rinde…»',[x.get('rinde') for x in l if x['id']=='md1']==[None],l)
chk('viernes ya no lo trae (no se cuenta dos veces)','md1' not in ids(V))
r=api('marcarMismoDia',tok,J,False); chk('desmarcar',r['ok'] and not r['data']['activo'],r)
chk('viernes lo vuelve a traer','md1' in ids(V))
# feriado cargado en el código
r=api('getMismoDia',tok,'2026-12-24')['data']; chk('24-12 ya cuenta (mañana feriado)',r['activo'] and r['porFeriado'],r)
# día cerrado
d.execute("insert into RENDICIONES(fecha,estado) values(?,'CERRADA')",(V,)); d.commit()
r=api('marcarMismoDia',tok,J,True); chk('con el viernes cerrado se rechaza',not r['ok'],r)
d.execute("delete from RENDICIONES where fecha=?",(V,)); d.commit()
d.execute("delete from GASTOS where id='md1'"); d.commit()
print('TODO OK' if ok else 'HAY FALLAS')
