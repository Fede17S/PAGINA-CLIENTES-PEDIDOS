/* Presentación de Reparto. No confirma entregas, pagos ni decisiones por sí sola. */
(function(w){
  'use strict';
  var d=document, get=function(id){return d.getElementById(id);}, root=get('mapa-entregas'), wrap=get('mapa-paradas');
  if(!root||!wrap)return;
  var sw=root.querySelector('.rp-mobile-switch'), top=root.querySelector('.rp-map-top'), bottom=root.querySelector('.rp-map-bottom');
  if(!sw||!top||!bottom)return;
  var leaflet=()=>w._mapaLeaflet, mobile=w.matchMedia('(max-width:760px)');
  var vistaMapa=false, filtro='', editor=null, guardando=false, renderKey='', foco=-1, expanded={}, watch=null, fresh=0, gpsError='', reloj=0;
  var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(s){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s];});};
  var m=function(n){return '$'+w.fM(n||0);};
  var orden=()=>w._mapaParadas||[], pick=()=>orden()[foco];
  function activa(){return root.classList.contains('active')&&d.visibilityState!=='hidden';}
  function visible(){return !mobile.matches||vistaMapa;}
  function key(p){return JSON.stringify([w._sbEmpId,w.empresaKey,w.currentUser&&w.currentUser.id,w._rutaMapaKey,p&&p.cliKey]);}
  function notify(s,t){if(w.showNotif)w.showNotif(s,t||'info');}
  function btn(a,t,css){return '<button type="button" class="btn '+(css||'btn-ghost')+'" data-rp="'+a+'">'+t+'</button>';}
  function nombre(c){return esc(c.nom||'Cliente');}
  function addr(p){return p.dir?esc(p.dir):p.pinGuardado?'Ubicación fijada en el mapa':'Sin dirección registrada';}
  function rejected(c){return c.rechazado===true;}
  function status(c,n){
    if(rejected(c))return w._rechazoDefinitivo(c)?['Rechazo confirmado','warn']:['Rechazo por revisar','warn'];
    if(!c.entregado)return ['Pendiente',''];
    return n.saldo>0?['Debe '+m(n.saldo),'warn']:['Entregado · cobrado','done'];
  }
  function nowSync(){
    var el=get('rp-sync'); if(!el)return;
    var base='empresas/'+w.empresaKey+'/rutas/'+w._rutaMapaKey+'/clientes/';
    var ops=(w._offlineQueue||[]).filter(function(op){return op&&!op.archivada&&op.data!==undefined&&(String(op.path||'').indexOf(base)===0||String(op.paradaCobro&&op.paradaCobro.path||'').indexOf(base)===0);});
    var stops=new Set(ops.map(function(op){return op.paradaCobro&&op.paradaCobro.path||op.path;})).size;
    el.classList.toggle('pending',!!stops||!navigator.onLine);
    el.textContent=stops?(stops===1?'1 parada por sincronizar':stops+' paradas por sincronizar'):navigator.onLine?'Con conexión':'Sin internet';
  }
  function describe(){
    var p=pick(), el=get('rp-map-label'), pos=w._mePosicion;
    if(!el)return;
    var text=!p?'Elegí una parada para verla en el mapa.':!p.hasCoords?p.cli.nom+' · Sin ubicación confirmada':p.cli.nom||'Parada seleccionada';
    if(p&&p.hasCoords&&watch!==null&&pos&&fresh&&Date.now()-fresh<30000){
      var km=w.getDistKm(pos.lat,pos.lng,p.lat,p.lng);
      if(Number.isFinite(km))text+=' · '+(km<1?Math.round(km*1000)+' m':km.toLocaleString('es-AR',{maximumFractionDigits:1})+' km')+' en línea recta';
    }
    if(gpsError)text+=' · '+gpsError;
    else if(watch!==null)text+=' · '+(fresh&&Date.now()-fresh<30000?'GPS en vivo':fresh?'Buscando GPS · última posición':'Buscando GPS');
    if(text!==el.textContent)el.textContent=text;
    get('rp-external').disabled=!p||!w._meDestino(p);
  }
  function updateMap(center){
    if(!visible()||!activa())return;
    if(!leaflet()&&w._initMapaBase)w._initMapaBase();
    var map=leaflet(),p=pick(); if(!map)return;
    map.invalidateSize({pan:false}); if(!center)return;
    if(p&&p.hasCoords){
      var pos=w._mePosicion;
      if(watch!==null&&fresh&&pos)map.fitBounds([[pos.lat,pos.lng],[p.lat,p.lng]],{padding:[26,26],maxZoom:17});
      else map.setView([p.lat,p.lng],16);
    }
  }
  function stopGPS(){
    if(watch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(watch);
    watch=null;fresh=0;
    var b=get('rp-follow');b.textContent='Seguir mi ubicación';b.setAttribute('aria-pressed','false');
  }
  function startGPS(){
    if(watch!==null){stopGPS();gpsError='';describe();return;}
    if(!activa()||!visible()||!navigator.geolocation){gpsError='GPS no disponible';describe();return;}
    var emp=w._sbEmpId, usuario=w.currentUser, b=get('rp-follow');
    gpsError='';
    try{
      watch=navigator.geolocation.watchPosition(function(pos){
        if(watch===null||emp!==w._sbEmpId||usuario!==w.currentUser||!activa()||!visible()){stopGPS();return;}
        var c=w._meCoordsValidas({lat:pos.coords.latitude,lng:pos.coords.longitude}); if(!c)return;
        var primera=!fresh; w._mePosicion=c;fresh=Date.now();gpsError='';
        if(w._agregarMarcadorPropio)w._agregarMarcadorPropio();
        var map=leaflet();
        if(primera){if(map&&(!pick()||!pick().hasCoords))map.setView([c.lat,c.lng],15);else updateMap(true);}
        else if(map&&map.getBounds&&!map.getBounds().pad(-0.12).contains([c.lat,c.lng]))map.panTo([c.lat,c.lng]);
        describe();
      },function(e){
        if(watch===null)return;
        gpsError=e&&e.code===1?'Permiso de ubicación desactivado':'GPS sin señal';
        if(e&&e.code===1)stopGPS();
        describe();
      },{enableHighAccuracy:true,maximumAge:4000,timeout:12000});
      b.textContent='Detener GPS';b.setAttribute('aria-pressed','true');
    }catch(e){gpsError='GPS no disponible';stopGPS();}
    describe();
  }
  function screen(map,center){
    vistaMapa=!!map;root.classList.toggle('rp-show-map',vistaMapa);
    get('rp-show-list').setAttribute('aria-pressed',String(!vistaMapa));get('rp-show-map').setAttribute('aria-pressed',String(vistaMapa));
    if(!visible())stopGPS();
    if(vistaMapa&&mobile.matches){var main=root.closest('.main');if(main)main.scrollTop=0;}
    if(visible())requestAnimationFrame(function(){updateMap(center);});
    describe();
  }
  function readEditor(){
    if(!editor)return;var ef=get('me-ef-'+editor.idx),tr=get('me-tr-'+editor.idx);
    if(ef&&tr){editor.ef=ef.value;editor.tr=tr.value;}
  }
  function inputOpen(i){
    if(guardando)return;
    var p=orden()[i];if(!p||i!==foco||rejected(p.cli))return;
    if(editor&&editor.key===key(p)){editor=null;render(orden());return;}
    var n=w._hrNums(p.cli);
    editor={key:key(p),idx:i,ef:n.ef?w.fM(n.ef):'',tr:n.tr?w.fM(n.tr):'',base:n.ef+'|'+n.tr+'|'+n.tot};
    render(orden());var ef=get('me-ef-'+i);if(ef)ef.focus({preventScroll:true});
  }
  async function save(i){
    var p=orden()[i];if(!p||!editor||editor.key!==key(p)||guardando||rejected(p.cli))return;
    var n=w._hrNums(p.cli);
    if(editor.base!==n.ef+'|'+n.tr+'|'+n.tot){notify('El cobro cambió. Cerrá el formulario y volvé a abrirlo para revisar los importes.','warn');return;}
    readEditor(); var draft=editor;
    var values=[draft.ef,draft.tr].map(function(v){return v.trim()?w._parseImporte(v):0;});
    if([draft.ef,draft.tr].some(function(v){return v.trim()&&!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(v.trim())&&!/^\d+\.\d{1,2}$/.test(v.trim());})||
       values.some(function(v){return !Number.isFinite(v)||v<0;})){notify('Revisá los importes del cobro.','warn');return;}
    guardando=true;var b=wrap.querySelector('[data-rp=save]');if(b)b.disabled=true;
    try{if(await w._meGuardarCobro(i)&&editor===draft)editor=null;}
    catch(e){notify('No se confirmó el cobro. Revisá el formulario antes de volver a intentar.','err');}
    finally{guardando=false;if(activa())render(orden());}
  }
  function disclosure(group,label,content){
    if(!content)return '';
    return '<details class="rp-disclosure" data-rp-group="'+group+'"'+(expanded[group]?' open':'')+'><summary>'+label+'</summary><div class="rp-menu-body">'+content+'</div></details>';
  }
  function editorHTML(i){
    return '<div class="me-cobro" aria-label="Registrar cobro">'+
      '<div class="me-cobro-row"><label for="me-ef-'+i+'">Efectivo</label><input id="me-ef-'+i+'" type="text" inputmode="decimal" value="'+esc(editor.ef)+'" placeholder="0"></div>'+
      '<div class="me-cobro-row"><label for="me-tr-'+i+'">Transferencia</label><input id="me-tr-'+i+'" type="text" inputmode="decimal" value="'+esc(editor.tr)+'" placeholder="0"></div>'+
      '<div class="rp-menu-body">'+btn('full-cash','Saldo en efectivo')+btn('full-bank','Saldo por transferencia')+btn('cancel-pay','Cancelar')+btn('save','Guardar cobro','btn-primary')+'</div></div>';
  }
  function render(rows){
    filtro=(get('mapa-buscar-parada')||{}).value||'';
    readEditor();
    var ruta=key(null);
    if(ruta!==renderKey){renderKey=ruta;editor=null;expanded={};}
    if(!rows.length){foco=-1;if(busqueda&&wrap.contains(busqueda))root.querySelector('.me-list-col').prepend(busqueda);wrap.innerHTML='<div class="me-empty">No hay paradas para mostrar.</div>';describe();return true;}
    var done=0,issues=0,missing=0;
    rows.forEach(function(p){if(rejected(p.cli))issues++;else if(p.cli.entregado)done++;if(!p.dir&&!p.pinGuardado)missing++;});
    get('ms-entregados').textContent=done+'/'+rows.length;
    get('ms-paradas').textContent=rows.length;
    var rk=w._rutaMapaKey, r=(w.rutasData||{})[rk], ms=get('ms-cobrar');
    if(ms&&r&&w.calcRuta)ms.textContent=m(w.calcRuta(r).saldo);
    foco=rows.findIndex(function(p){return w._meParadaElegidaKey!==null&&String(p.cliKey)===String(w._meParadaElegidaKey);});
    var suggested=foco<0;
    if(foco<0)foco=rows.findIndex(function(p){return !p.cli.entregado&&!rejected(p.cli);});
    var html='<div class="rp-card rp-row-between"><div><h3>'+esc(r&&(r.hrNum||r.nombre)||'Hoja actual')+'</h3><small>'+done+' de '+rows.length+' entregadas'+(issues?' · '+issues+' incidencias':'')+'</small></div><small class="rp-sync" id="rp-sync"></small></div>';
    var i=foco,p=rows[i];
    if(p){
      var c=p.cli,n=w._hrNums(c),stop=status(c,n), pendiente=!c.entregado&&!rejected(c), cobro=c.entregado&&!rejected(c)&&n.saldo>0;
      if(editor&&editor.key===key(p))editor.idx=i;
      var photos=Array.isArray(c.comprobantes)?c.comprobantes.length:Number(c.nComprobantes)||0;
      var pruebas=(c._remitoNum?btn('remito','Ver remito'):'')+
        (photos?btn('view-photo','Ver comprobante'+(photos>1?' ('+photos+')':'')):'')+
        btn('camera','Sacar foto')+btn('gallery','Elegir foto')+btn('sign',c.firma||c.tieneFirma||c.firmadoEn?'Ver firma':'Firma');
      var incident=btn('dev','Devolución / rotura / faltante')+(pendiente?btn('reject','Rechazar pedido')+btn('reschedule','Reprogramar'):'');
      html+='<article class="rp-card rp-current me-next"><div class="rp-row-between"><span class="rp-kicker">'+
        (suggested?'Próxima parada':'Parada elegida')+' · '+(i+1)+'</span><span class="rp-state '+stop[1]+'">'+stop[0]+'</span></div>'+
        '<h2>'+nombre(c)+'</h2><p class="rp-address">'+addr(p)+(c._remitoNum?' · Remito '+esc(c._remitoNum):'')+'</p>'+
        (rejected(c)&&c.motivoRechazo?'<p class="rp-reason">'+esc(c.motivoRechazo)+'</p>':'')+
        '<div class="rp-money rp-row-between"><span>'+(rejected(c)?'Importe original':c.entregado&&n.saldo<=0?'Cobrado':'Saldo del pedido')+'</span><b>'+m(rejected(c)?c.importe:c.entregado&&n.saldo<=0?n.pagado:Math.max(0,n.saldo))+'</b></div>'+
        '<div class="rp-primary">'+btn('map','Cómo llegar')+(pendiente?btn('deliver','Registrar entrega','btn-primary'):cobro?btn('pay','Registrar cobro','btn-primary'):'')+'</div>'+
        '<div class="rp-quick">'+(p.tel?'<a class="btn btn-ghost" href="tel:'+esc(w._meTel(p.tel))+'">Llamar</a>':'')+
        (pendiente&&n.saldo>0?btn('credit','Entregar sin pago'):'')+(pendiente?btn('pay','Registrar solo cobro'):'')+'</div>'+
        (editor&&editor.key===key(p)&&!rejected(c)?editorHTML(i):'')+
        disclosure('proof','Remito y pruebas',pruebas)+disclosure('incident','Informar problema'+(c.devoluciones&&c.devoluciones.length?' ('+c.devoluciones.length+')':''),incident)+'</article>';
    }else html+='<div class="rp-card"><h3>No quedan entregas pendientes</h3><small>Elegí una parada para revisar cobros o incidencias.</small></div>';
    html+='<section class="rp-card rp-history"><div class="rp-history-head rp-row-between"><h3>Recorrido</h3>'+btn('closeout','Cierre de reparto')+'</div><div id="rp-search-slot"></div>';
    rows.forEach(function(p,i){
      var st=status(p.cli,w._hrNums(p.cli));
      html+='<div class="parada-card" id="parada-'+i+'"><button type="button" class="rp-stop" data-rp="pick" data-idx="'+i+'" aria-pressed="'+(i===foco)+'"><span class="rp-num">'+(i+1)+'</span><span class="parada-nom rp-name">'+nombre(p.cli)+'</span><span class="rp-state '+st[1]+'">'+st[0]+'</span></button></div>';
    });
    if(missing)html+='<p class="rp-reason">'+missing+' parada'+(missing===1?' sin dirección registrada.':'s sin dirección registrada.')+'</p>';
    html+='<details class="rp-route-settings" data-rp-group="external"'+(expanded.external?' open':'')+'><summary>Opciones de navegación</summary>'+
      (w._meNavSelectorHTML?w._meNavSelectorHTML():'')+btn('full-route','Ruta completa en Google Maps')+'</details></section>';
    if(busqueda)busqueda.remove();
    wrap.innerHTML=html;
    if(busqueda)get('rp-search-slot').append(busqueda);
    w._filtrarParadas(filtro);nowSync();describe();return true;
  }
  root.addEventListener('toggle',function(e){if(e.target.dataset.rpGroup)expanded[e.target.dataset.rpGroup]=e.target.open;},true);
  function action(ev){
    var b=ev.target.closest('[data-rp]');if(!b||!root.contains(b))return;
    var a=b.dataset.rp,i=foco,p=pick();
    if(a==='closeout'){w._meCierreReparto();return;}
    if(a==='full-route'){w._meAbrirRutaCompleta();return;}
    if(a==='pick'){
      if(guardando)return;
      editor=null;expanded.proof=false;expanded.incident=false;
      w._meSeleccionarParada(Number(b.dataset.idx));return;
    }
    if(!p||guardando)return;
    if(a==='map'){screen(true,true);if(!p.hasCoords)notify('No hay coordenadas para esta parada. Revisá la dirección o usá el navegador externo.','warn');}
    else if(a==='deliver')w._meAbrirPago(i);
    else if(a==='credit')w._meEntregarSinPago(i);
    else if(a==='pay')inputOpen(i);
    else if(a==='cancel-pay'){editor=null;render(orden());}
    else if(a==='save')save(i);
    else if(a==='full-cash'||a==='full-bank'){w._mePagarTodo(i,a==='full-cash'?'ef':'tr');readEditor();}
    else if(a==='dev')w._devAbrir(i);
    else if(a==='reject')w._meRechazar(i);
    else if(a==='reschedule')w._meReprogramar(i);
    else if(a==='view-photo')w._meVerComprobante(i);
    else if(a==='camera'||a==='gallery')w._meFotoEntrega(i,a==='camera'?'camara':'galeria');
    else if(a==='sign')w._meFirmaEntrega(i);
    else if(a==='remito'&&p.cli._remitoNum)w.imprimirRemitoCli(w._rutaMapaKey,p.cliKey);
  }
  root.addEventListener('click',action);
  get('rp-show-list').onclick=function(){screen(false,false);};
  get('rp-show-map').onclick=function(){screen(true,false);};
  get('rp-follow').onclick=startGPS;
  get('rp-external').onclick=function(){if(pick())w._meNav(foco);};
  function monitor(){
    if(activa()){
      if(!reloj)reloj=setInterval(function(){nowSync();describe();},1800);
      if(!visible())stopGPS();
      sync();return;
    }
    stopGPS();gpsError='';if(reloj){clearInterval(reloj);reloj=0;}
  }
  function sync(){nowSync();describe();}
  new MutationObserver(monitor).observe(root,{attributes:true,attributeFilter:['class']});
  d.addEventListener('visibilitychange',monitor);
  w.addEventListener('online',sync);w.addEventListener('offline',sync);
  if(mobile.addEventListener)mobile.addEventListener('change',function(){monitor();updateMap(false);});
  root.classList.add('rp-v2');sw.hidden=top.hidden=bottom.hidden=false;
  var search=get('mapa-buscar-parada'),busqueda=search&&search.parentElement;
  if(busqueda)busqueda.classList.add('rp-filter');
  w.RepartoVista={render:render,enEdicion:function(){return activa()&&!!editor;},
    limpiarParada:function(){editor=null;foco=-1;expanded={};
      if(busqueda&&wrap.contains(busqueda))root.querySelector('.me-list-col').prepend(busqueda);
      describe();}};
  sync();
})(window);
