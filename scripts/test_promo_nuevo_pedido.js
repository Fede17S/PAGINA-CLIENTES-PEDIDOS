// Usa funciones del panel real, con catálogo y almacenamiento de prueba.
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'index.html','utf8');
function part(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return src.slice(i,j);}
const funcs=[
 part('function _itBulto(', '// Modo caja/unidad del método'),
 part('var _pgModos =', '// ===== FINANZAS'),
 part('function _precioDe(', 'function _pgQtyDe('),
 part('function _pgSetCant(', '// === MODAL DEL CARRITO'),
 part('function _cartCalc(', 'function _famMinValidarPedido('),
 part('function _cartRecalcSub(', 'function _cartToggleDsc('),
 part('function _cartToggleOferta(', 'function _cartItemTipo('),
 part('function _cartDelta(', 'var dscGenRem'),
 part('function _itemsActivosPedido(', 'function _descuentosEfectivosPedido('),
 part('function _tramosDe(', 'function _mprodToggleOferta('),
 part('function csConfirmar(', '// Compatibility alias'),
 part('async function _prepararPedidoSinPdf(', 'window.addEventListener("pagehide"')
].join('\n');
const vela={id:'A0372',n:'Velas de Cera Pack x 5',pCli:6774.67,pPat:6000,unidadVenta:'ambos',unidadesBulto:5,unidadBulto:'paquete',precioPromo:6387.89,cantPromo:5,tramos:[{desde:10,precio:6000},{desde:5,precio:6387.89}]};
const env={
 dbStock:[vela],ordenes:{ped:[]},dscGen:{ped:null},tipoLista:{ped:'Clientes'},itemSel:{ped:null},_modoCaja:{ped:false},
 _csT:'ped',_csQ:{},_cartDscOpen:-1,_pedidoCaptura:null,_pedidoBorradorId:'qa',currentUser:{id:'QA'},
 _pedPuedeAgregar:()=>true,_stkPuedeCantidad:(_id,n)=>n<=100,_minCompraPedidoProd:()=>1,
 _stkCantEnItems:(ls,id)=>ls.filter(i=>String(i.id)===String(id)).reduce((s,i)=>s+i.c,0),
 _ofPrecioLista:p=>p.ofPrecio||null,_renderCartModal(){},_renderCajaToggle(){},_pgRender(){},
 getListasOrdenadas:()=>[],fM:String,showNotif(){},csCerrar(){},
 _pedidoLocalScope:()=>'qa',_pedidoRestaurarBorrador(){},_pedidoGuardarBorrador:()=>true,
 _pedConfirmarDescuentosFuertes:async()=>true,
 _confirmar:async()=>assert.fail('La promo de Nuevo Pedido es automática'),
};
const fields={'cant-ped':{value:'1'},'bus-ped':{value:'',focus(){}}};
env.document={getElementById:id=>fields[id]||null};
env._pedidoFormulario=()=>({items:env.ordenes.ped,lista:env.tipoLista.ped,descuento:env.dscGen.ped,clienteId:'QA',clienteNom:'QA',obs:''});
env._mostrarPopupTipoComprobante=item=>{env.snapshot=item};
const c=vm.createContext(env);
vm.runInContext(funcs+'\nfunction renderItems(t){if(t==="ped")_cartRevalidarPromos()}',c);
const lines=()=>env.ordenes.ped;
const close=(val,expected)=>assert.ok(Math.abs(val-expected)<1e-7,`${val} != ${expected}`);
const reset=()=>{ env.ordenes.ped=[]; env.tipoLista.ped='Clientes'; delete vela.ofPrecio; delete vela.precioCaja; };
const mayor=()=>lines().find(x=>x._esCaja);
const menor=()=>lines().find(x=>!x._esCaja);
const modo=m=>c._pgModos[vela.id]=m;
(async()=>{
 // Caso real: un paquete x5 ya alcanza cinco unidades, aunque el control marque un paquete.
 modo('caja');c._pgDelta(vela.id,1);assert.equal(mayor().c,5);assert.equal(mayor()._ub,5);
 close(mayor().p,6387.89);close(mayor().sub,31939.45);assert.equal(mayor().promoAplicada,true);
 await c._prepararPedidoSinPdf();
 close(env.snapshot.total,31939.45);close(env.snapshot.descuentos.ahorroPromos,1933.90);
 const final=env.snapshot.items[0];assert.equal(final._promoCantidadV2,true);assert.equal(final.promoAplicada,true);assert.equal(final.c,5);
 c._cartDelta(0,1);assert.equal(mayor().c,10);close(mayor().p,6000);
 c._cartDelta(0,-1);assert.equal(mayor().c,5);close(mayor().p,6387.89);
 assert.equal(final.p,6387.89,'Cambios posteriores no alteran el pedido preparado');
 c._pgSetCant(vela.id,'2');close(mayor().sub,60000);
 c._pgSetCant(vela.id,'0');assert.equal(lines().length,0);
 // Unitario, mínimo exacto, resto al bajar, y descuentos manuales.
 modo('unidad');c._pgSetCant(vela.id,'4');assert.equal(menor().p,6774.67);
 menor().disc={tipo:'%',valor:10};c._pgDelta(vela.id,1);close(menor().sub,31939.45*0.9);
 c._pgDelta(vela.id,-1);assert.equal(menor().p,6774.67);assert.ok(!menor().promoAplicada);
 // Mixto: el umbral se cuenta por SKU, pero no se fusionan presentaciones.
 reset();vela.tramos=[{desde:6,precio:6387.89}];modo('caja');c._pgDelta(vela.id,1);assert.equal(mayor().p,6774.67);
 modo('unidad');c._pgDelta(vela.id,1);assert.equal(lines().length,2);assert.equal(mayor().promoAplicada,true);assert.equal(menor().promoAplicada,true);
 c._cartDel(1);assert.ok(!mayor().promoAplicada);assert.equal(mayor().p,6774.67);
 // No empeorar un precio de caja especial ni dividir una promo más cara.
 reset();vela.tramos=[{desde:5,precio:6387.89}];vela.precioCaja=27500;
 modo('caja');c._pgDelta(vela.id,1);assert.equal(mayor().sub,27500);assert.ok(!mayor().promoAplicada);
 vela.tramos=[{desde:5,precio:30000}];c._cartRevalidarPromos();assert.equal(mayor().p,5500);assert.ok(!mayor().promoAplicada);
 // Precio fijo elegido conserva prioridad. Al quitarlo se reevalúa la promo.
 reset();vela.tramos=[{desde:5,precio:6387.89}];vela.ofPrecio=6200;
 modo('unidad');c._pgSetCant(vela.id,'5');assert.equal(menor().p,6200);assert.ok(!menor().promoAplicada);
 c._cartToggleOferta(0);close(menor().p,6387.89);assert.ok(menor().promoAplicada);
 // Camino clásico, catálogo rápido, listas más baratas y formato legado.
 reset();vela.tramos=null;env.itemSel.ped={...vela,pre:vela.pCli};env._modoCaja.ped=true;
 await c.agregar('ped');assert.equal(mayor().c,5);close(mayor().p,6387.89);
 vela.unidadVenta='bulto';env._csQ={A0372:1};c.csConfirmar();assert.equal(mayor().c,10);
 env.tipoLista.ped='Patagonia';c._cartRevalidarPromos();assert.equal(mayor().p,6000);assert.ok(!mayor().promoAplicada);
 const copia={...final};vela.tramos=[{desde:5,precio:6000}];c._completarPromoItemPedido(copia,'Patagonia');
 assert.deepEqual(copia,{...final},'Backup respeta el precio capturado y no reinterpreta tramos actuales');
 console.log('Nuevo Pedido: paquete x5 $31.939,45, unidades, mixto, quitar promo, precio de caja, oferta, clásico, catálogo y snapshot OK');
})().catch(e=>{console.error(e);process.exitCode=1});
