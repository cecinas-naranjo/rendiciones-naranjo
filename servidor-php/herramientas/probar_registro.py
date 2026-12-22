# Prueba de la carga del «Registro de créditos»: saldo, cierre por pago, aparte, reapertura, cheques y cobros de la app contra la fecha de la planilla.
import json, sqlite3, urllib.request
B='http://127.0.0.1:8099/'
def post(url,obj):
    r=urllib.request.Request(B+url,data=json.dumps(obj).encode(),headers={'Content-Type':'text/plain'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,'body':e.read().decode()[:300]}
def api(fn,*a): return post('api.php',{'fn':fn,'args':list(a)})
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
def fila(f,cli,monto,estado='CREDITO',**k): return dict({'tipo':'Factura Electrónica','folio':str(f),'cliente':cli,'fecha':'2026-05-10','monto':monto,'vendedor':'JOSE MUÑOZ','condicion':14,'estado':estado},**k)
opc={'registro':True,'base':'2026-06-02'}
filas=[fila(81001,'REG CLIENTE UNO',100000), fila(81002,'REG CLIENTE UNO',50000), fila(81003,'REG CLIENTE DOS',70000,'CHEQUE',chequeNumero='555',chequeBanco='santander',chequeFecha='2026-07-01',recepcion='2026-06-01'),
       fila(81004,'REG CLIENTE TRES',0,'PAGADO'), fila(81005,'REG CLIENTE TRES',0,'APARTE',obs='INCOBRABLE')]
r=api('cargarCreditos',tok,filas,opc); chk('carga registro ok',r['ok'],r)
r=r['data']; chk('3 nuevos; las pagadas/aparte desconocidas no se agregan',r['nuevos']==3 and r['pagadasSinRegistro']==2,r)
e=db.execute("SELECT estado,monto,base,cheque_numero,cheque_banco,cheque_fecha,recepcion FROM CREDITOS_CARGA WHERE folio='81003'").fetchone()
chk('cheque guarda número, banco, fecha y recepción',e==('CHEQUE',70000.0,'2026-06-02','555','SANTANDER','2026-07-01','2026-06-01'),e)
ch=[x for x in api('listarCheques',tok)['data']['cheques'] if x['clave'].startswith('P|') and x['monto']==70000]
chk('Cheques muestra N°, banco y fecha',ch and ch[0]['numero']=='555' and ch[0]['banco']=='SANTANDER' and ch[0]['fechaCheque']=='2026-07-01',ch)
def deuda(nom):
    for c in api('getSaldosClientes',tok)['data']['clientes']:
        if c['cliente']==nom: return c
    return None
c=deuda('REG CLIENTE UNO'); chk('saldo del cliente = 150.000',c and c['deuda']==150000,c and c['deuda'])
r=api('cargarCreditos',tok,filas,opc)['data']; chk('repetir la misma planilla no cambia nada',r['actualizados']==0 and r['sinCambios']==3,r)
# la planilla baja el saldo de 81001 (abono) y da por pagada 81002
filas2=[fila(81001,'REG CLIENTE UNO',60000), fila(81002,'REG CLIENTE UNO',0,'PAGADO')]
r=api('cargarCreditos',tok,filas2,opc)['data']; chk('actualiza 1 y cierra 1',r['actualizados']==1 and r['cerrados']==1,r)
c=deuda('REG CLIENTE UNO'); chk('saldo ahora 60.000',c and c['deuda']==60000,c and c['deuda'])
# cobros hechos en la app: hasta la fecha de la planilla ya están en su saldo; después se descuentan
def cobro(fecha,fk,folio,monto): return api('guardarCobro',tok,fecha,{'cliente':'REG CLIENTE UNO','rut':''},[{'forma':'EFECTIVO','vendedor':'JOSE'}],[{'folio_key':fk,'folio':folio,'monto':monto}])
fk=db.execute("SELECT folio_key FROM CREDITOS_CARGA WHERE folio='81001'").fetchone()[0]
r=cobro('2026-06-01',fk,'81001',10000); chk('cobro anterior a la planilla registrado',r['ok'],r)
c=deuda('REG CLIENTE UNO'); chk('cobro de antes de la fecha de la planilla NO se descuenta otra vez',c and c['deuda']==60000,c and c['deuda'])
r=cobro('2026-06-03',fk,'81001',10000); chk('cobro posterior registrado',r['ok'],r)
c=deuda('REG CLIENTE UNO'); chk('cobro posterior sí se descuenta',c and c['deuda']==50000,c and c['deuda'])
# cobro anterior a un folio que la planilla ya cerró: no debe caer en otra factura del cliente
fk2=db.execute("SELECT folio_key FROM CREDITOS_CARGA WHERE folio='81002'").fetchone()[0]
cobro('2026-06-01',fk2,'81002',5000); c=deuda('REG CLIENTE UNO'); chk('cobro de un folio ya pagado en la planilla no se pasa a otra factura',c and c['deuda']==50000,c and c['deuda'])
# aparte y reapertura
r=api('cargarCreditos',tok,[fila(81003,'REG CLIENTE DOS',0,'APARTE',obs='CHEQUE PROTESTADO')],opc)['data']; chk('pasa a aparte',r['aparte']==1,r)
chk('el aparte no cuenta como deuda',deuda('REG CLIENTE DOS') is None or deuda('REG CLIENTE DOS')['deuda']==0,deuda('REG CLIENTE DOS'))
r=api('cargarCreditos',tok,[fila(81003,'REG CLIENTE DOS',70000)],opc)['data']; chk('si la planilla lo vuelve a abrir, se reabre',r['reabiertos']==1,r)
chk('y vuelve a ser deuda',deuda('REG CLIENTE DOS')['deuda']==70000,deuda('REG CLIENTE DOS'))
h=api('historialCreditos',tok); chk('historial responde',h['ok'],h)
# v433: la hoja CHEQUES del mismo archivo se carga junto con los créditos
api('cargarCreditos',tok,[fila(81003,'REG CLIENTE DOS',70000,'CHEQUE',chequeNumero='555',chequeBanco='santander',chequeFecha='2026-07-01',recepcion='2026-06-01')],opc)
def chq(num,monto,cli,est='CARTERA'): return {'empresa':'CARNES SPA','recibido':'2026-06-01','cliente':cli,'monto':monto,'fechaCheque':'2026-07-01','banco':'SANTANDER','numero':num,'folios':'81003','estado':est}
r=api('cargarChequesCartera',tok,[chq('555',70000,'REG CLIENTE DOS'),chq('777',33000,'OTRO CLIENTE'),chq('888',44000,'PROT CLIENTE','PROTESTADO')],True,{'completa':True}); chk('cheques cargados',r['ok'],r)
lst=api('listarCheques',tok)['data']['cheques']
chk('el cheque 555 no sale duplicado (ya es crédito del registro)',len([x for x in lst if x['numero']=='555' and x['clave'][0] in 'PX'])==1,[x['clave'] for x in lst if x['numero']=='555'])
chk('el 777 y el protestado 888 sí salen',len([x for x in lst if x['numero'] in ('777','888')])==2,[x['numero'] for x in lst])
r=api('cargarChequesCartera',tok,[chq('555',70000,'REG CLIENTE DOS'),chq('888',44000,'PROT CLIENTE','PROTESTADO')],True,{'completa':True})['data']
chk('el 777 que ya no viene en cartera se da por cobrado',r['cobrados']==1,r)
lst=api('listarCheques',tok)['data']['cheques']; x7=[x for x in lst if x['numero']=='777']
chk('777 queda COBRADO',x7 and x7[0]['estado']=='COBRADO',x7)
# la planilla de control antigua sigue funcionando igual
r=api('cargarCreditos',tok,[{'tipo':'Factura','folio':'81099','cliente':'VIEJO','fecha':'2026-05-01','monto':1000,'estado':'CREDITO'}])['data']
chk('formato antiguo sin cambios',r['nuevos']==1 and r['cerrados']==0,r)
print('RESULTADO','OK' if ok else 'CON FALLAS')
