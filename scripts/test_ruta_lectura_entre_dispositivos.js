const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(process.argv[2] || 'index.html','utf8');
function bloque(inicio, fin){
  const a=html.indexOf(inicio), b=html.indexOf(fin,a+inicio.length);
  assert.ok(a>=0&&b>a,inicio);return html.slice(a,b);
}

(async()=>{
  let falla=false, carga=0, guardados=0, cambiando=false, eventos=[];
  const fila={id:'P',ruta_id:'R',nom:'Cliente QA',transferencia:0,efectivo:0};
  const ctx={navigator:{onLine:true},_sbEmpId:'EMP',empresaKey:'QA',_tabActual:'hoja',_revisionColaRutas:0,console:{warn(){}},
    _sbGetRaw:async (tabla)=>{
      if(tabla==='rutas')return [{id:'R',nombre:'HR QA'}];
      carga++;
      if(falla)throw Error('Failed to fetch');
      return [fila];
    },
    _sbCacheLoad:()=>[{...fila,transferencia:20000}],_sbCacheSave(){},
    _cargarRutasOffline:()=>({R:{clientes:{P:{transferencia:20000}}}}), _fusionarRutasOffline:(_base,local)=>local,
    _aplicarPendientesRutas:r=>r, _filtrarRutasParaUsuario:r=>r,_vistaTrabajoEnUso:()=>cambiando,
    _poblarFiltrosMesRuta(){},renderRutas(){},_guardarRutasOffline(){guardados++;}, setStatus:(...v)=>eventos.push(v)
  };
  ctx.window=ctx;ctx.fbGet=()=>ctx._sbGetRutas();vm.createContext(ctx);
  vm.runInContext(bloque('function _sbRutaClientesDesdeCache(', 'async function _sbInsertRuta(')+
    'var rutasData={},_rutasServidorPromise=null,_rutasUltimaCarga=0;'+
    bloque('function _cargarRutasServidorSeguras(', 'async function imprimirPedidosDeRuta('),ctx);

  // PC leyó el pedido antes de que el teléfono confirmara el cobro.
  await ctx.cargarRutasFirebase({silencioso:true});assert.equal(ctx.rutasData.R.clientes.P.transferencia,0);
  ctx._rutasUltimaCarga=0;fila.transferencia=115521.8;fila.entregado=true;
  falla=true;await ctx.cargarRutasFirebase({silencioso:true});
  assert.equal(carga,2,'Un error de red no prueba columnas viejas como si faltaran.');
  assert.equal(ctx._rutasUltimaCarga,0,'La copia vieja no se etiqueta actualizada.');
  assert.equal(ctx.rutasData.R.clientes.P.transferencia,0,'La lectura incompleta no reemplaza la vista por caché o una hoja vacía.');
  assert.equal(eventos.at(-1)[1],'err');assert.equal(guardados,1);
  falla=false;cambiando=true;await ctx.cargarRutasFirebase({silencioso:true});
  assert.equal(ctx.rutasData.R.clientes.P.transferencia,0,'Mientras se escribe no se redibuja.');
  cambiando=false;await ctx.cargarRutasFirebase({silencioso:true});
  assert.equal(ctx.rutasData.R.clientes.P.transferencia,115521.8);assert.equal(ctx.rutasData.R.clientes.P.entregado,true);
  assert.equal(eventos.at(-1)[1],'ok');

  // Una base vieja puede probar un SELECT compatible; un 403 no.
  let compatible=0;
  ctx._sbGetRaw=async tabla=>tabla==='rutas'?[{id:'R'}]:++compatible===1?Promise.reject(Object.assign(Error('column does not exist'),{code:'42703'})):[fila];
  assert.ok((await ctx._sbGetRutas()).R.clientes.P);assert.equal(compatible,2);
  ctx.navigator.onLine=false;assert.equal((await ctx._cargarRutasServidorSeguras()).R.clientes.P.transferencia,20000,'La caché sigue disponible trabajando offline.');
  console.log('HR: red cortada no confirma caché; al recuperarse muestra el cobro del otro equipo sin pisar una edición.');
})().catch(e=>{console.error(e);process.exitCode=1;});
