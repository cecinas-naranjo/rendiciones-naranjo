# Prueba: cambiar el dueño de un terminal solo por un día (corre con correr_pruebas.sh, después del bloque 1)
import json, urllib.request
B='http://127.0.0.1:8099/'
def api(fn,*a):
    r=urllib.request.Request(B+'api.php',data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'})
    return json.loads(urllib.request.urlopen(r).read())
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']
def dueno(f,fo):
    for d in api('misDocumentos',tok,f)['data'] if False else []: pass
fila=lambda r: {x['terminal']:x for x in r['data']}
t0=fila(api('listarTerminales',tok,['2026-12-12']))
base=t0['NARANJOT2']['vendedor']; chk('NARANJOT2 tiene dueño', base!='')
otro=[u for u in ('IVAN','JAVIER','MARIO') if u!=base]
vs=[v['usuario'] for v in api('catalogo',tok)['data']['vendedores'] if v['usuario']!=base]
nuevo=vs[0]
r=api('asignarTerminalDia',tok,'NARANJOT2','2026-12-12',nuevo); chk('cambia el día',r.get('ok') and r['data']['documentosReasignados']>=1,r)
t1=fila(api('listarTerminales',tok,['2026-12-12']))['NARANJOT2']
chk('dueño de siempre intacto',t1['vendedor']==base,t1); chk('queda el cambio del día',t1['soloDia'].get('2026-12-12')==nuevo,t1)
r=api('asignarTerminalDia',tok,'NARANJOT2','2026-12-12','');chk('quitar el cambio',r.get('ok'),r)
t2=fila(api('listarTerminales',tok,['2026-12-12']))['NARANJOT2']; chk('sin cambio del día',not t2['soloDia'],t2)
r=api('asignarTerminalDia',tok,'NARANJOT2','2026-12-12','NOEXISTE'); chk('vendedor inválido rechazado',not r.get('ok'),r)
print('TODO OK' if ok else 'HAY FALLAS')
