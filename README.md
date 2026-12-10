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
  app.ts                  raíz de composición: conecta los módulos entre sí y con la infraestructura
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

Cada decisión dice qué se eligió, por qué y qué se descartó; el cómo vive en el archivo enlazado.

### 1. Monolito modular con núcleo funcional, no hexagonal

El código se organiza por módulo, no por tipo de archivo.

- **Un módulo solo se usa por su `index.ts`.** Entre módulos solo hay `import type`; `app.ts` entrega las instancias, así que no hay ciclos en ejecución.
- **Sin puertos:** `application` usa los repositorios de `infra/` directamente (tienen una sola implementación y los tests usan la base real), pero no importa `fastify`, `zod`, Prisma ni `pg`.
- **`domain` tiene solo datos inmutables y funciones puras:** sin clases ni I/O, y del repo solo importa `shared/`. Una entidad nace y cambia solo por sus funciones (`borrow`, `giveBack`). Estilo: `.claude/rules/application.md`.
- **Un módulo empieza simple** (casos de uso, repositorio y un `type`); las funciones con reglas llegan con la primera regla real.
- **ESLint hace cumplir las importaciones, con tests**, porque una regla que solo vive en un documento termina rompiéndose. Lo que ESLint no ve lo revisa el agente `revisor`.

Descartado: capas horizontales (mezclan los módulos), un puerto por repositorio (ceremonia sin segunda implementación), clases (Prisma y JSON dan objetos planos: habría que reconstruirlas en cada frontera) y un _brand_ en la entidad (no impide copiarla con otro estado y exige un cast al leerla).

### 2. Inyección de dependencias con funciones, sin contenedor

Los casos de uso son funciones que reciben sus dependencias, y TypeScript verifica el grafo completo.

- **Tres niveles de cableado:** `main.ts` crea lo del proceso (configuración, cliente de Prisma); `app.ts`, lo compartido (`db`, reloj, ids), y conecta los módulos; cada `index.ts` arma sus propias capas.
- **El reloj y el generador de ids se inyectan:** ni el dominio ni los casos de uso leen la hora ni generan ids. Los tests que dependen del tiempo fijan el reloj; los ids siguen siendo aleatorios.
- **`buildApp` va aparte de `main.ts`** para probar con `app.inject` sin abrir un puerto.

### 3. Cada módulo es dueño de sus datos: un schema por módulo, sin FK entre módulos

Una sola base. El objetivo es que se vea quién es dueño de qué y que ningún módulo dependa de los datos de otro, no preparar la extracción (que empezaría con `pg_dump -n <modulo>`).

- **Un schema de Postgres y un `.prisma` por módulo.** Solo el `infra/` del dueño usa sus tablas (ESLint; heurística que no ve alias ni SQL crudo).
- **Entre módulos, ids sin FK ni joins.** Los datos de otro módulo se piden a su API pública, también en reportes; antes de guardar un id ajeno se verifica que exista, y lo referenciado se borra de forma lógica. Esa verificación es una foto, no una garantía: si una regla entre módulos debe cumplirse siempre, esos datos son de un mismo módulo.
- **Dentro de un módulo, la integridad la garantiza la base** (FK, `UNIQUE`, índices parciales), también para reglas de negocio con concurrencia (un préstamo activo por Book). Triggers, solo técnicos (`updatedAt`, auditoría).
- **Una transacción entre módulos es una excepción** (`db.inTransaction`; reglas en `src/platform/db/database.ts`). Llamar a otro módulo dentro de ella lo une sin avisar. Si se repite, la frontera está mal o toca un evento (decisión 4).

Descartado: FK entre módulos (acopla al schema ajeno y borrar un módulo rompe `prisma generate`) y todo en `public` (la propiedad solo se vería en un nombre de archivo).

### 4. Escalera de evolución: maquinaria distribuida solo con un disparador real

Cada pieza distribuida cuesta (red que falla, datos en otra base, un broker), así que se agrega solo cuando su disparador existe.

| Paso                | Disparador                                                   | Qué agregar                                                                           |
| ------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| 1. Hoy              | Los módulos solo necesitan respuestas unos de otros          | Lo de la decisión 3 y llamadas síncronas a la API pública                             |
| 2. Reacción         | "Cuando pasa X en A, B debe hacer Y"                         | Eventos en memoria que conecta `app.ts`, solo para efectos secundarios                |
| 3. Reacción durable | La reacción no puede perderse si el proceso muere            | _Outbox_ en el schema de A (cambio y evento en una transacción) y un relay            |
| 4. Extracción       | Un módulo necesita escalar, desplegarse o tener dueño aparte | Su schema a otra base, un cliente HTTP en `app.ts` y el outbox publicado en un broker |

### 5. Tests contra Postgres real, en una base propia

Los tests de los módulos usan la app real y Postgres: sin repositorios en memoria ni mocks de la base.

- **Se gana** probar lo mismo que en producción (migraciones, restricciones, concurrencia) sin dos implementaciones por repositorio.
- **Se paga** con tener Postgres levantado y correr los archivos de test en serie.
- **La base es `<DB_NAME>_test`, para no tocar los datos de desarrollo:** se crea, se migra y se vacía sola, y el vaciado rechaza cualquier otra base. Uso: `.claude/rules/tests.md`.
- **Excepción:** `tests/domain/` prueba el dominio sin base ni app.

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

Antes de dar algo por terminado: `pnpm check` (typecheck, lint y tests). Si cambias un endpoint o un código de error, ejecuta `pnpm openapi`, revisa el diff de `docs/openapi.json` y actualiza el test. En desarrollo (`APP_ENV=development`), Swagger UI está en `http://localhost:3000/docs`; en producción no se sirve.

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
