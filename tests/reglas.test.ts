import { describe, expect, it } from "vitest";
import { ESTADOS } from "../lib/dominio";
import {
  compromisoVencido,
  evaluarPedidoDeMes,
  fechaART,
  horasHabilesEntre,
  mesDe,
  mesSiguiente,
  normalizarDni,
  normalizarPatente,
  puedeOfrecerDiagnostico,
  slaVencido,
  tiposDeTurnoPermitidos,
  transicionValida,
  validarDni,
  validarPatente,
  validarSiniestro,
} from "../lib/reglas";

describe("datos del cliente", () => {
  it("normaliza y valida patentes en ambos formatos", () => {
    expect(normalizarPatente(" ae 123-zz ")).toBe("AE123ZZ");
    expect(validarPatente("ae 123 zz")).toBe(true);
    expect(validarPatente("kjm482")).toBe(true);
    expect(validarPatente("A1234BC")).toBe(false);
    expect(validarPatente("AE123Z")).toBe(false);
  });

  it("normaliza y valida DNI de 7 u 8 dígitos", () => {
    expect(normalizarDni("30.111.222")).toBe("30111222");
    expect(validarDni("30.111.222")).toBe(true);
    expect(validarDni("5123456")).toBe(true);
    expect(validarDni("123456")).toBe(false);
    expect(validarDni("123456789")).toBe(false);
  });

  it("valida el número de siniestro", () => {
    expect(validarSiniestro("SC-2026-04817")).toBe(true);
    expect(validarSiniestro("1234")).toBe(false);
    expect(validarSiniestro("SC 2026")).toBe(false);
    expect(validarSiniestro("A".repeat(21))).toBe(false);
  });
});

describe("máquina de estados", () => {
  it("acepta el camino feliz del siniestro", () => {
    expect(transicionValida("NUEVO", "DATOS_COMPLETOS")).toBe(true);
    expect(transicionValida("APROBADO_SEGURO", "EN_LISTA_ESPERA")).toBe(true);
    expect(transicionValida("APROBADO_SEGURO", "REPARACION_AGENDADA")).toBe(true);
    expect(transicionValida("EN_LISTA_ESPERA", "REPARACION_AGENDADA")).toBe(true);
    expect(transicionValida("EN_TALLER", "ENTREGADO")).toBe(true);
  });

  it("rechaza retrocesos y saltos", () => {
    expect(transicionValida("APROBADO_SEGURO", "DIAGNOSTICO_AGENDADO")).toBe(false);
    expect(transicionValida("NUEVO", "REPARACION_AGENDADA")).toBe(false);
    expect(transicionValida("ENTREGADO", "NUEVO")).toBe(false);
  });

  it("el atajo DATOS_COMPLETOS → REPARACION_AGENDADA vale solo para SERVICE", () => {
    expect(transicionValida("DATOS_COMPLETOS", "REPARACION_AGENDADA", "SERVICE")).toBe(true);
    expect(transicionValida("DATOS_COMPLETOS", "REPARACION_AGENDADA", "REPARACION_SINIESTRO")).toBe(false);
  });

  it("nunca ofrece diagnóstico desde DIAGNOSTICO_REALIZADO en adelante", () => {
    const desde = ESTADOS.indexOf("DIAGNOSTICO_REALIZADO");
    for (const estado of ESTADOS.slice(desde)) {
      expect(puedeOfrecerDiagnostico(estado, "REPARACION_SINIESTRO")).toBe(false);
      expect(tiposDeTurnoPermitidos(estado, "REPARACION_SINIESTRO")).not.toContain("DIAGNOSTICO");
    }
    expect(tiposDeTurnoPermitidos("APROBADO_SEGURO", "REPARACION_SINIESTRO")).toEqual(["REPARACION"]);
    expect(tiposDeTurnoPermitidos("DATOS_COMPLETOS", "REPARACION_SINIESTRO")).toEqual(["DIAGNOSTICO"]);
  });
});

describe("agenda por mes", () => {
  it("calcula el mes actual y el siguiente en hora argentina", () => {
    // 31/12 a las 22:00 en Argentina ya es 1/1 en UTC: tiene que seguir siendo diciembre.
    expect(mesDe(fechaART(2026, 12, 31, 22))).toBe("2026-12");
    expect(mesSiguiente("2026-12")).toBe("2027-01");
  });

  it("un mes no habilitado manda a lista de espera con compromiso", () => {
    const ahora = fechaART(2026, 12, 7, 10);
    const r = evaluarPedidoDeMes("2027-01", false, ahora);
    expect(r.habilitada).toBe(false);
    if (r.habilitada) return;
    expect(r.nuevoEstado).toBe("EN_LISTA_ESPERA");
    expect(r.compromiso.descripcion).toBe("Avisar cuando se habilite la agenda de enero");
    expect(r.compromiso.venceEl > ahora).toBe(true);
    expect(evaluarPedidoDeMes("2026-12", true, ahora)).toEqual({ habilitada: true });
  });
});

describe("SLA y compromisos", () => {
  // 4/12/2026 es viernes; 7/12/2026 es lunes.
  const viernes17 = fechaART(2026, 12, 4, 17);

  it("cuenta solo horas hábiles (lunes a viernes, 9 a 18)", () => {
    expect(horasHabilesEntre(viernes17, fechaART(2026, 12, 7, 10))).toBe(2);
    expect(horasHabilesEntre(fechaART(2026, 12, 7, 8), fechaART(2026, 12, 7, 20))).toBe(9);
  });

  it("vence con más de 2 horas hábiles sin respuesta", () => {
    const sinRespuesta = { ultimoMensajeClienteAt: viernes17, ultimaRespuestaAt: null };
    expect(slaVencido(sinRespuesta, fechaART(2026, 12, 7, 10))).toBe(false);
    expect(slaVencido(sinRespuesta, fechaART(2026, 12, 7, 10, 1))).toBe(true);
    const respondido = { ultimoMensajeClienteAt: viernes17, ultimaRespuestaAt: fechaART(2026, 12, 4, 17, 5) };
    expect(slaVencido(respondido, fechaART(2026, 12, 9, 10))).toBe(false);
  });

  it("un compromiso pendiente con fecha pasada está vencido", () => {
    const ahora = fechaART(2026, 12, 7, 10);
    expect(compromisoVencido({ estado: "PENDIENTE", venceEl: fechaART(2026, 12, 5) }, ahora)).toBe(true);
    expect(compromisoVencido({ estado: "CUMPLIDO", venceEl: fechaART(2026, 12, 5) }, ahora)).toBe(false);
    expect(compromisoVencido({ estado: "PENDIENTE", venceEl: fechaART(2026, 12, 8) }, ahora)).toBe(false);
  });
});
