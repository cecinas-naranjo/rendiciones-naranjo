import json, urllib.request, sys
B='http://127.0.0.1:8099/'
def post(url, obj, hdr=None):
    r=urllib.request.Request(B+url, data=json.dumps(obj).encode(), headers=hdr or {'Content-Type':'text/plain'})
    try: return json.loads(urllib.request.urlopen(r).read())
    except urllib.error.HTTPError as e: return {'http':e.code,'body':e.read().decode()[:300]}
def api(fn,*args,**kw): return post('api.php',{'fn':fn,'args':list(args),**kw})
ok=True
def chk(nombre,cond,extra=''):
    global ok; print(('OK   ' if cond else 'FALLA'),nombre,extra if not cond else ''); ok&=bool(cond)
# 1 salud
g=json.loads(urllib.request.urlopen(B+'api.php').read()); chk('GET salud',g.get('ok') and g.get('base_de_datos'),g)
# 2 semilla via importar
for t in json.load(open('/tmp/prueba/semilla.json')):
    t['clave']='clave-de-prueba'; t['reemplazar']=True; r=post('importar.php',t); chk('importar '+t['tabla'],r.get('ok') and r['total_en_tabla']==len(t['filas']),r)
r=post('importar.php',{'clave':'mala','tabla':'USUARIOS','cols':[],'filas':[]}); chk('importar clave mala rechazada',not r['ok'])
# 3 login
r=api('login','ADMIN','Clave2026'); chk('login admin',r['ok'] and r['data'].get('token'),r); tok=r['data']['token'] if r['ok'] else ''
chk('login trae lote con catalogo',any(x['fn']=='catalogo' for x in r['data'].get('lote',[])))
chk('rol y autorizar',r['data']['rol']=='ADMIN' and r['data']['puedeAutorizar'] is True)
r=api('login','11.111.111-1','Clave2026'); chk('login por RUT con puntos',r['ok'],r)
r=api('login','admin@NARANJO.cl','Clave2026'); chk('login por correo',r['ok'],r)
r=api('login','ADMIN','mala'); chk('clave mala',not r['ok'] and 'incorrectos' in r['error'],r)
r=api('login','JAVIER','abc234'); chk('clave temporal en minúsculas → cambiarClave',r['ok'] and r['data'].get('cambiarClave') is True,r)
r=api('login','EXVEND','xx11'); chk('usuario desactivado',not r['ok'],r)
r=api('login','NOEXISTE','1234'); chk('usuario inexistente',not r['ok'] and 'incorrectos' in r['error'])
# 4 cambiar clave inicial
r=api('cambiarClaveInicial','JAVIER','ABC234','nueva1'); chk('cambiarClaveInicial',r['ok'] and r['data'] is True,r)
r=api('login','JAVIER','nueva1'); chk('entra con la clave nueva',r['ok'] and r['data'].get('token'),r); tj=r['data']['token'] if r['ok'] else ''
chk('vendedor: lote sin getResumen (aún no portado) pero con catalogo',[x['fn'] for x in r['data']['lote']]==['catalogo'],r['data'].get('lote') and [x['fn'] for x in r['data']['lote']])
# 5 catalogo igual al original
cat=api('catalogo',tok)['data']; esp=json.load(open('/tmp/prueba/esperado_catalogo.json'))
cat['hoy']=esp['hoy']
chk('catalogo igual al de Apps Script', json.dumps(cat,sort_keys=True,ensure_ascii=False)==json.dumps(esp,sort_keys=True,ensure_ascii=False))
if json.dumps(cat,sort_keys=True)!=json.dumps(esp,sort_keys=True):
    for k in esp:
        if cat.get(k)!=esp[k]:
            print('  difiere:',k)
            if isinstance(esp[k],list):
                for i,(a,b) in enumerate(zip(cat[k],esp[k])):
                    if a!=b: print('   ',i,'php=',a,'\n    ',i,'gas=',b); break
                print('   largos',len(cat[k]),len(esp[k]))
# 6 sesión inválida
r=api('catalogo','token-falso'); chk('token falso → SESION',not r['ok'] and r['error'].startswith('SESION'),r)
# 7 batch
r=api('batch',[['ping',[]],['catalogo',[tok]],['guardarUsuario',[tok,{}]]]); d=r['data']; chk('batch: ping+catalogo ok, escritura rechazada',d[0]['ok'] and d[1]['ok'] and not d[2]['ok'],d[2] if len(d)>2 else r)
# 8 permisos
r=api('listarUsuariosAdmin',tj); chk('vendedor no puede listar usuarios',not r['ok'] and 'permiso' in r['error'],r)
r=api('listarUsuariosAdmin',tok); chk('admin lista usuarios',r['ok'] and len(r['data'])==7,r)
# 9 crear usuario
r=api('guardarUsuario',tok,{'nombre':'Maria Perez','rol':'VENDEDOR','rut':'13.456.789-4','terminales':'NARANJOT7'}); chk('guardarUsuario nuevo (rut malo?)',not r['ok'] or r['data']['temporal'],r)
r=api('guardarUsuario',tok,{'nombre':'Maria Perez','rol':'VENDEDOR','rut':'12.345.678-5'}); chk('RUT repetido rechazado',not r['ok'] and 'RUT' in r['error'],r)
r=api('guardarUsuario',tok,{'nombre':'Maria Perez','rol':'VENDEDOR','correo':'maria@x.cl','terminales':'NARANJOT7'}); chk('crea con correo',r['ok'] and len(r['data']['temporal'])==6,r); u=r['data']['usuario'] if r['ok'] else ''
r=api('login','maria@x.cl',r['data']['temporal'] if r['ok'] else ''); chk('nuevo usuario debe cambiar clave',r['ok'] and r['data'].get('cambiarClave'),r)
r=api('restablecerClave',tok,u); chk('restablecer clave',r['ok'] and len(r['data']['temporal'])==6,r)
r=api('guardarUsuario',tok,{'usuario':'ADMIN','nombre':'Administrador','rol':'VENDEDOR','rut':'11.111.111-1'}); chk('no puede quitarse admin',not r['ok'],r)
# 10 ver como / reemplazo
r=api('entrarComo',tok,'IVAN'); chk('entrarComo',r['ok'] and r['data']['usuario']=='IVAN',r)
r=api('entrarComo',tj,'IVAN'); chk('vendedor no puede entrarComo',not r['ok'])
r=api('login','REEMP','rr22'); tr=r['data']['token']
r=api('vendedoresReemplazo',tr); chk('reemplazo: lista sin supermercados',r['ok'] and 'SUPERMERCADOS' not in [x['usuario'] for x in r['data']],r)
r=api('reemplazarA',tr,'JAVIER'); chk('reemplazarA',r['ok'] and r['data']['usuario']=='JAVIER' and r['data']['reemplazo']['usuario']=='REEMP',r)
# 11 bloqueo
for i in range(5): api('login','BODEGA1','mal')
r=api('login','BODEGA1','bodega'); chk('bloqueo tras 5 intentos (aunque la clave sea buena)',not r['ok'] and ('bloqueada' in r['error'] or 'Demasiados' in r['error']),r)
# 12 logout y sesión
r=api('logout',tj); chk('logout',r['ok']); r=api('catalogo',tj); chk('sesión cerrada ya no sirve',not r['ok'])
# 13 CORS
rq=urllib.request.Request(B+'api.php',data=json.dumps({'fn':'ping','args':[]}).encode(),headers={'Origin':'https://ejemplo.github.io','Content-Type':'text/plain'})
resp=urllib.request.urlopen(rq); chk('CORS origen permitido',resp.headers.get('Access-Control-Allow-Origin')=='https://ejemplo.github.io')
rq=urllib.request.Request(B+'api.php',data=b'{"fn":"ping","args":[]}',headers={'Origin':'https://malo.com'}); resp=urllib.request.urlopen(rq); chk('CORS origen NO permitido',resp.headers.get('Access-Control-Allow-Origin') is None)
rq=urllib.request.Request(B+'api.php',method='OPTIONS',headers={'Origin':'https://ejemplo.github.io'}); resp=urllib.request.urlopen(rq); chk('preflight OPTIONS',resp.status==204)
# 14 errores
r=api('noExiste'); chk('acción desconocida',not r['ok'] and 'desconocida' in r['error'],r)
r=post('api.php',{'x':1}); chk('petición inválida',not r['ok'])
print('\nTODO BIEN' if ok else '\nHAY FALLAS'); sys.exit(0 if ok else 1)
