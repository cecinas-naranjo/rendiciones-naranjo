# Prueba: el cheque de quien rinde con el día anterior sale en el día de rendir (corre con correr_pruebas.sh)
import json, urllib.request, sqlite3
B='http://127.0.0.1:8099/'
def api(fn,*a):
    r=urllib.request.Request(B+'api.php',data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'})
    return json.loads(urllib.request.urlopen(r).read())
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']
d=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
d.execute("insert into PAGOS(id,folio_key,fecha,vendedor,forma,banco,monto,cheque_numero,cheque_fecha) values('chq_ra1','',  '2026-12-17','JAVIER','CHEQUE','BICE',50000,'777','2026-12-30')")
d.execute("insert into PAGOS(id,folio_key,fecha,vendedor,forma,banco,monto,cheque_numero,cheque_fecha) values('chq_ra2','',  '2026-12-17','IVAN','CHEQUE','BICE',40000,'888','2026-12-30')")
d.commit()
try:
    r=api('listarCheques',tok,'2026-12-17','2026-12-18')['data']['cheques']
    por={c['numero']:c['recibido'] for c in r}
    chk('Javier (rinde el viernes): el cheque del jueves sale el viernes',por.get('777')=='2026-12-18',por)
    chk('Iván (normal): el cheque sale el mismo día',por.get('888')=='2026-12-17',por)
    r2=api('listarCheques',tok,'2026-12-17','2026-12-17')['data']['cheques']
    chk('listado del jueves no trae el de Javier',all(c['numero']!='777' for c in r2),r2)
finally:
    d.execute("delete from PAGOS where id in ('chq_ra1','chq_ra2')"); d.commit()
print('TODO OK' if ok else 'HAY FALLAS')
