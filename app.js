const STORAGE_KEY = "control_pagos_auto_v5";

const estadoInicial = {
  config: {
    vehiculo: "",
    montoInicial: 259000,
    tasaAnual: 13.8,
    ivaInteres: 16,
    totalMeses: 60,
    mensualidadBase: 7536.20,
    seguroAnual: 12861.19
  },
  pagos: []
};

let estado = cargarEstado();

const formConfig = document.getElementById("form-config");
const inputVehiculo = document.getElementById("auto-nombre");
const inputMontoInicial = document.getElementById("monto-inicial");
const inputTasaAnual = document.getElementById("tasa-anual");
const inputIvaInteres = document.getElementById("iva-interes");
const inputTotalMeses = document.getElementById("total-meses");
const inputMensualidadBase = document.getElementById("mensualidad-base");
const inputSeguroAnual = document.getElementById("seguro-anual");

const formPago = document.getElementById("form-pago");
const inputFecha = document.getElementById("pago-fecha");
const inputMonto = document.getElementById("pago-monto");
const inputTipo = document.getElementById("pago-tipo");
const inputNota = document.getElementById("pago-nota");

const kpiSaldoActual = document.getElementById("kpi-saldo-actual");
const kpiPagado = document.getElementById("kpi-pagado");
const kpiIntereses = document.getElementById("kpi-intereses");
const kpiConteo = document.getElementById("kpi-conteo");

const progressPct = document.getElementById("progress-pct");
const progressFill = document.getElementById("progress-fill");
const tablaAmortizacion = document.getElementById("tabla-amortizacion");

const btnDemo = document.getElementById("btn-demo");
const btnReset = document.getElementById("btn-reset");

function redondear(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

function cargarEstado() {
  try {
    const guardado = localStorage.getItem(STORAGE_KEY);
    if (!guardado) return structuredClone(estadoInicial);
    const parsed = JSON.parse(guardado);
    return {
      config: { ...estadoInicial.config, ...(parsed.config || {}) },
      pagos: Array.isArray(parsed.pagos) ? parsed.pagos : []
    };
  } catch {
    return structuredClone(estadoInicial);
  }
}

function guardarEstado() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(estado));
}

function formatoMXN(cantidad) {
  return Number(cantidad || 0).toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN"
  });
}

// Calcula la fecha de corte (día 02 de cada mes a partir de octubre 2026) y los días exactos
function obtenerCorteYDias(numeroPago) {
  const fechaInicio = new Date(Date.UTC(2026, 7, 20)); // 20/08/2026 (Pago 0)
  if (numeroPago === 0) {
    return { fechaStr: "2026-08-20", dias: 0 };
  }

  // Pago 1 -> 02/10/2026 (mes índice 9 en UTC)
  const fechaCorte = new Date(Date.UTC(2026, 8 + numeroPago, 2));
  const fechaAnterior = numeroPago === 1
    ? fechaInicio
    : new Date(Date.UTC(2026, 8 + (numeroPago - 1), 2));

  const msPorDia = 1000 * 60 * 60 * 24;
  const dias = Math.round((fechaCorte - fechaAnterior) / msPorDia);
  const fechaStr = fechaCorte.toISOString().slice(0, 10);

  return { fechaStr, dias };
}

function construirFilas(cfg, pagos) {
  const meses = Math.max(parseInt(cfg.totalMeses, 10) || 60, pagos.length);
  const tasaAnualDecimal = (parseFloat(cfg.tasaAnual) || 0) / 100;
  const tasaIva = (parseFloat(cfg.ivaInteres) || 0) / 100;
  const seguroAnual = parseFloat(cfg.seguroAnual) || 0;
  const mensualidadBase = parseFloat(cfg.mensualidadBase) || 0;

  // Pago 0: Monto del préstamo + primera capitalización de seguro
  let saldo = redondear((parseFloat(cfg.montoInicial) || 0) + seguroAnual);
  const saldoArranque = saldo;

  const filas = [
    {
      mes: 0,
      fechaCorte: "2026-08-20",
      dias: 0,
      esReal: true,
      pagoRegistrado: null,
      cargoSeguro: seguroAnual,
      pagoAplicado: 0,
      interesConIva: 0,
      abonoCapital: 0,
      saldoRestante: saldo
    }
  ];

  let totalPagadoReal = 0;
  let totalInteresMasIva = 0;
  let saldoAlCorteActual = saldo;

  for (let mes = 1; mes <= meses; mes++) {
    const pagoRegistrado = pagos[mes - 1] || null;
    const { fechaStr, dias } = obtenerCorteYDias(mes);

    // Interés del periodo sobre base 360 días + IVA (16%)
    const interesPeriodo = redondear(saldo * (tasaAnualDecimal / 360) * dias);
    const ivaPeriodo = redondear(interesPeriodo * tasaIva);
    const interesConIva = redondear(interesPeriodo + ivaPeriodo);

    // Capitalización del seguro en Pago 12, 24, 36, 48
    const esCapitalizacionSeguro = seguroAnual > 0 && mes < meses && mes % 12 === 0;
    const cargoSeguro = esCapitalizacionSeguro ? seguroAnual : 0;

    const esReal = Boolean(pagoRegistrado);
    const pagoMonto = esReal ? (parseFloat(pagoRegistrado.monto) || 0) : mensualidadBase;

    const abonoCapital = redondear(pagoMonto - interesConIva);
    saldo = redondear(Math.max(saldo - abonoCapital + cargoSeguro, 0));

    if (esReal) {
      totalPagadoReal = redondear(totalPagadoReal + pagoMonto);
      totalInteresMasIva = redondear(totalInteresMasIva + interesConIva);
      saldoAlCorteActual = saldo;
    }

    filas.push({
      mes,
      fechaCorte: fechaStr,
      dias,
      esReal,
      pagoRegistrado,
      cargoSeguro,
      pagoAplicado: redondear(pagoMonto),
      interesConIva,
      abonoCapital,
      saldoRestante: saldo
    });
  }

  return {
    filas,
    saldoArranque,
    totalPagadoReal,
    totalInteresMasIva,
    saldoAlCorteActual
  };
}

function renderizar() {
  const cfg = estado.config;

  inputVehiculo.value = cfg.vehiculo || "";
  inputMontoInicial.value = cfg.montoInicial > 0 ? cfg.montoInicial : "";
  inputTasaAnual.value = cfg.tasaAnual > 0 ? cfg.tasaAnual : "";
  inputIvaInteres.value = cfg.ivaInteres !== undefined ? cfg.ivaInteres : 16;
  inputTotalMeses.value = cfg.totalMeses > 0 ? cfg.totalMeses : 60;
  inputMensualidadBase.value = cfg.mensualidadBase > 0 ? cfg.mensualidadBase : 7536.20;
  inputSeguroAnual.value = cfg.seguroAnual > 0 ? cfg.seguroAnual : 0;

  const {
    filas,
    saldoArranque,
    totalPagadoReal,
    totalInteresMasIva,
    saldoAlCorteActual
  } = construirFilas(cfg, estado.pagos);

  const avancePct = saldoArranque > 0
    ? Math.max(0, Math.min(((saldoArranque - saldoAlCorteActual) / saldoArranque) * 100, 100))
    : 0;

  kpiSaldoActual.textContent = formatoMXN(saldoAlCorteActual);
  kpiPagado.textContent = formatoMXN(totalPagadoReal);
  kpiIntereses.textContent = formatoMXN(totalInteresMasIva);
  kpiConteo.textContent = `${estado.pagos.length} / ${cfg.totalMeses || 60}`;

  progressPct.textContent = `${avancePct.toFixed(1)}%`;
  progressFill.style.width = `${avancePct}%`;

  tablaAmortizacion.innerHTML = filas
    .map((f) => {
      const estadoBadge = f.mes === 0
        ? `<span class="badge badge-enganche">Inicio (${f.fechaCorte})</span>`
        : f.esReal
          ? `<span class="badge badge-capital">Pagado (${f.fechaCorte})</span>`
          : `<span class="badge badge-mensualidad">Proyectado (${f.fechaCorte})</span>`;

      const seguroTexto = f.cargoSeguro > 0
        ? `<strong class="text-amber">+${formatoMXN(f.cargoSeguro)}</strong>`
        : `<span style="color:#64748b;">$0.00</span>`;

      const accionHtml = f.pagoRegistrado
        ? `<button class="btn-delete" type="button" onclick="eliminarPago('${f.pagoRegistrado.id}')">Borrar pago</button>`
        : `<span style="color:#64748b;font-size:0.8rem;">—</span>`;

      return `
        <tr>
          <td><strong>${f.mes === 0 ? "Pago 0" : `Pago ${f.mes}`}</strong></td>
          <td>${estadoBadge}</td>
          <td>${seguroTexto}</td>
          <td><strong>${formatoMXN(f.pagoAplicado)}</strong></td>
          <td class="text-amber">${formatoMXN(f.interesConIva)}</td>
          <td class="text-green">${formatoMXN(f.abonoCapital)}</td>
          <td><strong>${formatoMXN(f.saldoRestante)}</strong></td>
          <td>${accionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function eliminarPago(id) {
  estado.pagos = estado.pagos.filter((p) => p.id !== id);
  guardarEstado();
  renderizar();
}

formConfig.addEventListener("submit", (e) => {
  e.preventDefault();
  estado.config = {
    vehiculo: inputVehiculo.value.trim(),
    montoInicial: parseFloat(inputMontoInicial.value) || 0,
    tasaAnual: parseFloat(inputTasaAnual.value) || 0,
    ivaInteres: parseFloat(inputIvaInteres.value) || 0,
    totalMeses: parseInt(inputTotalMeses.value, 10) || 60,
    mensualidadBase: parseFloat(inputMensualidadBase.value) || 7536.20,
    seguroAnual: parseFloat(inputSeguroAnual.value) || 0
  };
  guardarEstado();
  renderizar();
});

formPago.addEventListener("submit", (e) => {
  e.preventDefault();
  const monto = parseFloat(inputMonto.value);
  if (!inputFecha.value || isNaN(monto) || monto <= 0) return;

  estado.pagos.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    fecha: inputFecha.value,
    monto,
    tipo: inputTipo.value,
    nota: inputNota.value.trim()
  });

  guardarEstado();
  renderizar();

  inputMonto.value = "";
  inputNota.value = "";
});

btnDemo.addEventListener("click", () => {
  estado = {
    config: {
      vehiculo: "Mi Crédito Automotriz",
      montoInicial: 259000,
      tasaAnual: 13.8,
      ivaInteres: 16,
      totalMeses: 60,
      mensualidadBase: 7536.20,
      seguroAnual: 12861.19
    },
    pagos: [
      { id: "p1", fecha: "2026-10-02", monto: 7536.20, tipo: "Mensualidad", nota: "Pago 1" },
      { id: "p2", fecha: "2026-11-02", monto: 7536.20, tipo: "Mensualidad", nota: "Pago 2" },
      { id: "p3", fecha: "2026-12-02", monto: 7536.20, tipo: "Mensualidad", nota: "Pago 3" }
    ]
  };
  guardarEstado();
  renderizar();
});

btnReset.addEventListener("click", () => {
  estado = structuredClone(estadoInicial);
  localStorage.removeItem(STORAGE_KEY);
  renderizar();
});

inputFecha.valueAsDate = new Date();
renderizar();