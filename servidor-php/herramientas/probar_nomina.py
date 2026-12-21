# v416: lista de productos por planilla y mover de categoría; los días anteriores NO cambian. Corre después del bloque 7.
import json, urllib.request, datetime
B='http://127.0.0.1:8099/'
def post(url,obj):
    r=urllib.request.Request(B+url,data=json.dumps(obj).encode(),headers={'Content-Type':'text/plain'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,'body':e.read().decode()[:300]}
def api(fn,*a): return post('api.php',{'fn':fn,'args':list(a)})
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']; tb=api('login','BODEGA1','bodega')['data']['token']
hoy=datetime.date.today(); P1=(hoy-datetime.timedelta(days=3)).isoformat(); P2=(hoy-datetime.timedelta(days=2)).isoformat()
def filas(t,f=None): return api('getInventario',t,f)['data']['filas'] if f else api('getInventario',t)['data']['filas']
def snap(f): return json.dumps([(x['codigo'],x['seccion'],x['nombre'],x['inicial'],x['final'],x['ingreso']) for x in filas(tok,f)],sort_keys=True)
# movimientos en un día pasado
base=[x for x in filas(tok,P1) if x['seccion']=='TERMINADOS']
A,Bq=base[0],base[1]
api('guardarInventario',tok,P1,[{'codigo':A['codigo'],'inicial':40,'ingreso':7},{'codigo':Bq['codigo'],'inicial':12}])
antes=snap(P1); antes2=snap(P2)
chk('hay movimientos del día pasado',json.loads(antes) and any(x[3]==40 for x in json.loads(antes)))
vis=api('getInventario',tok)['data']['filas']
# planilla: todo igual, salvo: A pasa a CONGELADOS, Bq se quita, y se agrega NUEVO PRUEBA (TERMINADOS) con código DTE
items=[]
for x in vis:
    if x['seccion'] not in ('TERMINADOS','CONGELADOS'): continue
    if x['codigo']==Bq['codigo']: continue
    items.append({'seccion':'Productos terminados' if x['seccion']=='TERMINADOS' else 'Congelados y cárnicos','codigo':x['codigo'],'nombre':x['nombre']})
for it in items:
    if it['codigo']==A['codigo']: it['seccion']='Congelados y cárnicos'
items.append({'seccion':'Productos terminados','codigo':'ZZ900','nombre':'Producto nuevo de prueba'})
r=api('actualizarNominaInventario',tb,items); chk('bodega no sube planilla',not r['ok'])
r=api('actualizarNominaInventario',tok,items); d=r['data'] if r['ok'] else {}
chk('vista previa: 1 nuevo, 1 movido, 1 quitado',r['ok'] and len(d['nuevos'])==1 and len(d['movidos'])==1 and len(d['quitar'])==1 and not d['aplicado'],r)
chk('vista previa: cámara y laminados quedan sin tocar',set(d['seccionesSinTocar'])=={'Cámara de carnes','Laminados, quesos y verduras'},d.get('seccionesSinTocar'))
chk('vista previa no escribió nada',snap(P1)==antes and not [x for x in filas(tok) if x['codigo']=='ZZ900'])
chk('avisa que lo quitado tiene stock',any('stock' in a for a in d['advertencias']) or d['quitar'][0]['stock']==0,d)
# errores
r=api('actualizarNominaInventario',tok,[{'seccion':'Cosas raras','codigo':'1','nombre':'X'}]); chk('sección desconocida se rechaza',r['ok'] and not r['data']['ok'] and r['data']['errores'],r)
r=api('actualizarNominaInventario',tok,[{'seccion':'Productos terminados','codigo':'55','nombre':'A'},{'seccion':'Congelados y cárnicos','codigo':'55','nombre':'B'}]); chk('código repetido se rechaza',r['ok'] and not r['data']['ok'],r)
# aplicar
r=api('actualizarNominaInventario',tok,items,True); d=r['data'] if r['ok'] else {}
chk('aplica',r['ok'] and d.get('aplicado') and d['desde']==hoy.isoformat(),r)
h=filas(tok); cods={x['codigo']:x for x in h}
chk('hoy: el nuevo aparece en su sección',cods.get('ZZ900',{}).get('seccion')=='TERMINADOS',cods.get('ZZ900'))
chk('hoy: A está en CONGELADOS',cods[A['codigo']]['seccion']=='CONGELADOS')
chk('hoy: lo quitado ya no aparece',Bq['codigo'] not in cods)
chk('hoy: cámara intacta',any(x['seccion']=='CAMARA' for x in h))
chk('DÍAS ANTERIORES IGUALES (P1)',snap(P1)==antes)
chk('DÍAS ANTERIORES IGUALES (P2)',snap(P2)==antes2)
p1=filas(tok,P1); c1={x['codigo']:x for x in p1}
chk('día pasado: A sigue en su categoría de antes, el quitado sigue, el nuevo no existe',c1[A['codigo']]['seccion']=='TERMINADOS' and Bq['codigo'] in c1 and 'ZZ900' not in c1)
chk('día pasado conserva sus cifras',c1[A['codigo']]['inicial']==40 and c1[A['codigo']]['ingreso']==7 and c1[Bq['codigo']]['inicial']==12)
# repetir la misma planilla no cambia nada
r=api('actualizarNominaInventario',tok,items,True); chk('misma planilla: sin cambios',r['ok'] and r['data'].get('sinCambios'),r)
# mover de categoría desde la app (bodeguero) tras el cambio: el día pasado sigue igual
c=api('getConfigInventario',tb)['data']; chk('config trae última actualización',c['ultima'] and c['ultima']['tipo']=='planilla',c.get('ultima'))
ps=[{'codigo':p['codigo'],'seccion':('TERMINADOS' if p['codigo']=='ZZ900' else p['seccion'])} for p in c['productos'] if not p['oculto']]
for p in ps:
    if p['codigo']=='ZZ900': p['seccion']='LAMINADOS'
r=api('guardarConfigInventario',tb,{'productos':ps}); chk('bodega mueve ZZ900 a LAMINADOS',r['ok'] and r['data']['movidos']==1,r)
chk('hoy: ZZ900 en LAMINADOS',[x for x in filas(tok) if x['codigo']=='ZZ900'][0]['seccion']=='LAMINADOS')
chk('P1 y P2 siguen iguales tras mover',snap(P1)==antes and snap(P2)==antes2)
# la planilla puede traer de vuelta un producto quitado ('mostrar'); queda visible hoy y en el pasado sigue como estaba
items2=items+[{'seccion':'Productos terminados','codigo':Bq['codigo'],'nombre':Bq['nombre']}]
r=api('actualizarNominaInventario',tok,items2,True); chk('vuelve el quitado (mostrar)',r['ok'] and len(r['data']['mostrar'])==1 and Bq['codigo'] in {x['codigo'] for x in filas(tok)},r)
chk('P1 igual otra vez',snap(P1)==antes)

# v417: listado de Mi DTE (sin Sección): lo existente conserva sección y orden; lo nuevo pide sección; lo no vigente/ausente con código se quita
vis=[x for x in api('getInventario',tok)['data']['filas']]
real=[x for x in vis if x['codigo'] and str(x['codigo'])[0]!='?']
dte=[{'seccion':'','codigo':x['codigo'],'nombre':x['nombre'],'dte':True} for x in real if x['codigo']!=real[0]['codigo']]
dte.append({'seccion':'','codigo':'CARTON9','nombre':'CARTON PRUEBA','dte':True}); dte.append({'seccion':'','codigo':'NUEVO9','nombre':'PRODUCTO DTE NUEVO','dte':True})
ord0={x['codigo']:(x['seccion'],x['nombre']) for x in vis}
r=api('actualizarNominaInventario',tok,dte,False,{'dte':True}); d=r['data']
chk('DTE: pide sección de los 2 nuevos',r['ok'] and d['ok'] and len(d['sinSeccion'])==2 and not d['movidos'],r)
chk('DTE: quita solo el ausente con código',len(d['quitar'])==1 and d['quitar'][0]['codigo']==str(real[0]['codigo']),d.get('quitar'))
r=api('actualizarNominaInventario',tok,dte,True,{'dte':True}); chk('DTE: no aplica sin elegir sección',not r['ok'],r)
asg={'CARTON9':'NO','NUEVO9':'Congelados y cárnicos'}
r=api('actualizarNominaInventario',tok,dte,False,{'dte':True,'asignar':asg}); d=r['data']
chk('DTE: elegido → 1 nuevo, sin pendientes',not d['sinSeccion'] and len(d['nuevos'])==1 and d['nuevos'][0]['seccion']=='CONGELADOS',d)
r=api('actualizarNominaInventario',tok,dte,True,{'dte':True,'asignar':asg}); chk('DTE: aplica',r['ok'] and r['data']['aplicado'],r)
now={x['codigo']:(x['seccion'],x['nombre']) for x in api('getInventario',tok)['data']['filas']}
chk('DTE: los demás conservan sección',all(now.get(k)==v for k,v in ord0.items() if k!=real[0]['codigo']))
chk('DTE: nuevo creado y el ausente quitado','NUEVO9' in now and real[0]['codigo'] not in now)
r=api('actualizarNominaInventario',tok,dte,False,{'dte':True}); d=r['data']
chk('DTE: segunda vez ya no pregunta por el CARTON9 (ignorado) ni hay cambios',[x['codigo'] for x in d['sinSeccion']]==[] and not d['nuevos'] and not d['quitar'],d)
chk('P1 igual tras el listado DTE',snap(P1)==antes)

# v419: «023», «0022» y «000011» son insumos distintos de 23, 22 y 11: no se tratan como repetidos
c1=real[1]['codigo']; n1=real[1]['nombre']; c2=real[2]['codigo']; n2=real[2]['nombre']
cer=[{'seccion':'','codigo':c1,'nombre':n1,'dte':True},{'seccion':'','codigo':'00'+str(c1),'nombre':'INSUMO CON CEROS','dte':True},
     {'seccion':'','codigo':c2,'nombre':n2,'dte':True},{'seccion':'','codigo':'0'+str(c2),'nombre':'OTRO INSUMO','dte':True}]
r=api('actualizarNominaInventario',tok,cer,False,{'dte':True}); d=r['data']
chk('v419: ceros al inicio no son repetidos',r['ok'] and d['ok'] and len(d['sinSeccion'])==2,r)
asg0={'00'+str(c1):'NO','0'+str(c2):'NO'}
r=api('actualizarNominaInventario',tok,cer,False,{'dte':True,'asignar':asg0}); d=r['data']
chk('v419: «No va» de los de ceros no ignora el producto real',r['ok'] and d['ok'] and not d['sinSeccion'] and not d['nuevos'],r)
asg1={'00'+str(c1):'Congelados y cárnicos','0'+str(c2):'NO'}
r=api('actualizarNominaInventario',tok,cer,False,{'dte':True,'asignar':asg1}); chk('v419: no deja agregar uno con ceros al inventario',r['ok'] and not r['data'].get('ok'),r)
# v421: el cambio puede valer desde un día pasado (ej. el viernes): el producto aparece desde ese día y no antes
D0=(hoy-datetime.timedelta(days=1)).isoformat(); D1=(hoy-datetime.timedelta(days=5)).isoformat()
base=[x for x in api('getInventario',tok)['data']['filas'] if x['seccion'] in ('TERMINADOS','CONGELADOS','CAMARA')]
it3=[{'seccion':{'TERMINADOS':'Productos terminados','CONGELADOS':'Congelados y cárnicos','CAMARA':'Cámara de carnes'}[x['seccion']],'codigo':x['codigo'],'nombre':x['nombre']} for x in base]
it3.append({'seccion':'Cámara de carnes','codigo':'PC301','nombre':'TRUTRO ENTERO INTERFOLIADO 15 KILOS','unidad':'KG'})
r=api('actualizarNominaInventario',tok,it3,False,{'desde':(hoy+datetime.timedelta(days=2)).isoformat()}); chk('v421: fecha futura se rechaza',not r['ok'],r)
r=api('actualizarNominaInventario',tok,it3,False,{'desde':(hoy-datetime.timedelta(days=90)).isoformat()}); chk('v421: más de 45 días se rechaza',not r['ok'],r)
r=api('actualizarNominaInventario',tok,it3,True,{'desde':D0}); chk('v421: aplica desde ayer',r['ok'] and r['data'].get('aplicado') and r['data']['desde']==D0,r)
chk('v421: aparece hoy',any(x['codigo']=='PC301' for x in filas(tok)))
chk('v421: aparece ayer (desde)',any(x['codigo']=='PC301' for x in filas(tok,D0)))
chk('v421: NO aparece antes de la fecha',not any(x['codigo']=='PC301' for x in filas(tok,D1)) and not any(x['codigo']=='PC301' for x in filas(tok,(hoy-datetime.timedelta(days=2)).isoformat())))
# v422: el producto ya existe desde hoy (creado sin fecha) y se pide «desde» un día pasado: se agrega a esos días
D2=(hoy-datetime.timedelta(days=3)).isoformat(); D3=(hoy-datetime.timedelta(days=2)).isoformat()
r=api('actualizarNominaInventario',tok,it3,False,{'desde':D0}); chk('v422: ya calza con ese día → sin cambios',r['ok'] and not r['data']['retro'],r)
r=api('actualizarNominaInventario',tok,it3,False,{'desde':D3}); d=r['data']
chk('v422: pide desde anteayer → lo marca como agregado a días anteriores',r['ok'] and 'PC301' in [x['codigo'] for x in d['retro']] and not d['nuevos'],r)
r=api('actualizarNominaInventario',tok,it3,True,{'desde':D3}); chk('v422: aplica',r['ok'] and r['data'].get('aplicado'),r)
chk('v422: aparece anteayer',any(x['codigo']=='PC301' for x in filas(tok,D3)))
chk('v422: sigue sin aparecer antes',not any(x['codigo']=='PC301' for x in filas(tok,D2)) and not any(x['codigo']=='PC301' for x in filas(tok,D1)))
r=api('actualizarNominaInventario',tok,it3,False,{'desde':D3}); chk('v422: repetir no pide nada',r['ok'] and not r['data']['retro'],r)
print('TODO OK' if ok else 'HAY FALLAS')
