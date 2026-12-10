# Devlog — Service Monitor

Notas de desarrollo: qué se ha hecho en cada paso, por qué, y los conceptos que han ido saliendo.

---

## Qué es este proyecto (en una frase)

Le das al monitor una lista de webs o APIs; él las visita cada X minutos, apunta cada resultado (si respondió, cuánto tardó) y avisa por Telegram si alguna cae.

## Mapa del proyecto

```mermaid
flowchart TB
    browser["Front React (navegador) / Swagger<br/>pide datos por HTTP"]

    subgraph compose["Docker compose · se levanta con un comando"]
        api["API · FastAPI<br/>endpoints, mi código"]
        checker["Vigilante · httpx + APScheduler<br/>comprueba cada minuto"]
        db[("PostgreSQL<br/>guarda los datos")]
        vol[["Volumen pgdata<br/>sobrevive a reinicios"]]
        api --> db
        checker --> db
        db --> vol
    end

    web(["Webs vigiladas"])
    tg(["Telegram<br/>alertas al móvil"])
    browser --> api
    checker -- visita cada X min --> web
    checker -- avisa si cambia el estado --> tg

    subgraph tools["Herramientas de desarrollo"]
        uv["uv · instala librerías"]
        ruff["Ruff · revisa el estilo"]
        pytest["pytest · prueba el código"]
        gh["GitHub · historial y copia"]
    end
```

- **API** = el mostrador: por ahí se dan de alta webs, se consulta el historial... Es mi código.
- **PostgreSQL** = el archivador: guarda la lista de webs (`services`) y cada comprobación hecha. Sale de la imagen oficial de Postgres; sus datos viven en el volumen.
- **Docker compose** = la caja que monta las piezas juntas en cualquier ordenador.
- **Vigilante** = cada minuto mira qué webs toca comprobar, las visita, apunta el resultado y, si el estado cambia, avisa por Telegram.
- **Herramientas** = el taller: uv instala, Ruff ordena, pytest comprueba, GitHub guarda y enseña.

## Hoja de ruta

| Paso | Qué | Estado |
|---|---|---|
| 1 | Esqueleto del repo y primer endpoint | ✅ Hecho |
| 2 | Base de datos y migraciones | ✅ Hecho |
| 3 | CRUD de servicios + comprobaciones + alertas (el corazón) | ✅ Hecho |
| 4 | Tests y CI (GitHub Actions) | ✅ Hecho |
| 5 | Autenticación JWT con roles | ✅ Hecho |
| 6 | Front mínimo (React + TS + Tailwind + Recharts) | ✅ Hecho |
| 7 | Despliegue (DigitalOcean) | ⏳ |
| 8 | Pulido visual: bocetos rápidos en Figma y adaptación del front | ⏳ (cuando todo el sistema esté montado) |
| Extra | Redis, AWS | opcional |

## Método de trabajo (desde el paso 2)

1. Antes de cada paso: dónde encaja en el mapa y uno o dos conceptos clave.
2. Código con comentarios breves; lo mecánico se copia, las dudas se preguntan.
3. Al cerrar cada paso: tres preguntas tipo entrevista, respondidas con mis palabras y corregidas. Van a la sección "Preguntas de entrevista" de este log.

Objetivo: poder explicar el proyecto en una entrevista (el porqué), aunque no sepa escribir de memoria cada línea (el cómo).

---

## Paso 1 · Esqueleto del repo y primer endpoint (19–23 nov 2026)

### Qué se hizo

- Entorno preparado: WSL 2 (Ubuntu 22.04), Docker Desktop, uv 0.13.9, VS Code con la extensión WSL.
- Proyecto creado con `uv init`, dependencias añadidas con `uv add`.
- Primer endpoint `GET /health`, con su test.
- La app corre en Docker y se levanta con `docker compose up`.
- Primer commit y repo público: github.com/zellorz/service-monitor

### Estructura

```
service-monitor/                ← raíz: config del proyecto, Docker, Git
├── pyproject.toml              ficha del proyecto + config de Ruff y pytest
├── uv.lock                     versiones exactas de todas las dependencias
├── .python-version             "3.12"
├── src/service_monitor/        ← el código Python
│   ├── main.py                 crea la app y enchufa los routers
│   ├── core/config.py          configuración leída de variables de entorno
│   └── api/routes/health.py    primer endpoint
├── tests/test_health.py
├── Dockerfile · .dockerignore · compose.yaml
├── .env.example                plantilla de variables (va a Git)
├── .env                        valores reales y secretos (NO va a Git)
└── README.md
```

Regla práctica: configuración del proyecto en la raíz; código Python en `src/service_monitor`.

### El código, archivo a archivo

- **`core/config.py`**: clase `Settings` (pydantic-settings). Cada atributo es una variable de configuración con tipo y valor por defecto; se sobrescribe desde el entorno o el `.env`. Una sola instancia, `settings`, que importa todo el código.
- **`api/routes/health.py`**: un `APIRouter` con `GET /health`, que devuelve un `HealthResponse` (modelo Pydantic). La anotación `-> HealthResponse` hace que FastAPI valide la respuesta y la documente en Swagger. Patrón que se repetirá en todos los endpoints.
- **`main.py`**: crea `app = FastAPI(...)` y le añade el router.
- **`tests/test_health.py`**: `TestClient` llama a la app en memoria (sin servidor) y comprueba código 200 y contenido.
- **`Dockerfile`**: `python:3.12-slim` + uv fijado a 0.13.9. Dos capas: primero dependencias, luego código, para que los builds sean rápidos. Arranca con `fastapi run` (producción).
- **`compose.yaml`**: servicio `api`, puerto 8000, lee `.env`. Aquí se añadirá Postgres.

### Decisiones y por qué

- **Estructura `src/`** (la genera uv 0.13 por defecto): el código se instala como paquete en el `.venv`, así `from service_monitor...` funciona igual en tests, Docker y terminal. Es la estructura recomendada por la guía oficial de empaquetado de Python.
- **`uv.lock` en Git, `.venv` fuera**: el lock garantiza las mismas versiones en todas partes; el `.venv` se regenera en cada máquina.
- **`.env` fuera de Git, `.env.example` dentro**: los secretos se quedan en cada máquina; la plantilla documenta qué variables existen.
- **`.dockerignore`**: evita meter el `.venv` local o el `.env` en la imagen.
- **Docker desde el día 1**: requisito del proyecto (`git clone` + `docker compose up`); más fácil mantenerlo desde el principio que adaptarlo al final.
- **Ruff y tests desde el primer endpoint**: el código nace limpio y comprobado; GitHub Actions solo tendrá que repetir lo mismo.
- **Conventional Commits** (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`): historial legible.

---

## Paso 2 · Base de datos y migraciones (26 nov 2026)

### Qué se ha hecho
- **Postgres en compose**: segundo servicio `db` con la imagen oficial `postgres:18`, volumen `pgdata`, healthcheck (`pg_isready`) y la API esperando a que esté sana (`depends_on: service_healthy`).
- **Variables** `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` en `.env` / `.env.example`.
- **Librerías**: `sqlalchemy` (ORM), `psycopg[binary]` (driver), `alembic` (migraciones).
- **`config.py`**: campos de Postgres obligatorios + propiedad `database_url` que construye la URL de conexión.
- **Host**: desde mi terminal la BD está en `localhost`; dentro de compose, en `db` (nombre del servicio). Por eso compose pasa `POSTGRES_HOST: db` a la API.
- **`core/db.py`**: `engine` (conexiones), `SessionLocal` (fábrica de sesiones), `Base` (madre de los modelos) y `get_db()` (una sesión por petición).
- **`/health`** ahora hace `SELECT 1`: si la BD no responde, devuelve **503** en lugar de reventar. Probado parando y arrancando `db`.
- **Primer modelo** `Service` (tabla `services`): `id`, `name`, `url`, `interval_minutes`, `is_active`, `created_at`.
- **Alembic**: `alembic init migrations`; en `migrations/env.py` se importan los modelos, se usa `settings.database_url` y `target_metadata = Base.metadata`. Primera migración autogenerada (`create services table`) y aplicada con `alembic upgrade head`. Comprobado en psql: tablas `services` y `alembic_version`.
- Ruff excluye `migrations/versions` (código generado).

### Detalle: `default` vs `server_default`
`default=5` lo pone **Python** al crear el objeto; `server_default=func.now()` lo pone **Postgres**. Por eso en `\d services` solo `created_at` tiene default en la base de datos. Si alguien insertara filas con SQL a mano, solo `created_at` se rellenaría solo.

### Comandos de Alembic
```bash
uv run alembic revision --autogenerate -m "mensaje"   # crear migración comparando modelos vs BD
uv run alembic upgrade head                            # aplicar todas las pendientes
uv run alembic current                                 # en qué versión está la BD
uv run alembic downgrade -1                            # deshacer la última
```
Flujo cada vez que cambie un modelo: tocar el modelo → `revision --autogenerate` → revisar el archivo generado → `upgrade head` → commit.

### Decisiones y por qué
- **SQLAlchemy síncrono** (sin async): más fácil de entender y depurar; de sobra para este volumen.
- **URL construida en `Settings`** a partir de variables sueltas: un solo sitio para la configuración; la contraseña nunca aparece en el código.
- **`server_default=func.now()`** para `created_at`: la fecha la pone Postgres, fiable aunque escriban varias máquinas.
- **Modelos en `models/`, schemas en `schemas/`**: lo que se guarda no es lo mismo que lo que se enseña.

---

## Paso 3a · CRUD de servicios (28 nov 2026)

### Qué se hizo
- **Schemas** en `schemas/service.py`: `ServiceBase` (campos comunes), `ServiceCreate`, `ServiceUpdate` (todo opcional) y `ServiceRead` (con `id` y `created_at`, `from_attributes=True` para construirlo desde el modelo).
- **Router** `api/routes/services.py` con prefijo `/services` y cinco endpoints: `GET` (listar), `POST` (crear, 201), `GET /{id}`, `PATCH /{id}`, `DELETE /{id}` (204).
- `get_service_or_404()` reutilizado por los tres endpoints que buscan por ID.
- Probado en Swagger y comprobado en Postgres con `SELECT`.

### Ideas clave del código
- `payload: ServiceCreate` → FastAPI lee el JSON, lo valida y lo entrega comprobado.
- Guardar con SQLAlchemy: `db.add()` → `db.commit()` (aquí se escribe de verdad) → `db.refresh()` (relee id y fecha).
- `model_dump(exclude_unset=True)` en el PATCH → solo los campos enviados.
- `HttpUrl` normaliza las URLs (añade la `/` final).
- Fechas en UTC (la `Z` final).

### Lecciones del paso 3a
- **Swagger rellena el cuerpo con un ejemplo**: si no se borra, se envía. Así acabaron dos servicios llamados "string" y Google renombrado.
- **Los IDs no se reutilizan**: los huecos son normales.
- **Sin `ORDER BY`, Postgres no garantiza orden.**
- Si una terminal está ocupada por el servidor, abrir otra (**+** o Ctrl+Shift+ñ), o dividir el panel.

---

## Paso 3b · El vigilante (28 nov 2026)

### 3b.1 · Comprobaciones manuales
- **Modelo `Check`** (tabla `checks`): `id`, `service_id` (clave foránea a `services.id` con `ondelete="CASCADE"` e índice), `checked_at`, `is_up`, `status_code`, `response_time_ms`, `error`. Migración autogenerada y aplicada.
- **Schema `CheckRead`** (solo lectura: las comprobaciones no las crea el cliente).
- **`monitoring/checker.py` → `run_check(db, service)`**: visita la URL con httpx (timeout 10 s, sigue redirecciones), mide el tiempo y guarda un `Check`. Dos tipos de caída: responde con error (`status_code` 500…) o no responde (DNS, timeout → va al `except`, guarda el motivo en `error`).
- **Endpoints**: `POST /services/{id}/check` (comprueba ahora, 201) y `GET /services/{id}/checks?limit=50` (historial, más reciente primero).
- Probado: Google → `is_up: true`, 200, ~250 ms. Dominio inexistente → `is_up: false`, `ConnectError: Name or service not known`. CASCADE comprobado.

### 3b.2 · Comprobaciones automáticas
- **APScheduler** (`>=3.10,<4`: versión 4 cambia la API; limitar evita roturas).
- **`monitoring/scheduler.py`**: un único job cada 60 s, `check_due_services()`, que mira los servicios activos y comprueba los que llevan más de su intervalo sin comprobarse (con 10 s de margen).
- **`lifespan` en `main.py`**: arranca el scheduler al iniciar la API y lo apaga al cerrarla. Interruptor `SCHEDULER_ENABLED` en `Settings`.
- **Logging**: `logging.basicConfig(level=INFO)` + `logger = logging.getLogger(__name__)`; cada módulo firma sus mensajes.
- WARNING "was missed by 0:00:02": el primer tic se calculaba al importar y el scheduler arrancaba 2 s después; APScheduler solo tolera 1 s por defecto. Solución: `misfire_grace_time=30`.

### Decisiones y por qué
- **Lógica fuera de los endpoints** (`monitoring/`): la usan el endpoint y el scheduler.
- **Un tic único** en vez de una tarea por servicio: la BD es la única fuente de verdad, sin sincronizar tareas con el CRUD.
- **Scheduler dentro del proceso de la API**: simple para empezar. Limitación conocida: con varias instancias de la API habría varios relojes duplicando comprobaciones (solución futura: proceso aparte o un lock, p. ej. con Redis).
- **Consulta del último check por servicio** (una consulta por servicio): simple y suficiente para pocos servicios; con miles se haría en una sola consulta.

### Lecciones del paso 3b
- En Swagger, lo que cuenta es **Server response**; **Responses** es documentación fija con datos de ejemplo.
- `[]` con 200 = lista vacía (el recurso existe, pero no tiene elementos). Distinto de 404.
- `POST .../check` hace; `GET .../checks` consulta.
- JSON: textos entre comillas, números sin ellas.
- 422 con "JSON decode error" = JSON mal escrito; 422 con otro `msg` = datos que no pasan la validación.

---

## Paso 3c · Alertas por Telegram (30 nov 2026)

### Qué se hizo
- **Bot de Telegram** creado con @BotFather. Token y chat_id en `.env` (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`); vacíos en `.env.example`.
- **`Settings`**: `telegram_bot_token` y `telegram_chat_id` opcionales (`| None = None`). Sin ellos, el monitor funciona y solo registra la alerta en el log.
- **`monitoring/alerts.py`**:
  - `send_telegram(text)`: `POST` a la API de Telegram con httpx. Si falla, registra el código y la explicación de Telegram, nunca la URL (lleva el token).
  - `notify_if_state_changed(service, previous_is_up, check)`: solo avisa si el estado cambia. 🔴 al caer, ✅ al recuperarse. Primera comprobación OK = sin aviso.
- **`run_check`**: antes de comprobar, lee el `is_up` del último check; al final llama a `notify_if_state_changed`. Así avisan tanto el reloj como el botón manual.
- **`main.py`**: `logging.getLogger("httpx").setLevel(logging.WARNING)`.
- Probado: DOWN → 🔴, DOWN otra vez → nada, UP → ✅.

### Incidente: token expuesto en el log
httpx registra en INFO la URL completa de cada petición, y la URL de Telegram lleva el token. Apareció en la consola y se copió en un chat.
**Qué se hizo:** revocar el token en @BotFather (`/revoke`), poner el nuevo en `.env`, y silenciar los INFO de httpx.
**Lección:** un secreto que sale de su sitio se da por quemado y se cambia. Y ojo con lo que registran las librerías, no solo mi código.

### Lecciones del paso 3c
- En `getUpdates`, el chat_id es el `id` dentro de `"chat"`, no el `update_id` (se parecen mucho). Error "chat not found" = chat_id incorrecto.
- Un 201 sin línea de Telegram en el log = no había cambio de estado, no se intentó enviar.
- Errores 4xx de Telegram: 401 token mal · 404 URL mal (token con "bot" delante) · 400 chat not found.
- Los IDs son matrículas, no contadores. Para vaciar la BD de pruebas en local: `TRUNCATE services RESTART IDENTITY CASCADE;` (nunca en producción).

---

## Paso 4 · Tests y CI (30 nov – 1 dic 2026)

### Lo esencial (sin fontanería)
1. **Un test es: preparar, hacer, comprobar.** Para entenderlo basta con leer su nombre y sus `assert`.
2. **Los tests no tocan mis datos ni internet**: base de datos propia que se limpia tras cada test, y webs/Telegram simulados.
3. **Si un test falla, dice qué comportamiento se ha roto**, con el caso concreto y la evidencia.

### 4a · Entorno de tests y tests del CRUD
- Base de datos aparte: `monitor_test` (creada una vez con `docker compose exec db createdb -U monitor monitor_test`).
- **`tests/conftest.py`** (se carga antes que cualquier test):
  - Variables de entorno al principio (tienen prioridad sobre `.env`): `POSTGRES_DB=monitor_test`, reloj apagado, Telegram vacío.
  - Fixture `create_tables` (una vez por ejecución): crea las tablas desde los modelos y las borra al final.
  - Fixture `db`: sesión dentro de una transacción que se deshace (*rollback*) al acabar cada test → aislamiento.
  - Fixture `client`: `TestClient` con `dependency_overrides[get_db]` → los endpoints usan la sesión de test.
- **`tests/test_services.py`**: 6 tests (lista vacía, valores por defecto, URL inválida → 422, 404, PATCH parcial, DELETE).

### 4b · Tests del vigilante y las alertas
- **`tests/test_monitoring.py`**:
  - Unitarios: `test_alerts_only_on_state_change` con `@pytest.mark.parametrize` (6 casos: la tabla de la lógica de alertas).
  - Integración: `run_check` con `respx` (simula respuestas 200, 500 y `ConnectError` sin salir a internet).
  - Fixture `sent` con `monkeypatch`: sustituye `send_telegram` por una lista que apunta los mensajes.
- Resultado: **16 tests en ~0,4 s**.
- Prueba de romperlo: comentar `if previous_is_up == check.is_up: return` → fallan los casos `[True-True-0]` y `[False-False-0]`, con el mensaje exacto que se habría enviado.

### 4c · GitHub Actions
- **`.github/workflows/ci.yml`**: en cada push a `main` (y en pull requests), una máquina Ubuntu con Postgres (`services`) ejecuta `uv sync --locked`, `ruff check`, `ruff format --check` y `pytest`.
- Sello en el README: `![CI](https://github.com/zellorz/service-monitor/actions/workflows/ci.yml/badge.svg)`.
- Acciones: `actions/checkout@v6` y `astral-sh/setup-uv@v7` (las versiones anteriores daban el aviso de Node.js 20 obsoleto; `setup-uv@v10` no existe como etiqueta).

### Decisiones y por qué
- **`create_all` en tests en lugar de Alembic**: más rápido; los tests prueban la app, no las migraciones.
- **Transacción + rollback por test**: aislamiento sin tener que borrar datos a mano.
- **Contraseña de Postgres escrita en `ci.yml`**: no es un secreto, es una base de datos de usar y tirar. Los secretos de verdad irían en GitHub Secrets.

### Lecciones del paso 4
- `ruff format` con Auto Save `afterDelay` no se aplica solo → ejecutar `uv run ruff format .` antes de cada commit (y el CI lo comprueba).
- `*:Zone.Identifier`: archivos "fantasma" de Windows al arrastrar descargas a WSL → ignorados en `.gitignore`; mejor copiar con `cp` desde la terminal.
- `pyproject.toml` = lista de la compra (versiones mínimas); `uv.lock` = ticket (versiones exactas). Cambian los dos con cada `uv add`/`uv remove`.
- Paquete / librería / dependencia: lo que se instala con `uv add` es una **dependencia**. Plugin = algo que amplía otra herramienta.
- Fijar versiones (`@v6`, `<4`) evita sorpresas, pero no se actualizan solas.
- Las etiquetas de las GitHub Actions hay que comprobarlas: no todas las versiones tienen etiqueta corta.
- `docker compose up` es **idempotente**: si ya está encendido, no hace nada.
- Cada push a `main` = una ejecución nueva en la pestaña Actions.

---

## Paso 5 · Autenticación JWT con roles (1–3 dic 2026)

### Lo esencial
**El login te da una pulsera (token). Los endpoints protegidos piden la pulsera mediante una dependencia (`CurrentUser` o `AdminUser`). Sin pulsera, 401; con pulsera pero sin permiso, 403.**

### Qué se hizo
- **Dependencias**: `pwdlib[argon2]` (hash de contraseñas) y `pyjwt` (tokens).
- **`JWT_SECRET_KEY`** en `.env` (generada con `openssl rand -hex 32`), obligatoria y de **mínimo 32 caracteres** (`Field(min_length=32)`): la app no arranca con una clave débil. `jwt_algorithm="HS256"`, `access_token_expire_minutes=60`.
- **Modelo `User`** (tabla `users`): `email` único, `hashed_password` (nunca la contraseña), `role` (`Role.USER` / `Role.ADMIN`, un `StrEnum`), `created_at`. Migración aplicada.
- **`core/security.py`**: `hash_password` / `verify_password` y `create_access_token` / `decode_access_token` (el token lleva `sub` = id del usuario y `exp` = caducidad).
- **Schemas** (`schemas/user.py`): `UserCreate` (email validado, contraseña ≥ 8), `UserRead` (**sin** `hashed_password`), `Token`.
- **`api/deps.py`**: `DbSession` (movido desde `services.py`), `get_current_user` (token → usuario, o 401), `require_admin` (o 403), alias `CurrentUser` y `AdminUser`.
- **`api/routes/auth.py`**: `POST /auth/register` (201, o 409 si el email existe), `POST /auth/login` (formulario OAuth2 → token; mismo mensaje para email o contraseña incorrectos), `GET /auth/me`.
- **Servicios protegidos**: lectura (`GET`) → `CurrentUser`; escritura y comprobación manual → `AdminUser`. `/health`, `/auth/register` y `/auth/login` siguen públicos.
- **Primer admin**: `UPDATE users SET role = 'admin' WHERE email = '...';` directamente en Postgres.
- **Tests**: fixtures `admin_client` y `user_client` (crean un usuario y le ponen la cabecera `Authorization: Bearer <token>`); `test_services.py` pasa a usar `admin_client`; nuevo `test_auth.py` con 8 tests de las puertas. **24 tests.**

### Decisiones y por qué
- **El rol no va dentro del token**, se consulta en la BD en cada petición: un ascenso o una retirada de permisos tiene efecto inmediato, sin repetir el login.
- **`UserRead` sin `hashed_password`**: aunque un endpoint devuelva el objeto `User`, el schema de respuesta filtra la contraseña.
- **Mismo error para email inexistente y contraseña incorrecta**: no revela qué emails están registrados.
- **Primer admin con SQL**: resuelve el "huevo y la gallina" sin abrir un endpoint peligroso.

### Lecciones del paso 5
- `_` como nombre de parámetro = "lo necesito, pero no uso el valor" (aquí, solo para que pase el portero).
- Proteger endpoints rompe los tests que no llevan pulsera (401): es la prueba de que funciona. No hacer push con el CI en rojo; arreglar los tests y hacer un solo commit.
- `InsecureKeyLengthWarning`: PyJWT avisa si la clave tiene menos de 32 bytes.
- El login recibe un formulario (`data=` en los tests), no JSON.
- `UPDATE` sin `WHERE` cambia todas las filas.
- Imports: dentro de cada grupo, orden alfabético por módulo (`pydantic` antes que `pydantic_settings`). Lo arregla `ruff check --fix`.

---

## Paso 6 · Front (3–10 dic 2026)

### Lo esencial
1. **El front es otro cliente de la misma API**, como Swagger, pero con interfaz propia. Se descarga al navegador y se ejecuta allí.
2. **React = componentes + estado.** Un componente es una función que devuelve lo que se ve; cuando cambia su estado (`useState`), React lo redibuja.
3. **El front oculta; la API protege.** Ocultar un botón es comodidad, no seguridad.

### Equivalencias Python ↔ JavaScript
| Back (Python) | Front (JavaScript) |
|---|---|
| Python | Node.js (para las herramientas) |
| uv | npm |
| `pyproject.toml` / `uv.lock` | `package.json` / `package-lock.json` |
| `.venv/` | `node_modules/` |
| `uv run fastapi dev` | `npm run dev` (Vite) |
| `ruff check` | `npm run lint` (ESLint) |
| `ruff format` | Prettier (no instalado) |
| schemas Pydantic | `type` de TypeScript |
| httpx | `fetch` |
| f-strings `f"...{x}"` | template strings `` `...${x}` `` |

### 6a · Instalación
- **Node** con **nvm** (`nvm install --lts`). nvm es a Node lo que uv a Python.
- **Proyecto**: `npm create vite@latest frontend -- --template react-ts` → carpeta `frontend/` en el mismo repo (**monorepo**). Linter: ESLint (estándar de la industria).
- **Tailwind v4**: `npm install tailwindcss @tailwindcss/vite`, plugin en `vite.config.ts`, `@import "tailwindcss";` en `index.css`. Las clases de Tailwind funcionan como tokens de diseño.
- **Cadena SPA** (*Single Page Application*): `index.html` (página casi vacía con `<div id="root">`) → `src/main.tsx` (carga el CSS y pinta `<App />` en `root`) → `src/App.tsx` (decide qué pantalla se ve).

### 6b · Conexión con la API y login
- **Proxy de Vite** (`vite.config.ts`): todo lo que el front pide a `/api/...` se reenvía a `http://localhost:8000/...`. Evita el bloqueo **CORS** (puertos distintos = sitios distintos para el navegador) y se parece a producción.
- **`src/api.ts`**: todas las llamadas a la API en un sitio (`login`, `getMe`, `getServices`, `createService`, `deleteService`, `getChecks`) y los tipos (`User`, `Service`, `Check`).
- **`LoginForm.tsx`**: inputs controlados (`value` + `onChange`), estados de error y de carga, `event.preventDefault()`, prop `onLogin`. El login envía un formulario (`URLSearchParams`), no JSON.
- **`App.tsx`**: guarda el token en `localStorage` (sobrevive a recargar); `useEffect` pregunta a `/auth/me` quién eres; si el token ha caducado, vuelve al login.
- Fondo azul de los campos = **autocompletado de Chrome** → arreglado con `color-scheme: dark` y el truco de `-webkit-autofill` en `index.css`.

### 6c · Lista de servicios
- **`ServiceList.tsx`**: `services.map(...)` con `key={service.id}`; estados de **cargando, error y vacío**.
- **Componentes base** en `src/components/`: `Card`, `StatusBadge` (Up / Down / Pending), `Button` (variantes `primary`, `secondary`, `danger`).
- **Back adaptado al front**: schema `ServiceWithStatus` (servicio + `last_check`) y `get_last_check()` en `GET /services`. Test nuevo (25 tests).
- Hora local: `new Date(checked_at).toLocaleTimeString()` convierte el UTC de la API a la hora del navegador.
- **Polling** cada 30 s con `setInterval`, y limpieza con `return () => clearInterval(timer)` (como el `yield` de `get_db`: prepara, funciona y limpia).
- **`AddServiceForm.tsx`** (solo admin, `isAdmin`): JSON con `JSON.stringify`, validación del navegador (`type="url"`, `min`/`max`) además de la de Pydantic.
- **Borrar** (solo admin): `window.confirm` antes de una acción destructiva; `.filter()` para quitar la tarjeta sin recargar.

### 6d · Gráfica del historial
- **Recharts** (`npm install recharts` dentro de `frontend/`).
- **`ServiceHistory.tsx`**: pide las últimas 50 comprobaciones, calcula el **uptime** (% de comprobaciones correctas), da la vuelta a los datos (`[...checks].reverse()`, la API devuelve la más reciente primero) y dibuja una `LineChart`. Los **huecos en la línea son caídas** (`response_time_ms` es `null`).
- Botón **History** por tarjeta, patrón **acordeón** (`openId`: solo una abierta a la vez).

### Decisiones y por qué
- **Proxy en lugar de configurar CORS** en la API: más simple y igual que en producción.
- **Polling en lugar de WebSockets**: suficiente para un panel que se refresca cada 30 s; con tiempo real o mucho tráfico, WebSockets.
- **Token en `localStorage`**: simple y suficiente para el proyecto. Contrapartida: si la web tuviera una vulnerabilidad XSS, un script podría leerlo; la alternativa más segura es una cookie `httpOnly`.
- **La API se adapta a lo que necesita la pantalla** (`last_check` en el listado) en lugar de obligar al front a hacer muchas peticiones.
- **Componentes base** para que el restyling de la fase 8 se haga en un solo sitio.

### Experimento: API frente a `psql`
Cadena: `Swagger / front / curl → API (reglas) → Postgres`; `psql` entra directo a Postgres.
- Sin login: `GET /services` en Swagger → 401; `SELECT` en `psql` → datos.
- Insertado por `psql` un servicio "Broken" con URL `hola`: la BD lo aceptó; la API, al leerlo, no pasaba la validación de `HttpUrl` → **500 en `GET /services` para todos** ("Could not load services"). Arreglado con `DELETE FROM services WHERE name = 'Broken';`.
- Conclusión: las reglas (autenticación, autorización, validación) viven en la API; los datos deben entrar siempre por ella. `psql` = puerta trasera de administración.

### Lecciones del paso 6
- **Los comandos de npm, siempre dentro de `frontend/`.** Un `npm install` en la raíz creó otro `package.json` y `node_modules` con **una segunda copia de React** → pantalla en blanco y *Invalid hook call* en la consola. Arreglo: borrar esos archivos de la raíz, reinstalar dentro de `frontend/` y `npm run dev -- --force`.
- `npm uninstall` quita una dependencia de un proyecto; para deshacer algo creado por error, se borran esos archivos (tras comprobarlos con `cat`).
- `npm ls react`: una sola versión y `deduped` = bien.
- **Vite cachea las dependencias** (`node_modules/.vite`). Si el front hace cosas raras tras instalar algo: `npm run dev -- --force` + Ctrl+Shift+R (= Ctrl+F5, recarga sin caché).
- `--` separa las opciones de npm de las del programa que arranca.
- Opciones largas con dos guiones (`--lts`), cortas con uno (`-v`).
- **Pantalla en blanco en React = error de JavaScript** → F12 → Console, primera línea roja.
- **F12 → Network**: ver las peticiones del front a la API (Headers, Payload, Response). **Application → Local storage**: ver el token.
- Pantalla roja de Vite = el código no compila (p. ej. un import a un archivo que no existe).
- Imports: `./` = misma carpeta, `../` = carpeta superior. Si VS Code marca un error que ya no existe: Ctrl+Shift+P → *TypeScript: Restart TS Server*.
- En JSX, minúscula = elemento HTML (`<div>`), mayúscula = componente (`<Card>`).
- ESLint no modifica el código (solo avisa); el formateador del mundo JS es Prettier.
- Los colores del resaltado de sintaxis dependen del tema: guiarse por el texto, no por el color.
- `git check-ignore -v <ruta>` y `git add --dry-run` para comprobar qué se subiría.
- En el resumen de un commit, `insertions` y `deletions` son **líneas**, no archivos.
- Aviso de npm de versión nueva: ignorarlo; npm se actualiza junto con Node.

---

## Pendientes

### Traducir los comentarios del código al inglés
Decisión (30 nov): todo el código en inglés (comentarios, docstrings, variables, logs, commits); el devlog sigue en castellano. Pendiente de hacer con Claude Code. Commit al terminar: `refactor: translate code comments to English`.

Para encontrar restos: Ctrl+Shift+F, activar `.*` (regex), buscar `[áéíóúñ¿¡]`, excluir `docs, migrations/versions`.

### Varios chats de Telegram
Hecho en código (`TELEGRAM_CHAT_IDS=123,-100456`, `telegram_chat_id_list` en `Settings`, `try` dentro del bucle para que un chat que falle no corte los demás). Grupo: añadir el bot, mencionarlo (`/start@bot`), id negativo de `"chat"` en `getUpdates` (con el signo menos).

### Criterio para el front (decidido el 3 dic)
Primero funcional, después pulido. Mientras se construye: valores por defecto de Tailwind (ya son un sistema de diseño: escalas cerradas de espaciado, tipografía y color) y componentes base reutilizables (`Button`, `Card`, `Input`…) para que el restyling posterior se haga en un solo sitio. Los bugs visuales (p. ej. el fondo azul del autocompletado de Chrome) se arreglan en el momento; los gustos, en la fase 8 con bocetos en Figma.

### Ideas para después del paso 7
- **Evitar falsas alarmas (falsos positivos).** El monitor no distingue entre "la web no responde" y "mi conexión ha fallado": en ambos casos guarda DOWN. Observado el 30 nov: WoW saltó 🔴 y al minuto ✅ (¿microcorte suyo o mío?). Pista: si la comprobación caída tiene `status_code` 5xx, el fallo es suyo; si tiene `status_code: null` con `ConnectError`/`ReadTimeout`, pudo ser cualquiera. Soluciones, de simple a completa:
  1. **Confirmar antes de avisar:** alertar solo tras 2 fallos seguidos (o reintentar a los pocos segundos). Candidata a hacerse junto a los tests del paso 4, porque es lógica pura y se puede testear sin red.
  2. **Comprobación de control:** si algo falla, comprobar también una web fiable; si esa también falla, el problema es mío y no se avisa.
  3. **Varias ubicaciones:** comprobar desde varios sitios y avisar solo si coinciden (lo que hacen los servicios profesionales). El despliegue en DigitalOcean ya reduce mucho el problema.
- **Comprobaciones TCP, no solo webs.** Hoy el monitor solo hace peticiones HTTP (como un navegador). Muchos servicios (servidores de juegos, bases de datos, servidores de correo…) no hablan HTTP, sino que escuchan en un puerto TCP propio. Ampliación: un campo `check_type` (`http` | `tcp`) en el modelo `Service` (+ migración), un campo de puerto, y una función `run_tcp_check` que intente abrir una conexión a `host:puerto` (si conecta, está arriba). Limitaciones a tener en cuenta: un puerto abierto no garantiza que el servicio funcione; los servicios UDP no se pueden comprobar así; algunos servidores bloquean conexiones no solicitadas. Si el servicio tiene página o API de estado oficial, mejor usar esa.
  - **Ejemplo donde sí funciona: servidores de Minecraft (Java Edition).** Escuchan en TCP, puerto 25565 por defecto, y tienen un mecanismo pensado para que cualquiera consulte su estado (*Server List Ping*: el mismo que usa el juego para mostrar la lista de servidores), que devuelve si está online, jugadores conectados, versión y latencia. Las direcciones de los servidores públicos se anuncian abiertamente. Primer nivel: comprobar que el puerto acepta conexión; segundo nivel: hablar el *Server List Ping* para saber si responde de verdad (en Python existe la librería `mcstatus`).
  - **Ejemplo donde no conviene: WoW Forever** (oficial de Blizzard, sin lista de reinos tradicional). Los servidores de login de Blizzard no están documentados para terceros y dan servicio a varios juegos a la vez, así que un puerto abierto no dice gran cosa. Ahí lo sensato es la página de estado oficial de Blizzard o su API para desarrolladores.

### Dónde se cambia el texto de las alertas
`monitoring/alerts.py` → `notify_if_state_changed`, las dos líneas `text = f"..."`. Lo que va entre `{}` se rellena con datos reales (`{service.name}`, `{check.response_time_ms}`…).

---

## Rutina de trabajo

### Al empezar
1. Abrir Docker Desktop (esperar a la ballena quieta).
2. VS Code → File → Open Recent → `service-monitor [WSL: Ubuntu]`.
3. `docker compose up -d db` y `docker compose ps` (esperar `healthy`).
4. Si he trabajado en el portátil: `git pull`.
5. `uv run fastapi dev src/service_monitor/main.py` en una terminal (desde la raíz).
6. `npm run dev` en otra terminal (desde `frontend/`) → http://localhost:5173.
7. Una tercera terminal para comandos. Mirar siempre el prompt: npm dentro de `frontend/`; uv y git en la raíz.

### Al terminar
1. Ctrl+C en la terminal de la API y en la del front.
2. `docker compose stop` (los datos siguen en el volumen).
3. Opcional, para liberar RAM (jugar): cerrar Docker Desktop y `wsl --shutdown` en PowerShell.

### ¿`fastapi dev` o `docker compose`?
| Situación | Qué usar |
|---|---|
| Programando (lo normal) | `docker compose up -d db` + `uv run fastapi dev ...` (recarga sola, logs al momento) |
| Comprobar "como en producción" (antes de un commit importante, si toco Dockerfile/compose, para enseñarlo) | `docker compose up --build` |

Nunca los dos a la vez: comparten el puerto 8000 y habría dos relojes.

---

## Conceptos clave

### Clave foránea
Columna que apunta al `id` de otra tabla (`checks.service_id` → `services.id`). Postgres impide referencias a filas inexistentes. `ondelete="CASCADE"`: al borrar el servicio, se borran sus comprobaciones.

### Parámetro de ruta vs parámetro de consulta
- Ruta: parte de la URL, identifica el recurso (`/services/5`).
- Consulta (*query*): detrás de `?`, opciones (`/services/5/checks?limit=10`).

### Tarea en segundo plano y lifespan
APScheduler es un despertador dentro del proceso de la API que ejecuta una función cada X tiempo. `lifespan` es el mecanismo de FastAPI para hacer cosas al arrancar (encender el reloj) y al apagar (pararlo).

### Logs y niveles
INFO = informativo · WARNING = algo raro pero sigue funcionando · ERROR = algo ha fallado. Cada línea indica qué módulo la escribió.

### CRUD y REST
CRUD = Create, Read, Update, Delete. REST = una ruta por recurso (`/services`) y el método HTTP dice la operación.

| Operación | Método + ruta | Respuesta |
|---|---|---|
| Crear | `POST /services` | 201 + el creado |
| Listar | `GET /services` | 200 + lista |
| Ver uno | `GET /services/5` | 200 / 404 |
| Modificar | `PATCH /services/5` | 200 + actualizado |
| Borrar | `DELETE /services/5` | 204 (vacío) |

### Schema
La plantilla de un formulario: qué campos lleva un JSON, de qué tipo y con qué reglas. Uno por dirección, como en un hotel: ficha de check-in (`Create`, sin habitación ni fecha), formulario de cambios (`Update`, todo opcional), recibo (`Read`, con todo).

### Códigos 4xx vs 5xx
4xx = el problema está en lo que pidió el cliente (404 no existe, 422 datos inválidos). 5xx = el problema está en el servidor (500 error en mi código, 503 una dependencia caída).

### Base de datos, tabla, SQL
Postgres guarda los datos en **tablas** (filas y columnas, como una hoja de cálculo). Se le habla en **SQL**: `SELECT * FROM services WHERE interval_minutes = 5;`

### ORM (SQLAlchemy)
Traductor entre Python y las tablas. Una clase (`Service`) = una tabla (`services`); un objeto = una fila. Escribo Python y SQLAlchemy genera el SQL.

### Driver (psycopg)
La pieza que lleva el SQL hasta Postgres por la red y trae la respuesta. SQLAlchemy redacta, psycopg hace de mensajero.

### Migración (Alembic)
Archivo que describe un cambio en la **estructura** de la BD ("crea la tabla services", "añade la columna email"). Es como Git para la estructura: numeradas, en orden, y Alembic sabe cuáles faltan en cada máquina.

### Modelo vs schema
| | Modelo (SQLAlchemy) | Schema (Pydantic) |
|---|---|---|
| Representa | Una tabla | La forma del JSON que entra/sale de la API |
| Ejemplo | `Service` | `HealthResponse`, `ServiceCreate` |
| Carpeta | `models/` | `schemas/` |

### Volumen (Docker)
Un contenedor es desechable: si se borra, se borra lo de dentro. Un volumen es almacenamiento que Docker guarda **fuera** del contenedor. `docker compose down` no lo toca; `docker compose down -v` sí (y con él, los datos).

### Engine, sesión
- **Engine**: sabe dónde está la BD y mantiene un pool de conexiones reutilizables. Uno para toda la app.
- **Sesión**: una "conversación" con la BD (abrir, consultar/cambiar, cerrar). Una por petición.

### Dependencias en FastAPI (`Depends`)
`db: Annotated[Session, Depends(get_db)]` = "antes de llamar a esta función, ejecuta `get_db` y pásame lo que dé". FastAPI abre la sesión, la entrega, y la cierra al acabar (eso hace el `yield`). Se usará en todos los endpoints que toquen la BD.

### Healthcheck y 503
Un health check responde "¿estás bien?". Si algo de lo que depende la API falla (la BD), responde **503 Service Unavailable**: la API vive, pero no puede trabajar. Es lo que mirará el servidor de despliegue.

### Endpoint
Una dirección de la API que responde a una petición concreta: **método + ruta**. Como las ventanillas de una oficina, cada una atiende un trámite.

| Método | Significa | Ejemplo |
|---|---|---|
| GET | leer | `GET /services` — listar servicios |
| POST | crear | `POST /services` — dar de alta uno |
| PUT / PATCH | modificar | `PATCH /services/5` |
| DELETE | borrar | `DELETE /services/5` |

En el código, cada endpoint es una función con un decorador (`@router.get("/health")`). Swagger (`/docs`) muestra la lista.

Códigos de respuesta habituales: **200** OK · **404** no existe · **422** datos inválidos · **500** error en mi código.

### Imagen y contenedor (Docker)
Como componente maestro e instancias en Figma:
- **Dockerfile** → las instrucciones para construir el maestro.
- **Imagen** → el maestro construido y congelado (Linux + Python + librerías + mi código). Se crea con `docker build`.
- **Contenedor** → una instancia de la imagen en marcha. Se crea con `docker run` / `docker compose up`.

Si cambio código, hay que reconstruir la imagen (`--build`).

### "Entorno" significa tres cosas distintas
1. **Variables de entorno**: pares `NOMBRE=valor` que el sistema entrega a un programa al arrancar.
2. **`.env`**: archivo de texto con esas variables apuntadas. Compose lo lee y se las pasa al contenedor.
3. **"Entorno local / producción"**: dónde corre la app (mi PC, el servidor...).

Y además:
- **`Settings`** (`config.py`): el código que lee las variables, valida su tipo y las ofrece a la app.
- **`.venv`** ("virtual environment"): nada que ver con lo anterior. Carpeta con Python y las librerías de este proyecto.

Cadena: `.env` → variables de entorno → `Settings` → mi código.

### Por qué `.env` es secreto
Ahí irán la contraseña de la base de datos, la clave del JWT (quien la tenga puede fabricarse un login de admin) y el token de Telegram. El repo es público, hay bots que rastrean GitHub buscando claves, y Git guarda el historial aunque se borre el archivo. Además, cada máquina tiene sus propios valores.

### `0.0.0.0` vs `127.0.0.1`
`127.0.0.1` (= `localhost`) significa "solo esta máquina". Dentro de un contenedor, eso es solo el contenedor: no se podría entrar desde fuera. `0.0.0.0` significa "acepta conexiones de cualquier sitio".

---

## Chuleta de comandos

### Proyecto (desde la raíz)
```bash
uv add <paquete>                              # añadir dependencia
uv add --dev <paquete>                        # dependencia solo de desarrollo
uv sync                                       # instalar todo según uv.lock (p. ej. en el portátil)
uv run fastapi dev src/service_monitor/main.py   # servidor en desarrollo (recarga sola)
uv run pytest -v                              # tests
uv run ruff check --fix .                     # lint y arreglos automáticos
uv run ruff format .                          # formatear
```

### Docker
```bash
docker compose up --build      # construir y arrancar
docker compose up -d           # en segundo plano
docker compose logs -f         # ver logs
docker compose down            # parar
docker compose config          # ver la config final (con .env aplicado)
```

### Git
```bash
git status                     # qué ha cambiado
git add .                      # preparar cambios
git commit -m "tipo: mensaje"  # guardar
git push                       # subir a GitHub
git log --oneline              # historial
```

### Terminal
- **Tab** autocompleta · **↑/↓** comandos anteriores · **Ctrl+L** limpia
- **Ctrl+C** cancela (no copia; copiar = Ctrl+Shift+C)
- `rm` borra sin papelera
- `cp origen destino` copia · `cat archivo` muestra contenido · `pwd` dónde estoy

### VS Code
- **Ctrl+P** buscar archivo · **Ctrl+Shift+P** paleta de comandos
- **Ctrl+ñ** terminal · papelera = cerrar terminal, X = solo ocultar
- **Ctrl+Shift+M** panel de problemas · **Ctrl+Shift+V** vista previa Markdown
- Punto blanco en la pestaña = sin guardar

### Antes de cada commit
```bash
uv run ruff format .
uv run ruff check .
uv run pytest
cd frontend && npm run lint && cd ..   # si he tocado el front
git status          # ¿sale algo que no debería? (.env, Zone.Identifier…)
```

### Front (desde `frontend/`)
```bash
npm install                # instalar dependencias según package-lock.json
npm install <paquete>      # añadir una dependencia (¡dentro de frontend/!)
npm uninstall <paquete>    # quitarla
npm run dev                # servidor de desarrollo (Vite) → localhost:5173
npm run dev -- --force     # lo mismo, reconstruyendo la caché de Vite
npm run lint               # ESLint
npm ls react               # comprobar que solo hay una copia de React
```

### Postgres
```bash
docker compose exec db psql -U monitor -d monitor   # entrar en la consola de Postgres
# dentro de psql:
\l          # listar bases de datos
\dt         # listar tablas
\q          # salir
# SQL siempre termina en ;   (si el prompt es monitor-# está esperando el ;)
docker compose logs db       # qué ha dicho Postgres (primer sitio a mirar si falla)
docker compose stop db / start db   # parar/arrancar sin borrar
# nombrar admin a un usuario:
docker compose exec db psql -U monitor -d monitor -c "UPDATE users SET role = 'admin' WHERE email = 'tu@email.com';"
```

### Lecciones del paso 1
- Mirar el prompt antes de ejecutar (`~$` vs `service-monitor$`).
- Archivo sin guardar ≠ archivo en disco. Auto Save activado.
- Los comandos van en la terminal; el contenido, en los archivos.
- Ctrl+C solo funciona con el foco en la terminal.
- En YAML, la indentación es la sintaxis (2 espacios, nunca tabuladores).

### Lecciones del paso 2
- Si un contenedor falla, `docker compose logs <servicio>`: el error suele decirlo literalmente.
- El puerto 8000 solo lo puede usar un programa: o `fastapi dev` o `docker compose`, no los dos.
- JSON: coma entre elementos, nunca después del último.

---

## Preguntas de entrevista

Para responder con mis palabras (2-3 frases) y corregir con Claude.

### Paso 1
1. ¿Por qué usas Docker en un proyecto tan pequeño?
2. ¿Qué es el `.env` y por qué no está en el repo?
3. ¿Para qué sirven Ruff y pytest si el código ya funciona?

### Paso 2 (respondidas y corregidas, 26 nov)

**1. ¿Qué es un ORM y qué ganas usándolo frente a escribir SQL a mano?**
> Un ORM traduce entre objetos de Python y tablas de la base de datos. Uso SQLAlchemy: defino una clase `Service` y él genera el SQL para guardar y leer filas. Gano autocompletado, comprobación de tipos y menos errores que escribiendo SQL a mano, aunque sigo necesitando entender el SQL de debajo.

⚠️ Confusión a evitar: Ruff no tiene nada que ver. Ruff revisa el estilo del código Python (corrector ortográfico); el ORM habla con la base de datos (intérprete).

**2. ¿Por qué usas migraciones en lugar de crear las tablas a mano?**
> Las migraciones son el control de versiones de la estructura de la base de datos. Cada cambio (crear tabla, añadir columna) es un archivo en Git, y Alembic aplica en cada entorno solo los que faltan, en orden. Así mi PC, el portátil y producción tienen siempre la misma estructura, sin cambios a mano.

⚠️ No se migran datos, se migra la estructura (el molde, no el contenido). Como el historial de versiones de una plantilla en Figma. Y cuando hay datos, la migración cambia el molde sin perderlos.

**3. ¿Qué pasa con tus datos si borras el contenedor de Postgres? ¿Por qué?**
> Nada, porque los datos no están dentro del contenedor sino en un volumen de Docker, que existe aparte. El contenedor es desechable: puedo borrarlo o recrearlo y el nuevo usa el mismo volumen. Solo los perdería borrando el volumen (`docker compose down -v`); en producción habría backups aparte.

⚠️ En local no hay copias de seguridad automáticas. Nadie las hace por mí.

### Paso 3a (respondidas y corregidas, 28 nov)

**1. ¿Por qué tres schemas (`ServiceCreate`, `ServiceUpdate`, `ServiceRead`) y no uno?**
> Un schema define la forma del JSON que entra o sale de la API, y Pydantic lo valida. Tengo uno por dirección: lo que se envía para crear (sin `id` ni fecha, que los pone la base de datos), lo que se envía para modificar (todo opcional) y lo que la API devuelve (con todo). Así controlo qué puede enviar el cliente y qué ve.

**2. ¿Qué diferencia hay entre un 404 y un 422?**
> 404: el recurso que pido no existe (`/services/99`). 422: la petición llegó pero los datos no pasan la validación del schema (URL inválida, intervalo 0). Los dos son errores del cliente (4xx): uno es "no hay nada aquí", el otro "lo que me mandas no es válido".

⚠️ El 422 no es un error de sintaxis: el JSON está bien formado, pero su contenido no cumple las reglas. Se rechaza antes de llegar a mi código.

**3. ¿Por qué un servicio nuevo no reutiliza el ID de uno borrado?**
> Postgres usa una secuencia que solo avanza: un ID se consume aunque la fila se borre. Así un ID identifica siempre a la misma fila, y las tablas que lo referencian (como las comprobaciones) nunca apuntan a algo distinto.

### Paso 3b (respondidas y corregidas, 28 nov)

**1. ¿Por qué `run_check` está en un módulo aparte y no dentro del endpoint?**
> Porque la usan dos sitios: el endpoint para lanzar una comprobación manual y el scheduler, que no recibe peticiones HTTP. Separando la lógica de las rutas la escribo una sola vez y puedo testearla directamente. Las rutas se quedan finas: reciben la petición y delegan.

⚠️ El motivo principal es la reutilización (el scheduler no puede llamar a un endpoint); la facilidad para testear es un beneficio añadido.

**2. ¿Qué diferencia hay entre `POST /services/1/check` y `GET /services/1/checks`?**
> El POST lanza una comprobación ahora: visita la URL y guarda el resultado. El GET devuelve el historial ya hecho sin tocar nada. Convención REST: POST crea, GET solo lee y se puede repetir sin efectos.

**3. ¿Por qué un solo tic cada minuto en lugar de una tarea por servicio?**
> Un único job cada minuto consulta en la BD qué servicios activos llevan más tiempo sin comprobarse que su intervalo. Así no sincronizo tareas programadas con los cambios del CRUD: la BD es la única fuente de verdad, y un PATCH al intervalo se aplica en el siguiente tic.

⚠️ La clave no es optimizar, es simplificar y evitar desincronizaciones (servicios que nadie vigila tras un reinicio).

### Paso 3c (respondidas y corregidas, 30 nov)

**1. ¿Por qué solo avisas cuando cambia el estado?**
> Solo aviso cuando el estado cambia (UP→DOWN o DOWN→UP). Antes de cada comprobación miro el resultado anterior; si es igual, no envío nada. Así recibo un aviso cuando algo cae y otro cuando se recupera, en vez de uno por minuto mientras está caído.

**2. ¿Dónde guardas el token de Telegram y por qué? ¿Qué hiciste cuando apareció en un log?**
> En el `.env`, que está en `.gitignore` y no sale de mi máquina; la app lo lee vía `Settings`. Cuando apareció en un log lo revoqué y generé uno nuevo, porque un secreto expuesto se da por comprometido. Y ajusté los logs: httpx solo registra avisos y mis errores muestran el motivo sin la URL.

⚠️ No fue "una condición": fueron dos medidas (nivel de log de httpx a WARNING + no incluir la URL en mis mensajes de error).

**3. ¿Por qué las variables de Telegram son opcionales y las de Postgres obligatorias?**
> Porque el monitor funciona sin Telegram pero no sin base de datos. Las de Postgres son obligatorias y la app no arranca si faltan (a propósito); las de Telegram son opcionales y, si no están, la alerta solo se registra en el log. Así quien clone el repo puede probarlo sin configurar nada extra.

### Paso 4 (respondidas y corregidas, 1 dic)

**1. ¿Por qué los tests usan una base de datos distinta de la de desarrollo?**
> Porque los tests crean y borran datos: con una BD propia no tocan mis datos de desarrollo. Además, cada test trabaja dentro de una transacción que se deshace al acabar, así que todos empiezan desde cero y no dependen unos de otros.

⚠️ No es por los cortes de conexión (eso lo resuelve el mocking): es para no ensuciar/romper mis datos y partir siempre de un estado limpio.

**2. ¿Qué es mockear internet y Telegram, y por qué?**
> Sustituir algo externo por una imitación que controlo. httpx no sale a internet (respx responde lo que le digo) y Telegram no envía nada (solo apunta los mensajes). Así los tests son rápidos, siempre dan el mismo resultado, y puedo simular caídas o timeouts cuando quiera.

**3. ¿Qué hace GitHub Actions al hacer push y qué aporta el ✅?**
> En cada push, GitHub levanta una máquina limpia con Postgres, instala las dependencias exactas del `uv.lock` y ejecuta Ruff (estilo y formato) y pytest. Si algo falla, el commit sale en rojo y me avisa. El ✅ demuestra que el proyecto funciona fuera de mi máquina, y es lo primero que mira quien revisa el repo.

⚠️ No sustituye a ejecutar las comprobaciones yo antes del commit: es una segunda red. Y `ruff format --check` solo comprueba, no cambia nada.

### Paso 5 (respondidas y corregidas, 3 dic)

**1. ¿Por qué no guardas las contraseñas y qué guardas en su lugar?**
> Nunca guardo la contraseña: guardo su hash, calculado con Argon2, que es de una sola dirección. En el login calculo el hash de lo que escribe el usuario y lo comparo con el guardado. Si alguien robara la base de datos, no obtendría las contraseñas.

**2. ¿Qué es el token del login y por qué nadie puede fabricarse uno de admin?**
> Es un JWT: un token firmado que dice "soy el usuario X" y cuándo caduca. Lo envío en cada petición y la API comprueba la firma sin pedir la contraseña otra vez. La firma se hace con una clave secreta que solo tiene el servidor: si alguien modifica el token, la firma no cuadra y se rechaza. El rol no va en el token: se consulta en la base de datos en cada petición.

⚠️ El token de un admin no es especial: todos son iguales. Lo que protege es la firma (clave secreta), y el rol vive en la BD.

**3. ¿Qué diferencia hay entre un 401 y un 403?**
> 401: no sé quién eres (no hay token, es inválido o ha caducado). 403: sé quién eres, pero no tienes permiso. Un usuario normal puede consultar servicios, pero si intenta crear o borrar uno recibe un 403, porque eso es solo para admin.

⚠️ El 401 no es "la BD no te conoce": es que la API no puede identificarte a partir del token.

### Paso 6 (respondidas y corregidas, 10 dic)

**1. ¿Por qué ocultar los botones de admin en el front no basta?**
> Porque el front solo oculta el botón: cualquiera puede enviar la petición directamente a la API, con `curl` o desde las DevTools, sin pasar por mi interfaz. La seguridad tiene que estar en el back: mi API comprueba el rol en cada petición y responde 403 si no eres admin, lo oculte el front o no.

**2. ¿Para qué sirve el proxy de Vite?**
> El front y la API corren en puertos distintos y el navegador los trata como sitios diferentes: por seguridad (CORS) bloquea las peticiones entre ellos. El proxy de Vite reenvía lo que el front pide a `/api` hacia la API, así que para el navegador todo viene del mismo sitio. Además, es como funcionará en producción.

⚠️ No basta con "hace de puente": hay que decir qué problema evita (CORS).

**3. ¿Qué diferencia hay entre Swagger y `psql`? ¿Qué pasó con "Broken"?**
> Swagger es un cliente de la API: mis peticiones pasan por sus reglas (login, permisos, validación). `psql` habla directamente con la base de datos y se salta todas esas reglas. Metí por `psql` un servicio con la URL 'hola': la BD lo aceptó, pero cuando la API lo leyó no pasaba la validación y el listado de servicios dio error 500 para todos. Por eso los datos deben entrar siempre por la API.

⚠️ Las reglas no son de Swagger (es solo una ventanilla), son de la API. Y la BD sí aceptó el dato: el problema vino al leerlo.

---

## Próximo paso
**Paso 7 · Despliegue en DigitalOcean**: servidor en la nube, Docker en producción (API + front + Postgres), migraciones automáticas al arrancar, dominio y HTTPS. Resultado: una URL pública para el portfolio.
