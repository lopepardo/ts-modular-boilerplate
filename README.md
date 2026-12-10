# API modular en TypeScript con Fastify, Prisma y PostgreSQL

Plantilla para empezar una API HTTP como un **monolito modular**: un solo proceso y una sola base de datos, con módulos separados por reglas que ESLint hace cumplir. Cada módulo es dueño de su código y de sus datos y habla con los demás por contratos, así que puede salir a su propio servicio el día que haga falta, sin pagar antes el costo de operar varios.

El dominio de ejemplo (una biblioteca con `catalog` y `lending`) solo sirve para mostrar un módulo simple y uno con reglas de negocio. Se reemplaza al empezar tu proyecto.

Pila: Node.js 26 + TypeScript (ESM), Fastify 5, Prisma 7 sobre PostgreSQL 18, Zod 4, Vitest, ESLint + Prettier y pnpm.

## Cómo funciona

```text
Cliente ──► Fastify ──┬─► /books   catalog ──► schema catalog ─┐
                      │                                        ├── PostgreSQL
                      └─► /loans   lending ──► schema lending ─┘
                                       │
                                       └── import type (API de catalog) ──(lo cablea app.ts)──► catalog
```

1. Fastify recibe la petición y Zod valida body, query y params (si algo falla, responde `400`).
2. La ruta (`http/`) llama a un caso de uso (`application/`), que aplica las reglas y guarda con un repositorio (`infra/`, con Prisma). Si necesita algo de otro módulo, recibe su API pública (solo el tipo se importa) y `src/app.ts` se la entrega.
3. Cualquier error de negocio se traduce en un solo lugar a `{ "error": { "code", "message", "traceId" } }`.

## Estructura del repositorio

```text
src/
  main.ts                 arranque y apagado ordenado
  app.ts                  única raíz de composición: crea y conecta los módulos
  modules/<modulo>/
    http/                 rutas, esquemas Zod (y presenters solo si el DTO difiere del dominio)
    application/          casos de uso (usan los repositorios de `infra/` directamente)
    domain/               tipos de las entidades; reglas solo cuando el módulo ya las necesita
    infra/                repositorios concretos con Prisma (createXRepository(db))
    index.ts              la única puerta pública del módulo
  platform/               infraestructura común: configuración, base de datos, servidor HTTP, logging
  shared/                 piezas mínimas comunes: errores de negocio, reloj, generador de ids
prisma/schema/            un archivo .prisma por módulo (+ base.prisma)
tests/                    Vitest contra Postgres real (tests/domain/: reglas del dominio, sin base)
docs/openapi.json         contrato de los endpoints, generado desde los esquemas Zod (`pnpm openapi`)
docs/api.md               sobre de error y convenciones generales de la API
CONTEXT.md                vocabulario del dominio (CLAUDE.md y .claude/: instrucciones para el asistente de IA)
```

## Decisiones de arquitectura

### 1. Monolito modular por funcionalidad, con núcleo funcional en lugar de hexagonal

El código se organiza por módulo, no por tipo de archivo (`routes/`, `services/`...).

- **Cada módulo expone solo su `index.ts`**, y los módulos nunca se importan entre sí en tiempo de ejecución. Si `lending` necesita algo de `catalog`, importa solo el _tipo_ de su API pública (`import type`) y `app.ts` le entrega la instancia. La dependencia se ve en un solo lugar y no hay ciclos.
- **`application` no conoce el framework** (`http`, `fastify`, `zod`, Prisma, `pg`), pero sí usa los repositorios concretos de `infra/`: no hay una interfaz por repositorio, porque cada uno tiene una sola implementación y los tests usan la base real.
- **`domain` es un núcleo funcional:** funciones puras sin I/O, que no importan nada más. La separación entre dominio y tecnología se logra con funciones puras, no con interfaces escritas a mano.
- **ESLint lo hace cumplir y las reglas tienen tests** (`tests/architecture-rules.test.ts`): una regla que solo vive en un documento termina rompiéndose.
- **En `domain/`, datos inmutables y funciones; nunca clases.** `Loan` es un tipo `Readonly` con un _brand_ no exportado: solo nace de `borrow` (aplica las reglas) o de `rehydrateLoan` (solo `infra`). Los instantes son `Temporal.Instant`; un dato sin reglas es un `type` plano (`Book`). Es el mismo estilo de funciones que ya usan los casos de uso, repositorios y rutas.
- **Un módulo empieza simple** (casos de uso, repositorio y un `type`). El _brand_ y las funciones con reglas llegan cuando aparece una regla de negocio real.

Descartado: capas horizontales globales (mezclan los módulos), hexagonal como regla general (un puerto por repositorio es ceremonia sin segunda implementación) y entidades como clases (obligan a reconstruir instancias en cada frontera, porque Prisma y JSON usan objetos planos).

### 2. Inyección de dependencias con funciones, sin contenedor

Los casos de uso son funciones que reciben sus dependencias como argumento; no hay contenedor ni decoradores.

- **`src/app.ts` es el único lugar que crea dependencias concretas.** El flujo se lee en un archivo y TypeScript lo verifica.
- **El reloj y el generador de ids también se inyectan:** tests deterministas, sin `Date.now()` ni singletons ocultos.
- **`buildApp` está separado de `main.ts`** para probar con `app.inject` sin abrir un puerto.

### 3. Datos propios por módulo: un schema de Postgres por módulo y sin llaves foráneas entre módulos

Un solo proceso y una sola base de datos, y cada módulo es dueño de sus tablas. El objetivo es que se vea quién es dueño de qué y que un módulo no dependa de los datos de otro, no preparar cada módulo para separarlo: poder extraerlo algún día es una ventaja, no un requisito de diseño.

- **Un schema de Postgres y un archivo `.prisma` por módulo.** Si algún día hubiera que extraerlo, empezaría con `pg_dump -n <modulo>`.
- **Sin FK, relaciones ni joins entre módulos:** el id de otro módulo es una columna normal. Como la base no lo garantiza, el código verifica que exista (pidiéndoselo a la API del otro módulo) y usa borrado lógico en vez de borrar filas referenciadas.
- **Cada módulo es el único que lee y escribe sus tablas.** ESLint rechaza `prisma.<modelo>` fuera del `infra/` del dueño (heurística: no detecta alias ni SQL crudo).
- **La integridad se mueve, no desaparece:** dentro de un módulo la garantiza la base (FK, `UNIQUE`, índices parciales); entre módulos, el código.
- **La transacción compartida es una excepción documentada.** `db.inTransaction(fn)` (`platform/db/database.ts`) abre una transacción que los repositorios de cualquier módulo comparten vía `db.client()`, que se llama dentro de cada método, nunca en la fábrica. Si se necesita a menudo, la frontera está mal: rediseña o reacciona con un evento (decisión 4).
- **Los triggers** son solo técnicos (`updatedAt`, auditoría); las reglas de negocio viven en el código.

Descartado: una FK entre módulos (filtra la dependencia al schema ajeno y borrar un módulo rompe `prisma generate`) y todo en `public` (la propiedad de cada tabla solo se vería en el nombre de un archivo).

### 4. Escalera de evolución: agregar maquinaria distribuida solo cuando aparezca la necesidad

Extraer un módulo nunca es gratis (llamadas de red que fallan, datos en otra base, un broker para los eventos), así que cada pieza se agrega **solo cuando su disparador es real**.

| Paso                | Disparador                                                         | Qué agregar                                                                                                                      |
| ------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 1. Hoy              | Los módulos solo necesitan respuestas unos de otros                | Schema propio, ids en vez de FK, llamadas síncronas a la API pública del otro módulo, transacción compartida solo como excepción |
| 2. Reacción         | "Cuando pasa X en A, B debe hacer Y"                               | Eventos en memoria: A publica y `app.ts` suscribe a B (solo para efectos secundarios, no para reglas)                            |
| 3. Reacción durable | La reacción no puede perderse si el proceso muere                  | Tabla _outbox_ en el schema de A: guarda el cambio y el evento en la misma transacción, y un relay lo entrega después            |
| 4. Extracción       | Un módulo necesita escalar, desplegarse o tener dueño por separado | Mover su schema a su propia base, cambiar el adaptador de `app.ts` por un cliente HTTP y publicar el outbox en un broker         |

Si un caso de uso necesita escribir en dos módulos de forma atómica, primero cuestiona la frontera; si se sostiene, usa `db.inTransaction` (paso 1) o un evento para los efectos secundarios. Los reportes que cruzan módulos leen por la API pública de cada módulo, nunca con joins entre schemas.

### 5. Tests contra Postgres real y una base de datos propia

Los tests levantan la app real sobre el Postgres local: sin repositorios en memoria, Prisma falso ni `vi.mock` de la base.

- **Se gana** que los tests ejercitan lo mismo que producción (migraciones y restricciones incluidas; un índice único parcial se prueba con peticiones concurrentes) y que no hay dos implementaciones de cada repositorio que puedan divergir.
- **Se paga** con necesitar Postgres levantado y con que los archivos de test corran uno a la vez.
- **Los tests usan su propia base (`<DB_NAME>_test`):** `globalSetup` la crea si no existe y le aplica las migraciones, y `createTestApp()` (`tests/support/testApp.ts`) trunca las tablas de los módulos al empezar. Los datos de desarrollo nunca se tocan, y `resetDatabase` se niega a correr si la base no termina en `_test`.
- **Excepción:** `tests/domain/` prueba el dominio puro sin base de datos ni app.

## Cómo usarla

Necesitas Node.js 26, pnpm 12.15.0 (fijado en `package.json`) y Docker.

### Ejecutar localmente

```bash
cp .env.example .env            # edita DB_PASSWORD, es obligatoria
docker compose up -d postgres
pnpm install
pnpm db:generate                # obligatorio: sin el cliente de Prisma generado fallan tsc, dev y lint
pnpm db:migrate
pnpm dev                        # http://localhost:3000/health
```

Otros comandos: `pnpm test -- tests/lending.test.ts` (un solo archivo), `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm build` y `pnpm start`. Tras cada cambio en `prisma/schema/*.prisma`, repite `pnpm db:generate`.

Antes de dar algo por terminado: `pnpm typecheck && pnpm lint && pnpm test`. Si cambias un endpoint o un código de error, ejecuta `pnpm openapi`, revisa el diff de `docs/openapi.json` y actualiza el test. En desarrollo (`APP_ENV=development`), Swagger UI está en `http://localhost:3000/docs`; en producción no se sirve.

Las variables de entorno se validan al arrancar y el proceso falla rápido si alguna es inválida. Están documentadas en `.env.example`.

### Empezar un proyecto desde esta plantilla

1. Crea tu primer módulo copiando `src/modules/catalog/` (el módulo simple: `http/`, `application/`, `domain/`, `infra/` e `index.ts`) a `src/modules/<nombre>/`: renombra sus archivos y exportaciones, añade `prisma/schema/<nombre>.prisma` con su propio schema (y agrégalo a `datasource.schemas` en `base.prisma`) y móntalo en `src/app.ts`.
2. Borra los módulos de ejemplo `catalog` y `lending`, sus archivos `.prisma` y migraciones (regenéralas con `pnpm db:migrate`), sus `tests/*.test.ts` y `tests/domain/`, `docs/diagrams/` y `docs/openapi.json` (regéneralo con `pnpm openapi`). Quita su cableado de `src/app.ts`.
3. Actualiza el nombre en `package.json`, `.env.example`, `CONTEXT.md` (el vocabulario del dominio) y este README.

### Imagen de producción

- Se construye en dos etapas (el cliente de Prisma se genera dentro, sin credenciales) y corre con un usuario sin privilegios.
- Solo lee variables de entorno, así que la misma imagen sirve en cualquier lugar.
- **Las migraciones son manuales:** no se ejecutan al construir ni al arrancar. Fuera de desarrollo usa `prisma migrate deploy`, nunca `migrate dev` (puede pedir resetear la base).

```bash
docker compose --profile app up --build -d    # API + Postgres, para probar la imagen en local
pnpm db:migrate
docker compose --profile app down             # añade -v para borrar también los datos locales
```

## Límites actuales

- No hay autenticación ni autorización.
- CORS está abierto a cualquier origen.
- Los listados no están paginados; hay que paginarlos antes de usarlos con datos reales.
- No hay límite de peticiones, HTTPS ni eventos de dominio.
- Las migraciones son manuales y todavía no hay integración continua (CI).
