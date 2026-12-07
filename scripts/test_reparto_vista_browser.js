// La prueba usa el HTML y los handlers reales. La única cola vive en la página de prueba.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.CODEX_NODE_MODULES?path.join(process.env.CODEX_NODE_MODULES,'playwright'):'playwright');
const html=fs.readFileSync('index.html','utf8');
function cut(a,b){const s=html.indexOf(a),e=html.indexOf(b,s+1);assert(s>=0&&e>s,a);return html.slice(s,e);}
const css=Array.from(html.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/g),m=>m[0]).join('\n')+'<style>'+fs.readFileSync('reparto-vista-v2.css','utf8')+'</style>';
const markup=cut('<div id="mapa-entregas"','<div id="finanzas"').replace('section me-root','section me-root active')+
 '<div id="modal-entrega-pago"><span id="ep-cli-nom"></span><span id="ep-total"></span><input id="ep-ef"><input id="ep-tr"><span id="ep-resto"></span></div>';
const handlers=[
 cut('function _filtrarParadas(q)','function meDetectarGPS()'),
 cut('function _meCompletarCobro(','function _meInjectPagoInputs('),
 cut('async function _mePersistirParada(','async function _epSinPago('),
 cut('function _meSeleccionarParada(','function focusParada(')
].join('\n');
const fixture=`
var empresaKey='qa',_sbEmpId='empresa-test',currentUser={id:'qa-admin'},_rutaMapaKey='R',_meParadaElegidaKey=null,_meMarkerParada={},_offlineQueue=[];
var cliA={nom:'Almacén A',_remitoNum:'22',importe:200,efectivo:0,transferencia:0,pedidoId:'P-A'},
 cliB={nom:'Autoservicio B',importe:120,efectivo:35,transferencia:0,entregado:true,entregadoEn:'2026-12-01T11:00:00Z',pedidoId:'P-B'},
 cliC={nom:'Kiosco C',importe:50,rechazado:true,rechazoConfirmado:false,motivoRechazo:'Pendiente de revisión'};
var rutasData={R:{hrNum:'HR-QA',clientes:{A:cliA,B:cliB,C:cliC}}};
var _mapaParadas=[{cliKey:'A',cli:cliA,dir:'Calle Uno 34',hasCoords:false},{cliKey:'B',cli:cliB,dir:'Calle Dos 21',hasCoords:true,lat:-42.7,lng:-65},{cliKey:'C',cli:cliC,dir:'Calle Tres',hasCoords:false}];
var llamadas=[], queued=[], notice='', posPintadas=[], clears=[], gpsCb=null, online=true;
Object.defineProperty(navigator,'onLine',{get:()=>online});
Object.defineProperty(navigator,'geolocation',{value:{watchPosition(cb){gpsCb=cb;return 1},clearWatch(i){clears.push(i)}}});
function _parseImporte(v){return Number(String(v).replace(',','.'))||0}
function fM(n){return (+n).toFixed(2).replace('.',',')}
function _hrNums(c){var ef=c.efectivo||0,tr=c.transferencia||0;return {tot:c.importe,saldo:c.importe-ef-tr,pagado:ef+tr,ef:ef,tr:tr,ad:0}}
function calcRuta(){return {saldo:265}}
function _rechazoDefinitivo(c){return c.rechazado&&c.rechazoConfirmado}
function showNotif(t){notice=t}
function abrirModal(id){document.getElementById(id).classList.add('open')}
function cerrarModal(id){document.getElementById(id).classList.remove('open')}
async function _enqueueLote(ops){queued.push(...ops);_offlineQueue.push(...ops)}
function _meTel(v){return String(v)}
function _meDestino(p){return p.dir||''}
function _meCoordsValidas(p){return p}
function getDistKm(){return .22}
var _mePosicion=null,_mapaLeaflet={invalidateSize(){},setView(){},fitBounds(){}};
function _agregarMarcadorPropio(){posPintadas.push(_mePosicion)}
function _meCierreReparto(){llamadas.push(['cierre',_rutaMapaKey])}
function _meVerComprobante(i){llamadas.push(['comprobante',_mapaParadas[i].cliKey])}
function _meFotoEntrega(i,o){llamadas.push([o,_mapaParadas[i].cliKey])}
function _meFirmaEntrega(i){llamadas.push(['firma',_mapaParadas[i].cliKey])}
function _meReprogramar(i){llamadas.push(['reprogramar',_mapaParadas[i].cliKey])}
function _meRechazar(i){llamadas.push(['rechazo',_mapaParadas[i].cliKey])}
function _devAbrir(i){llamadas.push(['devolución',_mapaParadas[i].cliKey])}
function _meNav(i){llamadas.push(['externo',_mapaParadas[i].cliKey])}
function _meAbrirRutaCompleta(){llamadas.push(['ruta',_rutaMapaKey])}
function _meEntregarSinPago(i){llamadas.push(['fiado',_mapaParadas[i].cliKey])}
function imprimirRemitoCli(r,k){llamadas.push(['remito',k])}
function renderParadas(p){RepartoVista.render(p)}
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{for(const width of [360,1280]){
  const p=await browser.newPage({viewport:{width,height:860}});p.setDefaultTimeout(3500);await p.route('**/*',r=>r.abort());
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">'+css+'<div class="main">'+markup+'</div>');
  await p.addScriptTag({content:fixture+handlers+fs.readFileSync('reparto-vista-v2.js','utf8')+'\nrenderParadas(_mapaParadas)'});
  const button=t=>p.getByRole('button',{name:t,exact:true});
  const verify=()=>p.evaluate(()=>queued.map(o=>({path:o.path,data:o.data})));
  assert.equal(await p.locator('.rp-current h2').innerText(),'Almacén A');
  assert.equal(await p.locator('.me-map-wrap').isVisible(),width>760);
  await p.getByText('Informar problema',{exact:true}).click();
  await button('Devolución / rotura / faltante').click();await button('Rechazar pedido').click();await button('Reprogramar').click();
  await p.getByText('Remito y pruebas',{exact:true}).click();await button('Ver remito').click();await button('Sacar foto').click();await button('Firma').click();
  await button('Entregar sin pago').click();await button('Cierre de reparto').click();
  assert.equal((await verify()).length,0);
  assert.deepEqual(await p.evaluate(()=>llamadas),[['devolución','A'],['rechazo','A'],['reprogramar','A'],['remito','A'],['camara','A'],['firma','A'],['fiado','A'],['cierre','R']]);
  await button('Registrar entrega').click();
  await p.locator('#ep-ef').fill('200');await p.evaluate(()=>_epConfirmar());
  let ops=await verify();assert.equal(ops.length,2);assert.match(ops[0].path,/clientes\/A$/);assert.equal(ops[0].data.entregado,true);assert.match(ops[1].path,/backupPedidos\/P-A$/);
  await p.locator('#mapa-buscar-parada').fill('B');assert.equal(await p.locator('.rp-stop:visible').count(),1);
  await p.locator('#parada-1 button').click();await button('Registrar cobro').click();
  await p.locator('#me-tr-1').fill('85');await p.evaluate(()=>{online=false;window.dispatchEvent(new Event('offline'));});
  assert.equal(await p.evaluate(()=>RepartoVista.enEdicion()),true);
  await p.evaluate(()=>{online=true;_offlineQueue=[];window.dispatchEvent(new Event('online'));renderParadas(_mapaParadas);});
  assert.equal(await p.locator('#me-tr-1').inputValue(),'85');
  await button('Guardar cobro').click();await button('Guardar cobro').waitFor({state:'hidden'});
  ops=await verify();assert.equal(ops.length,3);assert.deepEqual(ops[2].data,{efectivo:35,transferencia:85,modo:'mixto'});
  assert.equal(await p.evaluate(()=>cliB.entregadoEn),'2026-12-01T11:00:00Z');
  assert.match(await p.locator('#rp-sync').innerText(),/1 parada por sincronizar/);
  await button('Cómo llegar').click();await button('Seguir mi ubicación').click();
  await p.evaluate(()=>gpsCb({coords:{latitude:-42.7,longitude:-65.001}}));
  assert.match(await p.locator('#rp-map-label').innerText(),/220 m en línea recta/);
  await button('Abrir navegador externo').click();
  assert.deepEqual(await p.evaluate(()=>llamadas.at(-1)),['externo','B']);
  await p.evaluate(()=>document.getElementById('mapa-entregas').classList.remove('active'));
  await p.waitForFunction(()=>clears.includes(1));
  assert.deepEqual(await p.evaluate(()=>_mapaParadas.map(p=>p.cliKey)),['A','B','C']);
  assert.deepEqual(errors,[]);await p.close();console.log(width+'px: Reparto, cobros reales contra cola ficticia, foco, mapa interno y GPS OK');
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
