// Pruebas con datos ficticios: precios, editor y persistencia sin tocar producción.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const api = require('../producto-ajuste-lista-v1.js');
const json = v => JSON.parse(JSON.stringify(v));
function section(start,end){
  const a=html.indexOf(start), b=html.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a, start);
  return html.slice(a,b);
}

assert.equal(api.leerPct('-5,25'),-5.25);
assert.equal(api.leerPct('+5'),5);
assert.equal(api.leerPct('-100'),null);
assert.equal(api.leerPct('1000.01'),null);
assert.equal(api.leerPct('1e2'),null);
assert.equal(api.leerPct('5.333'),null);
assert.equal(api.leerPct(''),0);
assert.equal(api.calcular(api.desdeCosto(1000,20),5),1260);
assert.equal(api.calcular(1200,-5.25),1137);
assert.equal(api.calcular(123.45,5),129.62);
assert.equal(api.calcular(0.1,5),0.11);
assert.equal(api.referenciaActual(0.5,{pct:-50,referencia:1.01}),1);
assert.equal(api.referenciaActual(0.51,{pct:-50,referencia:1.01}),1.01);
assert.equal(api.normalizar({cli:{pct:-100,referencia:10}}).cli,undefined);

function input(value=''){
  const classes=new Set();
  return {value,readOnly:false,dataset:{},validity:{badInput:false},textContent:'',
    setAttribute(k,v){this[k]=v;},focus(){this.focused=true;},
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),
      toggle:(k,on)=>on?classes.add(k):classes.delete(k),contains:k=>classes.has(k)}};
}
const keys=['.mprod-pct-inp','.mprod-ajuste-inp','.mprod-redondeo-inp','.mprod-lista-price-inp','.mprod-lista-detail','.mprod-lista-unit'];
function row(){
  const fields=Object.fromEntries(keys.map(key=>[key,input()]));
  const r={fields,dataset:{},querySelector:key=>fields[key]};
  for(const i of Object.values(fields)) i.closest=()=>r;
  return r;
}
const state={rows:[],notifications:[],sent:[],gets:[]};
const config={cli:{nombre:'Clientes',pct:20},pat:{nombre:'Patagonia',pct:25},vip:{nombre:'VIP',pct:15}};
const cont={
  set innerHTML(html){state.rows=Array.from(html.matchAll(/class="mprod-lista-row"/g),row);},
  querySelectorAll:()=>state.rows
};
const fields={'mprod-listas-rows':cont,'mprod-precio-base':input(1000),
  'mprod-vende-por':input('unidad'),'mprod-auto-calc':{checked:true}};
const ctx=vm.createContext({
  ProductoAjusteLista:api, getListas:()=>config,getListasOrdenadas:()=>Object.entries(config),
  document:{getElementById:id=>fields[id]||null,querySelectorAll:()=>state.rows},
  showNotif:(...x)=>state.notifications.push(x), _mprodTab:tab=>{state.tab=tab;},
  _mprodCalcCaja(){},fM:n=>Number(n).toFixed(2),escHtml:s=>s,
  _sbEmpId:'empresa-ficticia',navigator:{onLine:true},window:{},
  _idbGet:async()=>null,_idbSet:async()=>null,_bumpCatVer(){},
  _sbGetRaw:async(t,q)=>{
    state.gets.push({t,q});
    if(t==='empresas')return [{cat_ver:'mock'}];
    if(state.faltaColumna&&q.includes('ajustes_precio_lista'))throw Error('column ajustes_precio_lista does not exist');
    return state.dbRows;
  },
  _productoUuidNuevo:()=> 'nuevo-ficticio',
  sbPost:async(t,body)=>{state.sent.push({t,body:json(body)});return [{id:body.id}];},
  sbPatch:async(t,where,body)=>{
    state.sent.push({t,where,body:json(body)});
    if(state.faltaColumna&&Object.hasOwn(body,'ajustes_precio_lista'))throw Error('column ajustes_precio_lista does not exist');
    return [{id:'producto-ficticio'}];
  }
});
vm.runInContext(section('var _mprodAjustesGuardados=','// Reescribir abrirModalProducto'),ctx);
vm.runInContext(section('function _prodIoCalcularListas(','function _analizarProdIO('),ctx);
vm.runInContext(section('async function _sbGetProductos(','function _productoUuidNuevo('),ctx);
vm.runInContext(section('async function _sbInsertProducto(','async function _sbGetUsuarios('),ctx);
const field=(id,k)=>state.rows.find(r=>r.dataset.lid===id).querySelector(k);
const final=id=>Number(field(id,'.mprod-lista-price-inp').value);
function adjust(id,v){const x=field(id,'.mprod-ajuste-inp');x.value=v;ctx._mprodEditarAjuste(x);}
function markup(id,v){const x=field(id,'.mprod-pct-inp');x.value=v;ctx._mprodEditarMarkup(x);}

async function uiAndPayload(){
  ctx._renderListasRows({cli:1200},1000);
  adjust('cli','5');
  assert.deepEqual(json(ctx._leerPreciosModal()).precios,{cli:1260,pat:0,vip:0},
    'ajustar una lista no activa otras listas que no tenían precio');
  ctx._renderListasRows({cli:1200,pat:1250,vip:1033.39},1000);
  adjust('cli','+5');
  assert.equal(final('cli'),1260);
  assert.equal(final('pat'),1250);
  assert.equal(final('vip'),1033.39);
  assert.equal(field('cli','.mprod-lista-price-inp').readOnly,true);
  assert.match(field('cli','.mprod-lista-detail').textContent,/Sin ajuste: \$1200\.00.*\+\$60\.00/);
  adjust('pat','-30');
  assert.equal(final('pat'),875);
  assert.match(field('pat','.mprod-lista-detail').textContent,/Debajo del costo: \$125\.00/);
  const first=json(ctx._leerPreciosModal());
  assert.deepEqual(first.precios,{cli:1260,pat:875,vip:1033.39});
  assert.deepEqual(first.ajustes,{cli:{pct:5,referencia:1200},pat:{pct:-30,referencia:1250}});
  // Simular lectura de Supabase y volver a abrir: no se acumula.
  state.dbRows=[{id:'p',precios:first.precios,precio_base:1000,ajustes_precio_lista:first.ajustes}];
  const fetched=(await ctx._sbGetProductos(true)).p;
  assert.deepEqual(json(fetched.ajustesPrecioLista),first.ajustes);
  ctx._renderListasRows(fetched.precios,fetched.precioBase,fetched.ajustesPrecioLista);
  assert.deepEqual(json(ctx._leerPreciosModal()),first);
  markup('cli',30);
  assert.equal(final('cli'),1365);
  assert.equal(final('pat'),875);
  assert.equal(final('vip'),1033.39);
  ctx.recalcularPrecio(state.rows[0]);
  assert.equal(final('cli'),1260);
  fields['mprod-precio-base'].value=2000;
  ctx.recalcularPrecios();
  assert.equal(final('cli'),2520);
  assert.equal(final('pat'),1750);
  fields['mprod-auto-calc'].checked=false;
  fields['mprod-precio-base'].value=3000;
  ctx.recalcularPrecios();
  assert.equal(final('cli'),2520);
  adjust('cli','0');
  assert.equal(final('cli'),2400);
  assert.equal(field('cli','.mprod-lista-price-inp').readOnly,false);
  const inputFinal=field('cli','.mprod-lista-price-inp');
  inputFinal.value='2401.49';ctx._mprodSyncPct(inputFinal);
  assert.equal(final('cli'),2401.49);
  assert.equal(ctx._leerPreciosModal().ajustes.cli,undefined);
  adjust('pat','20 y algo');
  assert.equal(ctx._leerPreciosModal(),null);
  assert.equal(state.tab,'precios');
  assert.ok(field('pat','.mprod-ajuste-inp').focused);
  adjust('pat','-30');

  const producto={precios:first.precios,precioClientes:1260,precioPatagonia:875,ajustesPrecioLista:first.ajustes};
  await ctx._sbPatchProducto('p',producto);
  assert.deepEqual(state.sent.at(-1),{t:'productos',where:'id=eq.p&empresa_id=eq.empresa-ficticia',
    body:{precio_clientes:1260,precio_patagonia:875,precios:first.precios,ajustes_precio_lista:first.ajustes}});
  await ctx._sbInsertProducto({nombre:'Prueba',...producto});
  assert.deepEqual(state.sent.at(-1).body.ajustes_precio_lista,first.ajustes);
  await ctx._sbPatchProducto('p',{ajustesPrecioLista:{}});
  assert.deepEqual(state.sent.at(-1).body.ajustes_precio_lista,{});
  const quita=api.normalizar(first.ajustes);
  api.representarFinal(quita,'cli',1100);
  assert.equal(api.calcular(quita.cli.referencia,quita.cli.pct),1100);
  assert.deepEqual(json(ctx._prodIoCalcularListas(2000,producto)),{
    precios:{cli:2520,pat:1750,vip:2300},precioClientes:2520,precioPatagonia:1750,
    ajustesPrecioLista:{cli:{pct:5,referencia:2400},pat:{pct:-30,referencia:2500}}
  });

  const sentBefore=state.sent.length;
  state.faltaColumna=true;
  state.dbRows=[{id:'p',precios:{cli:1200}}];
  assert.equal((await ctx._sbGetProductos(true)).p.ajustesPrecioLista,null);
  await assert.rejects(()=>ctx._sbPatchProducto('p',producto),/No se guardaron los cambios/);
  assert.equal(state.sent.length,sentBefore+1,'sin reintentar quitando el ajuste');
  await ctx._sbPatchProducto('p',{nombre:'Edición sin ajuste'});
  assert.equal(Object.hasOwn(state.sent.at(-1).body,'ajustes_precio_lista'),false);
}

async function migration(){
  const local=path.join(__dirname,'../../qa-tienda-pglite-20261126/package/dist/index.cjs');
  const {PGlite}=require(process.env.PGLITE_MODULE_DIR?path.join(process.env.PGLITE_MODULE_DIR,'dist/index.cjs'):
    fs.existsSync(local)?local:'@electric-sql/pglite');
  const db=new PGlite();
  const filename=fs.readdirSync(path.join(__dirname,'../supabase/migrations'))
    .find(p=>p.endsWith('_producto_ajustes_precio_lista.sql'));
  assert.ok(filename);
  const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations',filename),'utf8');
  try {
    await db.exec("create table public.productos (id int primary key, precios jsonb, precio_clientes numeric);"+
      "alter table public.productos enable row level security;"+
      "insert into public.productos values (1,'{\"cli\":1200}',1200);");
    await db.exec(sql);
    await db.exec(sql);
    const old=await db.query('select precios, ajustes_precio_lista from public.productos');
    assert.deepEqual(old.rows,[{precios:{cli:1200},ajustes_precio_lista:{}}]);
    await assert.rejects(()=>db.exec("update public.productos set ajustes_precio_lista='[]'"),/check constraint/);
    await db.query('update public.productos set precios=$1, precio_clientes=$2, ajustes_precio_lista=$3 where id=1',
      [{cli:1260},1260,{cli:{pct:5,referencia:1200}}]);
    const saved=await db.query('select precios, ajustes_precio_lista from public.productos');
    assert.deepEqual(saved.rows,[{precios:{cli:1260},ajustes_precio_lista:{cli:{pct:5,referencia:1200}}}]);
    const security=await db.query("select relrowsecurity from pg_class where oid='public.productos'::regclass");
    assert.equal(security.rows[0].relrowsecurity,true);
  } finally {await db.close();}
}

Promise.all([uiAndPayload(),migration()]).then(()=>{
  console.log('Ajustes por lista: recargos, descuentos, recálculo, deshacer, aislamiento entre listas y persistencia OK');
}).catch(e=>{console.error(e);process.exitCode=1;});
