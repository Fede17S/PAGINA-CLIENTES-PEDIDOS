const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function parte(a,b){return html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+a.length));}
(async()=>{
 const data={uno:{id:'uuid',codigo:'012',nombre:'Dulce',activo:true},dos:{id:'2',nombre:'Baja',activo:false},tres:{id:'3',nombre:'Agotado',activo:true},cuatro:{id:'4',nombre:'Sin ficha',activo:true}};
 const memoria=new Map();const w={window:{},currentUser:{id:'V'},_sbEmpId:'QA',navigator:{onLine:true},getListasOrdenadas:()=>[],_ctrlStockOn:()=>true,
 _sbGetProductos:async()=>data,_sbGetRaw:async()=>[{codigo:'012',cantidad:2},{codigo:'2',cantidad:2},{codigo:'3',cantidad:0}],
 _idbSet:async(k,v)=>memoria.set(k,v),_idbGet:async k=>memoria.get(k),_sbCacheLoad:()=>null};
 vm.createContext(w);vm.runInContext([parte('var _cvProductos=','function _cvOfertaInfo'),parte('async function _cvAsegurarDatos','function _cvOnScroll'),
 parte('function _productosParaGrilla','function _prodImgFail'),parte('function _cvScanBuscarProducto','function _cvScanProcesar')].join('\n'),w);
 const ids=()=>Array.from(w._cvProductos.filter(w._cvDisponible),p=>p.id);let estado;
 const leer=()=>w._cvAsegurarDatos(e=>estado=e);
 await leer();assert.deepEqual(ids(),['012']);assert.equal(w._cvScanBuscarProducto('2'),null);assert.equal(w._cvScanBuscarProducto('012').id,'012');
 w._ctrlStockOn=()=>false;await leer();assert.deepEqual(ids(),['012','3','4']);
 w._ctrlStockOn=()=>true;memoria.set('productos_v4_QA',{data});w.navigator.onLine=false;
 await leer();assert.deepEqual(ids(),['012']);assert.match(estado,/Copia guardada/);
 w._sbEmpId='OTRA';await leer();assert.deepEqual(ids(),[]);assert.match(estado,/No hay/);
 w.navigator.onLine=true;w._sbGetProductos=async()=>({});await leer();assert.deepEqual(ids(),[]);
 w._sbGetProductos=()=>new Promise(r=>w.soltar=r);let aplicado=false;const tarde=w._cvAsegurarDatos(()=>aplicado=true);
 w.currentUser={id:'otro'};w.soltar(data);await tarde;assert.equal(aplicado,false);
 console.log('Catálogo: activos, agotados, sin ficha, escáner, empresa sin control, offline, catálogo vacío y cambio de sesión OK.');
})().catch(e=>{console.error(e);process.exitCode=1;});
