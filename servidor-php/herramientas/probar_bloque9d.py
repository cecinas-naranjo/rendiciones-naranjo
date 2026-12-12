# Prueba del bloque 9d (fotos y comprobantes en el hosting).
import json, base64, urllib.request, urllib.parse, os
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
F='2027-04-01'
g=api('guardarMov',tiv,'GASTOS',F,{'concepto':'Peaje, norte','monto':3500})['data']; gid=g['id']
png=base64.b64encode(b'\x89PNG\r\n\x1a\nfake').decode()
r=api('subirAdjunto',tiv,{'tabla':'GASTOS','id':gid,'nombre':'foto.PNG','mimeType':'image/png','data':png}); chk('vendedor sube foto de su gasto',r['ok'] and r['data']['id'].startswith('L:') and r['data']['nombre'].endswith('.png') and ',' not in r['data']['nombre'],r)
fid=r['data']['id']; url=r['data']['url']
l=[x for x in api('listarMov',tiv,'GASTOS',F)['data'] if x['id']==gid][0]; chk('listarMov trae el adjunto con enlace firmado',len(l['adjuntos'])==1 and 'descargar.php?a=' in l['adjuntos'][0]['url'],l['adjuntos'])
d=urllib.request.urlopen(url); chk('descarga con enlace firmado',d.status==200 and d.headers['Content-Type']=='image/png' and d.read().startswith(b'\x89PNG'))
try: urllib.request.urlopen(url[:-3]+'aaa'); malo=False
except urllib.error.HTTPError as e: malo=e.code==403
chk('firma mala = 403',malo)
q=urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
try: urllib.request.urlopen(B+'descargar.php?a='+urllib.parse.quote('L:Li4vLi4vY29uZmlnLnBocA')+'&e=9999999999&s=x'); t=False
except urllib.error.HTTPError as e: t=e.code in (403,404)
chk('ruta fuera de Respaldos rechazada',t)
r=api('subirAdjunto',tiv,{'tabla':'GASTOS','id':gid,'nombre':'b.jpg','data':png}); chk('segunda foto con (2)',r['ok'] and '(2)' in r['data']['nombre'],r)
fid2=r['data']['id']
g2=api('guardarMov',tok,'GASTOS',F,{'concepto':'Ajeno','monto':100,'responsable':'JAVIER'})['data']
chk('otro vendedor no adjunta',not api('subirAdjunto',tiv,{'tabla':'GASTOS','id':g2['id'],'data':png})['ok'])
api('borrarMov',tok,'GASTOS',g2['id'])
chk('tabla no válida',not api('subirAdjunto',tiv,{'tabla':'USUARIOS','id':'1','data':png})['ok'])
chk('archivo vacío',not api('subirAdjunto',tiv,{'tabla':'GASTOS','id':gid,'data':''})['ok'])
chk('borrar adjunto',api('borrarAdjunto',tiv,'GASTOS',gid,fid)['ok'] and len([x for x in api('listarMov',tiv,'GASTOS',F)['data'] if x['id']==gid][0]['adjuntos'])==1)
chk('archivo borrado del disco',not os.path.exists(os.path.join('/tmp/prueba/archivos/Respaldos',base64.urlsafe_b64decode(fid[2:]+'==').decode())))
api('borrarAdjunto',tiv,'GASTOS',gid,fid2); api('borrarMov',tiv,'GASTOS',gid)
print('TODO OK' if ok else 'HAY FALLAS')
