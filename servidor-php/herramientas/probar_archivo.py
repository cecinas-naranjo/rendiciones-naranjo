# Prueba del Excel de rendición (bloque archivos). Corre después de probar_bloque5.py.
import json, sqlite3, urllib.request, os, subprocess, glob
import openpyxl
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
F='2026-12-12'
r=api('vistaPreviaRendicion',tiv,F); chk('vendedor no genera archivo',not r['ok'])
api('reabrirRendicion',tok,F)
r=api('vistaPreviaRendicion',tok,F); chk('vistaPrevia devuelve enlace',r['ok'] and 'descargar.php' in r['data']['url'],r)
url=r['data']['url']
data=urllib.request.urlopen(url).read(); open('/tmp/prueba/b.xlsx','wb').write(data)
chk('descarga es un xlsx',data[:2]==b'PK',data[:50])
bad=urllib.request.Request(url.replace('&s=','&s=0'))
try: urllib.request.urlopen(bad); chk('firma mala rechazada',False)
except urllib.error.HTTPError as e: chk('firma mala rechazada',e.code==403)
wb=openpyxl.load_workbook('/tmp/prueba/b.xlsx'); nombres=wb.sheetnames
chk('hojas esperadas',{'RESUMEN','PROVEEDORES','CONSUMO','GASTOS','VENTA Y CREDITO','COBRANZA','IVAN'}<=set(nombres),nombres)
ws=wb['IVAN']; txt=[str(c.value) for row in ws.iter_rows() for c in row if c.value is not None]
chk('hoja IVAN con cuadratura y ventas',any('CUADRATURA' in t for t in txt) and any('EFECTIVO A ENTREGAR' in t for t in txt) and any('VENTAS DEL DÍA' in t for t in txt))
form=[c.value for row in ws.iter_rows() for c in row if isinstance(c.value,str) and c.value.startswith('=')]
chk('hay fórmulas',len(form)>20,len(form))
# recalcular con LibreOffice y comparar efectivo a entregar con el resumen
R=api('getResumen',tok,F)['data']; iv=[v for v in R['porVendedor'] if v['vendedor']=='IVAN'][0]
subprocess.run(['soffice','--headless','--convert-to','xlsx','--outdir','/tmp/prueba/rec','/tmp/prueba/b.xlsx'],capture_output=True,timeout=120)
wr=openpyxl.load_workbook('/tmp/prueba/rec/b.xlsx',data_only=True)['IVAN']
vals={}
for row in wr.iter_rows():
    for c in row:
        if isinstance(c.value,str) and c.value.startswith('EFECTIVO A ENTREGAR'): vals['ent']=wr.cell(c.row,4).value
        if isinstance(c.value,str) and c.value=='Venta contado': vals['cont']=wr.cell(c.row,4).value
        if isinstance(c.value,str) and c.value=='Venta documentada': vals['doc']=wr.cell(c.row,4).value
errs=[c.coordinate for ws2 in openpyxl.load_workbook('/tmp/prueba/rec/b.xlsx',data_only=True).worksheets for row in ws2.iter_rows() for c in row if isinstance(c.value,str) and c.value.startswith('#')]
chk('sin errores de fórmula',not errs,errs[:10])
chk('efectivo a entregar del Excel = servidor',vals.get('ent')==iv['efectivoEntregar'],(vals,iv['efectivoEntregar']))
chk('venta documentada = venta bruta',vals.get('doc')==iv['ventaDocs'],(vals,iv['ventaDocs']))
a=api('archivoRendicion',tok,F)['data']; chk('archivoRendicion informa borrador',a['url'] and not a['cerrada'],a)
# cierre
c=api('cerrarRendicion',tok,F,True); chk('cierra y genera definitivo',c['ok'] and c['data'].get('url') and 'aviso' not in c['data'],c)
chk('definitivo en carpeta AAAA/MM',os.path.isfile('/tmp/prueba/archivos/Rendiciones/2026/12 diciembre/Rendición 12-12-2026.xlsx'))
chk('borrador eliminado al cerrar',not glob.glob('/tmp/prueba/archivos/Rendiciones/Borradores/*12-12-2026*'))
a=api('archivoRendicion',tok,F)['data']; chk('archivoRendicion cerrada',a['cerrada'] and 't=D' in a['url'],a)
d=urllib.request.urlopen(a['url']).read(); chk('descarga definitivo',d[:2]==b'PK')
api('reabrirRendicion',tok,F)
print('TODO OK' if ok else 'HAY FALLAS')
