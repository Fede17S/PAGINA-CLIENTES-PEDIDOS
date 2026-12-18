/* global window */
(function (root) {
  "use strict";

  const W = 210, H = 297, M = 12, GAP = 4, RIGHT = W - M;
  const blanco = [255, 255, 255];
  const navy = [30, 58, 99];
  const suave = [82, 98, 119];
  const tinta = [22, 37, 57];

  function porPagina(value) {
    const n = Number(value);
    return n === 4 || n === 9 ? n : 6;
  }

  function dibujar(doc, opts) {
    const n = porPagina(opts.porPagina);
    const cols = n === 9 ? 3 : 2, rows = n / cols;
    const compacto = n === 9;
    const w = (W - 2 * M - (cols - 1) * GAP) / cols;
    const marca = /^#[0-9a-f]{6}$/i.test(opts.color || "")
      ? opts.color.slice(1).match(/../g).map(c => parseInt(c, 16)) : navy;
    const blend = marca.map((c, i) => Math.round(c * .42 + navy[i] * .58));
    const luma = blend[0] * .2126 + blend[1] * .7152 + blend[2] * .0722;
    const acento = blend.map(c => Math.round(c * Math.min(1, 98 / luma)));
    const dark = opts.estilo === "oscuro";
    const minimal = opts.estilo === "minimalista";
    const theme = {
      ink: dark ? [237, 242, 250] : tinta,
      muted: dark ? [185, 199, 218] : suave,
      paper: dark ? [16, 25, 39] : minimal ? blanco :
        opts.estilo === "degradado" ? [242, 241, 251] : [248, 250, 252],
      card: dark ? [24, 36, 54] : blanco,
      line: dark ? [61, 78, 103] : [220, 227, 237],
      media: dark ? [37, 50, 71] : [241, 245, 249],
      accent: dark ? [181, 211, 255] : minimal ? tinta : acento,
      bar: minimal ? tinta : acento,
      promo: dark ? [148, 231, 190] : [15, 100, 67],
      promoBg: dark ? [25, 61, 52] : [231, 246, 238]
    };
    const images = new Map();
    const extraPrices = new Map();
    const empresa = opts.limpiar(opts.empresa) || "Catálogo";
    const date = opts.fecha.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
    const pdfText = opts.limpiar;
    const quantity = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 8 });
    const money = v => "$" + opts.moneda(v);
    const plural = count => count + (count === 1 ? " producto" : " productos");
    const priceHeight = (normal, terms) => normal.concat(terms).reduce((sum, l) => sum + l.height, 0) + (terms.length ? 4.3 : 0);
    function tramoText(prod, tramo) {
      const peso = prod.vendePor === "peso";
      return "Desde " + quantity.format(tramo.desde) + (peso ? " kg: " : " u.: ") +
        money(tramo.precio) + (peso ? "/kg" : " c/u");
    }

    const fill = c => doc.setFillColor(...c);
    const draw = c => doc.setDrawColor(...c);
    function font(size, bold, color) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(...(color || theme.ink));
    }
    function rule(x, y, right, c = theme.line) {
      draw(c); doc.setLineWidth(.24); doc.line(x, y, right, y);
    }
    function box(x, y, width, height, bg, stroke, radius = 2.4) {
      fill(bg);
      if (stroke) { draw(stroke); doc.setLineWidth(.23); }
      doc.roundedRect(x, y, width, height, radius, radius, stroke ? "FD" : "F");
    }
    function short(text, width) {
      if (doc.getTextWidth(text) <= width) return text;
      while (text.length && doc.getTextWidth(text + "...") > width) text = text.slice(0, -1);
      return text.trimEnd() + "...";
    }
    function lines(text, width, limit) {
      if (!text) return [];
      const split = doc.splitTextToSize(text, width);
      return split.length <= limit ? split : split.slice(0, limit - 1).concat(short(split.slice(limit - 1).join(" "), width));
    }
    function photo(data, x, y, width, height) {
      if (!data) return false;
      try {
        if (!images.has(data)) {
          const p = doc.getImageProperties(data);
          images.set(data, p.width > 0 && p.height > 0 && Number.isFinite(p.width) && Number.isFinite(p.height) ? p : null);
        }
        const p = images.get(data);
        if (!p) return false;
        const scale = Math.min(width / p.width, height / p.height);
        const dw = p.width * scale, dh = p.height * scale;
        doc.addImage(data, p.fileType, x + (width - dw) / 2, y + (height - dh) / 2, dw, dh, undefined, "FAST");
        return true;
      } catch (_) {
        images.set(data, null);
        return false;
      }
    }

    const pages = [{ cover: true }];
    const cats = opts.secciones.filter(s => s.tipo === "cat");
    const byIndex = 23;
    const numIndex = opts.indice && cats.length > 1 ? Math.ceil(cats.length / byIndex) : 0;
    for (let j = 0; j < numIndex; j++) pages.push({ index: cats.slice(j * byIndex, (j + 1) * byIndex), part: j + 1 });
    const catPage = new Map();
    for (const section of opts.secciones) {
      const total = Math.max(1, Math.ceil(section.items.length / n));
      if (section.tipo === "cat") catPage.set(section, pages.length + 1);
      for (let i = 0; i < total; i++)
        pages.push({ section, part: i + 1, total, items: section.items.slice(i * n, (i + 1) * n) });
    }

    function header() {
      fill(theme.paper); doc.rect(0, 0, W, H, "F");
      fill(theme.bar); doc.rect(0, 0, W, 2, "F");
      const list = pdfText("Lista: " + opts.listaNombre);
      font(8, true, theme.accent);
      const label = short(list, 57);
      const lw = doc.getTextWidth(label) + 10;
      box(RIGHT - lw, 9, lw, 8, theme.media, theme.line, 2.1);
      doc.text(label, RIGHT - lw / 2, 14.2, { align: "center" });
      font(14, true);
      doc.text(short(empresa, RIGHT - lw - M - 7), M, 13.4);
      font(7, true, theme.muted);
      doc.text("CATÁLOGO MAYORISTA", M, 19);
      rule(M, 23.5, RIGHT);
    }

    function footer(page) {
      rule(M, 284, RIGHT);
      font(7, false, theme.muted);
      const notes = [opts.nota, opts.whatsapp && "Pedidos por WhatsApp: " + opts.whatsapp].filter(Boolean).join("  ·  ");
      lines(pdfText(notes || empresa), W - 2 * M - 28, 2).forEach((l, i) => doc.text(l, M, 288.5 + i * 3.4));
      doc.text("Pág. " + page + "/" + pages.length, RIGHT, 288.5, { align: "right" });
    }

    function cover() {
      if (opts.logo) photo(opts.logo, M, 48, 66, 28);
      font(10, true, theme.accent);
      doc.text("CATÁLOGO MAYORISTA", M, 90);
      font(36, true);
      const name = lines(empresa, W - 2 * M, 3);
      name.forEach((l, i) => doc.text(l, M, 108 + i * 15));
      let y = 109 + name.length * 15;
      font(13, true, theme.accent);
      const legend = lines(pdfText(opts.leyenda) || "Productos y precios", W - 2 * M, 2);
      legend.forEach((l, i) => doc.text(l, M, y + i * 6));
      y += legend.length * 6 + 3;
      rule(M, y, RIGHT);
      font(10, false, theme.muted);
      doc.text([date, plural(opts.cantidad), n + " por página"].join("  ·  "), M, y + 8);
      if (opts.filtro) doc.text(short(pdfText(opts.filtro), W - 2 * M), M, y + 15);
      if (opts.contacto) {
        font(10, true);
        lines(pdfText(opts.contacto), opts.tiendaUrl ? 131 : W - 2 * M, 4)
          .forEach((l, i) => doc.text(l, M, 231 + i * 5));
      }
      if (opts.tiendaUrl && opts.qr(doc, opts.tiendaUrl, RIGHT - 29, 228, 26)) {
        font(8, true, theme.accent);
        doc.text("Comprá en la tienda", RIGHT - 16, 262, { align: "center" });
      }
    }

    function indexPage(page) {
      font(23, true);
      doc.text("Índice de categorías", M, 36);
      font(8, false, theme.muted);
      doc.text("Tocá una categoría para ir a su primera página.", M, 43);
      page.index.forEach((section, i) => {
        const y = 53 + i * 9.9;
        const dest = catPage.get(section);
        font(10, true);
        doc.text(short(pdfText(section.titulo), 137), M, y);
        font(8, false, theme.muted);
        doc.text(plural(section.items.length), RIGHT - 13, y, { align: "right" });
        font(9, true, theme.accent);
        doc.text(String(dest), RIGHT, y, { align: "right" });
        doc.link(M, y - 5, W - 2 * M, 8, { pageNumber: dest });
        rule(M, y + 3, RIGHT);
      });
    }

    function priceContent(prod, width) {
      const amount = opts.precio(prod);
      const direct = opts.oferta(prod);
      const tramos = direct > 0 ? [] : opts.tramos(prod);
      const peso = prod.vendePor === "peso";
      const suffix = peso ? "/kg" : " c/u";
      const all = opts.lista === "ambas";
      const normal = [];
      const terms = [];
      const add = (to, txt, size, bold, color, strike, tight) => {
        font(size, bold, color);
        for (const text of doc.splitTextToSize(pdfText(txt), width)) {
          to.push({ text, size, bold, color, strike, height: size * .352778 + (tight ? .42 : .8) });
        }
      };

      if (all) {
        add(normal, "CLI: " + money(prod.pCli || 0), 8.3, true, theme.ink);
        add(normal, "PAT: " + money(prod.pPat || 0), 8.3, true, theme.ink);
      } else if (direct > 0) {
        if (direct < amount) add(normal, "Antes: " + money(amount), 8, false, theme.muted, true);
        add(terms, money(direct) + suffix, compacto ? 12 : 15, true, theme.promo);
      } else if (tramos.length) {
        add(normal, (peso ? "Por kg: " : "Unitario: ") + money(amount), 8.8, true, theme.ink);
      } else {
        add(normal, money(amount) + (peso ? "/kg" : ""), compacto ? 14 : 17, true, theme.accent);
        if (opts.mostrarCaja && prod.unidadesBulto > 1)
          add(normal, "Caja x" + prod.unidadesBulto + ": " + money(prod.precioCaja > 0 ? prod.precioCaja : amount * prod.unidadesBulto),
            7.4, false, theme.muted);
      }

      if (tramos.length) {
        add(terms, "POR CANTIDAD", 6.9, true, theme.promo);
        for (const t of tramos)
          add(terms, tramoText(prod, t), tramos.length > 6 ? 6.8 : 8, true, theme.promo, false, tramos.length > 6);
      }
      if (direct > 0 && opts.badge) {
        const label = [];
        add(label, "OFERTA", 6.9, true, theme.promo);
        terms.unshift(...label);
      }
      return { normal, terms, tramos };
    }

    function paintRows(rows, x, top) {
      for (const l of rows) {
        font(l.size, l.bold, l.color);
        const y = top + l.size * .352778 - .12;
        doc.text(l.text, x, y);
        if (l.strike) rule(x, y - .9, x + doc.getTextWidth(l.text), l.color);
        top += l.height;
      }
      return top;
    }

    function cardContent(prod, h, section) {
      const iw = w - 6;
      const pricing = priceContent(prod, iw - 4);
      const metadata = [];
      const sid = opts.mostrarCodigo ? pdfText("#" + (prod.codigo || prod.id)) : "";
      const stock = opts.stock[prod.id];
      if (section.tipo === "novedades") metadata.push("NUEVO");
      if (prod.temporada === opts.temporada && opts.temporadaNombre) metadata.push(opts.temporadaNombre);
      if (opts.mostrarStock && stock !== undefined) metadata.push(stock > 0 ? "Stock: " + stock + " u." : "Sin stock");
      font(7, false, theme.muted);
      const mText = pdfText(metadata.join(" · "));
      const sku = short(sid, mText ? iw * .31 : iw);
      const meta = short(mText, iw - (sku ? doc.getTextWidth(sku) + 3 : 0));
      const metaHeight = meta || sku ? 4.6 : 0;

      const title = pdfText(prod.n) || "Producto";
      let titleSize = compacto ? 9.4 : 11.6;
      font(titleSize, true);
      if (doc.splitTextToSize(title, iw).length > 2) { titleSize -= 1; font(titleSize, true); }
      const titleLines = lines(title, iw, 3);
      const step = titleSize * .352778 + .8;
      const room = h - 3 - 4.2 - metaHeight - titleLines.length * step - 3 - 2.7 - 8;
      let extra = null;
      if (pricing.tramos.length && priceHeight(pricing.normal, pricing.terms) > room) {
        extra = extraPrices.get(prod.id);
        if (!extra) {
          extra = { prod, tramos: pricing.tramos, firstPage: 0 };
          extraPrices.set(prod.id, extra);
        }
        // La ficha conserva el precio normal; el detalle completo va en un anexo,
        // sin recortar mínimos, bajar la cantidad de fichas ni esconder la condición.
        pricing.terms = pricing.terms.slice(0, 1).concat({
          text: "", size: 7.2, bold: true, color: theme.promo, height: 3.7, enlace: true
        });
      }
      return { pricing, meta, sku, metaHeight, titleSize, titleLines, step, extra };
    }

    function card(x, y, h, prod, info) {
      const ix = x + 3, iy = y + 3, iw = w - 6;
      const { pricing, meta, sku, metaHeight, titleSize, titleLines, step, extra } = info;
      const priceTop = y + h - 3 - priceHeight(pricing.normal, pricing.terms);
      const titleTop = priceTop - 4.2 - metaHeight - titleLines.length * step;
      const ih = titleTop - iy - 2.7;

      box(x, y, w, h, theme.card, theme.line, 2.8);
      box(ix, iy, iw, ih, theme.media, null, 2);
      if (!photo(opts.imagenes[prod.id], ix + 1.8, iy + 1.8, iw - 3.6, ih - 3.6)) {
        font(8, false, theme.muted);
        doc.text("Sin foto", ix + iw / 2, iy + ih / 2 + 1, { align: "center" });
      }
      font(titleSize, true);
      titleLines.forEach((l, i) => doc.text(l, ix, titleTop + titleSize * .352778 + i * step));
      if (meta || sku) {
        font(7, false, theme.muted);
        if (meta) doc.text(meta, ix, priceTop - 5.3);
        if (sku) doc.text(sku, ix + iw, priceTop - 5.3, { align: "right" });
      }
      rule(ix, priceTop - 1.8, ix + iw);
      const top = paintRows(pricing.normal, ix, priceTop);
      if (pricing.terms.length) {
        box(ix, top + .8, iw, y + h - 3 - top - .8, theme.promoBg, null, 1.7);
        if (extra) {
          pricing.terms.find(l => l.enlace).text = "Ver tramos · Pág. " + extra.firstPage;
          doc.link(ix, top + 4.6, iw, 5.6, { pageNumber: extra.firstPage });
        }
        paintRows(pricing.terms, ix + 2, top + 2.4);
      }
    }

    function sectionLayout(page) {
      font(8.4, false, theme.muted);
      const note = page.part === 1 ? lines(pdfText(page.section.nota), W - 2 * M, 2) : [];
      const top = 47 + (note.length ? 2 + note.length * 3.8 : 0);
      const h = (280 - top - (rows - 1) * GAP) / rows;
      const cards = page.items.map(prod => cardContent(prod, h, page.section));
      return { note, top, h, cards };
    }

    function sectionPage(page) {
      const s = page.section;
      font(8, false, theme.muted);
      const count = plural(s.items.length) + " · " + n + " por página" + (page.total > 1 ? " · " + page.part + "/" + page.total : "");
      const countW = doc.getTextWidth(count);
      doc.text(count, RIGHT, 35.2, { align: "right" });
      font(23, true);
      doc.text(short(pdfText(s.titulo), W - 2 * M - countW - 6), M, 36);
      font(8.4, false, theme.muted);
      doc.text(short(pdfText(s.subtitulo) || date, W - 2 * M), M, 42);
      const { note, top, h, cards } = page.layout;
      note.forEach((l, i) => doc.text(l, M, 47 + i * 3.8));
      if (!page.items.length) {
        font(10, false, theme.muted);
        doc.text("No hay ofertas vigentes para mostrar.", M, top + 9);
      }
      page.items.forEach((p, i) => card(M + (i % cols) * (w + GAP), top + Math.floor(i / cols) * (h + GAP), h, p, cards[i]));
    }

    function extraPage(page) {
      font(23, true);
      doc.text("Tramos por cantidad", M, 36);
      font(11, true, theme.accent);
      const p = page.extra.prod;
      const name = pdfText(p.n) + (opts.mostrarCodigo ? " · #" + pdfText(p.codigo || p.id) : "");
      lines(name, W - 2 * M, 2).forEach((l, i) => doc.text(l, M, 46 + i * 4.8));
      for (let i = 0; i < page.tramos.length; i++) {
        const y = 61 + i * 5.4;
        font(9.5, true);
        doc.text(tramoText(p, page.tramos[i]), M, y);
        rule(M, y + 1.7, RIGHT);
      }
    }
    pages.forEach(page => { if (page.section) page.layout = sectionLayout(page); });
    for (const extra of extraPrices.values()) {
      extra.firstPage = pages.length + 1;
      for (let i = 0; i < extra.tramos.length; i += 40)
        pages.push({ extra, tramos: extra.tramos.slice(i, i + 40) });
    }
    pages.forEach((page, i) => {
      if (i) doc.addPage();
      if (opts.progreso) opts.progreso(i + 1, pages.length);
      header();
      if (page.cover) cover();
      else if (page.index) indexPage(page);
      else if (page.section) sectionPage(page);
      else extraPage(page);
      footer(i + 1);
    });
  }

  root.CatalogoPdfV2 = { porPagina, dibujar };
})(typeof exports === "object" ? exports : window);
