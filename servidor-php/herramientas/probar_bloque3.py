# Prueba del bloque 3 (cobranza, gastos, proveedores, depósitos, por cobrar). Corre después de probar_bloque2.py (usa sus folios del 12-12-2026).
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
F='2026-12-12'
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
db=sqlite3.connect('/tmp/prueba/naranjo.sqlite')
def cliente(t,rut=None,nombre=None):
    for c in api('porCobrar',t)['data']['clientes']:
        if (rut and c['rut'].replace('.','')==rut) or (nombre and c['cliente']==nombre): return c
def saldo(t,fk):
    for c in api('porCobrar',t)['data']['clientes']:
        for f in c['facturas']:
            if f['folio_key']==fk: return f['saldo']
    return 0
# --- por cobrar y saldos
pc=api('porCobrar',tok)['data']['clientes']; nombres={c['cliente']:c for c in pc}
chk('ADMIN ve crédito de CLIENTE UNO ($119.000)',saldo(tok,'FAC-1001')==119000,saldo(tok,'FAC-1001'))
chk('supermercado KUNCAR a crédito automático',any(c.get('supermercado') and c['deuda']==80000 for c in pc),[(c['cliente'],c['deuda']) for c in pc])
chk('distribuidor CESAR a crédito automático',any(c.get('distribuidor') and c['deuda']==60000 for c in pc))
pv=api('porCobrar',tiv)['data']['clientes']
chk('vendedor ve solo lo suyo (sin super ni distribuidor)',len(pv)>=1 and not any(c.get('supermercado') or c.get('distribuidor') for c in pv) and any(c['cliente']=='C D' for c in pv),[c['cliente'] for c in pv])
r=api('getSaldosClientes',tiv); chk('getSaldosClientes no es para vendedor',not r['ok'],r)
r=api('getSaldosClientes',tok); chk('getSaldosClientes ADMIN',r['ok'] and r['data']['totalSuper']==80000 and r['data']['totalDist']==60000,r.get('data',{}).get('totalSuper'))
# cheque de venta = deuda
r=api('guardarDetalle',tok,F,'FAC-1002',[{'forma':'CHEQUE','banco':'BCI','cheque_numero':'555','cheque_fecha':'2026-12-30','monto':50000}]); 
f=[x for c in api('porCobrar',tok)['data']['clientes'] for x in c['facturas'] if x['folio_key']=='FAC-1002']
chk('cheque de venta cuenta como deuda con marca cheque',f and f[0]['saldo']==50000 and f[0]['cheque'],f)
db.execute("INSERT INTO CHEQUES_ESTADO (clave,estado,fecha) SELECT 'V|'||id,'COBRADO','2026-12-12' FROM PAGOS WHERE folio_key='FAC-1002' AND forma='CHEQUE'"); db.commit()
chk('cheque cobrado deja de ser deuda',saldo(tok,'FAC-1002')==0)
# crédito cargado desde la planilla de control
db.execute("INSERT INTO CREDITOS_CARGA (folio_key,rut,cliente_excel,tipo,folio,fecha,monto,condicion,vendedor,estado,cargado) VALUES ('FAC-777','','DON CARGADO','Factura Electrónica','777','2026-11-01',50000,14,'Iván Aguilera','CREDITO','2026-12-01')"); db.commit()
c=cliente(tiv,nombre='DON CARGADO'); chk('crédito de la planilla de control aparece al vendedor',c and c['deuda']==50000 and c['facturas'][0]['vendedor']=='Iván Aguilera' and c['facturas'][0]['venc']=='2026-11-15',c)
# --- guardarCobro
r=api('guardarCobro',tiv,F,{'cliente':'C D','rut':'76123456-7'},[],[]); chk('cobro sin facturas se rechaza',not r['ok'],r)
r=api('guardarCobro',tiv,F,{'cliente':'C D','rut':'76123456-7'},[{'forma':'TRANSFERENCIA','monto':1000}],[{'folio_key':'FAC-1001','folio':'1001','monto':1000}]); chk('transferencia sin banco se rechaza',not r['ok'] and 'banco' in r['error'].lower(),r)
r=api('guardarCobro',tiv,F,{'cliente':'C D','rut':'76123456-7'},[{'forma':'EFECTIVO','monto':500},{'forma':'EFECTIVO','monto':100}],[{'folio_key':'FAC-1001','folio':'1001','monto':1000}]); chk('pagos que no suman se rechazan',not r['ok'] and 'no suman' in r['error'],r)
r=api('guardarCobro',tiv,F,{'cliente':'C D','rut':'76123456-7'},[{'forma':'CREDITO','monto':1000}],[{'folio_key':'FAC-1001','folio':'1001','monto':1000}]); chk('forma crédito no vale en cobranza',not r['ok'],r)
r=api('guardarCobro',tiv,F,{'cliente':'C D','rut':'76123456-7'},[{'forma':'EFECTIVO'}],[{'folio_key':'FAC-1001','folio':'1001','monto':19000}]); chk('cobro de una forma (monto = factura)',r['ok'] and r['data']['total']==19000,r)
chk('el saldo baja a $100.000',saldo(tiv,'FAC-1001')==100000,saldo(tiv,'FAC-1001'))
r=api('guardarCobro',tiv,F,{'cliente':'C D','rut':'76123456-7'},[{'forma':'EFECTIVO','monto':10000},{'forma':'TRANSFERENCIA','banco':'BICE','monto':30000}],[{'folio_key':'FAC-1001','folio':'1001','monto':40000}])
chk('cobro mixto (efectivo + transferencia) guarda 2 filas',r['ok'] and len(r['data']['ids'])==2 and r['data']['total']==40000,r)
chk('saldo $60.000',saldo(tiv,'FAC-1001')==60000,saldo(tiv,'FAC-1001'))
r=api('guardarCobro',tiv,F,{'cliente':'DON CARGADO','rut':''},[{'forma':'CHEQUE','banco':'BCI'}],[{'folio_key':'FAC-777','folio':'777','monto':20000}]); chk('cheque de cobranza sin número se rechaza',not r['ok'],r)
r=api('guardarCobro',tiv,F,{'cliente':'DON CARGADO','rut':''},[{'forma':'CHEQUE','banco':'BCI','cheque_numero':'9','cheque_fecha':'2026-12-20'}],[{'folio_key':'FAC-777','folio':'777','monto':20000}]); chk('cheque de cobranza con datos',r['ok'],r)
chk('crédito cargado baja a $30.000',saldo(tiv,'FAC-777')==30000,saldo(tiv,'FAC-777'))
# --- registro a mano
r=api('guardarMov',tiv,'COBRANZA',F,{'cliente':'cliente uno','monto':1000,'forma':'EFECTIVO'}); chk('cobranza a mano sin folio se rechaza',not r['ok'] and 'folio' in r['error'],r)
r=api('guardarMov',tiv,'COBRANZA',F,{'cliente':'xx','rut':'76123456-7','folio':'1001','monto':0,'forma':'EFECTIVO'}); chk('monto cero se rechaza',not r['ok'],r)
r=api('guardarMov',tiv,'COBRANZA',F,{'cliente':'xx','rut':'76.123.456-7','folio':'FAC 1001','monto':1000,'forma':'EFECTIVO','vendedor':'OTRO'}); man=r['data'] if r['ok'] else {}
chk('cobranza a mano: usa el nombre del DTE y el vendedor que entra',r['ok'] and man['cliente']=='C D' and man['vendedor']=='IVAN' and man['folio']=='1001',r)
chk('el pago a mano (por folio, sin folio_key) baja el saldo ($59.000)',saldo(tiv,'FAC-1001')==59000,saldo(tiv,'FAC-1001'))
r=api('guardarMov',tiv,'COBRANZA',F,{'cliente':'DON CARGADO','folio':'777','monto':500,'forma':'CHEQUE','banco':'BCI'}); chk('cheque a mano sin datos se rechaza',not r['ok'],r)
# --- editar forma de pago
r=api('editarCobranza',tiv,man['id'],{'forma':'TRANSFERENCIA'}); chk('editar a transferencia sin banco se rechaza',not r['ok'],r)
r=api('editarCobranza',tiv,man['id'],{'forma':'TRANSFERENCIA','banco':'ESTADO'}); chk('editar a transferencia con banco',r['ok'])
m=[x for x in api('listarMov',tiv,'COBRANZA',F)['data'] if x['id']==man['id']][0]; chk('quedó transferencia ESTADO',m['forma']=='TRANSFERENCIA' and m['banco']=='ESTADO',m)
r=api('editarCobranza',tiv,man['id'],{'forma':'CHEQUE','banco':'BCI','cheque_numero':'77','cheque_fecha':'2026-12-31'}); m=[x for x in api('listarMov',tiv,'COBRANZA',F)['data'] if x['id']==man['id']][0]
chk('editar a cheque con datos',r['ok'] and m['cheque_numero']=='77' and m['referencia']=='Cheque N° 77',m)
r=api('editarCobranza',tiv,man['id'],{'forma':'EFECTIVO'}); m=[x for x in api('listarMov',tiv,'COBRANZA',F)['data'] if x['id']==man['id']][0]
chk('editar de vuelta a efectivo limpia banco y cheque',r['ok'] and m['banco']=='' and m['cheque_numero']=='' and m['referencia']=='',m)
ajena=api('guardarMov',tok,'COBRANZA',F,{'cliente':'X','vendedor':'JAVIER','folio':'5','monto':100,'forma':'EFECTIVO'})['data']
r=api('editarCobranza',tiv,ajena['id'],{'forma':'EFECTIVO'}); chk('vendedor no edita lo de otro',not r['ok'] and 'Solo puedes' in r['error'],r)
r=api('editarCobranza',tiv,'noexiste',{'forma':'EFECTIVO'}); chk('editar algo inexistente avisa',not r['ok'] and 'No se encontró' in r['error'],r)
# --- listar / borrar
lv=api('listarMov',tiv,'COBRANZA',F)['data']; la=api('listarMov',tok,'COBRANZA',F)['data']
chk('listarMov: vendedor solo lo suyo, oficina todo, con nombre',all(x['registrado_por']=='IVAN' for x in lv) and len(la)>len(lv) and all('por' in x and 'adjuntos' in x for x in la) and '_row' not in la[0],(len(lv),len(la)))
r=api('listarMov',tiv,'PROVEEDORES',F); chk('vendedor no ve proveedores',not r['ok'],r)
r=api('listarMov',tok,'OTRA',F); chk('tabla inválida se rechaza',not r['ok'],r)
r=api('borrarMov',tiv,'COBRANZA',ajena['id']); chk('vendedor no borra lo ajeno',not r['ok'],r)
r=api('borrarMov',tiv,'COBRANZA','noexiste'); chk('borrar algo que no está no falla',r['ok'] and r['data']==True,r)
r=api('borrarMov',tiv,'COBRANZA',man['id']); chk('borra lo propio',r['ok'] and saldo(tiv,'FAC-1001')==60000,saldo(tiv,'FAC-1001'))
# --- gastos, proveedores, consumo
r=api('guardarMov',tiv,'GASTOS',F,{'concepto':'Combustible','monto':25000,'responsable':'OTRO'}); g=r['data'] if r['ok'] else {}
chk('gasto del vendedor queda a su nombre',r['ok'] and g['responsable']=='IVAN',r)
r=api('guardarMov',tok,'GASTOS',F,{'concepto':'Planta','monto':3000,'responsable':'GENERAL'}); chk('oficina anota gasto de otro responsable',r['ok'] and r['data']['responsable']=='GENERAL',r)
chk('listarMov GASTOS vendedor ve solo el suyo',[x['concepto'] for x in api('listarMov',tiv,'GASTOS',F)['data']]==['Combustible'])
r=api('guardarMov',tok,'PROVEEDORES',F,{'proveedor':'Sal SpA','monto':80000,'documento':'Factura','folio':'55'}); chk('proveedores (oficina)',r['ok'])
r=api('guardarMov',tiv,'PROVEEDORES',F,{'proveedor':'X','monto':1}); chk('vendedor no anota proveedores',not r['ok'],r)
r=api('guardarMov',tok,'CONSUMO',F,{'producto':'Longaniza','monto':4000}); chk('consumo (oficina)',r['ok'])
# --- depósitos
e=api('efectivoParaDepositar',tiv,F,'')['data']; rs=e['resumen']
chk('efectivo del día: ventas + cobranza − gastos',rs['efectivoVentas']>0 and rs['efectivoCobranza']==29000 and rs['gastos']==25000 and rs['disponible']==rs['efectivoVentas']+29000-25000 and rs['saldo']==rs['disponible'],rs)
chk('lista folios y cobranzas en efectivo',len(e['folios'])>=1 and len(e['cobranzas'])==2 and e['estadoDia']=='ABIERTA',e['cobranzas'])
r=api('guardarDeposito',tiv,F,{'banco':'FALSO','monto':1000}); chk('banco inválido se rechaza',not r['ok'],r)
r=api('guardarDeposito',tiv,F,{'banco':'BICE','monto':0}); chk('monto cero se rechaza',not r['ok'],r)
fk=e['folios'][0]['key']
r=api('guardarDeposito',tiv,F,{'banco':'BICE','monto':50000,'referencia':'OP1','folios':[fk]}); dep=r['data'] if r['ok'] else {}; chk('deposito con folio',r['ok'] and dep['vendedor']=='IVAN',r)
r=api('guardarDeposito',tiv,F,{'banco':'ESTADO','monto':1000,'folios':[fk]}); chk('el mismo folio no entra en dos depósitos',not r['ok'] and 'ya están' in r['error'],r)
r=api('guardarDeposito',tiv,F,{'banco':'ESTADO','monto':7000}); chk('depósito general sin folios',r['ok'],r)
e2=api('efectivoParaDepositar',tiv,F,'')['data']
chk('saldo baja por lo depositado',e2['resumen']['depositado']==57000 and e2['resumen']['saldo']==rs['saldo']-57000 and len(e2['depositos'])==2 and e2['depositos'][0]['por']=='Iván Aguilera',e2['resumen'])
chk('folio depositado marcado',[x for x in e2['folios'] if x['key']==fk][0]['deposito']==dep['id'])
r=api('guardarDeposito',tok,F,{'banco':'BICE','monto':100}); chk('oficina debe elegir vendedor',not r['ok'] and 'vendedor' in r['error'],r)
r=api('efectivoParaDepositar',tok,F,'IVAN'); chk('oficina consulta por vendedor',r['ok'] and r['data']['resumen']['depositado']==57000,r)
r=api('borrarDeposito',tiv,dep['id']); chk('borra su depósito',r['ok'] and api('efectivoParaDepositar',tiv,F,'')['data']['resumen']['depositado']==7000)
# --- reenvío sin duplicar
a=post('api.php',{'fn':'guardarMov','args':[tiv,'GASTOS',F,{'concepto':'Peaje','monto':2000}],'op':'op-xyz'})
b=post('api.php',{'fn':'guardarMov','args':[tiv,'GASTOS',F,{'concepto':'Peaje','monto':2000}],'op':'op-xyz','rep':1})
chk('reenvío con la misma op no duplica',a['ok'] and b['ok'] and b['data']=={'duplicado':True} and sum(1 for x in api('listarMov',tiv,'GASTOS',F)['data'] if x['concepto']=='Peaje')==1,b)
# --- día cerrado
db.execute("INSERT INTO RENDICIONES (fecha,estado) VALUES ('2026-12-10','CERRADA')"); db.commit()
for fn,args in [('guardarMov',[tiv,'GASTOS','2026-12-10',{'concepto':'X','monto':1}]),('guardarDeposito',[tiv,'2026-12-10',{'banco':'BICE','monto':1}]),('guardarCobro',[tiv,'2026-12-10',{'cliente':'X'},[{'forma':'EFECTIVO'}],[{'folio_key':'FAC-1','monto':1}]])]:
    r=api(fn,*args); chk('día cerrado bloquea '+fn,not r['ok'] and 'cerrada' in r['error'],r)
# --- clientes y batch
r=api('listarClientes',tiv); chk('listarClientes trae los del DTE',r['ok'] and any(c['nombre']=='C D' and c['rut'] for c in r['data']),r)
r=api('batch',[['porCobrar',[tiv]],['listarMov',[tiv,'COBRANZA',F]],['efectivoParaDepositar',[tiv,F,'']]]); chk('lecturas dentro de batch',r['ok'] and all(x['ok'] for x in r['data']),r)
r=api('batch',[['guardarMov',[tiv,'GASTOS',F,{'concepto':'q','monto':1}]]]); chk('un guardado no entra en batch',r['ok'] and not r['data'][0]['ok'],r)
r=api('buscarCobranza',tok,'C D'); chk('buscarCobranza por cliente',r['ok'] and r['data']['total']>0 and 'por' in r['data']['filas'][0],r)
r=api('buscarCobranza',tok,'1001'); chk('buscarCobranza por folio',r['ok'] and r['data']['total']>0,r)
r=api('buscarCobranza',tok,'x'); chk('buscarCobranza exige 2 caracteres',not r['ok'],r)
r=api('buscarFolio',tok,'1001'); d0=(r['data']['docs'] or [{}])[0] if r['ok'] else {}
chk('buscarFolio por folio: venta, estado, pagos y rinde',r['ok'] and r['data']['total']>0 and d0.get('esVenta') and 'estado' in d0 and 'pagos' in d0 and d0.get('rinde') and 'abonos' in d0,r)
r=api('buscarFolio',tok,'C D'); chk('buscarFolio por cliente',r['ok'] and r['data']['total']>0,r)
r=api('buscarFolio',tiv,'1001'); chk('buscarFolio no es para vendedores',not r['ok'],r)
r=api('buscarFolio',tok,'x'); chk('buscarFolio exige 2 caracteres',not r['ok'],r)
print('TODO OK' if ok else 'HAY FALLAS')
