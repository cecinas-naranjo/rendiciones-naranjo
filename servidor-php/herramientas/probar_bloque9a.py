# Prueba del bloque 9a (anulaciones de folio). Usa fechas de 2027.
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
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']; tj=api('login','JAVIER','ABC234')
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite'); F='2027-03-01'
cols=[x[1] for x in db.execute("PRAGMA table_info(DOCUMENTOS)") if x[1]!='_id']
def doc(fk,folio,total,vend):
    d={c:'' for c in cols}; d.update(folio_key=fk,fecha=F,tipo='Factura Electrónica',folio=folio,total=total,vendedor=vend,cliente='CLI ANUL',estado='PENDIENTE',terminal='NARANJOT2')
    db.execute("INSERT INTO DOCUMENTOS (%s) VALUES (%s)"%(','.join(d),','.join('?'*len(d))),list(d.values()))
doc('FAC-7001','7001',100000,'IVAN'); doc('FAC-7002','7002',50000,'JAVIER'); db.commit()
fk=db.execute("select folio_key from DOCUMENTOS where folio='7001'").fetchone()[0]; fk2=db.execute("select folio_key from DOCUMENTOS where folio='7002'").fetchone()[0]
r=api('solicitarAnulacion',tiv,F,'Factura','7001','PARCIAL',[{'codigo':'1','producto':'LONGANIZA','unidad':'KG','cantidad':2,'monto':12000}],'','error','',True)
chk('vendedor pide anulación parcial',r['ok'] and r['data']['monto']==12000 and r['data']['existe'],r); idp=r['data']['id']
r=api('solicitarAnulacion',tiv,F,'Factura','7001','COMPLETO',[],'','x'); chk('completo con parciales pendientes se rechaza',not r['ok'],r)
r=api('solicitarAnulacion',tiv,F,'Factura','7002','COMPLETO',[],'','x'); chk('folio de otro vendedor',not r['ok'] and 'no es tuyo' in r['error'],r)
r=api('solicitarAnulacion',tiv,F,'Factura','7001','PARCIAL',[{'cantidad':1,'monto':95000,'producto':'X'}]); chk('no supera el total',not r['ok'] and 'supera' in r['error'],r)
r=api('solicitarAnulacion',tiv,F,'Factura','','COMPLETO'); chk('folio obligatorio',not r['ok'])
l=api('listarAnulaciones',tiv,F)['data']; chk('vendedor ve la suya',len(l)==1 and l[0]['estado']=='PENDIENTE' and l[0]['lineas'][0]['producto']=='LONGANIZA' and l[0]['totalDoc']==100000,l)
pe=api('anulacionesPendientes',tok); chk('pendientes (admin)',pe['ok'] and any(x['id']==idp and x['vendedorNombre']=='Iván Aguilera' for x in pe['data']),pe)
chk('vendedor no resuelve',not api('resolverAnulacion',tiv,idp,True)['ok'])
chk('aprobar',api('resolverAnulacion',tok,idp,True,'0001500','ok')['ok'])
l=api('listarAnulaciones',tok,F,'IVAN')['data']; chk('aprobada con NC sin ceros',l[0]['estado']=='APROBADA' and l[0]['nc_folio']=='1500',l)
chk('vendedor no borra una resuelta',not api('borrarAnulacion',tiv,idp)['ok'])
# completo en otro folio: deja el documento detallado y borra pagos
r=api('solicitarAnulacion',tok,F,'Factura','7002','COMPLETO',[],'','error','',False,'JAVIER'); chk('oficina anula a nombre del vendedor',r['ok'] and r['data']['monto']==50000,r)
api('resolverAnulacion',tok,r['data']['id'],True)
est=db.execute("select estado from DOCUMENTOS where folio='7002'").fetchone()[0]; chk('anulación completa deja el folio DETALLADO',est=='DETALLADO',est)
r=api('solicitarAnulacion',tiv,F,'Factura','7001','PARCIAL',[{'cantidad':1,'monto':1000,'producto':'Y'}]); chk('otra parcial ok',r['ok'])
chk('vendedor borra pendiente',api('borrarAnulacion',tiv,r['data']['id'])['ok'] and len(api('listarAnulaciones',tiv,F)['data'])==1)
r=api('resolverAnulacion',tok,'no-existe',True); chk('inexistente',not r['ok'])
db.execute("DELETE FROM DOCUMENTOS WHERE folio IN ('7001','7002')"); db.execute("DELETE FROM ANULACIONES WHERE fecha=?",(F,)); db.commit()
print('TODO OK' if ok else 'HAY FALLAS')
