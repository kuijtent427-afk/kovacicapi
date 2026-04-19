# Kovacic ATS — Servidor MCP

Conecta Claude.ai directamente al ATS de Kovacic Executive Talent Research mediante el **Model Context Protocol (MCP)**. Una vez instalado, puedes preguntarle a Claude sobre candidatos, vacantes, KPIs y mucho más — sin salir del chat.

---

## Qué puede hacer Claude con este MCP

Una vez conectado, Claude responderá en español y podrá:

| Área | Acciones disponibles |
|---|---|
| **Candidatos** | Buscar, filtrar por etapa, ver perfil completo, mover en pipeline, agregar notas y etiquetas |
| **Vacantes** | Listar activas/cerradas, crear nueva vacante, ver candidatos por proceso, cerrar/reabrir |
| **Clientes** | Listar clientes, ver contactos por cliente |
| **KPIs** | Ver actividad del equipo, metas semanales, registrar entrevistas |
| **Talent Pools** | Listar pools, agregar candidatos |
| **Entrevistas** | Listar por vacante o candidato |
| **Emails** | Enviar emails a candidatos o leads |
| **Equipo** | Ver reclutadores y departamentos |

---

## Requisitos

- **Node.js 18+**
- Una **API key** válida del ATS de Kovacic
- Acceso a internet desde el servidor donde se despliegue

---

## Instalación local (para probar)

```bash
# 1. Clonar o descomprimir este repositorio
cd kovacic-mcp

# 2. Instalar dependencias
npm install

# 3. Configurar variables de entorno
cp .env.example .env
# Editar .env y agregar tu KOVACIC_API_KEY

# 4. Iniciar el servidor
npm start
# ✅ Servidor corriendo en http://localhost:3000/mcp
```

Verifica que funcione:
```bash
curl http://localhost:3000/health
```

---

## Despliegue para el equipo

Para que todo el equipo pueda conectarse, despliega el servidor en un host con URL pública HTTPS.

### Opción A — Railway (recomendado, gratis para empezar)

1. Crea una cuenta en [railway.app](https://railway.app)
2. Nuevo proyecto → **Deploy from GitHub repo** (o sube el código)
3. En **Variables**, agrega:
   - `KOVACIC_API_KEY` = tu api key
4. Railway genera automáticamente una URL pública tipo `https://kovacic-mcp-production.up.railway.app`
5. Tu endpoint MCP será: `https://kovacic-mcp-production.up.railway.app/mcp`

### Opción B — Render

1. Crea una cuenta en [render.com](https://render.com)
2. Nuevo **Web Service** → conecta tu repositorio
3. Build command: `npm install`
4. Start command: `npm start`
5. Agrega la variable de entorno `KOVACIC_API_KEY`

### Opción C — Servidor propio / VPS

```bash
# En el servidor
git clone <tu-repo>
cd kovacic-mcp
npm install
KOVACIC_API_KEY=xxx npm start

# Con PM2 para que se mantenga activo
npm install -g pm2
KOVACIC_API_KEY=xxx pm2 start src/index.js --name kovacic-mcp
pm2 save
```

---

## Conectar Claude.ai al MCP

Una vez el servidor esté corriendo con una URL pública:

1. Abre [claude.ai](https://claude.ai)
2. Ve a **Configuración → Conectores** (o Settings → Connectors)
3. Haz clic en **Agregar servidor MCP**
4. Pega tu URL: `https://tu-dominio.com/mcp`
5. Guarda — Claude detectará automáticamente todas las herramientas disponibles

Cada miembro del equipo debe hacer este paso una sola vez en su cuenta de Claude.ai.

---

## Seguridad

- La **API key** del ATS vive solo en el servidor MCP, **nunca** en el cliente ni en Claude.ai
- Despliega el servidor detrás de HTTPS (Railway y Render lo hacen automáticamente)
- Si quieres restringir el acceso al MCP, puedes agregar una validación de `Authorization` header en `src/index.js`

---

## Herramientas disponibles (22 en total)

| Herramienta | Descripción |
|---|---|
| `listar_candidatos` | Buscar y filtrar candidatos |
| `obtener_candidato` | Perfil completo por ID |
| `crear_candidato` | Ingresar nuevo candidato |
| `mover_candidato_etapa` | Cambiar etapa en el pipeline |
| `agregar_nota_candidato` | Añadir nota interna |
| `agregar_etiqueta_candidato` | Añadir tag |
| `asignar_candidato_a_proceso` | Asignar a una vacante |
| `fusionar_candidatos` | Fusionar duplicados |
| `listar_vacantes` | Ver todos los procesos |
| `obtener_vacante` | Detalle de una vacante |
| `crear_vacante` | Crear nuevo proceso |
| `cerrar_vacante` | Cerrar proceso |
| `reabrir_vacante` | Reabrir proceso cerrado |
| `equipo_vacante` | Ver equipo de una vacante |
| `todos_equipos_vacantes` | Vista global de equipos |
| `candidatos_por_vacante` | Candidatos en un proceso |
| `asignar_reclutador_vacante` | Asignar reclutador |
| `listar_clientes` | Ver clientes |
| `contactos_cliente` | Contactos de un cliente |
| `obtener_kpis` | Métricas de actividad |
| `metas_semanales` | Metas del equipo |
| `marcar_entrevistado` | Registrar entrevista (KPI) |
| `listar_talent_pools` | Ver pools de talento |
| `agregar_candidato_a_pool` | Agregar a pool |
| `listar_entrevistas` | Ver entrevistas |
| `enviar_email` | Enviar email desde el ATS |
| `listar_usuarios` | Ver equipo de reclutadores |
| `listar_departamentos` | Ver departamentos |
| `resumen_pipeline` | Conteo global por etapa |

---

## Ejemplos de preguntas que puedes hacerle a Claude

- *"¿Cuántos candidatos tenemos en etapa de entrevista esta semana?"*
- *"Muéstrame los últimos 10 candidatos ingresados"*
- *"¿Cuáles son mis KPIs de enero?"*
- *"Lista las vacantes activas con sus equipos asignados"*
- *"¿Qué candidatos hay en el proceso de Gerente de Finanzas?"*
- *"Mueve a María González a la etapa de oferta en la vacante X"*
- *"¿Cuántos candidatos contratamos este trimestre?"*

---

Desarrollado para Kovacic Executive Talent Research — API Gateway v2.0
