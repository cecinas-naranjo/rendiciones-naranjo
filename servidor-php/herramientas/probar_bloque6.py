# Prueba del bloque 6 (créditos cargados, RUT, cheques, notas de crédito, historial, boletas sin cliente). Corre después del bloque 3.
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
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
# cargarCreditos
filas=[{'tipo':'Factura','folio':'9001','cliente':'DON NUEVO LTDA','fecha':'2026-11-20','monto':80000,'condicion':14,'vendedor':'Iván Aguilera','estado':'CREDITO'},
       {'tipo':'Factura','folio':'9002','cliente':'DON NUEVO LTDA','fecha':'2026-11-21','monto':20000,'vendedor':'Iván Aguilera','estado':'CHEQUE','recepcion':'2026-11-22','metodo':'cheque a fecha'},
       {'tipo':'Boleta','folio':'P','cliente':'JUANA','fecha':'2026-11-21','monto':5000,'estado':'CREDITO'},
       {'tipo':'Factura','folio':'9001','cliente':'DON NUEVO LTDA','fecha':'2026-11-20','monto':80000},
       {'tipo':'Factura','folio':'','cliente':'X','monto':0}]
r=api('cargarCreditos',tiv,filas); chk('cargarCreditos: vendedor no puede',not r['ok'])
r=api('cargarCreditos',tok,filas)['data']; chk('carga: 3 nuevos, 1 duplicado, 1 saltado, sin RUT',r['nuevos']==3 and r['duplicados']==1 and r['saltados']==1 and r['sinRut']>=3,r)
r=api('cargarCreditos',tok,filas)['data']; chk('recarga no duplica',r['nuevos']==0 and r['actualizados']==3,r)
keys=[x[0] for x in db.execute("SELECT folio_key FROM CREDITOS_CARGA WHERE cliente_excel IN ('DON NUEVO LTDA','JUANA')")]
chk('clave de folio no numérico incluye cliente',any('·' in k for k in keys),keys)
# vincular RUT
r=api('vincularRut',tok,'DON NUEVO LTDA','77555444-3','DON NUEVO LIMITADA'); chk('vincularRut: 2 documentos',r['ok'] and r['data']['documentos']==2,r)
r=api('vincularRut',tok,'X','123'); chk('RUT inválido rechazado',not r['ok'])
r=api('reintentarRut',tok)['data']; chk('reintentarRut deja a JUANA sin RUT',any(c['alias']=='JUANA' for c in r['sinRutClientes']),r)
c=[c for c in api('porCobrar',tok)['data']['clientes'] if c['rut'].startswith('77.555.444')]
chk('el cliente cargado aparece por RUT con razón social',c and c[0]['cliente']=='DON NUEVO LIMITADA',[(x['cliente'],x['rut']) for x in api('porCobrar',tok)['data']['clientes']][:8])
# cheques
r=api('listarCheques',tok)['data']; ch=[x for x in r['cheques'] if x['clave'].startswith('P|')]
chk('cheque de la planilla en cartera',len(ch)==1 and ch[0]['monto']==20000 and ch[0]['estado']=='CARTERA',r)
vent=[x for x in r['cheques'] if x['clave'].startswith('V|')]
r2=api('marcarCheque',tok,[ch[0]['clave']],'COBRADO','2026-12-12','ok'); chk('marcar cobrado',r2['ok'])
r=api('listarCheques',tok)['data']; chk('queda COBRADO',[x for x in r['cheques'] if x['clave']==ch[0]['clave']][0]['estado']=='COBRADO')
api('marcarCheque',tok,[ch[0]['clave']],'CARTERA'); r=api('listarCheques',tok)['data']; chk('vuelve a cartera',[x for x in r['cheques'] if x['clave']==ch[0]['clave']][0]['estado']=='CARTERA')
chk('estado inválido',not api('marcarCheque',tok,['x'],'ZZZ')['ok'])
chk('listarCheques no para vendedor',not api('listarCheques',tiv)['ok'])
# notas de crédito

fk=db.execute("SELECT folio_key FROM DOCUMENTOS LIMIT 1").fetchone()[0]
cols=[x[1] for x in db.execute("PRAGMA table_info(PAGOS)")]
def pago(i,f,m):
    d={c:'' for c in cols if c!='_id'}; d.update(id='nc%d'%i,folio_key=fk,fecha=f,forma='NOTA_CREDITO',monto=m,vendedor='IVAN',referencia='dev')
    db.execute("INSERT INTO PAGOS (%s) VALUES (%s)"%(','.join(d),','.join('?'*len(d))),list(d.values()))
pago(1,'2026-12-05',2500); pago(2,'2026-12-06',2500); db.commit()
r=api('listarNotasCredito',tok,'2026-12-01','2026-12-31')['data']; chk('2 NC por emitir con claves distintas',len(set(f['clave'] for f in r['filas'] if f['monto']==2500))==2 and all(f['estado']=='POR_EMITIR' for f in r['filas']),r)
cl=[[f for f in r['filas'] if f['monto']==2500][0]['clave']]; api('marcarNotaEmitida',tok,cl,'0001234','2026-12-12')
r=api('listarNotasCredito',tok,'2026-12-01','2026-12-31')['data']; em=[f for f in r['filas'] if f['estado']=='EMITIDA']
chk('NC emitida con folio sin ceros',len(em)==1 and em[0]['ncFolio']=='1234',r)
api('marcarNotaEmitida',tok,cl,'','2026-12-12'); r=api('listarNotasCredito',tok,'2026-12-01','2026-12-31')['data']; chk('devolver a por emitir',all(f['estado']=='POR_EMITIR' for f in r['filas']))
chk('período inválido',not api('listarNotasCredito',tok,'2026-12-31','2026-12-01')['ok'])
# historial
h=api('historialCreditos',tok); chk('historial ok',h['ok'] and h['data']['filas'] and 'planilla' in h['data'],h)
h=h['data']; chk('historial: planilla cuenta documentos abiertos',h['planilla']['documentos']>=3 and h['planilla']['monto']>=105000,h['planilla'])
chk('historial no para vendedor',not api('historialCreditos',tiv)['ok'])
# boletas
r=api('listarBoletasSinCliente',tok); chk('boletas sin cliente',r['ok'] and isinstance(r['data']['boletas'],list) and len(r['data']['distribuidores'])>=1 and '-' in r['data']['distribuidores'][0]['rut'],r)
# asignarVendedor
r=api('asignarVendedor',tok,fk,'IVAN'); chk('asignarVendedor',r['ok'] and r['data'] is True,r); chk('documento inexistente',not api('asignarVendedor',tok,'NO','IVAN')['ok'])
# cargarChequesCartera (planilla de cheques)
fc=json.load(open('/tmp/cheques.json')) if __import__('os').path.exists('/tmp/cheques.json') else [{'empresa':'CARNES SPA','recibido':'2026-12-01','cliente':'CLIENTE X','monto':100000,'fechaCheque':'2026-12-20','banco':'CHILE','numero':'111','folios':'1','estado':'CARTERA'},{'empresa':'CARNES SPA','recibido':'2026-11-01','cliente':'CLIENTE Y','monto':50000,'fechaCheque':'','banco':'ESTADO','numero':'222','folios':'2','estado':'PROTESTADO'}]
chk('cheques: vendedor no puede',not api('cargarChequesCartera',tiv,fc,False)['ok'])
r=api('cargarChequesCartera',tok,fc,False)['data']; chk('cheques: vista previa no escribe',not r['aplicado'] and r['nuevos']==len(fc),r)
n0=len(api('listarCheques',tok)['data']['cheques'])
r=api('cargarChequesCartera',tok,fc,True)['data']; chk('cheques: aplicado',r['aplicado'],r)
r2=api('cargarChequesCartera',tok,fc,True)['data']; chk('cheques: recargar no duplica',r2['yaEstaban']==len(fc) and r2['nuevos']==0,r2)
ch=api('listarCheques',tok)['data']['cheques']; xs=[c for c in ch if c['clave'].startswith('X|')]
chk('cheques: aparecen en Cheques',len(xs)==len(fc) and len(ch)==n0+len(fc),(len(xs),n0,len(ch)))
chk('cheques: protestados con su estado',sum(1 for c in xs if c['estado']=='PROTESTADO')==sum(1 for f in fc if f['estado']=='PROTESTADO'))
k=[c for c in xs if c['estado']=='CARTERA'][0]['clave']; api('marcarCheque',tok,[k],'COBRADO','2026-12-14')
api('cargarChequesCartera',tok,fc,True); chk('cheques: uno cobrado no vuelve a cartera al recargar',[c for c in api('listarCheques',tok)['data']['cheques'] if c['clave']==k][0]['estado']=='COBRADO')
db.execute("DELETE FROM CHEQUES_ESTADO WHERE clave LIKE 'X|%'"); db.execute("DELETE FROM _config WHERE clave='CHEQUES_CARGADOS'"); db.commit()
b=api('batch',[['listarCheques',[tok]],['historialCreditos',[tok]]]); chk('batch',b['ok'] and len(b['data'])==2,b)
db.execute("DELETE FROM PAGOS WHERE id LIKE 'nc%'"); db.commit()
print('TODO OK' if ok else 'HAY FALLAS')
