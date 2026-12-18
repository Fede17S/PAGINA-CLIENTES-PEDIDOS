// Integración local: generador de la app + jsPDF real, sin datos ni servicios externos.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const path = require('node:path'), zlib = require('node:zlib');
const localPdf = ['../tmp/jspdf-2.5.1.umd.min.js','../../jspdf-2.5.1.umd.min.js']
  .map(p => path.resolve(__dirname, p)).find(p => fs.existsSync(p));
const { jsPDF } = require(process.env.JSPDF_MODULE || localPdf || 'jspdf');
const root = path.resolve(__dirname, '..');
const panel = fs.readFileSync(process.argv[2] || path.join(root, 'index.html'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'catalogo-pdf-v2.js'), 'utf8');
const dir = process.env.CATALOGO_PDF_QA_DIR || path.join(root, 'tmp', 'pdfs', 'catalogo-app-qa');
function fn(name) {
  let s = panel.indexOf('function ' + name + '(');
  assert.ok(s >= 0, name);
  if (panel.slice(s-6,s)==='async ') s-=6;
  if (name==='generarCatalogoPDF') return panel.slice(s,panel.indexOf('// ── PWA:',s));
  const rest=panel.slice(s), end=rest.indexOf('\n}');
  const line=rest.split('\n')[0];
  return line.trimEnd().endsWith('}') ? line : rest.slice(0,end+2);
}
const fns=['_tramosDe','_catTramosPDF','_catPrecio','_catOrdenar','_catListaNom','_pdfTxt',
  '_temporadaActual','_temporadaInfo','_dia0','_ofVigente','_ofAplicaLista','_listaIdDeNombre',
  '_ofPrecioLista','_catDibujarQR','generarCatalogoPDF'].map(fn).join('\n');
const qr = fs.readFileSync(path.join(root, 'qrcode-1.4.4.min.js'), 'utf8');
fs.mkdirSync(dir, {recursive:true});

function png(w,h,c) {
  function chunk(type,data) {
    const t=Buffer.from(type), s=Buffer.alloc(4), checksum=Buffer.alloc(4);
    let crc=-1;
    for(const b of [...t,...data]){
      crc^=b;
      for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    s.writeUInt32BE(data.length); checksum.writeUInt32BE((crc^-1)>>>0);
    return Buffer.concat([s,t,data,checksum]);
  }
  const head=Buffer.alloc(13), pix=Buffer.alloc((3*w+1)*h);
  head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=2;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=y*(w*3+1)+1+x*3, nx=x/w, ny=y/h;
    const sleeve=(nx>.1&&nx<.9&&ny>.12&&ny<.88);
    const label=(nx>.2&&nx<.8&&ny>.37&&ny<.66);
    const stripes=label&&((ny>.45&&ny<.49)||(ny>.55&&ny<.59))&&nx>.29&&nx<.71;
    pix.set(stripes?c:label?[253,247,220]:sleeve?c.map(v=>Math.min(255,Math.round(v+(nx-.5)*34))):[249,251,252],i);
  }
  return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(pix)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const imgTall = png(60,150,[30,123,109]), imgWide = png(165,60,[140,72,38]), imgSquare=png(112,112,[60,90,163]);
const fmt = new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const photoByCode = { A:imgTall, B:imgWide, C:imgSquare, D:'invalid-png-bytes', E:imgTall,
  F:imgWide, G:imgTall, H:imgSquare, I:imgWide, J:imgSquare, K:imgTall, L:imgWide, M:imgSquare };
const codesPromo = ['A','B','C','E','G','H','I','J','K','L','M'];
const testSeason = 'verano';
class TestDate extends Date {
  constructor(...a){ super(...(a.length?a:['2026-12-10T13:00:00-03:00'])); }
  static now(){return new TestDate().getTime();}
}

async function testPhotoEncoding(){
  for (const [w,h,wantedW,wantedH] of [[2400,1200,1100,550],[500,1500,367,1100],[90,90,90,90]]){
    const canvas={getContext:()=>({fillRect(){},drawImage:(img,x,y,dw,dh)=>{
      assert.deepEqual([x,y,dw,dh],[0,0,wantedW,wantedH]); assert.deepEqual([img.naturalWidth,img.naturalHeight],[w,h]);
    }}),toDataURL:()=> 'data:image/jpeg,ficticia'};
    class Image {
      constructor(){this.naturalWidth=w;this.naturalHeight=h;}
      set src(value){ assert.ok(value); this.onload(); }
    }
    const ctx=vm.createContext({Image,Math,setTimeout,clearTimeout,document:{createElement:()=>canvas}});
    vm.runInContext(fn('urlToBase64'),ctx);
    assert.equal(await ctx.urlToBase64('fixture://imagen/prueba'),'data:image/jpeg,ficticia');
    assert.deepEqual([canvas.width,canvas.height],[wantedW,wantedH]);
  }
}

async function run({ppp,lista='cli',estilo='moderno',badge=true, mode='si', preview=false,
  verify=true, large=false, promoText='Los precios por cantidad se aplican al alcanzar el mínimo de cada producto.'}){
  const elements=Object.create(null);
  for (const [id,value] of Object.entries({lista,orden:'cat',contacto:'WhatsApp · contacto de ejemplo',
    'tienda-url':'https://tienda.example/catalogo',ppp,'filtro-cat':'',notas:'Datos ficticios · Vista de control de diseño',
    estilo,leyenda:'Productos y precios para comercios', 'incluir-promos':mode,'promo-titulo':'Ofertas','promo-texto':promoText}))
    elements['cat-'+id]={value,style:{}};
  for (const [id,checked] of Object.entries({'sin-foto':false,'mostrar-caja':true,indice:true,'badge-of':badge,
    novedades:true,temporada:true,'mostrar-cod':true,'mostrar-stock':true,'solo-stock':false}))
    elements['cat-'+id]={checked,style:{}};
  for (const id of ['btn-gen-catalogo','btn-prev-catalogo','cat-progress','catprev-frame','catprev-info']) elements[id]={style:{}};
  const base={cat:'Almacén',activo:true,pCli:1200,pPat:1500,precios:{vip:1600},unidadesBulto:12,temporada:testSeason};
  const db = [
    {id:'A',n:'Alfa · Galletitas de avena y miel',precioPromo:900,cantPromo:12},
    {id:'B',n:'Beta · Té negro con especias',tramos:[{desde:6,precio:1000},{desde:24,precio:800}]},
    {id:'C',n:'Gamma · Granola con chocolate',ofertaActiva:true,ofertaTipo:'pct',ofertaPct:10},
    {id:'D',n:'Delta · Harina integral',cat:'Bebidas'},
    {id:'E',n:'Epsilon · Mix de frutos secos',vendePor:'peso',tramos:[{desde:2.5,precio:850}]},
    {id:'F',n:'Zeta · Café molido',precioPromo:500,cat:'Bebidas'},
    {id:'G',n:'Eta · Variedad de galletitas rellenas de chocolate, maní y naranja',
      tramos:Array.from({length:large?42:8},(_,i)=>({desde:(i+1)*10,precio:1200-i*19}))},
    {id:'H',n:'Theta · Aceite de oliva'},
    {id:'I',n:'Iota · Tostadas artesanales',precioPromo:1000,cantPromo:4},
    {id:'J',n:'Jota · Pasta seca de trigo',precioPromo:1050,cantPromo:5},
    {id:'K',n:'Kappa · Chocolate semiamargo',precioPromo:1000,cantPromo:6},
    {id:'L',n:'Lambda · Cacao amargo',precioPromo:960,cantPromo:3},
    {id:'M',n:'Mu · Mermelada de frutos rojos',precioPromo:1020,cantPromo:5},
    {id:'X',n:'No publicado',activo:false,tramos:[{desde:2,precio:100}]}]
    .map(p=>({...base,foto:'fixture://imagen/'+p.id,...p}));
  const prodData=Object.fromEntries(db.map(p=>[p.id,{...p,codigo:p.id,creadoEn:'2026-12-02T12:00:00-03:00'}]));
  prodData.H.tramos=[{desde:5,precio:950}];
  const before=JSON.stringify([db,prodData]);
  const logs=[],cards=[],media=[],photos=[],links=[],notifications=[]; let output, modal;
  function Instrumented(opts) {
    const d=new jsPDF(opts), text=d.text.bind(d), rect=d.roundedRect.bind(d), image=d.addImage.bind(d);
    const link=d.link.bind(d), page=()=>d.getCurrentPageInfo().pageNumber;
    d.text=function(t,x,y,o) {
      logs.push({page:page(),text:String(t),x,y,size:d.getFontSize(),width:d.getTextWidth(t),align:o?.align||'left'});
      return text(t,x,y,o);
    };
    d.roundedRect=function(x,y,w,h,a,b,s){
      if(w>46&&h>30&&s==='FD')cards.push({page:page(),x,y,w,h});
      if(w>46&&s==='F'&&a===2)media.push({page:page(),x,y,w,h});
      return rect(x,y,w,h,a,b,s);
    };
    d.addImage=function(data,format,x,y,w,h,...rest){
      const img=d.getImageProperties(data);
      photos.push({page:page(),ratio:img.width/img.height,x,y,w,h});
      return image(data,format,x,y,w,h,...rest);
    };
    d.link=function(x,y,w,h,o){links.push({page:page(),target:o.pageNumber});return link(x,y,w,h,o)};
    const save=d.output.bind(d);
    d.output=function(type){if (type==='bloburl') {output=d;return 'blob:pdf-test';}return save(type);};
    return d;
  }
  const ctx=vm.createContext({console,Intl,Date:TestDate,window:{jspdf:{jsPDF:Instrumented}},
    document:{getElementById:id=>elements[id]||null},dbStock:db,_prodData:prodData,
    stockData:Object.fromEntries(db.map(p=>[p.id,100])),
    empresaData:{nombre:'DistriMax · Catálogo de ejemplo',color:'#213985',logo:imgWide},
    _ctrlStockOn:()=>false,_sinStock:()=>false, fM:n=>fmt.format(n),
    getListasOrdenadas:()=>[['cli',{nombre:'Clientes'}],['pat',{nombre:'Patagonia'}],['vip',{nombre:'VIP'}]],
    urlToBase64:async url=>photoByCode[url.slice(-1)]||null,
    showNotif:(...a)=>notifications.push(a), _compartirPDF:d=>{output=d;}, abrirModal:id=>{modal=id;}});
  vm.runInContext(qr,ctx);
  vm.runInContext(renderer,ctx);
  vm.runInContext(fns,ctx);
  await ctx.generarCatalogoPDF(preview);
  assert.ok(output,JSON.stringify(notifications));
  assert.equal(JSON.stringify([db,prodData]),before,'generar no altera los productos ni promociones');
  assert.equal(elements['btn-gen-catalogo'].disabled,false);
  assert.ok(logs.some(t=>t.page===1&&t.text==='Comprá en la tienda'),'QR en portada');
  const n=[4,9].includes(Number(ppp))?Number(ppp):6;
  const sections=logs.filter(t=>t.x===12&&t.y===36&&t.size===23);
  const parts = count => preview ? [Math.min(n,count)] : Array.from({length:Math.ceil(count/n)},(_,i)=>Math.min(n,count-i*n));
  const expected=mode==='solo' ? {Ofertas:11} : {Ofertas:11,Novedades:13,VERANO:13,Almacén:11,Bebidas:2};
  if (mode==='no') delete expected.Ofertas;
  for(const [name,total] of Object.entries(expected)){
    const pp=sections.filter(t=>t.text===name).map(t=>cards.filter(c=>c.page===t.page));
    assert.deepEqual(pp.map(cc=>cc.length),parts(total),name+' debe usar '+n+' por página');
    for(const cc of pp){
      const col=n===9?3:2;
      assert.equal(new Set(cc.map(c=>c.x)).size,Math.min(cc.length,col));
      assert.equal(new Set(cc.map(c=>c.y)).size,Math.ceil(cc.length/col));
      assert.ok(cc.every(c=>c.y>=47&&c.y+c.h<=280.001));
    }
  }
  const extra = sections.filter(t=>t.text==='Tramos por cantidad').map(t=>t.page);
  assert.equal(extra.length,large?2:0);
  assert.equal(sections.filter(t=>!['Índice de categorías','Tramos por cantidad'].includes(t.text)).length,
    Object.values(expected).reduce((sum,count)=>sum+parts(count).length,0));
  if(mode!=='solo') assert.deepEqual(links.filter(l=>!extra.includes(l.target)).map(l=>l.target),
    ['Almacén','Bebidas'].map(name=>sections.find(s=>s.text===name).page));
  else assert.equal(links.length,0);
  assert.equal(output.getNumberOfPages(),new Set(logs.map(t=>t.page)).size);
  if(large){
    assert.equal(links.filter(l=>l.target===extra[0]).length,4,'cada aparición de la ficha enlaza al detalle');
    for(let j=1;j<=42;j++) assert.ok(logs.some(l=>extra.includes(l.page)&&l.text.startsWith('Desde '+j*10+' u.')));
  }
  assert.ok(photos.some(p=>p.page===1),'logo proporcional en portada');
  for (const p of photos) {
    assert.ok(Math.abs(p.w/p.h-p.ratio)<.00001, 'foto deformada '+JSON.stringify(p));
    if (p.page===1) continue;
    const b=media.find(m=>m.page===p.page&&p.x>=m.x&&p.x+p.w<=m.x+m.w&&p.y>=m.y&&p.y+p.h<=m.y+m.h);
    assert.ok(b,'foto queda contenida en su marco');
    assert.ok(Math.abs(p.x+p.w/2-b.x-b.w/2)<.001&&Math.abs(p.y+p.h/2-b.y-b.h/2)<.001,'foto centrada');
  }
  if(preview){
    assert.equal(modal,'catprev-modal');
    assert.match(elements['catprev-info'].textContent,new RegExp(n+' por página'));
    assert.equal(elements['catprev-frame'].src,'blob:pdf-test');
  }

  const contained = (t,c) => t.page===c.page&&t.x>=c.x&&t.x<=c.x+c.w&&t.y>=c.y&&t.y<c.y+c.h;
  if(verify&&!preview){
    for(const s of sections.filter(t=>t.text!=='Índice de categorías')){
      const pageCards=cards.filter(c=>c.page===s.page);
      const painted=photos.filter(p=>p.page===s.page).length;
      assert.ok(painted>0, 'la sección muestra fotos '+s.text);
      for(const c of pageCards){
        const t=logs.filter(t=>contained(t,c)), joined=t.map(r=>r.text).join('\n');
        const sku=t.find(r=>/^#[A-Z]$/.test(r.text))?.text.slice(1);
        assert.ok(sku,'toda tarjeta tiene código');
        assert.ok(sku!=='X');
        for(const l of t){
          const left=l.x-l.width*(l.align==='right'?1:l.align==='center'?.5:0);
          assert.ok(left>=c.x-0.02&&left+l.width<=c.x+c.w+.02,'texto fuera del ancho '+JSON.stringify(l));
          assert.ok(l.y<c.y+c.h-1,'texto cortado');
        }
        if(codesPromo.includes(sku)&&sku!=='C'){
          assert.match(joined,/POR CANTIDAD/);
          assert.match(joined,lista==='ambas'?/CLI:.*\nPAT:/:sku==='E'?/Por kg:/:/Unitario:/);
          assert.doesNotMatch(joined,/Antes:/);
        }
        if(sku==='A')assert.match(joined,/Desde 12 u\.: \$900,00 c\/u/);
        if(sku==='E')assert.match(joined,/Desde 2,5 kg: \$850,00\/kg/);
        if(sku==='G')for(let j=1;j<=8;j++)assert.ok(joined.includes('Desde '+j*10+' u.'),'falta un tramo');
        if(sku==='C'&&lista!=='ambas'){
          assert.match(joined,/Antes:/);
          assert.match(joined,/ c\/u/);
          assert.equal(joined.includes('OFERTA'),badge);
        }
        if(sku==='D')assert.match(joined,/Sin foto/);
        if(sku==='F')assert.doesNotMatch(joined,/\$500,00/);
      }
    }
  }
  if(verify&&!preview&&mode==='si'){
    const file=path.join(dir,'catalogo-'+n+'-'+lista+'-'+estilo+(badge?'':'-sinbadge')+'.pdf');
    fs.writeFileSync(file,Buffer.from(output.output('arraybuffer')));
  }
  console.log(n+' por página · '+lista+' · '+estilo+' · '+mode+(preview?' · preview':'')+' · '+output.getNumberOfPages()+' páginas OK');
}
(async()=>{
  assert.match(panel,/<option value="6" selected>6 \(2×3\)/);
  assert.match(panel,/src="catalogo-pdf-v2\.js\?v=20261210-1"/);
  assert.match(fs.readFileSync(path.join(root,'sw.js'),'utf8'),/catalogo-pdf-v2\.js\?v=20261210-1/);
  await testPhotoEncoding();
  for(const ppp of ['4', undefined, '9']) await run({ppp});
  await run({ppp:'9',lista:'ambas',estilo:'degradado',promoText:'Condiciones generales. '.repeat(24)});
  await run({ppp:'9',lista:'vip',estilo:'oscuro',badge:false});
  await run({ppp:'6',lista:'pat',estilo:'minimalista'});
  await run({ppp:'6',mode:'solo',verify:false});
  await run({ppp:'9',mode:'no',verify:false});
  await run({ppp:'9',large:true,verify:false});
  await run({ppp:'4',preview:true});
})().catch(e=>{console.error(e);process.exitCode=1;});
