const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(process.argv[2] || 'index.html', 'utf8');
const avisos = fs.readFileSync('sync-avisos-v1.js', 'utf8');

function bloque(inicio, fin) {
  const i = html.indexOf(inicio), j = html.indexOf(fin, i + inicio.length);
  assert.ok(i >= 0 && j > i, inicio);
  return html.slice(i, j);
}
const path = (parada, ruta = 'R49') => `empresas/QA/rutas/${ruta}/clientes/${parada}`;
const fk = Object.assign(new Error('update or delete on table "ruta_clientes" violates foreign key constraint "cobranza_avisos_v1_ruta_cliente_id_fkey"'), {
  code:'23503', status:409, endpoint:'/rest/v1/rpc/ruta_clientes_quitar_seguro'
});
const pago = (id, parada, pedido, monto, ruta) => ({id, path:path(parada, ruta), method:'PATCH', verificarFila:true,
  data:{transferencia:monto, entregado:true}, paradaCobro:{path:path(parada, ruta), pedido}});
const backup = (id, parada, pedido, ruta) => ({id, path:`empresas/QA/backupPedidos/${pedido}`, method:'PATCH', verificarFila:true,
  data:{estado:'entregado'}, paradaCobro:{path:path(parada, ruta), pedido}});
const baja = () => ({id:'baja', path:path('A'), method:'DELETE', data:null});

function harness() {
  const writes=[], timers=[], messages=[], persisted=[], state={}, ctx={
    window:null, navigator:{onLine:true}, _sbEmpId:'EMP', empresaKey:'QA', currentUser:{id:'A',role:'admin'},
    console:{warn(){}}, document:{getElementById:id=>id==='sync-avisos-modal'?{}:null},
    _offlineQueue:[], _revisionColaRutas:0, _syncRetryTimer:null, _isSyncing:false,
    _fbPathParse:s=>s.split('/').filter(Boolean), _esIdRutaLocal:s=>/^(?:op_|local_)/i.test(s),
    _clonarRutasServidor:structuredClone, _rutaPendienteAsegurar:(out,rk)=>out[rk],
    _aplicarPatchClientePendiente:(cli,data)=>({...cli,...data}),
    _updateBanner(){}, _showSyncing(){}, _guardarRutasOffline(){}, _refrescarRutasEntreDispositivos(){},
    _programarGuardarRutasOffline(){}, renderRutas(){}, showNotif:s=>messages.push(s),
    _saveQueue(){persisted.push(ctx._offlineQueue.map(o=>o.id));return true;},
    clearTimeout(){}, setTimeout(fn,ms){timers.push({fn,ms});return timers.length;},
    fbPatch:async (path,data)=>{writes.push(path);Object.assign(state,{[path]:data});return [{id:'guardado'}];},
    fbDel:async path=>{writes.push(path);throw fk;},
    _hrNums:c=>({pagado:+(c.transferencia||0),excluido:0}), _confirmar:async()=>true,
    _sbQuitarRutaClientes:async()=>{throw fk;}, _rutaSelected:{}, _rutaSelectMode:{}, clienteAbierto:{}, rutasData:{}
  };
  ctx.window=ctx;vm.createContext(ctx);
  vm.runInContext([
    bloque('function _aplicarPendientesRutas(', '// Compatibilidad con llamadas antiguas.'),
    bloque('async function _replayOfflineOp(', '/* ─ Banner ─ */'),
    bloque('function _motivoBajaParada(', 'async function _rutaReasignar('),
    bloque('async function borrarClienteRuta(', '// MOVER CLIENTE'),
    avisos
  ].join('\n'),ctx);
  return {ctx,writes,timers,messages,persisted,state};
}

(async()=>{
  const h=harness(), w=h.ctx;
  const server={R49:{clientes:{A:{transferencia:38820}, B:{transferencia:0}}}};
  w._offlineQueue=[baja(),pago('mismo','A','P1',0),backup('bk-mismo','A','P1'),
    pago('cobro','B','P2',115521.8),backup('bk-cobro','B','P2')];
  await w._syncQueue();
  assert.deepEqual(h.writes,[path('A'),path('B'),'empresas/QA/backupPedidos/P2']);
  assert.deepEqual(h.persisted.at(-1),['baja','mismo','bk-mismo']);
  assert.equal(w._offlineQueue[0].errorDetalle.codigo,'23503');
  assert.equal(h.state[path('B')].transferencia,115521.8);
  assert.equal(w._aplicarPendientesRutas(server,{}).R49.clientes.A.transferencia,38820,'El DELETE fallido no oculta la parada ni pisa el pago confirmado con una operación dependiente.');
  await w._syncQueue();
  assert.equal(h.writes.length,3,'No se reintenta el DELETE ni el cobro dependiente.');
  await w.SyncAvisos.reintentar('baja');
  assert.match(h.messages.at(-1),/no se puede repetir/);

  const red=harness();red.ctx._offlineQueue=[baja(),pago('cobro','B','P2',115521.8),backup('bk-cobro','B','P2')];
  const patch=red.ctx.fbPatch;let sinAck=true;
  red.ctx.fbPatch=async (...args)=>sinAck?[]:patch(...args);
  await red.ctx._syncQueue();
  assert.deepEqual(Array.from(red.ctx._offlineQueue,o=>o.id),['baja','cobro','bk-cobro']);
  assert.ok(red.timers.some(t=>t.ms===12000),'Se reintenta el cobro independiente sin ACK, no la baja.');
  sinAck=false;await red.ctx._syncQueue();assert.deepEqual(red.writes,[path('A'),path('B'),'empresas/QA/backupPedidos/P2']);

  const move=harness();const op={id:'mov',method:'ROUTE_MOVE',data:{src:'R49',dst:'INEXISTENTE',srcCli:'local_A',cli:{pedidoId:'P1'}}};
  const me=Object.assign(new Error('violates foreign key constraint "ruta_clientes_ruta_id_fkey"'),{code:'23503',status:409});
  move.ctx._moverRutaClienteServidor=async()=>{throw me;};
  move.ctx._offlineQueue=[op,pago('mismo-pedido','K','P1',12,'R50'),pago('misma-ruta','B','P2',20,'R49'),pago('otro','C','P3',30,'R50')];
  await move.ctx._syncQueue();assert.deepEqual(move.writes,[path('C','R50')]);
  move.ctx._offlineQueue.push({id:'rpc',method:'RPC',path:'operacion-sin-alcance'},pago('posterior','D','P4',40,'R51'));
  await move.ctx._syncQueue();assert.deepEqual(move.writes,[path('C','R50')],'No se adelanta un cobro sobre una operación desconocida.');

  const rechazo=harness();
  rechazo.ctx.RepartoRevision={solicitar:async()=>{throw Object.assign(Error('REVISION_PEDIDO_CON_COBROS'),{code:'P0001',status:400});}};
  rechazo.ctx._offlineQueue=[{id:'rech',method:'REPARTO_REPORTE',path:path('A'),data:{rutaId:'R49',cliId:'A',datos:{id:'qa'}}},pago('otro','B','P2',30)];
  await rechazo.ctx._syncQueue();assert.deepEqual(rechazo.writes,[path('B')]);
  assert.ok(!rechazo.ctx._aplicarPendientesRutas(server,{}).R49.clientes.A.rechazado,'No exhibir un rechazo rechazado por el servidor.');

  const ui=harness();ui.ctx.rutasData=structuredClone(server);
  // Parada con pago nunca dispara la baja. Si la FK falla en otra parada,
  // no ocultarla, no encolarla ni declarar éxito.
  let quitadas=0;ui.ctx._sbQuitarRutaClientes=async()=>{quitadas++;throw fk;};
  await ui.ctx.borrarClienteRuta('R49','A','QA');assert.equal(quitadas,0);
  await ui.ctx.borrarClienteRuta('R49','B','QA');assert.equal(quitadas,1);
  assert.match(ui.messages.at(-1),/cobranza vinculado/);
  assert.ok(ui.ctx.rutasData.R49.clientes.B);assert.equal(ui.ctx._offlineQueue.length,0);
  ui.ctx._rutaSelected.R49=new Set(['B']);
  await ui.ctx._rutaEliminarSeleccionados('R49');assert.equal(quitadas,2);assert.equal(ui.ctx._rutaSelected.R49.size,1);
  ui.ctx.navigator.onLine=false;await ui.ctx.borrarClienteRuta('R49','B','QA');assert.equal(quitadas,2);
  ui.ctx.navigator.onLine=true;ui.ctx._sbQuitarRutaClientes=async()=>({ok:true,borrados:1});
  await ui.ctx._rutaEliminarSeleccionados('R49');assert.equal(ui.ctx.rutasData.R49.clientes.B,undefined);

  console.log('HR: FK de cobranza, pausa localizada, orden por parada, ACK, historial y baja sin falsos éxitos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
