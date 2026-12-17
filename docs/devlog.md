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
| 7 | Despliegue (DigitalOcean) + dominio y HTTPS | ✅ Hecho → https://monitor.gerardtorr.es |
| 8 | Culminación: registro público, cada usuario con sus servicios, límites, panel de admin | ✅ Hecho (15–17 dic) |
| 9 | Pulido visual: bocetos rápidos en Figma y adaptación del front (identidad propia, compartida con mi web) | ⏳ |
| Extra | Redis, AWS | opcional |

## Método de trabajo (desde el paso 2)

1. Antes de cada paso: dónde encaja en el mapa y uno o dos conceptos clave.
2. Código con comentarios breves; lo mecánico se copia, las dudas se preguntan.
3. Al cerrar cada paso: tres preguntas tipo entrevista, respondidas con mis palabras y corregidas. Van a la sección "Preguntas de entrevista" de este log.

Objetivo: poder explicar el proyecto en una entrevista (el porqué), aunque no sepa escribir de memoria cada línea (el cómo).

---

## Fundamentos (para repasar a menudo)

### Qué es una API
Una **API** es la ventanilla de un programa: un conjunto de puertas (endpoints) con reglas fijas sobre qué se puede pedir y qué se recibe. Mi API es la única forma de tocar los datos: cada petición pasa por sus controles (¿quién eres? → JWT; ¿puedes hacerlo? → rol; ¿los datos son válidos? → Pydantic) antes de llegar a la base de datos.

- **Cliente**: quien pide (el navegador con el front, Swagger, `curl`, el móvil…).
- **Servidor**: quien responde (mi API). No sabe ni le importa qué cliente le habla: solo ve peticiones HTTP.
- **Petición HTTP** = método (`GET` leer, `POST` crear, `PATCH` modificar, `DELETE` borrar) + ruta (`/services/3`) + cabeceras (p. ej. el token) + cuerpo opcional (JSON).
- **Respuesta HTTP** = código de estado (200 bien, 201 creado, 401/403/404/422 culpa del cliente, 500/503 culpa del servidor) + cuerpo (JSON).

### Las tres capas
| Capa | Qué es en mi proyecto | Dónde corre |
|---|---|---|
| Presentación (front) | React: pinta datos y recoge clics | En el **navegador** del usuario |
| Lógica (back) | FastAPI: reglas, permisos, validación, el vigilante | En el **servidor** |
| Datos | PostgreSQL: guarda todo | En el **servidor**, sin acceso desde fuera |

El front **no es de fiar** (el usuario controla su navegador); toda la seguridad vive en el back.

### El viaje de una petición (en producción)
Alguien abre https://monitor.gerardtorr.es:

| # | Quién | Qué hace |
|---|---|---|
| 1 | **DNS** | Traduce `monitor.gerardtorr.es` → `134.209.242.248` (la IP del droplet). No es una redirección: es una consulta a la "guía telefónica" de internet. |
| 2 | **Caddy** (puerto 443) | Establece la conexión cifrada con su certificado de Let's Encrypt (el candado). Si llega por HTTP (80), redirige a HTTPS. |
| 3 | **Caddy** → archivos | `GET /` no empieza por `/api`: Caddy sirve `index.html` y el JavaScript compilado del front (archivos estáticos, sin Python). |
| 4 | **Navegador** | Ejecuta React. El front lee el token del `localStorage` y pide los datos: `GET /api/services` con la cabecera `Authorization: Bearer <token>`. |
| 5 | **Caddy** → API | Ve `/api`, le quita el prefijo y reenvía `GET /services` al contenedor `api:8000` por la red interna de Docker. |
| 6 | **FastAPI** | Comprueba el token (401 si no vale), consulta la base de datos con SQLAlchemy y valida/serializa el resultado con Pydantic. |
| 7 | **PostgreSQL** | Devuelve las filas (servicios + su último check). |
| 8 | Vuelta | FastAPI responde JSON → Caddy → navegador → React lo pinta como tarjetas. Cada 30 s, el front repite los pasos 4–8 (polling). |

En paralelo y sin que nadie pida nada, **el vigilante** (dentro del proceso de la API) se despierta cada minuto, comprueba los servicios que tocan, guarda el resultado y avisa por Telegram si cambia el estado.

En local es lo mismo, cambiando piezas: no hay DNS ni HTTPS, y el papel de Caddy lo hace el **proxy de Vite** (`localhost:5173/api` → `localhost:8000`).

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

## Paso 7 · Despliegue (10–14 dic 2026)

### Lo esencial
Llevar el proyecto de mi PC a un servidor en internet, encendido 24/7, con una URL propia y HTTPS. La promesa del día 1 se cumple: en el servidor basta con `git clone` + `.env` + `docker compose up`.

**El código viaja por Git; los secretos, no.** El `.env` se crea a mano en el servidor, con secretos nuevos.

### 7a · Configuración de producción (en el repo)
- **Build del front:** `npm run build` compila React a archivos estáticos (`dist/`): HTML, JS y CSS que cualquier servidor web puede servir. En producción no hay Vite ni Node corriendo.
- **Caddy** (`frontend/Caddyfile`): servidor web + *reverse proxy*. Sirve el front, reenvía `/api/*` a la API (quitando el prefijo) y consigue el certificado HTTPS solo. Si una ruta no es un archivo, devuelve `index.html` (las rutas de una SPA las resuelve React).
- **Dockerfile multi-stage del front:** etapa 1 con Node (compila), etapa 2 con Caddy (solo copia `dist/`). La imagen final no lleva Node ni `node_modules`: más pequeña y con menos superficie de ataque.
- **Migraciones automáticas:** el contenedor de la API ejecuta `alembic upgrade head` antes de arrancar.
- **`--root-path /api`:** la API sabe que, vista desde fuera, vive bajo `/api` (si no, Swagger buscaba `/openapi.json` en el sitio equivocado).
- **`compose.prod.yaml`:** solo `web` (Caddy) publica puertos (80/443); `api` y `db` solo son accesibles dentro de la red de Docker. `restart: unless-stopped` para que vuelvan solos si el servidor se reinicia.
- Probado primero en local: `docker compose -f compose.prod.yaml up --build` → http://localhost.

### 7b · El servidor
- **DigitalOcean**, droplet `service-monitor`: Frankfurt, Ubuntu 24.04, Basic 1 vCPU / 1 GB / 25 GB, 6 $/mes. IP `134.209.242.248`.
- **Acceso por clave SSH** (`ed25519`, con passphrase): la clave privada no sale nunca de mi PC; al servidor solo se le da la pública (`.pub`).
- Preparación: `apt update && apt upgrade`, **swap de 2 GB** (memoria de emergencia en disco: con 1 GB de RAM, compilar el front podía quedarse sin memoria), Docker + Compose, **firewall `ufw`** permitiendo solo SSH, 80 y 443.
- Errores de la cuenta: me registré por error en UpCloud (anuncio de Google) → pedida la baja. DigitalOcean hizo una preautorización de ~11 $ en la tarjeta (devuelta). Sin recarga automática. Apagar un droplet **no** deja de cobrar: hay que destruirlo.

### 7c · Desplegar
- `git clone` en el servidor, `.env` nuevo con `openssl rand -hex 16` (Postgres) y `openssl rand -hex 32` (JWT), `nano .env` (Ctrl+O, Enter, Ctrl+X).
- `export COMPOSE_FILE=compose.prod.yaml` en `~/.bashrc`: en el servidor, `docker compose` usa el de producción por defecto (comprobar con `echo $COMPOSE_FILE`).
- `docker compose up -d --build`; registro del admin por Swagger y `UPDATE` con `psql` (la BD del servidor es independiente de la local).
- **Dos relojes:** en mi `.env` local, `SCHEDULER_ENABLED=false`, para no recibir las alertas por duplicado. El que vigila es el servidor.
- Prueba de la cadena de alertas: servicio `Alert test` con `https://httpbin.org/status/503` (🔴), `PATCH` a `/status/200` (✅) y borrarlo.
- **Bug encontrado:** el botón Authorize de Swagger daba *405 Method Not Allowed*. `tokenUrl="/auth/login"` es absoluta → Swagger hacía `POST /auth/login` sin `/api` → Caddy lo trataba como un archivo del front → un servidor de archivos no acepta `POST`. Arreglo: `tokenUrl="auth/login"` (relativa). En local no se veía porque allí no hay prefijo. Lección: **producción tiene diferencias con local que solo aparecen al desplegar.**

### 7d · Dominio y HTTPS
- Dominio **gerardtorr.es** en DonDominio (8,41 €/año con IVA; renovar antes de **dic 2027**). Registrador independiente a propósito: la raíz será mi web personal y los subdominios, mis proyectos.
- **DNS:** registro `A` `monitor` → `134.209.242.248`. Comprobación: `nslookup monitor.gerardtorr.es 1.1.1.1` (preguntando a un DNS público para saltarse la caché negativa del PC). Un `.es` recién comprado tardó ~1 h en activarse. Parking de DonDominio desactivado.
- `SITE_ADDRESS=monitor.gerardtorr.es` en el `.env` del servidor + `docker compose up -d` → Caddy pidió el certificado a Let's Encrypt solo. Resultado: **https://monitor.gerardtorr.es** ✅

### Actualizar el servidor (despliegue manual)
```
PC: commit + push → GitHub → servidor: git pull + docker compose up -d --build
```
- `--build` es imprescindible (si no, siguen las imágenes viejas).
- Las migraciones se aplican solas al arrancar la API; los datos siguen en el volumen.
- **Nunca editar código en el servidor**: todo entra por Git.

### Decisiones y por qué
| Decisión | Por qué |
|---|---|
| VPS (droplet) con Docker Compose, no Kubernetes ni servicios gestionados | Barato (6 $/mes), entiendo cada pieza y es el mismo compose que en local. Kubernetes es para muchos servidores; queda como curiosidad. |
| Caddy como única puerta | Un solo contenedor expuesto, HTTPS automático, y el front y la API en el mismo origen (sin CORS). |
| Secretos nuevos en producción | Si se filtra el `.env` de casa, el servidor sigue a salvo. |
| Registrador independiente (no Wix) | El dominio no queda atado a un proveedor: raíz para la web, subdominios para proyectos. Mi web personal podrá vivir en el mismo droplet. |

### Lecciones del paso 7
- **Mirar el prompt antes de escribir:** `usuario@máquina:carpeta`. `zellorz@DESKTOP…` = mi PC; `root@service-monitor` = el servidor. Al conectar por SSH se entra en `~`, no en el proyecto: `cd ~/service-monitor`. (Hice un `git pull` en el PC creyendo que estaba en el servidor.)
- Si se corta la conexión SSH por inactividad: `ServerAliveInterval 60` en `~/.ssh/config`.
- `echo ... >> archivo` y `source` no muestran nada si van bien.
- `docker compose logs -f web`: logs en directo (Ctrl+C para salir).
- **F12 → Network** solo registra mientras está abierta.
- **La CI pilla lo que olvido:** falló `ruff format --check` por una línea en blanco. Antes de cada commit, los tres: `ruff format && ruff check && pytest`.
- Para los tests hace falta la BD (`docker compose up -d db`), no el servidor de FastAPI (`TestClient` ejecuta la app dentro de pytest).
- Avisos al entrar al servidor: `do-release-upgrade` → ignorarlo (cambiar de versión de Ubuntu puede romper cosas; la 24.04 es LTS). El aviso de cloud-init sobre `admin_pass` no me afecta (droplet con clave SSH).
- **Descargas duplicadas:** si ya hay un archivo con el mismo nombre, el navegador guarda `archivo (1).md`. Borrar de Descargas lo ya copiado. Comprobar con `ls -lt ~/Downloads | grep -i nombre`.
- **¿Qué ha cambiado de verdad?** `git diff --stat`. Si VS Code muestra algo que no cuadra con el disco: cerrar la pestaña o Ctrl+Shift+P → *Developer: Reload Window*.
- El token del login se guarda por dominio: al cambiar de la IP al dominio hubo que volver a iniciar sesión.
- Un check por minuto no "gasta" el servidor (precio fijo; CPU y red mínimas); lo único que crece es la tabla `checks` → idea de retención. Por cortesía, no dejar servicios públicos gratuitos (httpbin) comprobándose sin motivo.

---

## Paso 8 · Un servicio útil de verdad (15–17 dic 2026)

### Lo esencial
De "mis webs con usuarios de solo lectura" a **cualquiera puede registrarse y vigilar sus propias webs**, con el admin supervisando la plataforma. Tests: de 26 a 53.

### 8a · Proteger el registro
- `password: Field(min_length=8, max_length=128)`: Argon2 es lento a propósito, así que hashear contraseñas enormes podría saturar la CPU. Pydantic la rechaza (422) **antes** de llegar a Argon2: validar en la entrada.
- **Interruptor** (*feature flag*) `REGISTRATION_ENABLED` en `Settings` → `403 "Registration is disabled"`. Cambiarlo en el servidor: editar `.env` + `docker compose up -d` (el `.env` solo se lee al arrancar).
- Bug: el `if` del interruptor quedó **sin sangría**, fuera de la función → se ejecutaba una sola vez al importar el archivo. El test lo pilló (201 en vez de 403). En Python, la sangría decide a qué bloque pertenece cada línea.

### 8b · Servicios por usuario (*multi-tenancy*)
- `owner_id` en `Service`: clave foránea a `users.id`, `ondelete="CASCADE"`, `index=True`. Relación **uno a muchos** (un usuario, muchos servicios), igual que servicio → checks.
- **Migración con datos existentes**, en tres pasos: columna opcional → `UPDATE` que asigna los servicios existentes al primer admin → columna obligatoria. Si se crea obligatoria directamente, Postgres se niega (hay filas sin valor). `alembic check` confirma que modelos y BD coinciden.
- **Permisos:** una sola función, `get_service_or_404(db, id, user)`, decide "existe **y** es tuyo (o eres admin)". La usan los cinco endpoints de un servicio concreto. El listado filtra con `.where(Service.owner_id == user.id)` si no eres admin. Crear servicios: cualquier usuario.
- **404 y no 403 para lo ajeno**: un 403 confirmaría que ese id existe. El fallo que evita se llama **IDOR** / *Broken Object Level Authorization*, el n.º 1 de OWASP para APIs.
- Tests: `test_ownership.py`, con un `parametrize` que prueba el 404 en los cinco endpoints.

### 8c · El front para todos + alertas
- **Alertas solo de los servicios del admin** (`relationship` `service.owner` en el modelo; en `notify_if_state_changed`, `if service.owner.role != Role.ADMIN: return`). Si no, la caída de la web de un amigo me avisaría a mí. Alertas por usuario: idea.
- `owner_email` (una `@property` en el modelo, leída por Pydantic con `from_attributes`) → el admin ve el dueño de cada servicio.
- **Registro en el front:** un solo formulario con dos modos (`mode`), registro = `register` + `login` automático. Cada código de la API → un mensaje claro (409, 403, 422). `autoComplete="new-password"` / `"current-password"`; limpiar campos al cambiar de modo.
- **Animación del cambio login ↔ registro:** `@keyframes` en `@theme` (Tailwind v4) + `key={mode}` (cambiar la `key` hace que React vuelva a crear el elemento y la animación se reproduzca). `motion-reduce:animate-none`. Es una prueba; se revisa en el pulido.
- **Cualquier usuario añade, edita y borra lo suyo.** `AddServiceForm` → `ServiceForm` (`git mv`): un componente, dos usos (si recibe `service`, edita; si no, crea). Botón **Edit**.
- Los mensajes de error de la API llegan al usuario (`errorMessage`): FastAPI envía `{"detail": "texto"}` o, si valida Pydantic, una lista con `msg`.
- URL sin `https://` → se añade sola (`BeforeValidator` en el schema, en el back, para que valga para cualquier cliente). Input `type="text"` + `inputMode="url"` (teclado de URLs en el móvil).

### 8c.4 · Límites y SSRF
| Protección | Dónde | Qué evita |
|---|---|---|
| Máx. 10 servicios por usuario (`403`, "Free accounts can have up to 10 services") | endpoint `create_service` (`func.count`) | Que una cuenta use mi servidor para lanzar miles de peticiones |
| Intervalo mínimo de 5 min para no admins (`422`) | `check_user_interval` en crear y editar + `min` en el input | Lo mismo, multiplicado por la frecuencia |
| Rechazar URLs internas: `localhost`, IPs privadas/reservadas (`169.254.169.254`, metadatos de la nube), nombres sin punto (`db`, `api`) | tipo `PublicHttpUrl` (`AfterValidator`) + `core/url_safety.py` con `ipaddress.is_global` | **SSRF**: usar mi servidor para explorar su red interna. Vale también para el admin |

**Lo que no cubre:** un dominio público que resuelva a una IP interna (habría que comprobar la IP resuelta en cada check), ni alguien que cree muchas cuentas para saltarse el límite por cuenta (eso lo frenan *rate limiting*, CAPTCHA o verificación por email). Saber explicar qué **no** cubre una defensa también cuenta.

### 8d · Panel de admin
- `GET /users` (solo admin): usuarios con su número de servicios, en **una consulta** (`outerjoin` + `group_by` + `func.count`: la BD cuenta, no Python). `UserAdminRead` hereda de `UserRead` (nunca el hash).
- `DELETE /users/{id}`: borra al usuario y, por `ON DELETE CASCADE`, sus servicios y checks. No puedes borrarte a ti mismo (400).
- Front: pestañas **Services | Users** solo para el admin (navegación con un estado `view`, sin router), tabla de usuarios, `confirm` que dice cuántos servicios se borrarán.

### Incidente: los tests vaciaban mi base de datos local (16 dic)
- **Síntoma:** el registro desde el front daba siempre "Could not create the account". Network (F12): **500**.
- **Diagnóstico:** el log de `fastapi dev` decía `relation "services" does not exist`. Con `\dt`: solo quedaba `alembic_version`. Eso señala a `Base.metadata.drop_all()` (borra justo las tablas de los modelos), que solo usan los tests.
- **Causa:** en `conftest.py` añadí `from service_monitor.models import User` **encima** de las líneas que cambian `POSTGRES_DB` a `monitor_test`. Importar los modelos carga la configuración y crea la conexión **en ese momento**, así que los tests se conectaron a `monitor` (desarrollo), y al terminar, `drop_all` la vació. Había un comentario avisando ("Must run before the app is imported"), pero un comentario no impide nada. En la CI no se veía porque allí `POSTGRES_DB` ya viene del entorno.
- **Arreglo:** import dentro del fixture + **seguro**: `create_tables` se niega a ejecutarse si la BD no es `monitor_test`. Recuperar la BD local: `alembic stamp base` + `alembic upgrade head` (un `upgrade` normal no hacía nada: Alembic creía estar al día).
- **Lección:** una regla importante que depende de que nadie se equivoque acabará fallando → convertir suposiciones en **comprobaciones**. Y **capas**: aunque falló la de los tests, producción estaba a salvo (los tests no corren en el servidor, la BD no está expuesta, otra contraseña). La última capa son los **backups**.

### Decisiones y por qué
| Decisión | Por qué |
|---|---|
| 404 para servicios ajenos | No revelar qué ids existen (IDOR) |
| Una sola función de permisos | La regla vive en un sitio; imposible olvidarla en un endpoint |
| Validar en el back, reflejar en el front | El front es comodidad (avisa antes); el back es la seguridad (nadie se lo salta) |
| Alertas solo del admin | Simple; las de usuarios requieren destinos por usuario (idea) |
| Backups manuales con `pg_dump` en vez de los de DigitalOcean (1,20 $/mes) | Los datos aún no valen ese gasto; copia antes de cada migración |
| Admin con cuotas ilimitadas, pero sin URLs internas | El admin es de confianza; la red interna no la necesita nadie |

### Lecciones del paso 8
- **Leer un traceback:** ir a las últimas líneas (el error real) y a la primera que apunte a mi código. El resto son tripas de librerías.
- **Antes de desplegar, `git status` limpio.** Un `git add frontend/src` dejó fuera los cambios del back: en local funcionaba (los archivos estaban), en producción no (no se habían subido). Mejor nombrar los archivos concretos en `git add`.
- `ruff check --fix` es seguro: solo aplica arreglos marcados como seguros (`[*]`). Orden de imports: estándar, terceros, míos.
- `git mv` renombra conservando el historial, pero **no actualiza los imports**: buscar después con `grep`. Renombrar desde el explorador de VS Code (F2) sí ofrece actualizarlos.
- `git restore archivo` deshace cambios no commiteados (sin vuelta atrás).
- Las contraseñas no se pueden ver ni recuperar: solo está el hash (Argon2, de un solo sentido). Se **reponen** con un hash nuevo.
- Los bots encuentran cualquier web: recorren internet y vigilan los registros públicos de certificados (*Certificate Transparency*, crt.sh). Casi todos buscan fallos genéricos (WordPress, `.env` expuestos).
- VS Code en WSL: algunas extensiones hay que instalarlas **en WSL** ("Install in WSL: Ubuntu"). Tailwind CSS IntelliSense + `"files.associations": {"*.css": "tailwindcss"}`.
- Comillas invertidas en JS/TS (`` `texto ${variable}` ``) = las f-strings de Python.

---

## Fontanería en una frase
Para saber qué hace cada pieza sin entrar en el cómo:
- **pytest:** descubre los tests por convención de nombres (`test_*.py`, funciones `test_*`); los fixtures son piezas de preparación reutilizables que pytest inyecta según el nombre del parámetro, y los comunes van en `conftest.py`, que se carga solo.
- **SQLAlchemy (ORM):** trabajo con objetos de Python en lugar de escribir SQL; cada modelo es una tabla.
- **`relationship`:** atajo en Python sobre una clave foránea (`service.owner` devuelve el usuario entero); no cambia la BD.
- **Alembic:** lleva los cambios de estructura de la BD de una versión a la siguiente sin perder datos, como capítulos en orden; `upgrade head` aplica los que falten.
- **Pydantic:** valida y convierte los datos que entran y salen de la API; si no cumplen, 422 automático.
- **JSON:** el formato de texto estándar con el que se intercambian datos los programas por HTTP (mi front y mi API). Entre la API y la BD se habla SQL.
- **Docker / imagen:** una imagen es una foto del código en un momento; sin `--build`, el contenedor sigue usando la foto vieja.
- **Caddy:** la única puerta de entrada; sirve el front, reenvía `/api` a la API y se encarga solo del HTTPS.
- **`useState` / `useEffect`:** el estado es la memoria de un componente (si cambia, React repinta); el efecto es lo que se hace al aparecer (cargar datos, arrancar el polling).
- **`key` en React:** cómo identifica React cada elemento; si cambia, lo trata como nuevo.

---

## Pendientes

### Traducir los comentarios del código al inglés ✅
Decisión (30 nov): todo el código en inglés (comentarios, docstrings, variables, logs, commits); el devlog sigue en castellano. Hecho con Claude Code; los dos últimos restos (comentarios del `Dockerfile`) se tradujeron a mano el 14 dic.

Para encontrar restos: Ctrl+Shift+F, activar `.*` (regex), buscar `[áéíóúñ¿¡]`, excluir `docs, migrations/versions`. O en la terminal: `grep -rnI -E "[áéíóúñ¿¡]" src tests frontend/src Dockerfile`.

### Varios chats de Telegram
Hecho en código (`TELEGRAM_CHAT_IDS=123,-100456`, `telegram_chat_id_list` en `Settings`, `try` dentro del bucle para que un chat que falle no corte los demás). Grupo: añadir el bot, mencionarlo (`/start@bot`), id negativo de `"chat"` en `getUpdates` (con el signo menos).

### Criterio para el front (decidido el 3 dic)
Primero funcional, después pulido. Mientras se construye: valores por defecto de Tailwind (ya son un sistema de diseño: escalas cerradas de espaciado, tipografía y color) y componentes base reutilizables (`Button`, `Card`, `Input`…) para que el restyling posterior se haga en un solo sitio. Los bugs visuales (p. ej. el fondo azul del autocompletado de Chrome) se arreglan en el momento; los gustos, en el paso 9 con bocetos en Figma.

### Formalización del panel de admin (decidido el 17 dic, para el paso 9)
Ahora las dos pestañas se pisan (Services mezcla lo mío con lo de todos). Propuesta, una pestaña = un propósito:
- **My services**: solo mis servicios, también siendo admin. Para **usar** el monitor.
- **Users**: la tabla de usuarios; al pulsar uno, se despliegan sus servicios debajo. Para **administrar**. Sobra la etiqueta "Owner".
- Con muchos datos: **filtrar, ordenar y paginar en el back** (`GET /services?owner_id=3&sort=name&limit=20&offset=40`), nunca descargarlo todo al front.
- Decidir esta estructura en Figma **antes** que los colores.

### Paso 9 · Pulido visual (ideas)
- **Login/registro:** pestañas `Sign in | Sign up` (estado siempre visible), títulos distintos ("Welcome back" / "Create your account"), color como refuerzo y animación como complemento (el giro actual es una prueba). Respetar `motion-reduce`.
- Posibilidades de animación con el stack: transiciones y transformaciones 3D de Tailwind (ya incluidas), **Motion** (antes Framer Motion: entradas/salidas, muelles, listas que se recolocan), View Transitions API. **Lottie** (animaciones de After Effects en la web): idea lejana, no es mi fuerte dibujarlas desde cero.
- Identidad propia, compartida con mi futura web personal (dejo Wix: web diseñada y programada por mí, sin plantillas). Mi web anterior usaba grises oscuros y amarillo.
- Ojo: en los monitores, amarillo/ámbar suele significar "aviso/degradado". La paleta la decide mi identidad, no el monitor; si hay conflicto, se resuelve y se documenta.
- Documentar el proceso en el README (boceto en Figma → resultado): diseño + código es mi argumento diferencial.
- Mi web podrá vivir en el mismo droplet: Caddy sirve varios sitios (`gerardtorr.es` → web, `monitor.gerardtorr.es` → monitor), cada uno con su HTTPS.

### Ideas para más adelante
- **Seguridad del registro:** *rate limiting* por IP (detrás de Caddy, la IP real llega en `X-Forwarded-For`), CAPTCHA (Cloudflare Turnstile), verificación por email. Frenarían el truco de crear muchas cuentas para saltarse el límite por cuenta.
- **SSRF completo:** comprobar a qué IP resuelve el dominio en el momento de cada check (hoy solo se mira la URL tal como se escribe).
- **La API envía emails:** verificación de cuenta y **restablecer contraseña** (hoy, si alguien la olvida, solo se puede reponer a mano desde el servidor).
- **Alertas por usuario:** su propio chat de Telegram o email.
- **Router en el front** (React Router) si hay más de dos pantallas: cada una con su URL y el botón "atrás" funcionando.
- **Logs de acceso en Caddy** (`log` en el `Caddyfile`) para ver quién entra (incluidos los bots).
- **Backups:** los de DigitalOcean (20 % del droplet) cuando los datos valgan algo; mientras, `pg_dump` manual antes de migraciones.
- El mínimo de 5 minutos está repetido en el back y en el front; en grande, el front lo pediría a la API (deuda menor).
- Opción de pausar un servicio (`is_active`) desde el front.
- **Despliegue automático (CD):** tras la CI en verde, GitHub Actions entra por SSH al servidor y hace `git pull` + `docker compose up -d --build`. Solo se despliega lo que pasa los tests.
- **Política de retención:** borrar automáticamente los checks de más de X días (p. ej. 30) para que la tabla `checks` no crezca sin límite.
- **Separar el código de Recharts** (`React.lazy`): el aviso de Vite sobre el tamaño del bundle; la gráfica solo se descarga al abrir el historial.
- Añadir `npm run lint` y `npm run build` del front a la CI. Valorar Prettier.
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

### En el servidor
El servidor funciona solo, 24/7: no hace falta tener nada abierto. El `.env` local tiene `SCHEDULER_ENABLED=false`. Para entrar o desplegar:
```bash
ssh root@134.209.242.248
cd ~/service-monitor
git pull
docker compose up -d --build     # COMPOSE_FILE ya apunta a compose.prod.yaml
docker compose ps
docker compose logs -f api       # o web / db; Ctrl+C para salir
exit                             # cerrar la conexión (el servidor sigue)
```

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
git diff --stat                # resumen de lo cambiado desde el último commit
git mv viejo nuevo             # renombrar conservando historial (no actualiza imports)
git restore archivo            # deshacer cambios no commiteados (¡sin vuelta atrás!)
```

### Servidor, DNS y diagnóstico
```bash
ssh root@134.209.242.248                    # entrar al servidor
echo $COMPOSE_FILE                          # ¿qué compose usa? (compose.prod.yaml)
nslookup monitor.gerardtorr.es 1.1.1.1      # ¿a qué IP apunta el dominio?
nslookup -type=NS gerardtorr.es 1.1.1.1     # ¿quién gestiona el DNS del dominio?
openssl rand -hex 32                        # generar un secreto
free -h                                     # memoria y swap
ufw status                                  # firewall
history -c                                  # borrar el historial (p. ej. tras escribir una contraseña)
```

### Base de datos en el servidor (desde `~/service-monitor`)
```bash
# copia de seguridad (antes de desplegar migraciones)
mkdir -p ~/backups
docker compose exec db pg_dump -U monitor monitor > ~/backups/monitor_$(date +%F).sql
# descargarla al PC (desde el PC):
scp root@134.209.242.248:~/backups/monitor_*.sql ~/
# usuarios registrados (sin hashes)
docker compose exec db psql -U monitor -d monitor -c "SELECT id, email, role, created_at FROM users ORDER BY id;"
# servicios por usuario
docker compose exec db psql -U monitor -d monitor -c "SELECT u.email, COUNT(s.id) AS services FROM users u LEFT JOIN services s ON s.owner_id = u.id GROUP BY u.email ORDER BY u.email;"
# migraciones aplicadas
docker compose logs api | grep -i alembic
```

**Reponer una contraseña** (no se puede leer, solo poner una nueva; evitar `$`, `!` y `"` en ella):
```bash
docker compose exec api python -c "
from sqlalchemy import select
from service_monitor.core.db import SessionLocal
from service_monitor.core.security import hash_password
from service_monitor.models import User

db = SessionLocal()
user = db.scalar(select(User).where(User.email == 'EMAIL'))
user.hashed_password = hash_password('NUEVA_CONTRASEÑA')
db.commit()
print('Password updated for', user.email)
"
history -c
```

### Terminal
- **Tab** autocompleta · **↑/↓** comandos anteriores · **Ctrl+L** limpia
- **Ctrl+C** cancela (no copia; copiar = Ctrl+Shift+C)
- `rm` borra sin papelera
- `cp origen destino` copia · `cat archivo` muestra contenido · `pwd` dónde estoy
- `head -3 archivo` primeras líneas · `ls -lt` por fecha · `grep -rn "texto" carpeta` buscar dentro de archivos
- `cmd1 && cmd2` = el segundo solo si el primero va bien · `\` al final parte un comando largo en varias líneas
- `nano archivo` editor en terminal: Ctrl+O guardar, Enter, Ctrl+X salir

### VS Code
- **Ctrl+P** buscar archivo · **Ctrl+Shift+P** paleta de comandos
- **Ctrl+ñ** terminal · papelera = cerrar terminal, X = solo ocultar
- **Ctrl+Shift+M** panel de problemas · **Ctrl+Shift+V** vista previa Markdown
- Punto blanco en la pestaña = sin guardar

### Antes de cada commit
```bash
uv run ruff format && uv run ruff check --fix && uv run pytest
cd frontend && npm run lint && cd ..   # si he tocado el front
git status          # ¿sale algo que no debería? (.env, Zone.Identifier…)
```
Antes de **desplegar**: `git status` debe decir *nothing to commit, working tree clean* (si no, lo que hay en mi PC no es lo que se despliega).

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
# nombrar admin a un usuario (después, cerrar sesión y volver a entrar):
docker compose exec db psql -U monitor -d monitor -c "UPDATE users SET role = 'admin' WHERE email = 'tu@email.com';"
# ver tablas con datos (solo lectura, sin riesgo):
docker compose exec db psql -U monitor -d monitor -c "SELECT * FROM services;"
# si la BD local queda vacía pero Alembic cree estar al día:
uv run alembic stamp base && uv run alembic upgrade head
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

### Paso 7 (respondidas y corregidas, 14 dic)

**1. Alguien escribe `https://monitor.gerardtorr.es`. ¿Qué pasa hasta que ve el dashboard?**
> El DNS traduce el dominio a la IP de mi servidor. Ahí, Caddy recibe la conexión y la cifra con su certificado HTTPS. Como la ruta no empieza por `/api`, le sirve el front: el HTML y el JavaScript compilado de React. El navegador ejecuta React, que pide los servicios a `/api/services` con el token del login. Caddy ve `/api` y reenvía la petición a la API por la red interna de Docker. FastAPI comprueba el token, consulta PostgreSQL y devuelve JSON, que React pinta como tarjetas.

⚠️ El DNS no "redirige": traduce el nombre a una IP. Y la clave es que hay **dos viajes**: uno para descargar el front (archivos estáticos) y otro, desde el navegador, para pedir los datos a la API. Ver "El viaje de una petición" en Fundamentos.

**2. ¿Por qué solo Caddy publica puertos? ¿Y por qué secretos distintos en el servidor?**
> Caddy es la única puerta de entrada: la API y la base de datos solo son accesibles dentro de la red de Docker, así que desde internet no se puede llegar a ellas directamente. Cuantas menos puertas abiertas, menos superficie de ataque: aunque alguien consiguiera la contraseña de Postgres, no podría conectarse desde fuera. Los secretos del servidor son distintos para que, si se filtra el `.env` de mi PC (que está menos protegido), producción siga a salvo.

⚠️ Caddy no decide quién entra (no comprueba tokens): solo reparte el tráfico. Quien comprueba identidad y permisos es la API. Matiz: "una sola puerta" + "la API vigila esa puerta".

**3. ¿Cómo despliegas un cambio? ¿Qué pasa con los datos? ¿Qué mejorarías?**
> Hago el cambio en local, paso los tests y Ruff, y hago commit y push. En el servidor: `git pull` y `docker compose up -d --build`, que reconstruye las imágenes con el código nuevo. Al arrancar, la API aplica sola las migraciones pendientes (`alembic upgrade head`), así que si el cambio añade una tabla o columna, la base de datos se actualiza sin perder nada: los datos viven en un volumen que no se borra al reconstruir los contenedores. Mejora: despliegue continuo (CD) con GitHub Actions, que despliegue solo cuando la CI esté en verde.

⚠️ La base de datos no se "vuelve a cargar": normalmente ni se reinicia, porque su imagen no cambia. Lo que se reconstruye es la API (y el front). Y sin `--build` el código nuevo no entraría.

### Paso 8 (respondidas y corregidas, 17 dic)

**1. ¿Cómo te aseguras de que un usuario no vea ni toque los servicios de otro? ¿Por qué 404 y no 403? ¿Cómo sabes que funciona en todos los endpoints?**
> Cada servicio guarda su dueño (`owner_id`). Todos los endpoints de un servicio concreto pasan por una única función que comprueba que el servicio existe y que es tuyo, o que eres admin; si no, responde 404. Y el listado filtra por dueño en la propia consulta a la base de datos. Respondo 404 y no 403 para no revelar que ese id existe: si no, alguien podría ir probando números para descubrir qué servicios hay. Es el fallo que OWASP llama IDOR, el más común en APIs. Lo garantizo con un test parametrizado que intenta acceder al servicio de otro usuario por los cinco endpoints y espera un 404 en todos.

⚠️ No es fontanería: es la idea central de la seguridad de una API multiusuario. La regla está en el **back** (el front solo deja de mostrar botones) y en **un solo sitio** (una función), y está **probada**. Esas tres ideas son la respuesta.

**2. Añadiste `owner_id` a una tabla con datos en producción. ¿Qué problema había y cómo lo resolviste?**
> Los servicios que ya existían no tenían dueño, así que si creaba la columna como obligatoria, Postgres la habría rechazado porque había filas sin valor. La migración lo hace en tres pasos: crea la columna como opcional, asigna los servicios existentes a mi cuenta admin con un `UPDATE`, y después la vuelve obligatoria. Antes de desplegar una migración así en producción, conviene hacer una copia de la base de datos con `pg_dump`.

⚠️ Bien. Faltaba el orden de los tres pasos (opcional → rellenar → obligatoria): es lo que demuestra que entiendes por qué funciona.

**3. Cuéntame un bug de este proyecto.**
> Al registrarme desde el front, siempre recibía un 500. En los logs de la API vi que la tabla de servicios no existía: mi base de datos local estaba vacía, salvo la tabla de control de Alembic. Eso apuntaba a la función que borra las tablas al terminar los tests. La causa: en la configuración de los tests, un import cargaba la app antes de cambiar la base de datos a la de tests, así que los tests se conectaban a la de desarrollo y al acabar la vaciaban. Había un comentario advirtiéndolo, pero un comentario no impide nada. Lo arreglé moviendo el import y añadiendo un seguro: los tests se niegan a ejecutarse si no están conectados a la base de datos de tests. Lección: las reglas importantes tienen que ser comprobaciones, no convenciones. Y producción estaba a salvo porque tiene otras capas: los tests no se ejecutan allí y su base de datos no es accesible desde fuera.

⚠️ No eran "comandos en orden incorrecto", sino un **import** que se ejecutaba antes de configurar la base de datos de tests. Estructura para contarlo: síntoma → diagnóstico → causa → arreglo → lección.

**Bonus. ¿Qué riesgos aparecen al abrir el registro y qué hiciste?**
> Que alguien use el monitor para lanzar muchas peticiones desde mi servidor, o para explorar mi red interna (SSRF). Puse un máximo de 10 servicios por cuenta, un intervalo mínimo de 5 minutos y rechazo URLs internas (localhost, IPs privadas, la dirección de metadatos de la nube y los nombres de mis contenedores). No cubre que alguien cree muchas cuentas para saltarse el límite (lo frenarían rate limiting, CAPTCHA o verificación por email), ni un dominio público que apunte a una IP interna.

⚠️ Muy buena la de las muchas cuentas: es exactamente el punto débil. Y nunca "100 % seguro": se reduce el riesgo por capas.

---

## Próximo paso
**Paso 9 · Pulido visual**: decidir primero la estructura (pestañas My services / Users), después bocetos en Figma e identidad. Antes, valorar las ideas pendientes con los amigos usando el monitor.
