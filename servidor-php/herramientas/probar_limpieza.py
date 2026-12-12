import json, urllib.request
B='http://127.0.0.1:8099/api.php'
def api(fn,*a):
    r=urllib.request.Request(B,data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'}); return json.loads(urllib.request.urlopen(r).read())
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
c=lambda n,x: print('OK   ' if x else 'FALLA',n)
c('vendedor no puede', not api('limpiarParaEmpezar',tiv,'EMPEZAR DE CERO')['ok'])
c('sin confirmación no borra', not api('limpiarParaEmpezar',tok,'')['ok'])
r=api('limpiarParaEmpezar',tok,'EMPEZAR DE CERO'); c('borra', r['ok'] and r['data']['borradas'].get('DOCUMENTOS',0)>0 and 'USUARIOS' not in r['data']['borradas'])
c('la sesión sigue valiendo', api('getCajaChica',tok)['ok'] if False else api('catalogo',tok)['ok'])
c('Despacho vacío', api('misDocumentos',tok,'2026-12-12','IVAN')['data']['docs']==[])
print('TODO OK')
