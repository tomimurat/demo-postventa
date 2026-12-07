import { expect, it } from "vitest";
import { emailEnmascarado } from "../lib/formato";
import { extraer } from "../lib/mock";

it("extrae los datos de los mensajes del guion", () => {
  expect(extraer("Hola, tengo un Nivus 2023, patente AG321BD, 15.000 km. Necesito hacer el service de los 15.000.")).toMatchObject({
    patente: "AG321BD", km: 15000, modelo: "Nivus", tipo: "SERVICE",
  });
  const e1 = extraer("Hola, tengo un Nivus 2023, patente AG321BD, 15.000 km.");
  expect(e1.dni).toBeUndefined();
  expect(e1.nombre).toBeUndefined();

  expect(extraer("Soy Juan Pérez, DNI 35.444.666")).toMatchObject({ nombre: "Juan Pérez", dni: "35444666" });
  expect(extraer("Juan Pérez, 35444666")).toMatchObject({ nombre: "Juan Pérez", dni: "35444666" });
  expect(extraer("Hola, quiero el turno de la reparación por granizo, patente AE123ZZ")).toMatchObject({
    patente: "AE123ZZ", tipo: "REPARACION_SINIESTRO",
  });
  expect(extraer("Prefiero el 18/01").fecha).toEqual({ dia: 18, mes: 1 });
  expect(extraer("el 18 de enero").fecha).toEqual({ dia: 18, mes: 1 });
  expect(extraer("Prefiero el 18").diaSuelto).toBe(18);
  expect(extraer("el service de los 15.000").diaSuelto).toBeUndefined();
  expect(extraer("Sí, reservalo").confirma).toBe(true);
  expect(extraer("El primero").eleccion).toBe(0);
});

it("enmascara el email", () => {
  expect(emailEnmascarado("laura.gomez@example.com")).toBe("l***@e***.com");
});
