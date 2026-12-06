// ---------------------------------------------------------------------------
// Pagos a Inversionistas: filtro por periodo + inversionista + desprendible
// ---------------------------------------------------------------------------

function inicializarFechasPagosInv() {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const iso = d => d.toISOString().slice(0, 10);
  const a = document.getElementById('pagosInvInicio');
  const b = document.getElementById('pagosInvFin');
  if (a && !a.value) a.value = iso(inicio);
  if (b && !b.value) b.value = iso(hoy);
}

async function poblarSelectorInversionistasPagos() {
  const sel = document.getElementById('pagosInvSelect');
  if (!sel) return;
  const actual = sel.value || '';
  let lista = state.inversionistas || [];
  if (!lista.length) {
    try {
      const res = await fetch('/api/inversionistas');
      if (res.ok) lista = await res.json();
    } catch (e) { /* mantiene vacío */ }
  }
  const ordenados = [...lista].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  sel.innerHTML = '<option value="">Todos los inversionistas</option>' + ordenados.map(inv => {
    const etiqueta = Number(inv.activo) === 1 ? inv.nombre : `${inv.nombre} (inactivo)`;
    return `<option value="${escapeHtml(inv.id)}">${escapeHtml(etiqueta)}</option>`;
  }).join('');
  if (actual && ordenados.some(i => String(i.id) === String(actual))) {
    sel.value = actual;
  }
}

async function cargarPagosInversionistas() {
  inicializarFechasPagosInv();
  await poblarSelectorInversionistasPagos();

  const inicio = document.getElementById('pagosInvInicio')?.value || '';
  const fin = document.getElementById('pagosInvFin')?.value || '';
  const invId = document.getElementById('pagosInvSelect')?.value || '';

  if (!inicio || !fin || inicio > fin) {
    showAlert('Verifique el rango de fechas para consultar pagos.', 'error');
    return;
  }

  const params = new URLSearchParams({ inicio, fin });
  if (invId) params.set('inv_id', invId);

  const res = await fetch(`/api/pagos-inversionistas?${params.toString()}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    showAlert(data.error || 'No fue posible consultar los pagos a inversionistas.', 'error');
    return;
  }

  const fmt = n => `$${Number(n || 0).toLocaleString('es-CO')}`;
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

  set('pagosInvGananciaTotal', fmt(data.totales.ganancia));
  set('pagosInvUnidadesInfo', `${data.totales.unidadesVendidas} unidades vendidas`);
  set('pagosInvCostoTotal', fmt(data.totales.costoInversion));
  set('pagosInvFleteTotal', fmt(data.totales.flete));
  set('pagosInvLiquidacionTotal', fmt(data.totales.totalPagar));

  const tbodyRes = document.getElementById('tablaPagosInvResumen');
  const emptyRes = document.getElementById('emptyPagosInvResumen');
  if (tbodyRes) {
    tbodyRes.innerHTML = '';
    if (!data.resumenInversionistas.length) {
      emptyRes?.classList.remove('hidden');
    } else {
      emptyRes?.classList.add('hidden');
      data.resumenInversionistas.forEach(r => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-gray-50 dark:hover:bg-gray-800/40 transition';
        tr.innerHTML = `
          <td class="p-4 font-semibold text-gray-900 dark:text-white">${escapeHtml(r.nombre)}</td>
          <td class="p-4">${r.cantidadVentas}</td>
          <td class="p-4">${r.unidadesVendidas} ud</td>
          <td class="p-4 text-amber-600 font-semibold">${fmt(r.costoInversion)}</td>
          <td class="p-4 text-rose-500 font-semibold">${fmt(r.flete)}</td>
          <td class="p-4 text-purple-600 font-bold">${fmt(r.ganancia)}</td>
          <td class="p-4 text-emerald-600 font-bold">${fmt(r.totalPagar)}</td>
          <td class="p-4 text-center">
            ${r.id ? `<button type="button" onclick="generarDesprendibleInversionista('${escapeHtml(r.id)}')" class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-900 hover:bg-black dark:bg-gray-700 dark:hover:bg-gray-600 text-white rounded-lg text-[11px] font-semibold transition"><i class="fa-solid fa-receipt"></i> Desprendible</button>` : '—'}
          </td>`;
        tbodyRes.appendChild(tr);
      });
    }
  }

  const tbodyDet = document.getElementById('tablaPagosInvDetalle');
  const emptyDet = document.getElementById('emptyPagosInvDetalle');
  if (tbodyDet) {
    tbodyDet.innerHTML = '';
    if (!data.detalle.length) {
      emptyDet?.classList.remove('hidden');
    } else {
      emptyDet?.classList.add('hidden');
      data.detalle.forEach(d => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-gray-50 dark:hover:bg-gray-800/40 transition';
        tr.innerHTML = `
          <td class="p-4 font-mono text-gray-500 whitespace-nowrap">${escapeHtml(d.fechaHora)}</td>
          <td class="p-4">${escapeHtml(d.cliente)}</td>
          <td class="p-4 font-semibold text-gray-900 dark:text-white">${escapeHtml(d.producto)}</td>
          <td class="p-4">${escapeHtml(d.presentacion)}</td>
          <td class="p-4">${d.unidades} ud</td>
          <td class="p-4 text-purple-700 dark:text-purple-300 font-medium">${escapeHtml(d.inversionista)}</td>
          <td class="p-4 text-amber-600 font-semibold">${fmt(d.costoInversion)}</td>
          <td class="p-4 text-rose-500 font-semibold">${fmt(d.flete)}</td>
          <td class="p-4 text-purple-600 font-bold">${fmt(d.ganancia)}</td>`;
        tbodyDet.appendChild(tr);
      });
    }
  }
}

function exportarPagosInversionistas() {
  inicializarFechasPagosInv();
  const inicio = document.getElementById('pagosInvInicio')?.value || '';
  const fin = document.getElementById('pagosInvFin')?.value || '';
  const invId = document.getElementById('pagosInvSelect')?.value || '';
  if (!inicio || !fin || inicio > fin) {
    showAlert('Seleccione un rango de fechas válido antes de exportar.', 'error');
    return;
  }
  const params = new URLSearchParams({ inicio, fin });
  if (invId) params.set('inv_id', invId);
  window.location.href = `/api/exportar-pagos-inversionistas-excel?${params.toString()}`;
}

// --------------------- Desprendible de Pago a Inversionista -----------------
async function generarDesprendibleInversionista(invIdOverride = null) {
  inicializarFechasPagosInv();
  const inicio = document.getElementById('pagosInvInicio')?.value || '';
  const fin = document.getElementById('pagosInvFin')?.value || '';
  const invId = invIdOverride || document.getElementById('pagosInvSelect')?.value || '';

  if (!inicio || !fin || inicio > fin) {
    showAlert('Verifique el rango de fechas.', 'error');
    return;
  }
  if (!invId) {
    showAlert('Seleccione un inversionista específico para generar el desprendible.', 'error');
    return;
  }

  const params = new URLSearchParams({ inicio, fin, inv_id: invId });
  let res, data;
  try {
    res = await fetch(`/api/desprendible-inversionista?${params.toString()}`, { cache: 'no-store' });
    data = await res.json();
  } catch (e) {
    showAlert('No fue posible generar el desprendible.', 'error');
    return;
  }

  if (!res.ok) {
    showAlert(data.error || 'No fue posible generar el desprendible.', 'error');
    return;
  }
  if (!data.ingresos.length) {
    showAlert(`${data.inversionista.nombre} no tiene ventas registradas en el periodo seleccionado.`, 'info');
    return;
  }
  mostrarDesprendibleInversionista(data);
}

function htmlDesprendibleInversionista(d) {
  const fmt = n => `$${Number(n || 0).toLocaleString('es-CO')}`;
  const th = 'px-3 py-2 text-left text-[11px] font-bold uppercase text-gray-600 bg-gray-100 border-b border-gray-300';
  const td = 'px-3 py-2 border-b border-gray-200';
  const filasIngresos = d.ingresos.map(i => `<tr>
      <td class="${td}">${escapeHtml(i.fechaHora || i.fecha)}</td>
      <td class="${td}">${escapeHtml(i.cliente)}</td>
      <td class="${td}">${escapeHtml(i.producto)} (${escapeHtml(i.presentacion)})</td>
      <td class="${td} text-right">${i.unidades} ud</td>
      <td class="${td} text-right">${fmt(i.costoInversion)}</td>
      <td class="${td} text-right">${fmt(i.flete)}</td>
      <td class="${td} text-right font-bold">${fmt(i.ganancia)}</td></tr>`).join('');

  const dato = (t, v) => `<div><p class="text-[10px] uppercase font-semibold text-gray-500">${t}</p><p class="text-sm font-semibold">${escapeHtml(v || '—')}</p></div>`;

  return `
    <div class="flex items-center justify-between gap-4 pb-4 border-b-2 border-gray-800">
      <div class="flex items-center gap-3">
        <img src="/static/img/logo_erika.png" alt="Logo" class="w-14 h-14 rounded-full object-cover border border-gray-300">
        <div>
          <p class="text-base font-bold leading-tight">${escapeHtml(d.empresa)}</p>
          <p class="text-[11px] text-gray-500">Comprobante de pago de ganancias a inversionista</p>
        </div>
      </div>
      <div class="text-right">
        <p class="text-lg font-extrabold tracking-wide">DESPRENDIBLE DE PAGO</p>
        <p class="text-[11px] text-gray-500">Generado: ${escapeHtml(d.generado)}</p>
      </div>
    </div>

    <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-gray-300">
      ${dato('Inversionista', d.inversionista.nombre)}
      ${dato('Documento', d.inversionista.documento)}
      ${dato('Teléfono', d.inversionista.telefono)}
      ${dato('Periodo liquidado', `${d.inicio} a ${d.fin}`)}
    </div>

    <h4 class="mt-5 mb-2 text-xs font-bold uppercase tracking-wide text-gray-700">
      Detalle de Productos Vendidos <span class="font-normal text-gray-500">(${d.cantidadItems} ${d.cantidadItems === 1 ? 'movimiento' : 'movimientos'} · ${d.unidadesTotales} ud)</span>
    </h4>
    <div class="overflow-x-auto">
      <table class="w-full text-xs border border-gray-300">
        <thead>
          <tr>
            <th class="${th}">Fecha</th>
            <th class="${th}">Cliente</th>
            <th class="${th}">Producto</th>
            <th class="${th} text-right">Ud</th>
            <th class="${th} text-right">Costo Base</th>
            <th class="${th} text-right">Flete</th>
            <th class="${th} text-right">Ganancia</th>
          </tr>
        </thead>
        <tbody>${filasIngresos}</tbody>
        <tfoot>
          <tr class="bg-gray-50">
            <td class="px-3 py-2 font-bold text-right" colspan="4">TOTALES DEL PERIODO</td>
            <td class="px-3 py-2 font-bold text-right">${fmt(d.totalCostoInversion)}</td>
            <td class="px-3 py-2 font-bold text-right">${fmt(d.totalFlete)}</td>
            <td class="px-3 py-2 font-bold text-right">${fmt(d.totalGanancia)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div class="mt-5 border-2 border-gray-800 rounded-lg overflow-hidden">
      <div class="grid grid-cols-2 sm:grid-cols-4 text-center text-xs">
        <div class="p-3 border-r border-b sm:border-b-0 border-gray-300">
          <p class="text-[10px] uppercase font-semibold text-gray-500">Costo Base (Ref.)</p>
          <p class="text-base font-bold">${fmt(d.totalCostoInversion)}</p>
        </div>
        <div class="p-3 border-r border-b sm:border-b-0 border-gray-300">
          <p class="text-[10px] uppercase font-semibold text-gray-500">Fletes (Ref.)</p>
          <p class="text-base font-bold">${fmt(d.totalFlete)}</p>
        </div>
        <div class="p-3 border-r border-gray-300">
          <p class="text-[10px] uppercase font-semibold text-gray-500">Ganancia Generada</p>
          <p class="text-base font-bold text-purple-700">${fmt(d.totalGanancia)}</p>
        </div>
        <div class="p-3 bg-gray-900 text-white">
          <p class="text-[10px] uppercase font-semibold text-gray-300">Total a Pagar</p>
          <p class="text-xl font-extrabold">${fmt(d.totalPagar)}</p>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-10 mt-14 text-center text-[11px] text-gray-600">
      <div><div class="border-t border-gray-700 pt-1">Firma de quien paga (Administradora)</div></div>
      <div><div class="border-t border-gray-700 pt-1">Recibí conforme · ${escapeHtml(d.inversionista.nombre)}${d.inversionista.documento ? ' · C.C. ' + escapeHtml(d.inversionista.documento) : ''}</div></div>
    </div>`;
}

function mostrarDesprendibleInversionista(d) {
  if (typeof cerrarDesprendible === 'function') cerrarDesprendible();
  const modal = document.createElement('div');
  modal.id = 'modalDesprendible';
  modal.className = 'fixed inset-0 z-[100] bg-black/60 overflow-y-auto p-4';
  modal.dataset.titulo = `Desprendible_Inversionista_${d.inversionista.nombre.replace(/\s+/g, '_')}_${d.inicio}_${d.fin}`;
  modal.innerHTML = `
    <div class="no-imprimir max-w-4xl mx-auto mb-3 flex justify-end gap-2">
      <button type="button" id="btnImprimirDesprendibleInv" class="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow"><i class="fa-solid fa-print"></i> Imprimir / Guardar PDF</button>
      <button type="button" id="btnCerrarDesprendibleInv" class="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-gray-100 text-gray-800 text-xs font-semibold rounded-xl shadow"><i class="fa-solid fa-xmark"></i> Cerrar</button>
    </div>
    <div id="desprendibleImprimible" class="max-w-4xl mx-auto bg-white text-gray-900 rounded-xl shadow-2xl p-6 sm:p-8">${htmlDesprendibleInversionista(d)}</div>`;
  document.body.appendChild(modal);
  modal.querySelector('#btnImprimirDesprendibleInv').addEventListener('click', imprimirDesprendible);
  modal.querySelector('#btnCerrarDesprendibleInv').addEventListener('click', cerrarDesprendible);
  modal.addEventListener('click', e => { if (e.target === modal) cerrarDesprendible(); });
  document.addEventListener('keydown', cerrarConEscape);
}
