# Prueba v477: subir las NC emitidas en Mi DTE a fin de mes y cruzarlas con las anotadas en los folios. Usa fechas de 2027.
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
dc=[x[1] for x in db.execute("PRAGMA table_info(DOCUMENTOS)") if x[1]!='_id']; pc=[x[1] for x in db.execute("PRAGMA table_info(PAGOS)") if x[1]!='_id']
def ins(t,cols,**kw):
    d={c:'' for c in cols}; d.update(kw); db.execute("INSERT INTO %s (%s) VALUES (%s)"%(t,','.join(d),','.join('?'*len(d))),list(d.values()))
docs=[('Factura','77001','11111111-1','CLIENTE UNO'),('Factura','77002','11111111-1','CLIENTE UNO'),('Factura','77003','22222222-2','CLIENTE DOS'),('Factura','77004','33333333-3','CLIENTE TRES')]
for t,f,r,c in docs: ins('DOCUMENTOS',dc,folio_key=t+'|'+f,tipo=t,folio=f,rut=r,cliente=c,fecha='2027-05-10',total=100000,vendedor='IVAN',estado='DETALLADO')
for i,(fk,m) in enumerate([('Factura|77001',3000),('Factura|77002',4500),('Factura|77003',2500),('Factura|77004',1000)]):
    ins('PAGOS',pc,id='ncx%d'%i,folio_key=fk,fecha='2027-05-%02d'%(10+i),forma='NOTA_CREDITO',monto=m,vendedor='IVAN',referencia='dev')
db.commit()
filas=[{'folio':'5001','fecha':'2027-05-31','rut':'11.111.111-1','cliente':'CLIENTE UNO','total':7500},   # junta dos folios (3000+4500)
       {'folio':'5002','fecha':'2027-05-31','rut':'22222222-2','cliente':'CLIENTE DOS','total':2500},    # una sola
       {'folio':'5003','fecha':'2027-05-31','rut':'44444444-4','cliente':'NADIE LO ANOTO','total':9000}] # sin anotar
chk('vendedor no puede',not api('cargarNCEmitidas',tiv,filas,False)['ok'])
chk('sin NC en el archivo',not api('cargarNCEmitidas',tok,[],False)['ok'])
p=api('cargarNCEmitidas',tok,filas,False); chk('vista previa ok',p['ok'],p); p=p['data']
chk('calzan 2 (una con 2 folios) y 1 sin anotar',len(p['calzan'])==2 and p['lineasMarcadas']==3 and len(p['sinAnotar'])==1 and p['sinAnotar'][0]['folio']=='5003',p)
r=api('listarNotasCredito',tok,'2027-05-01','2027-05-31')['data']; chk('la vista previa no marca nada',all(f['estado']=='POR_EMITIR' for f in r['filas']),r)
a=api('cargarNCEmitidas',tok,filas,True); chk('aplica',a['ok'] and a['data']['aplicado'],a)
r=api('listarNotasCredito',tok,'2027-05-01','2027-05-31')['data']; f=r['filas']; em={x['folio']:x for x in f if x['estado']=='EMITIDA'}
chk('3 líneas emitidas con su N° de NC',len(em)==3 and em['77001']['ncFolio']=='5001' and em['77002']['ncFolio']=='5001' and em['77003']['ncFolio']=='5002',f)
chk('la del cliente 3 sigue por emitir',any(x['folio']=='77004' and x['estado']=='POR_EMITIR' for x in f))
chk('la sin anotar queda guardada',[x['folio'] for x in r['sinAnotar']]==['5003'],r['sinAnotar'])
b=api('cargarNCEmitidas',tok,filas,True)['data']; chk('subir otra vez no duplica',b['yaEstaban']==2 and b['lineasMarcadas']==0,b)
# la NC sin anotar se calza sola si después anotan (se vuelve a subir)
ins('DOCUMENTOS',dc,folio_key='Factura|77005',tipo='Factura',folio='77005',rut='44444444-4',cliente='NADIE LO ANOTO',fecha='2027-05-12',total=50000,vendedor='IVAN',estado='DETALLADO')
ins('PAGOS',pc,id='ncx9',folio_key='Factura|77005',fecha='2027-05-12',forma='NOTA_CREDITO',monto=9000,vendedor='IVAN',referencia='dev'); db.commit()
c=api('cargarNCEmitidas',tok,filas,True)['data']; chk('al anotar después y volver a subir, calza',c['lineasMarcadas']==1 and len(c['sinAnotar'])==0,c)
chk('ya no queda sin anotar',api('listarNotasCredito',tok,'2027-05-01','2027-05-31')['data']['sinAnotar']==[])
# boleta pide razón social
chk('boleta sin razón social se rechaza',not api('adelantarFolio',tiv,'2027-05-12','Boleta','77777',1000,[{'forma':'EFECTIVO','monto':1000}])['ok'])
r=api('adelantarFolio',tiv,'2027-05-12','Boleta','77777',1000,[{'forma':'EFECTIVO','monto':1000}],'','DON LUCHO','11111111-1'); chk('boleta con razón social pasa',r['ok'],r)
if r['ok']: api('borrarAdelanto',tiv,r['data']['id'])
r=api('adelantarFolio',tiv,'2027-05-12','Factura','77778',1000,[{'forma':'EFECTIVO','monto':1000}]); chk('factura no la necesita',r['ok'],r)
if r['ok']: api('borrarAdelanto',tiv,r['data']['id'])
# limpieza
for t,col in [('DOCUMENTOS','fecha'),('PAGOS','fecha')]: db.execute("DELETE FROM %s WHERE %s LIKE '2027-05-%%'"%(t,col))
db.execute("DELETE FROM NC_EMITIDAS WHERE clave LIKE 'NC|Factura|7700%'"); db.execute("DELETE FROM _config WHERE clave='NC_DTE'") if False else None
db.commit()
print('TODO OK' if ok else 'HAY FALLAS')
