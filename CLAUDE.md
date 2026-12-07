# CLAUDE.md — Demo "Postventa con memoria de caso"

## Qué es este proyecto

Demo de una propuesta para la postventa de una concesionaria (pensada para una concesionaria).
Resuelve un problema real, visto desde el lado del cliente en el canal de WhatsApp de turnos de taller:

1. **Se repregunta todo.** El cliente da patente, DNI, versión, número de siniestro y cobertura, y semanas
   después se lo vuelven a pedir 2, 3 y 4 veces (bot, después cada asesor y después el taller).
2. **No hay estado del caso.** Le ofrecen un turno de *diagnóstico* cuando el diagnóstico ya se hizo y el
   seguro ya aprobó la reparación.
3. **Las promesas se pierden.** "Te va a llamar un asesor", "te contacto a principios del mes que viene":
   nadie hace el seguimiento y el cliente tiene que volver a escribir.
4. **Mensajes sin respuesta durante días.** Nadie ve que el cliente lleva varios días esperando.
5. **Cambia el teléfono → empieza de cero.** El caso está atado al número de WhatsApp, no al cliente ni al vehículo.
6. **Agenda no habilitada.** "Todavía no está la agenda de diciembre": no queda lista de espera ni aviso automático.

**La solución:** un asistente de IA que atiende el WhatsApp de postventa con una **ficha única de caso**
(identificada por patente y DNI), un **estado del caso** que la IA respeta, **compromisos con vencimiento**
y un **panel para asesores** que muestra lo pendiente, lo demorado y un resumen del caso para cuando
interviene una persona.

El objetivo es **mostrarlo en una entrevista mañana**: tiene que andar de forma confiable en vivo, con
compartir pantalla, en unos 5 minutos. Priorizá lo que se ve en la demo por sobre la completitud.

## Restricciones (son parte del mensaje de la demo)

- **No hay acceso a datos de la empresa.** Todos los datos son ficticios y salen del seed.
- **Canal:** un simulador de chat web, que siempre funciona. El WhatsApp real quedó descartado para la demo
  (preparado para conectar; bloqueado por verificación de negocio de Meta). En producción se conectaría al número
  de la empresa o a la plataforma de bot que ya usa, sin reemplazarla.
- **No hay integración con su sistema de gestión.** La agenda y los casos viven en la base de la demo. En
  producción se leerían de su CRM o del sistema del taller.
- **Persona en el circuito.** La IA no inventa turnos: solo ofrece slots que existen en la agenda. Lo que no
  puede resolver lo deriva a un asesor con un resumen.
- **Sin marcas ajenas.** No usar logos, colores corporativos ni nombres de empleados de una concesionaria ni de las
  marcas. Diseño neutro con la leyenda visible "Demo con datos ficticios".
- **Cero datos reales.** No copiar nombres, patentes, DNI, chasis, mails ni números de siniestro de ninguna
  captura. Si aparece algo que parece real, reemplazalo.

## Stack (decidido, no cambiar sin motivo)

- **Next.js (App Router) + TypeScript + Tailwind.**
- **Prisma + SQLite** (archivo local). La demo corre en la notebook; un deploy en Vercel con Neon es opcional y queda para después.
- **Capa de proveedor de IA intercambiable** (`lib/llm/`), elegida con `LLM_PROVIDER=gemini|anthropic`
  (por defecto `gemini`). Las dos implementan la misma interfaz (`conversar` con function calling y `completar`)
  y usan las mismas 7 herramientas que el modo mock.
  - **Gemini (el que se usa en la demo):** `@google/genai`, plan gratuito de Google AI Studio. Modelo Flash estable,
    configurable por `GEMINI_MODEL` (por defecto `gemini-3.6-flash`). Clave en `GEMINI_API_KEY`.
    El plan gratuito limita a **5 pedidos por minuto por modelo** y un mensaje con herramientas usa 2 o 3: ante un
    429, un 5xx o un timeout (15 s) el adaptador rota a otro Flash (`gemini-3.5-flash`, `gemini-3.5-flash-lite`,
    `gemini-3.1-flash-lite`; configurable con `GEMINI_MODELOS_RESPALDO`), incluso a mitad del bucle de herramientas.
    Pensamiento en nivel bajo (1-4 s por respuesta). `gemini-3.8-flash` y `3.7-flash` quedaron afuera: daban 504.
  - **Anthropic (implementado, sin probar):** `@anthropic-ai/sdk` con *tool use*. Modelo por `ANTHROPIC_MODEL`
    (por defecto `claude-sonnet-5-5`), clave en `ANTHROPIC_API_KEY`.
  - Las claves van **solo** en `.env.local`, que nunca se commitea. `.env` lleva `DEMO_MODE` y `LLM_PROVIDER`.
- **Modo demo sin red:** `DEMO_MODE=mock` responde con un guion predefinido para cada escena. Es el
  salvavidas si falla internet o la API en plena entrevista. Tiene que andar igual de bien que el modo real.
  Con `DEMO_MODE=real` sin clave se usa el mock, y si la IA falla (todos los modelos sin cuota o sin responder),
  esa respuesta la da el mock (queda un evento `MODO_RESPALDO` y el simulador muestra un aviso). Antes de caer al
  mock se restauran los turnos ofrecidos, para que el mock no reserve uno que el cliente nunca vio.
  Next recarga `.env.local` en caliente: para ensayar sin gastar cuota, poner `DEMO_MODE=mock` en `.env`.

## Modelo de datos

- **Cliente:** id, nombre, dni (normalizado, solo dígitos), email, telefonos (lista).
- **Vehiculo:** patente (normalizada, mayúsculas sin espacios), marca, modelo, version, km, clienteId.
- **Caso:** id, vehiculoId, tipo (`REPARACION_SINIESTRO` | `SERVICE` | `CONSULTA`), estado, aseguradora,
  nroSiniestro, cobertura (`TOTAL` | `TERCEROS` | `TOTAL_CON_FRANQUICIA`), fechaDiagnostico,
  seguroAprobado (bool), fechaTurno, taller, fechaPreferida (texto libre, por ejemplo "18/01"),
  ultimoMensajeClienteAt, ultimaRespuestaAt, requiereAsesor (bool), resumenIA (texto opcional).
  Los teléfonos del cliente van en una tabla `Telefono` (SQLite no tiene listas). `Slot` lleva `casoId` opcional.
- **Mensaje:** casoId, rol (`CLIENTE` | `IA` | `ASESOR`), texto, telefono, createdAt.
- **Compromiso:** casoId, descripcion, venceEl, responsable (`IA` | `ASESOR` | `TALLER`), estado (`PENDIENTE` | `CUMPLIDO` | `VENCIDO`).
- **Evento:** casoId, tipo, detalle, createdAt (es el historial que muestra el panel).
- **AgendaMes:** mes (YYYY-MM), habilitada (bool).
- **Slot:** fecha, hora, taller, tipo (`DIAGNOSTICO` | `REPARACION`), disponible.

### Máquina de estados del caso

`NUEVO → DATOS_COMPLETOS → DIAGNOSTICO_AGENDADO → DIAGNOSTICO_REALIZADO → APROBADO_SEGURO →
(REPARACION_AGENDADA | EN_LISTA_ESPERA) → EN_TALLER → ENTREGADO`

Además: `EN_LISTA_ESPERA → REPARACION_AGENDADA`, y para casos `SERVICE` el atajo `DATOS_COMPLETOS → REPARACION_AGENDADA`
(un service no pasa por diagnóstico ni seguro). Formato de siniestro válido: letras, dígitos y guiones, 5 a 20 caracteres.

Reglas duras, que valida el servidor y no el prompt:
- Si el estado es `DIAGNOSTICO_REALIZADO` o posterior, **nunca** se ofrecen slots de diagnóstico.
- Si el mes pedido tiene `habilitada = false`, el caso pasa a `EN_LISTA_ESPERA` y se crea un compromiso
  "Avisar cuando se habilite la agenda de <mes>".
- Las transiciones inválidas se rechazan y quedan registradas como evento.

## El agente (`/api/chat`)

Bucle de tool use del lado del servidor (`lib/agente-real.ts`, independiente del proveedor). Herramientas:

| Herramienta | Qué hace |
|---|---|
| `buscar_caso({patente?, dni?, telefono?})` | Busca por patente o DNI primero y por teléfono después. Devuelve ficha, estado, historial resumido y compromisos. |
| `actualizar_caso({campos})` | Guarda datos extraídos del mensaje. Valida patente (formatos `AA123AA` y `ABC123`), DNI (7 u 8 dígitos) y siniestro. |
| `cambiar_estado({estado, motivo})` | Transición validada por la máquina de estados. |
| `ofrecer_turnos({tipo, mes?})` | Devuelve slots reales y disponibles. Si el mes no está habilitado, lo informa. |
| `reservar_turno({slotId})` | Reserva y pasa el caso a `REPARACION_AGENDADA` o `DIAGNOSTICO_AGENDADO`. |
| `crear_compromiso({descripcion, venceEl, responsable})` | Toda promesa que se le haga al cliente queda registrada con fecha. |
| `derivar_a_asesor({motivo})` | Marca el caso para atención humana y genera un resumen de 3 líneas. |

Comportamiento del system prompt:
1. **Antes de preguntar algo, buscá el caso.** Nunca pidas un dato que ya está en la ficha.
2. Si el cliente manda todo en un mensaje, extraé todo y preguntá **solo lo que falta**, en un único mensaje.
3. Saludá con contexto: "Hola Laura, veo tu Taos AE123ZZ por granizo, con el diagnóstico hecho y la
   reparación aprobada por el seguro. ¿Agendamos la reparación?".
4. Español rioplatense, cordial y breve, estilo WhatsApp. Sin emojis en exceso.
5. Nunca confirmes un turno que no devolvió `ofrecer_turnos`. Ninguna promesa sin `crear_compromiso`.

## Pantallas

### `/chat` — simulador del canal
- Interfaz estilo mensajería, con burbujas y horas.
- **Selector de teléfono** arriba (número 1 / número 2 / cliente nuevo) para demostrar que, aunque cambie el número,
  el caso se reconoce por patente o DNI. "Cliente nuevo" es un tercer número para la escena 1: si la escena 1 usara
  el número 2, ese número quedaría asociado al cliente nuevo y rompería la escena 2.
- Botón "Reiniciar demo" que vuelve a cargar el seed.
- Panel lateral con el guion: los mensajes de cada escena se envían con un clic desde el número correcto.

### Datos en pantalla
- En la ficha del panel, DNI, teléfonos y email van enmascarados (`27.***.555`, `+54 9 11 ****-0111`,
  `l***@e***.com`) con un botón "ver".

### `/panel` — bandeja de asesores
- Lista de casos con estado (chip de color), patente, cliente y **tiempo sin respuesta** (en rojo si supera el SLA de 2 horas hábiles).
- **Compromisos vencidos** arriba de todo.
- Detalle del caso: ficha, línea de tiempo de eventos, conversación y **resumen IA** ("Qué pidió / qué se hizo / qué falta").
  Se genera con el botón "Generar resumen" / "Regenerar" (`lib/resumen.ts`); también lo escribe `derivar_a_asesor`.
  En modo real lo redacta el proveedor de IA; en mock, o si la IA falla, se arma con una plantilla a partir de la ficha.
  Muestra cuándo se generó y avisa si llegaron mensajes después.
- Botón de admin **"Habilitar agenda de <mes siguiente>"**: genera slots y manda un mensaje automático a cada
  caso en lista de espera ("Ya está la agenda de enero: tengo el 18/01 a las 10:30, ¿lo reservo?").
- Pequeño bloque de métricas: preguntas repetidas evitadas, compromisos cumplidos a tiempo y tiempo medio de primera respuesta.

## Canal WhatsApp real (etapa opcional, con tope de tiempo)

> **Estado: DESCARTADA para la demo. Preparado para conectar; bloqueado por verificación de negocio de Meta**
> (Meta bloqueó la cuenta de prueba). No implementarla. La demo usa solo el simulador `/chat`. La arquitectura
> de adaptador de canal (`lib/agente.ts` recibe `{telefono, texto}`) se mantiene para poder conectarla después.

Objetivo: que en la entrevista se escriba desde un celular real a un número de WhatsApp y responda el mismo
agente, mientras el panel se actualiza en vivo.

- **Proveedor:** WhatsApp Cloud API de Meta con el **número de prueba** que Meta crea gratis (permite enviar a
  hasta 5 números destinatarios verificados). Es el mismo proveedor que usa el canal actual de la empresa.
- **Arquitectura: adaptador de canal.** El agente es una única función (`lib/agente.ts`) que recibe
  `{telefono, texto}` y devuelve respuestas. `/api/chat` (simulador) y `/api/whatsapp` (webhook) solo traducen
  entrada y salida. Prohibido duplicar lógica entre canales.
- **Webhook `/api/whatsapp`:**
  - `GET`: verificación de Meta (`hub.mode`, `hub.verify_token`, `hub.challenge`) contra `WHATSAPP_VERIFY_TOKEN`.
  - `POST`: tomar `messages[0].from` y `messages[0].text.body`, responder 200 de inmediato, procesar con el
    agente y enviar la respuesta con `POST https://graph.facebook.com/<versión>/<WHATSAPP_PHONE_NUMBER_ID>/messages`
    (`type: "text"`). Ignorar los webhooks de estado (`statuses`). Deduplicar por `message.id`, porque Meta reintenta.
- **Exposición local:** `npm run dev` + túnel HTTPS (cloudflared o ngrok). La URL del webhook no puede llevar puerto.
- **Mensajes proactivos** (escena 4, cuando se habilita la agenda): se mandan como texto libre porque ocurren
  dentro de la ventana de 24 h desde el último mensaje del cliente. Fuera de esa ventana harían falta plantillas aprobadas.
- **Números:** usar exactamente el formato del número que figura en la lista de destinatarios permitidos de Meta.
- **Variables:** `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` en `.env.local`. El token
  temporal de Meta vence: generar uno nuevo la mañana de la demo.
- **Escena 2 en WhatsApp:** el "otro número" es un segundo celular cargado como destinatario de prueba.
- **Tope:** si en 1 hora y media de trabajo no responde de punta a punta, se abandona y la demo usa el
  simulador. No se usan librerías no oficiales (whatsapp-web.js, Baileys).

## Seed (todo ficticio)

- **Caso estrella:** Laura Gómez, DNI 30111222, VW Taos 1.4 TSI Comfortline, patente **AE123ZZ**, siniestro
  por granizo con "Seguros del Centro" (aseguradora ficticia), cobertura total, diagnóstico realizado,
  seguro aprobado, fecha preferida "18 del mes siguiente" (por ejemplo "18/01"). Estado `APROBADO_SEGURO`.
  Historial de mensajes de semanas atrás desde el número 1.
- 4 o 5 casos más en estados variados: uno con un mensaje sin respuesta hace 3 días (SLA vencido), uno con
  el compromiso "llamar al cliente" vencido, uno de service común y uno nuevo.
- **Agenda relativa a la fecha en que se corre el seed:** el mes actual habilitado, con slots desde mañana;
  el **mes siguiente `habilitada = false`**. Para una demo el 7/12/2026: diciembre habilitado, enero bloqueado.
  Todas las fechas del seed (mensajes, vencimientos) son relativas al momento del seed: correr `npm run seed` antes de la demo.
- Dos talleres con nombres genéricos: "Taller Centro" y "Taller Norte".

## Guion de la demo (es la definición de "terminado")

1. **Datos en un solo mensaje:** un cliente nuevo manda modelo, patente, km y trabajo de una vez → la IA
   completa la ficha y pide solo nombre y DNI. Se ve en el panel al instante.
2. **El cliente vuelve desde otro número:** con el número 2 se escribe "quiero el turno de la reparación por
   granizo, patente AE123ZZ" → la IA reconoce a Laura, **no repregunta nada**, sabe que el diagnóstico ya está
   hecho y ofrece turno de *reparación*.
3. **Agenda no habilitada:** pide el 18 del mes siguiente (por ejemplo 18/01) → la IA explica que ese mes
   todavía no está habilitado, la anota en lista de espera y crea el compromiso. En el panel aparece el compromiso con su fecha.
4. **Se habilita la agenda:** en el panel se toca "Habilitar agenda de <mes siguiente>" → a Laura le llega sola la
   propuesta del día 18. Nadie se olvidó.
5. **Panel:** se muestra el caso con SLA vencido en rojo y el resumen IA para que el asesor lo tome sin leer todo el chat.

Las 5 escenas tienen que funcionar en `DEMO_MODE=mock` y en modo real.

## Orden de construcción (hay poco tiempo)

1. Esquema Prisma + seed + reglas de la máquina de estados, con tests de las reglas duras.
2. `/panel` leyendo de la base (lista, detalle, compromisos, botón de agenda).
3. `/chat` + `/api/chat` en `DEMO_MODE=mock` con las 5 escenas.
4. Modo real con tool use (Gemini por defecto; adaptador de Anthropic listo).
5. Pulido visual y leyenda "Demo con datos ficticios".
6. ~~(Opcional) Canal WhatsApp real~~: descartada. Preparado para conectar; bloqueado por verificación de negocio de Meta.

Si no llega todo: el panel más el modo mock alcanzan para la demo. **No sumes funcionalidades fuera del guion.**

## Forma de trabajo

- Proponé un plan antes de cada etapa y esperá aprobación. Avanzá en cambios chicos y revisables.
- Las reglas de negocio van en el servidor (`lib/reglas.ts`), no solo en el prompt, y tienen tests.
- Usá los subagentes de `.claude/agents/`:
  - `qa-escenarios`: después de cada etapa corre las 5 escenas del guion y reporta qué falla.
  - `revisor-datos`: antes de cada commit revisa que no haya datos reales, claves ni marcas ajenas.
- Comandos: `npm run dev`, `npm run seed` (reinicia la base), `npm test`.
