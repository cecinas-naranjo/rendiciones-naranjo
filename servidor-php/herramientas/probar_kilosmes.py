# v463: resumen mensual de la cuadratura de kilos (usa los datos que deja probar_bloque5.py: IVAN, 12-12-2026).
import json, urllib.request
B='http://127.0.0.1:8099/'
def api(fn,*a):
    r=urllib.request.Request(B+'api.php',data=json.dumps({'fn':fn,'args':list(a)}).encode(),headers={'Content-Type':'text/plain'})
    return json.loads(urllib.request.urlopen(r).read())
ok=True
def chk(n,c,x=''):
    global ok; print('OK   ' if c else 'FALLA',n,'' if c else x); ok&=bool(c)
tok=api('login','ADMIN','Clave2026')['data']['token']; tiv=api('login','IVAN','1234')['data']['token']
r=api('getKilosMes',tok,'2026-12'); d=r.get('data',{})
chk('responde',r['ok'],r)
iv=[v for v in d.get('vendedores',[]) if v['usuario']=='IVAN']
chk('IVAN aparece',len(iv)==1,d)
if iv:
    v=iv[0]
    chk('totales del mes = los del día (10 / 2 / 2,5 / 5,5)',v['salida']==10 and v['retorno']==2 and v['facturado']==2.5 and v['diferencia']==5.5,v)
    chk('diferencia en plata y faltante',v['pesos']==16500 and v['faltante']==16500 and v['sobrante']==0,v)
    chk('un día con diferencia sobre la tolerancia',v['nDias']==1 and v['nDifDias']==1,v)
    chk('detalle por día y por producto',len(v['dias'])==1 and v['dias'][0]['fecha']=='2026-12-12' and len(v['productos'])>=1,v)
chk('mes inválido se rechaza',not api('getKilosMes',tok,'diciembre')['ok'])
chk('vendedor no puede',not api('getKilosMes',tiv,'2026-12')['ok'])
chk('mes sin datos viene vacío',api('getKilosMes',tok,'2020-01')['data']['vendedores']==[])
print('TODO OK' if ok else 'HAY FALLAS')
