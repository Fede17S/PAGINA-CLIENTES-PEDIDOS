// Usa el generador e importador reales. Los datos y cualquier escritura son ficticios.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const api=require('../producto-ajuste-lista-v1.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const p1='10000000-0000-4000-8000-000000000001',p2='10000000-0000-4000-8000-000000000002',
  p3='10000000-0000-4000-8000-000000000003';
const listas={cli:{nombre:'Clientes',pct:20},pat:{nombre:'Patagonia',pct:25},'vip-1':{nombre:'VIP',pct:15}};
const base={
  [p1]:{id:p1,codigo:'0001',nombre:'Galletas QA',categoria:'Almacén',proveedorId:'proveedor-a',
    precioBase:1000,precioClientes:1300,precioPatagonia:1250,precios:{cli:1300,pat:1250,'vip-1':1150},
    ajustesPrecioLista:{cli:{pct:5,referencia:1200,redondeo:100}},activo:true},
  [p2]:{id:p2,codigo:'0002',nombre:'Té QA',categoria:'Bebidas',proveedorId:'proveedor-a',
    precioBase:900,precioClientes:1080,precioPatagonia:1125,precios:{cli:1080,pat:1125},activo:true},
  [p3]:{id:p3,codigo:'0003',nombre:'Cacao QA',categoria:'Almacén',proveedorId:'proveedor-a',
    precioBase:800,precioClientes:960,precioPatagonia:1000,precios:{cli:960,pat:1000},activo:false}
};
const copy=o=>JSON.parse(JSON.stringify(o));
let fuente=copy(base),avisos=[],writes=[];
const applyBtn={disabled:false,style:{}};
const fake={
  document:{getElementById:id=>id==='btn-importar-prod-csv'?applyBtn:null},
  _sbEmpId:'empresa-qa',_prodData:copy(fuente),_famPortadas:{},
  getListas:()=>listas,getListasOrdenadas:()=>Object.entries(listas),
  _sbGetProductos:async()=>copy(fuente),
  sbGet:async()=>[],
  _sbPatchProducto:async(id,patch)=>{writes.push([id,copy(patch)]);Object.assign(fuente[id],copy(patch));},
  _sbInsertProducto:async()=>{throw Error('No dar de alta productos en el caso de edición');},
  _sincronizarDbStock(){},renderProductos(){},showNotif:(...x)=>avisos.push(x),
  ProductoAjusteLista:api, console, escHtml:s=>String(s),_fmt:n=>'$'+n
};
const pkg=path.resolve(__dirname,'../../qa-precios-xlsx-20261218/package/dist/xlsx.full.min.js');
const xlsx=process.env.XLSX_QA_MODULE|| (fs.existsSync(pkg)?pkg:null);
if(xlsx)fake.XLSX=require(xlsx);
const ctx=vm.createContext(fake);
const i=html.indexOf('var PROD_IO_COLUMNS ='),j=html.indexOf('// ══ MIS VENTAS',i);
assert.ok(i>=0&&j>i);
vm.runInContext(html.slice(i,j),ctx);

const codes=(m,prefix)=>m[0].findIndex(v=>String(v).startsWith(prefix));
function edited(m,fn){const out=copy(m);fn(out[0],out[1],out);return out;}
async function plan(m){
  await ctx._cargarProdIOMatriz(m,'QA.xlsx');
  return copy(ctx._prodCsvRows);
}
function one(m,change){
  return edited([m[0],m[1]],(header,row)=>Object.entries(change).forEach(([prefix,v])=>{
    const n=codes([header],prefix);assert.ok(n>=0,prefix);row[n]=v;
  }));
}

(async()=>{
  assert.equal(api.calcular(1200,5,100),1300);
  assert.equal(api.calcular(1260,0,10),1260);
  assert.equal(api.calcular(25,0,100),100,'no permitir bajar a cero por redondeo');
  assert.equal(api.calcular(1249.99,0,100),1200);
  assert.equal(api.calcular(1250,0,100),1300,'en el punto medio redondea arriba');
  assert.equal(api.leerRedondeo('10,00'),10);
  assert.equal(api.leerRedondeo('10,50'),null);
  const ref=api.editarRegla(1300,{pct:5,referencia:1200,redondeo:100},{pct:0,paso:0});
  assert.deepEqual(ref,{cambio:true,ref:1200,final:1200,regla:null});
  assert.equal(api.editarRegla(1300,{pct:5,referencia:1200,redondeo:100},{paso:0}).final,1260);

  const exported=await ctx._obtenerFilasExportacion();
  const matrix=copy(ctx._prodIoDataMatrix(exported));
  assert.ok(matrix[0].includes('AJUSTE % VIP [vip-1]'));
  assert.ok(matrix[0].includes('REDONDEO $ Clientes [cli]'));
  assert.equal(matrix[1][1],'0001');
  assert.equal(matrix[1][codes(matrix,'AJUSTE % Clientes')],5);
  assert.equal(matrix[1][codes(matrix,'REDONDEO $ Clientes')],100);
  assert.ok((await plan(matrix)).every(r=>r.action==='same'),'exportar e importar sin editar es neutro');

  if(fake.XLSX){
    const X=fake.XLSX;
    const wb=ctx._prodIoArmarWorkbook(matrix);
    const read=m=>X.read(X.write(m,{type:'buffer',bookType:'xlsx'}),{type:'buffer',cellNF:true,cellStyles:true});
    const matriz=w=>ctx._prodIoLeerHoja(w.Sheets.Productos);
    const saved=read(wb),sheet=saved.Sheets.Productos;
    const col=codes(matrix,'AJUSTE % Clientes'),colPaso=codes(matrix,'REDONDEO $ Clientes');
    assert.equal(sheet[X.utils.encode_cell({r:1,c:col})].v,5);
    assert.equal(sheet[X.utils.encode_cell({r:1,c:colPaso})].v,100);
    assert.equal(sheet.B2.v,'0001');
    assert.ok(sheet['!cols'][matrix[0].length-1].hidden,'referencia de exportación oculta');
    assert.equal(X.utils.decode_range(sheet['!autofilter'].ref).e.c,matrix[0].length-1);
    assert.ok((await plan(matriz(saved))).every(r=>r.action==='same'),'XLSX real reimportado sin cambios');
    sheet[X.utils.encode_cell({r:1,c:col})]={t:'n',v:0.125,z:'0.00%'};
    sheet[X.utils.encode_cell({r:1,c:colPaso})]={t:'n',v:10};
    const r=(await plan(matriz(read(saved))))[0];
    assert.equal(r.patch.precioClientes,1350);
    assert.deepEqual(r.patch.ajustesPrecioLista.cli,{pct:12.5,referencia:1200,redondeo:10});
    console.log('XLSX real: tipos, rango de filtro, exportación sin cambios y edición con formato porcentaje OK');
  }

  const csv=matrix.map(r=>r.map(ctx._prodIoCsvCell).join(';')).join('\r\n');
  assert.ok((await plan(copy(ctx._prodIoParseDelimited(csv,';')))).every(r=>r.action==='same'),'CSV mantiene compatibilidad');
  const r=(await plan(one(matrix,{'AJUSTE % Patagonia':'-5,25','REDONDEO $ Patagonia':10,'AJUSTE % Clientes':'','REDONDEO $ Clientes':''})))[0];
  assert.equal(r.patch.precioPatagonia,1180);
  assert.equal(r.patch.precios.cli,1300);
  assert.deepEqual(r.patch.ajustesPrecioLista.cli,base[p1].ajustesPrecioLista.cli);
  assert.deepEqual(r.listaCambios,[{lista:'Patagonia',antes:1250,despues:1180,bajoCosto:false}]);

  const borrar=(await plan(one(matrix,{'AJUSTE % Clientes':'0','REDONDEO $ Clientes':'0'})))[0];
  assert.equal(borrar.patch.precioClientes,1200);
  assert.deepEqual(borrar.patch.ajustesPrecioLista,{});
  const precio=(await plan(one(matrix,{'AJUSTE % Clientes':'10','PRECIO DE VENTA':'1400'})))[0];
  assert.equal(precio.action,'block');
  assert.match(precio.errors.join(' '),/precio de venta o la regla/);
  const costo=(await plan(one(matrix,{'PRECIO BASE':'2000','AJUSTE % Clientes':'5','REDONDEO $ Clientes':'100'})))[0];
  assert.equal(costo.patch.precioClientes,2500);
  assert.equal(costo.patch.ajustesPrecioLista.cli.referencia,2400);
  const inválido=(await plan(one(matrix,{'REDONDEO $ VIP':'0,5'})))[0];
  assert.equal(inválido.action,'block');
  const sinReferencia=(await plan([matrix[0],edited(matrix,(h,_,all)=>{all[2][codes([h],'AJUSTE % VIP')]='5';})[2]]))[0];
  assert.equal(sinReferencia.action,'block');
  assert.match(sinReferencia.errors.join(' '),/referencia/);
  const aviso=(await plan(one(matrix,{'AJUSTE % Patagonia':'-30'})))[0];
  assert.ok(aviso.listaCambios[0].bajoCosto);
  assert.ok(aviso.warnings.some(w=>/debajo del costo/i.test(w)));
  listas.cli.nombre='Clientes renombrada';
  assert.equal((await plan(one(matrix,{'REDONDEO $ Clientes':'10'})))[0].patch.precioClientes,1260);
  listas.cli.nombre='Clientes';
  await plan(edited(matrix,(header)=>{header[codes([header],'AJUSTE % VIP')]='AJUSTE % Otra [inexistente]';}));
  assert.equal(ctx._prodCsvRows.length,0);
  assert.match(avisos.at(-1)[0],/no reconocida/);

  const batch=copy(ctx._prodIoMatrizMasiva(fuente,'cli','Almacén','proveedor-a','10','100'));
  assert.equal(batch.length,2);
  assert.equal(batch[1][0],p1);
  assert.throws(()=>ctx._prodIoMatrizMasiva(fuente,'cli','','','10','100'),/categoría o un proveedor/);
  const mas=(await plan(batch))[0];
  assert.equal(mas.patch.precioClientes,1300);
  assert.equal(mas.patch.ajustesPrecioLista.cli.pct,10,'cambia la regla aunque el precio redondeado se mantenga');
  assert.equal(writes.length,0,'simular no escribe');
  const cuenta=one(matrix,{'AJUSTE % Clientes':'10','REDONDEO $ Clientes':'10'});
  await plan(cuenta);
  await ctx.importarProdCSV();
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],p1);
  assert.equal(writes[0][1].precioClientes,1320);
  assert.equal((await plan(cuenta))[0].action,'same','reimportar el mismo cambio no restaura el precio general exportado');
  fuente[p1].precioBase=1050;
  assert.equal((await plan(cuenta))[0].action,'same','un costo sin editar en Excel no pisa el costo actualizado');
  // El Excel recién exportado después de guardar no propone aplicar de nuevo la regla.
  const fresco=copy(ctx._prodIoDataMatrix(await ctx._obtenerFilasExportacion()));
  assert.ok((await plan(fresco)).every(r=>r.action==='same'));
  // Una importación antigua sin referencia conserva su modalidad de precio manual.
  assert.equal((await plan([['ID PRODUCTO','PRECIO DE VENTA'],[p1,1500]]))[0].patch.precioClientes,1500);
  // Si un producto cambia de categoría después del preview, no aplicar el lote viejo.
  const args=['cli','Almacén','proveedor-a','5','100'];
  const antes=copy(ctx._prodIoMatrizMasiva(fuente,...args));
  await plan(antes);
  ctx._prodIoScopeMasivo={empresa:'empresa-qa',args,ids:antes.slice(1).map(r=>r[0]).sort().join('|')};
  ctx._setProdIOTab=()=>{};
  fuente[p1].categoria='Otra';
  const totalAntes=writes.length;
  await ctx.importarProdCSV();
  assert.equal(writes.length,totalAntes);
  assert.match(avisos.at(-1)[0],/cambió la selección/i);
  console.log('Ajuste y redondeo masivos: selección, preview, validación, guardado y reapertura OK');
})().catch(e=>{console.error(e);process.exitCode=1;});
