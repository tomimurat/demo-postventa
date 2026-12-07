# Postventa con memoria de caso

Demo de un asistente de IA para el WhatsApp de turnos de taller de una concesionaria, con un panel para los asesores.

> **Todos los datos son ficticios.** Clientes, DNI, patentes, teléfonos, mails, números de siniestro, aseguradoras
> y talleres salen de un seed generado para la demo. No hay conexión con sistemas ni datos de ninguna empresa.

## El problema

Del lado del cliente, en el canal de WhatsApp de postventa pasa esto:

1. **Se repregunta todo.** El cliente da patente, DNI, versión, número de siniestro y cobertura, y semanas después
   se lo vuelven a pedir el bot, cada asesor y el taller.
2. **No hay estado del caso.** Le ofrecen un turno de *diagnóstico* cuando el diagnóstico ya se hizo y el seguro
   ya aprobó la reparación.
3. **Las promesas se pierden.** "Te va a llamar un asesor" o "te contacto a principios de mes" no quedan
   registradas, y el cliente tiene que volver a escribir.
4. **Hay mensajes sin respuesta durante días** y nadie ve cuánto lleva esperando el cliente.
5. **Si cambia el teléfono, empieza de cero**, porque el caso está atado al número y no al cliente ni al vehículo.
6. **Cuando la agenda del mes no está habilitada**, no queda lista de espera ni aviso automático.

## La solución

- **Ficha única de caso**, identificada por patente y DNI. Se reconoce desde cualquier número.
- **Estado del caso que la IA respeta.** Una máquina de estados validada en el servidor, no en el prompt: si el
  diagnóstico ya está hecho, la IA no puede ofrecer turnos de diagnóstico.
- **Compromisos con vencimiento.** Cada promesa al cliente queda registrada con fecha y responsable.
- **Lista de espera y aviso automático** cuando se habilita la agenda de un mes.
- **Panel de asesores** con lo pendiente, lo demorado y un resumen del caso para cuando interviene una persona.
- **Persona en el circuito.** La IA solo ofrece turnos que existen en la agenda y deriva a un asesor lo que no
  puede resolver.

## Pantallas

### `/chat`: simulador del canal

Una interfaz tipo mensajería, con burbujas y horas, que reemplaza a WhatsApp en la demo.

- **Selector de teléfono** (número 1, número 2 y cliente nuevo) para mostrar que el caso se reconoce por patente
  o DNI aunque el cliente escriba desde otro número.
- **Panel lateral con el guion:** los mensajes de cada escena se envían con un clic desde el número correcto.
- Botón **"Reiniciar demo"**, que vuelve a cargar el seed.
- Si la IA real falla, responde el modo de respaldo y el simulador lo avisa.

### `/panel`: bandeja de asesores

- **Compromisos vencidos** arriba de todo.
- **Lista de casos** con estado (chip de color), patente, cliente y tiempo sin respuesta, en rojo si supera el SLA
  de 2 horas hábiles.
- **Detalle del caso:** ficha con DNI, teléfonos y mail enmascarados (botón "ver"), línea de tiempo de eventos,
  conversación y **resumen IA** en tres partes: qué pidió, qué se hizo y qué falta.
- Botón **"Habilitar agenda de &lt;mes siguiente&gt;"**: genera los turnos y le escribe solo a cada cliente en lista
  de espera con la propuesta concreta.
- **Métricas:** preguntas repetidas evitadas, compromisos cumplidos a tiempo y tiempo medio de primera respuesta.

## Guion de la demo (5 escenas, unos 5 minutos)

1. **Datos en un solo mensaje:** un cliente nuevo manda modelo, patente, km y trabajo de una vez. La IA completa la
   ficha y pide solo nombre y DNI. El caso aparece en el panel.
2. **El cliente vuelve desde otro número:** con el número 2 escribe "quiero el turno de la reparación por granizo,
   patente AE123ZZ". La IA reconoce el caso, no repregunta nada, sabe que el diagnóstico ya está hecho y ofrece
   turno de *reparación*.
3. **Agenda no habilitada:** pide el 18 del mes siguiente. La IA explica que ese mes todavía no está habilitado, la
   anota en lista de espera y crea el compromiso de avisarle.
4. **Se habilita la agenda:** en el panel se toca "Habilitar agenda". Al cliente le llega sola la propuesta del día 18.
5. **Panel:** el caso con SLA vencido en rojo y el resumen IA para que el asesor lo tome sin leer todo el chat.

## Stack

- **Next.js (App Router) + TypeScript + Tailwind CSS.**
- **Prisma + SQLite** en un archivo local.
- **Agente con tool use del lado del servidor** ([lib/agente-real.ts](lib/agente-real.ts)), con 7 herramientas:

  | Herramienta | Qué hace |
  |---|---|
  | `buscar_caso` | Busca por patente o DNI primero y por teléfono después. Devuelve ficha, estado, historial y compromisos. |
  | `actualizar_caso` | Guarda los datos extraídos del mensaje y valida patente, DNI y número de siniestro. |
  | `cambiar_estado` | Transición validada por la máquina de estados. Las inválidas se rechazan y quedan registradas. |
  | `ofrecer_turnos` | Devuelve solo turnos reales y disponibles. Si el mes no está habilitado, lo informa. |
  | `reservar_turno` | Reserva el turno y avanza el estado del caso. |
  | `crear_compromiso` | Registra toda promesa al cliente con fecha de vencimiento y responsable. |
  | `derivar_a_asesor` | Marca el caso para atención humana y genera un resumen. |

- **Proveedor de IA intercambiable** ([lib/llm/](lib/llm/)), elegido con `LLM_PROVIDER=gemini|anthropic`. Los dos
  adaptadores implementan la misma interfaz y usan las mismas herramientas. Gemini rota entre modelos Flash ante
  límites de cuota o timeouts.
- **Modo sin red** (`DEMO_MODE=mock`): un guion predefinido que recorre las 5 escenas usando las mismas reglas y la
  misma base. También es el respaldo automático si la IA falla en plena demo.
- **Reglas de negocio en el servidor** ([lib/reglas.ts](lib/reglas.ts)) con tests en Vitest.

## Cómo correrlo

Requiere Node.js 20 o superior. Con `DEMO_MODE=mock` no hace falta ninguna clave de API.

```bash
# 1. Instalar dependencias
npm install

# 2. Crear el .env a partir del ejemplo y poner DEMO_MODE=mock
cp .env.example .env        # en Windows PowerShell: Copy-Item .env.example .env

# 3. Crear la base y cargar los datos ficticios
npm run seed

# 4. Levantar la app
npm run dev
```

Abrir <http://localhost:3000> y desde ahí ir a `/chat` y `/panel`.

Las fechas del seed (agenda, mensajes y vencimientos) son relativas al momento en que se corre: el mes actual queda
habilitado y el siguiente bloqueado, para poder mostrar la escena 3. Conviene correr `npm run seed` antes de cada demo.

**Modo real (opcional):** poner `DEMO_MODE=real` en `.env` y la clave en un archivo `.env.local`, que no se commitea:

```bash
GEMINI_API_KEY=...        # con LLM_PROVIDER=gemini (por defecto)
ANTHROPIC_API_KEY=...     # con LLM_PROVIDER=anthropic
```

Si `DEMO_MODE=real` pero no hay clave, la app usa el modo mock.

**Tests:** `npm test`.

## Estructura

```
app/
  page.tsx               Inicio: el problema y los accesos a la demo
  chat/                  Simulador del canal (/chat)
  panel/                 Bandeja de asesores (/panel) y acciones del servidor
  api/chat/              Entrada del simulador al agente
  api/reiniciar/         Vuelve a cargar el seed
lib/
  agente.ts              Punto de entrada único del agente: recibe {telefono, texto}
  agente-real.ts         Bucle de tool use, independiente del proveedor
  herramientas.ts        Las 7 herramientas
  mock.ts                Guion del modo sin red
  reglas.ts              Máquina de estados y validaciones
  llm/                   Adaptadores de Gemini y Anthropic con la misma interfaz
  resumen.ts             Resumen IA del caso (con plantilla de respaldo)
  agenda.ts, lista-espera.ts, casos.ts, panel.ts ...
prisma/
  schema.prisma          Modelo de datos: Cliente, Vehiculo, Caso, Mensaje, Compromiso, Evento, Slot...
  seed.ts, sembrar.ts    Datos ficticios relativos a la fecha del seed
tests/                   Reglas duras, modo mock e integración
.claude/agents/          Subagentes usados durante el desarrollo
CLAUDE.md                Especificación del proyecto para Claude Code
```

El agente recibe `{telefono, texto}` y devuelve respuestas, sin saber de qué canal viene. El simulador solo traduce
entrada y salida; un webhook de WhatsApp haría lo mismo sin duplicar lógica.

## Qué falta para producción

- **Canal:** conectar el número real de la empresa o la plataforma de bot que ya usa, sin reemplazarla. La
  arquitectura está preparada; quedó fuera de la demo porque requiere la verificación de negocio de Meta.
- **Datos:** leer la agenda y los casos del CRM o del sistema del taller, en lugar de la base local.
- **Base:** SQLite alcanza para la demo; en producción iría una base gestionada.

## Cómo se construyó

El proyecto se hizo con [Claude Code](https://claude.com/claude-code), en cinco etapas, cada una con un plan
aprobado antes de escribir código y un commit revisable al final:

1. Esquema Prisma, seed ficticio y reglas de la máquina de estados, con tests de las reglas duras.
2. Panel de asesores leyendo de la base.
3. Simulador `/chat`, `/api/chat` y modo mock con las 5 escenas.
4. Modo real con tool use (Gemini) y capa de proveedor intercambiable.
5. Pulido visual.

[CLAUDE.md](CLAUDE.md) funciona como especificación: el problema, las restricciones, el modelo de datos, las reglas
duras, el guion de la demo (que es la definición de "terminado") y la forma de trabajo.

Se usaron dos subagentes definidos en [.claude/agents/](.claude/agents/):

- **`qa-escenarios`:** después de cada etapa corre las 5 escenas contra la app y verifica el resultado en la base,
  no solo en el texto de la respuesta.
- **`revisor-datos`:** antes de cada commit, y sobre todo el historial antes de publicar el repo, revisa que no haya
  datos personales reales, claves de API ni marcas ajenas.
