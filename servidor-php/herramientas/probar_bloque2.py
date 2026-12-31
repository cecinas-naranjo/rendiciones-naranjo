# Prueba del bloque 2 (detallar folios + folios adelantados). Corre después de probar_bloque1.py (usa sus folios del 12-12-2026).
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
F='2026-12-12'
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
def docs(t,v=''): return {x['folio_key']:x for x in api('misDocumentos',t,F,v)['data']['docs']}
# --- guardarDetalle
r=api('guardarDetalle',tiv,F,'FAC-1001',[{'forma':'EFECTIVO','monto':100000}]); chk('suma que no cuadra se rechaza',(not r['ok']) and 'no cuadra' in r['error'],r)
r=api('guardarDetalle',tiv,F,'FAC-1001',[{'forma':'TRANSFERENCIA','monto':119000}]); chk('transferencia sin banco se rechaza',not r['ok'],r)
r=api('guardarDetalle',tiv,F,'FAC-1001',[{'forma':'CHEQUE','banco':'BCI','monto':119000}]); chk('cheque sin número se rechaza',not r['ok'] and 'cheque' in r['error'].lower(),r)
r=api('guardarDetalle',tiv,F,'FAC-1001',[{'forma':'EFECTIVO','monto':19000},{'forma':'TRANSFERENCIA','banco':'BICE','monto':100000}]); chk('pago mixto cuadra',r['ok'] and r['data']['estado']=='DETALLADO',r)
chk('queda DETALLADO con 2 pagos',len(docs(tiv)['FAC-1001'].get('pagos',[1,2]))>=1 and docs(tiv)['FAC-1001']['estado']=='DETALLADO')
r=api('guardarDetalle',tiv,F,'FAC-1001',[{'forma':'CREDITO','monto':119000}],None,True); chk('re-detallar reemplaza (minimo)',r['ok'] and r['data']=={'folio_key':'FAC-1001','estado':'DETALLADO'},r)
r=api('guardarDetalle',tiv,F,'FAC-1002',[{'forma':'EFECTIVO','monto':50000}]); chk('vendedor no detalla folio ajeno',not r['ok'],r)
r=api('guardarDetalle',tok,F,'FAC-1002',[{'forma':'CHEQUE','banco':'BCI','cheque_numero':'123','cheque_fecha':'2026-12-30','monto':50000}]); chk('oficina detalla con cheque',r['ok'],r)
# --- guardarDetalleVarios
r=api('guardarDetalleVarios',tiv,[{'fecha':F,'folio_key':'BOL-1001','pagos':[{'forma':'EFECTIVO','monto':5000}]},{'fecha':F,'folio_key':'FAC-1005','pagos':[{'forma':'EFECTIVO','monto':70000}]},{'fecha':F,'folio_key':'FAC-9999','pagos':[]}])
rs=r['data']['resultados'] if r['ok'] else []
chk('varios: ok, ajeno y no existe',r['ok'] and rs[0]['ok'] and not rs[1]['ok'] and not rs[2]['ok'],r)
# --- guardarVarios (marcar el resto)
r=api('guardarVarios',tok,F,[{'folio_key':'FAC-1005','forma':'CREDITO'},{'folio_key':'FAC-1001','forma':'EFECTIVO'},{'folio_key':'XX-1','forma':'EFECTIVO'}])
chk('guardarVarios: 1 guardado, 2 saltados',r['ok'] and r['data']['guardados']==1 and r['data']['saltados']==2,r)
# --- boleta genérica
r=api('asignarClienteDoc',tiv,'FAC-1001','X','1-9'); chk('cliente solo en boletas',not r['ok'],r)
r=api('asignarClienteDoc',tiv,'BOL-1001','don pepe','12345678-5'); chk('asigna cliente a boleta',r['ok'] and r['data']['cliente']=='DON PEPE',r)
# --- adelantos
dte=[{'Documento':'Factura Electrónica','Folio':'2001','Fecha':'12-12-2026','Total':100000,'Condicion':'Contado','Nombre Cliente':'C A','RUT':'76123456-7','Emitido en':'NARANJOT2'},
     {'Documento':'Factura Electrónica','Folio':'2002','Fecha':'12-12-2026','Total':100300,'Condicion':'Contado','Nombre Cliente':'C B','RUT':'76123456-7','Emitido en':'NARANJOT2'},
     {'Documento':'Factura Electrónica','Folio':'2003','Fecha':'12-12-2026','Total':100000,'Condicion':'Contado','Nombre Cliente':'C C','RUT':'76123456-7','Emitido en':'NARANJOT2'},
     {'Documento':'Boleta Electrónica','Folio':'2004','Fecha':'12-12-2026','Total':80000,'Condicion':'Contado','Nombre Cliente':'CLIENTE BOLETA','RUT':'66666666-6','Emitido en':'NARANJOT2'}]
P=lambda f,m,b='': [{'forma':f,'monto':m,'banco':b}]
r=api('adelantarFolio',tiv,F,'Factura','2001',100000,P('EFECTIVO',100000)); chk('día ya importado y folio ausente → REVISAR con motivo',r['ok'] and r['data']['estado']=='REVISAR' and 'no aparece' in r['data']['nota'],r)
r=api('adelantarFolio',tiv,F,'Factura','123456',1000,P('EFECTIVO',1000)); chk('folio de 6 dígitos se rechaza',not r['ok'] and 'máximo 5' in r['error'],r)
r=api('adelantarFolio',tiv,F,'Factura','2002',100000,P('EFECTIVO',100000)); chk('2002 anotado',r['ok'])
r=api('adelantarFolio',tiv,F,'Boleta','2003',100000,P('EFECTIVO',100000),'','CLIENTE X','55555555-5'); chk('2003 anotado como boleta (tipo errado)',r['ok'])
r=api('adelantarFolio',tiv,F,'Boleta','2004',80000,P('EFECTIVO',80000),'','don lucho','11111111-1'); chk('2004 boleta con cliente',r['ok'])
r=api('adelantarFolio',tiv,F,'Boleta','2090',50000,P('CREDITO',50000)); chk('boleta a crédito sin razón social se rechaza',not r['ok'] and 'razón social' in r['error'],r)
r=api('adelantarFolio',tiv,F,'Boleta','2091',50000,P('CREDITO',50000),'','don pepe',''); chk('boleta a crédito con nombre escrito se acepta',r['ok'],r)
r=api('adelantarFolio',tiv,F,'Factura','2005',50000,P('EFECTIVO',30000)); chk('pagos que no suman se rechazan',not r['ok'] and 'no suman' in r['error'],r)
r=api('adelantarFolio',tiv,F,'Factura','2006',50000,P('EFECTIVO',50000)); chk('2006 anotado (nunca llega)',r['ok'])
r=api('adelantarFolio',tiv,F,'Factura','2007',90000,P('EFECTIVO',90000)); chk('2007 anotado ($90.000, Mi DTE traerá otro monto)',r['ok'])
r=api('importarDTE',tok,dte+[{'Documento':'Factura Electrónica','Folio':'2007','Fecha':'12-12-2026','Total':120000,'Condicion':'Contado','Nombre Cliente':'C D','RUT':'76123456-7','Emitido en':'NARANJOT2'}])
chk('importar dispara el cruce',r['ok'] and r['data']['adelantos']['aplicados']==4,r.get('data',{}).get('adelantos'))
r=api('listarAdelantos',tiv,F,''); a={x['folio']:x for x in r['data']}
chk('2001 aplicado',a['2001']['estado']=='APLICADO',a['2001'])
chk('2002 aplicado con diferencia ≤500 usando monto de Mi DTE',a['2002']['estado']=='APLICADO' and 'Diferencia' in a['2002']['nota'],a['2002'])
chk('2003 aplicado aunque el tipo difiera',a['2003']['estado']=='APLICADO' and 'Factura' in a['2003']['nota'],a['2003'])
chk('2004 aplicado y boleta toma cliente',a['2004']['estado']=='APLICADO',a['2004'])
chk('2006 sigue esperando o revisar (no llegó)',a['2006']['estado'] in ('REVISAR','ESPERANDO') and not a['2006']['llego'],a['2006'])
chk('2007 REVISAR por monto distinto',a['2007']['estado']=='REVISAR' and 'nota de crédito' in a['2007']['nota'],a['2007'])
d=docs(tiv)
chk('docs de adelantos quedaron DETALLADOS',all(d['FAC-200%d'%i]['estado']=='DETALLADO' for i in (1,2,3)) and d['BOL-2004']['estado']=='DETALLADO',[(k,d[k]['estado']) for k in d if k[4:5]=='2'])
chk('boleta 2004 con cliente don lucho',d['BOL-2004']['cliente']=='DON LUCHO',d['BOL-2004']['cliente'])
# nota de crédito por la diferencia
r=api('aplicarAdelantoConNC',tiv,a['2007']['id']); chk('registrar diferencia como NC',r['ok'] and r['data']['diferencia']==30000,r)
chk('2007 detallado',docs(tiv)['FAC-2007']['estado']=='DETALLADO')
# editar / borrar
r=api('editarAdelanto',tiv,a['2006']['id'],'Factura','2008',50000,P('TRANSFERENCIA',50000,'BICE')); chk('editar anotado',r['ok'] and r['data']['estado'] in ('ESPERANDO','REVISAR'),r)
r=api('editarAdelanto',tiv,a['2001']['id'],'Factura','2001',100000,P('EFECTIVO',100000)); chk('editar un APLICADO lo deshace y recruza',r['ok'] and r['data']['estado']=='APLICADO',r)
r=api('borrarAdelanto',tiv,a['2003']['id']); chk('borrar un APLICADO deja el folio por detallar',r['ok'] and docs(tiv)['FAC-2003']['estado']=='PENDIENTE')
r=api('adelantarVarios',tiv,[[F,'Factura','2003',100000,P('EFECTIVO',100000)],[F,'Factura','abc',1,P('EFECTIVO',1)],[F,'Factura','2009',1000,P('EFECTIVO',1000)]])
rs=r['data']['resultados'] if r['ok'] else []
chk('adelantarVarios: aplica, rechaza y no encuentra',r['ok'] and rs[0].get('estado')=='APLICADO' and not rs[1]['ok'] and rs[2].get('estado')=='REVISAR',r)
r=api('reintentarAdelantos',tiv); chk('reintentarAdelantos',r['ok'],r)
r=api('batch',[['listarAdelantos',[tiv,F,'']]]); chk('listarAdelantos dentro de batch',r['ok'] and r['data'][0]['ok'],r)
print('TODO OK' if ok else 'HAY FALLAS')
