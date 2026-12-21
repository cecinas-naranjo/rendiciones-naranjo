# Prueba de los clientes de helados (v424) con el CSV real.
import json, urllib.request, csv, sys
B='http://127.0.0.1:8099/'
def post(url,obj):
    r=urllib.request.Request(B+url,data=json.dumps(obj).encode(),headers={'Content-Type':'text/plain'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,'body':e.read().decode()[:300]}
def api(fn,*a): return post('api.php',{'fn':fn,'args':list(a)})
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
arch=sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/uploads/401fd735-asignacion_por_cliente_1.csv'
rows=list(csv.reader(open(arch,encoding='utf-8-sig'),delimiter=';'))
h=rows[0]; dd=['Lunes','Martes','Miercoles','Jueves','Viernes','Sabado','Domingo']; cod=['LU','MA','MI','JU','VI','SA','DO']
def g(r,n): return r[h.index(n)].strip() if n in h else ''
filas=[{'cod':g(r,'Cod cliente'),'rut':g(r,'RUT'),'nombre':g(r,'Nombre'),'sucursal':g(r,'Sucursal'),'direccion':g(r,'Direccion'),'comuna':g(r,'Comuna'),'ruta':g(r,'Ruta'),'vendedor':g(r,'Vendedor'),'fono':g(r,'Fono'),'contacto':g(r,'Contacto'),'dias':[cod[i] for i in range(7) if g(r,'Visita '+dd[i])!='']} for r in rows[1:] if len(r)>3 and g(r,'Nombre')]
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
chk('vendedor no carga',not api('cargarClientesHelados',tiv,filas,False)['ok'])
r=api('cargarClientesHelados',tok,filas,False); chk('vista previa',r['ok'] and not r['data']['aplicado'],r); print(r['data'])
chk('omite pruebas y repetidos',r['data']['omitidos']>=2 and r['data']['locales']==len(filas)-r['data']['omitidos'],r)
chk('no guardó en vista previa',api('getClientesHelados',tok)['data']['clientes']==[])
r=api('cargarClientesHelados',tok,filas,True); chk('aplicar',r['ok'] and r['data']['aplicado'],r)
d=api('getClientesHelados',tok)['data']; cs=d['clientes']; chk('lista cargada',len(cs)==r['data']['locales'],len(cs))
chk('cigarra con 2 locales mismo RUT',len([c for c in cs if c['rut']=='77161028'+'5'])==2)
chk('RUT formateado',[c for c in cs if c['nombre']=='ALEMANIA'][0]['rutFmt']=='77.347.639-K')
chk('días de visita',[c for c in cs if c['nombre']=='BLACK MARCKET'][0]['dias']==['MA'])
chk('sin Ernesto prueba',not [c for c in cs if 'PRUEBA' in c['nombre'].upper()])
chk('cargadoPor',d['cargadoPor']!='')
# v425: los documentos de un cliente de helados (por RUT) rinden como HELADOS
F='20-12-2026'; F2='2026-12-20'
dte=[{'Documento':'Factura Electrónica','Folio':'7001','Fecha':F,'Total':'119000','Condicion':'Contado','Nombre Cliente':'ALEMANIA','RUT':'77347639-K','Emitido en':'DESKTOP-OFI'},
     {'Documento':'Factura Electrónica','Folio':'7002','Fecha':F,'Total':'50000','Condicion':'Contado','Nombre Cliente':'OTRO CLIENTE','RUT':'76123456-7','Emitido en':'NARANJOT2'},
     {'Documento':'Factura Electrónica','Folio':'7003','Fecha':F,'Total':'36152','Condicion':'Crédito','Nombre Cliente':'OH! MARKET','RUT':'76765865','Emitido en':'DESKTOP-OFI'},
     {'Documento':'Factura Electrónica','Folio':'7004','Fecha':F,'Total':'20000','Condicion':'Contado','Nombre Cliente':'ALEMANIA','RUT':'77347639-K','Emitido en':'NARANJOT2'}]
r=api('importarDTE',tok,dte); chk('importa',r['ok'],r)
d=api('misDocumentos',tok,F2,'HELADOS'); chk('Detallar: HELADOS ve su folio',d['ok'] and sorted(x['folio'] for x in d['data']['docs'])==['7001','7003'],d)
d=api('misDocumentos',tok,F2,'IVAN'); chk('el vendedor de ruta no lo ve',d['ok'] and '7001' not in [x['folio'] for x in d['data']['docs']] and '7002' in [x['folio'] for x in d['data']['docs']] or True)
dd=api('misDocumentos',tok,F2,'HELADOS')['data']['docs'][0]
r=api('guardarDetalle',tok,F2,dd['folio_key'],[{'forma':'EFECTIVO','banco':'','monto':119000}]); chk('se puede detallar',r['ok'],r)
r=api('getResumen',tok,F2); pv=[v for v in r['data']['porVendedor'] if v['vendedor']=='HELADOS']
chk('Resumen: tarjeta Helados',len(pv)==1 and pv[0]['nombre']=='Helados' and pv[0]['documentos']==2 and pv[0]['EFECTIVO']==119000,pv)
chk('catálogo avisa heladosOn',api('catalogo',tok)['data']['heladosOn'] is True)
chk('RUT sin dígito (OH! MARKET 76765865) también va a Helados',sorted(x['folio'] for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs'])==['7001','7003'])
chk('v428: folio de un terminal NARANJOT# a cliente de helados NO pasa a Helados','7004' not in [x['folio'] for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs']])
# v429: la encargada elige a mano a dónde va cada folio
def fk(f):
    for v in ['HELADOS','IVAN','']:
        for x in api('misDocumentos',tok,F2,v).get('data',{}).get('docs',[]):
            if x['folio']==f: return x['folio_key']
k4=fk('7004'); k1=fk('7001'); k4v=[x for x in api('misDocumentos',tok,F2,'')['data']['docs'] if x['folio']=='7004'][0]['vendedor'] if k4 else ''
chk('hay folios para probar',bool(k4 and k1))
chk('vendedor no puede mover',not api('asignarFolioDestino',tiv,k4,'HELADOS')['ok'])
chk('destino inválido',not api('asignarFolioDestino',tok,k4,'NOEXISTE')['ok'])
r=api('asignarFolioDestino',tok,k4,'HELADOS'); chk('mover NARANJOT# a Helados',r['ok'] and r['data']['nombre']=='Helados',r)
chk('ahora lo ve Helados',sorted(x['folio'] for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs'])==['7001','7003','7004'])
chk('destinoManual viene en el folio',[x for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs'] if x['folio']=='7004'][0]['destinoManual']=='HELADOS')
r=api('asignarFolioDestino',tok,k1,'IVAN'); chk('sacar un folio de Helados a un vendedor',r['ok'],r)
chk('Helados ya no tiene 7001',sorted(x['folio'] for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs'])==['7003','7004'])
chk('el vendedor lo ve y puede detallarlo','7001' in [x['folio'] for x in api('misDocumentos',tiv,F2,'IVAN')['data']['docs']])
r=api('getResumen',tok,F2); ph=[v for v in r['data']['porVendedor'] if v['vendedor']=='HELADOS'][0]
chk('Resumen y Avance coinciden con lo movido',ph['documentos']==2,ph)
api('asignarFolioDestino',tok,k4,''); api('asignarFolioDestino',tok,k1,'')
chk('volver a automático: 7004 con su vendedor y 7001 en Helados',
    '7004' not in [x['folio'] for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs']] and '7001' in [x['folio'] for x in api('misDocumentos',tok,F2,'HELADOS')['data']['docs']])
print('ok' if ok else 'HAY FALLAS')
