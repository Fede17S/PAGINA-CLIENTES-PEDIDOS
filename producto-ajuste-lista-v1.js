(function(root){
  "use strict";
  var MIN=-99.99, MAX=1000;
  var valido=function(n){return Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER/100;};
  function cent(n){return Math.sign(n)*Math.round(Math.abs(n)*100+1e-8)/100;}
  function leerPct(text){
    var s=String(text==null?"":text).trim().replace(",",".");
    if(!s) return 0;
    if(!/^[+-]?(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(s)) return null;
    var pct=Number(s);
    return pct>=MIN&&pct<=MAX?pct:null;
  }
  function leerRedondeo(text){
    var s=String(text==null?"":text).trim();
    if(!s) return 0;
    if(!/^\d+(?:[.,]0{1,2})?$/.test(s)) return null;
    var n=Number(s.replace(",","."));
    return Number.isInteger(n)&&n<=1000000?n:null;
  }
  function calcular(referencia,pct,paso){
    if(!valido(referencia)||pct===null||!Number.isFinite(pct)||pct<MIN||pct>MAX) return null;
    if(paso===undefined) paso=0;
    if(paso===null||leerRedondeo(paso)!==paso) return null;
    var final=referencia*(1+pct/100);
    if(!valido(final)) return null;
    // Un importe positivo nunca se convierte en gratis por redondearlo.
    final=paso&&final>0?Math.max(1,Math.round(final/paso+1e-10))*paso:cent(final);
    return valido(final)?final:null;
  }
  function desdeCosto(costo,markup){
    if(!valido(costo)||!Number.isFinite(markup)||markup < -100) return null;
    var n=costo*(1+markup/100);
    return valido(n)?cent(n):null;
  }
  function normalizar(reglas){
    var out=Object.create(null);
    if(!reglas||typeof reglas!=="object"||Array.isArray(reglas)) return out;
    Object.keys(reglas).forEach(function(id){
      var regla=reglas[id];
      if(regla&&typeof regla.pct==="number"&&leerPct(regla.pct)===regla.pct){
        var paso=regla.redondeo===undefined?0:regla.redondeo;
        if((regla.pct||paso)&&valido(regla.referencia)&&regla.referencia>0&&calcular(regla.referencia,regla.pct,paso)>0)
          out[id]=reglaDe(regla.pct,regla.referencia,paso);
      }
    });
    return out;
  }
  // Si un importador o una app anterior cambió el precio final, respetarlo y
  // recuperar la referencia sin aplicar dos veces el ajuste al abrir la ficha.
  function referenciaActual(precioFinal,regla){
    if(!regla||!valido(precioFinal)||precioFinal<=0) return precioFinal;
    if(calcular(regla.referencia,regla.pct,regla.redondeo)===precioFinal) return regla.referencia;
    return precioFinal/(1+regla.pct/100);
  }
  function aplicarListas(preciosBase,ajustes){
    var precios=Object.assign({},preciosBase);
    var reglas=normalizar(ajustes);
    Object.keys(reglas).forEach(function(id){
      if(!Object.prototype.hasOwnProperty.call(precios,id)) return;
      var referencia=Number(precios[id]);
      var final=calcular(referencia,reglas[id].pct,reglas[id].redondeo);
      if(final>0){
        precios[id]=final;
        reglas[id].referencia=referencia;
      }
    });
    return {precios:precios,reglas:reglas};
  }
  function representarFinal(reglas,id,final){
    if(!reglas[id]) return;
    var ref=referenciaActual(final,reglas[id]);
    if(!valido(ref)||!(ref>0)){delete reglas[id];return;}
    var r=reglas[id];
    r.referencia=ref;
    if(r.redondeo&&calcular(ref,r.pct,r.redondeo)!==final) delete r.redondeo;
    if(!r.pct&&!r.redondeo) delete reglas[id];
  }
  function reglaDe(pct,referencia,paso){
    return paso?{pct:pct,referencia:referencia,redondeo:paso}:{pct:pct,referencia:referencia};
  }
  // Una celda en blanco no modifica su campo; 0 desactiva esa parte de la regla.
  // La referencia nunca es el resultado anterior de la propia regla.
  function editarRegla(actual,regla,cambio){
    var anteriorPct=regla?regla.pct:0, anteriorPaso=regla&&regla.redondeo||0;
    var pct=cambio.pct===undefined?anteriorPct:cambio.pct;
    var paso=cambio.paso===undefined?anteriorPaso:cambio.paso;
    if(pct===null||paso===null) return {error:"Ajuste o redondeo inválido"};
    if(pct===anteriorPct&&paso===anteriorPaso) return {cambio:false};
    if(!valido(actual)||!(actual>0)) return {error:"La lista no tiene un precio de referencia"};
    var ref=referenciaActual(actual,regla);
    var final=calcular(ref,pct,paso);
    if(!(final>0)) return {error:"El ajuste y redondeo deben dejar un precio mayor que cero"};
    return {cambio:true,ref:ref,final:final,regla:pct||paso?reglaDe(pct,ref,paso):null};
  }
  var api={MIN:MIN,MAX:MAX,cent:cent,leerPct:leerPct,leerRedondeo:leerRedondeo,calcular:calcular,desdeCosto:desdeCosto,
    reglaDe:reglaDe,editarRegla:editarRegla,
    normalizar:normalizar,referenciaActual:referenciaActual,aplicarListas:aplicarListas,representarFinal:representarFinal};
  if(typeof module==="object"&&module.exports) module.exports=api;
  else root.ProductoAjusteLista=api;
})(typeof window==="object"?window:globalThis);
