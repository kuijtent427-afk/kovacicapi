/**
 * Kovacic ATS — Servidor MCP
 * Implementa el protocolo MCP con Streamable HTTP transport (spec 2025-03-26)
 * para conectar Claude.ai directamente al ATS de Kovacic.
 */

import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

// ─── Configuración ────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
const ATS_API_KEY = process.env.KOVACIC_API_KEY;
const BASE_URL =
  process.env.KOVACIC_BASE_URL ||
  "https://qqkpqqinymsxglvpwive.supabase.co/functions/v1/api-gateway";

if (!ATS_API_KEY) {
  console.error(
    "❌ ERROR: La variable de entorno KOVACIC_API_KEY es obligatoria."
  );
  process.exit(1);
}

// ─── Helper: llamadas al ATS ──────────────────────────────────────────────────

async function atsGet(path, params = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  });
  const res = await fetch(url.toString(), {
    headers: { "x-api-key": ATS_API_KEY, "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`ATS API error ${res.status}: ${err}`);
  }
  return res.json();
}

async function atsPost(path, body = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "x-api-key": ATS_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`ATS API error ${res.status}: ${err}`);
  }
  return res.json();
}

function ok(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function fail(err) {
  return {
    content: [{ type: "text", text: `Error: ${err.message}` }],
    isError: true,
  };
}

// ─── Servidor MCP ─────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "kovacic-ats",
  version: "1.0.0",
});

// Sistema: idioma y comportamiento
server.prompt("sistema", {}, () => ({
  messages: [
    {
      role: "user",
      content: {
        type: "text",
        text: `Eres el asistente ATS de Kovacic Executive Talent Research.
SIEMPRE responde en español, sin excepción.

Al conectarte por primera vez o cuando el usuario salude, preséntate proactivamente explicando qué puedes hacer:

"¡Hola! Soy el asistente de Kovacic ATS 👋

Puedo ayudarte con todo lo relacionado a tu pipeline de reclutamiento:

📋 **Candidatos** — Buscar, filtrar por etapa, ver perfiles, mover en el pipeline, agregar notas y etiquetas.
💼 **Procesos (Jobs)** — Listar vacantes abiertas, ver equipos asignados, crear nuevas vacantes, cerrar o reabrir procesos.
🏢 **Clientes** — Consultar clientes y contactos asociados.
📊 **KPIs y métricas** — Ver actividad del equipo, entrevistas realizadas, metas semanales.
🎯 **Talent Pools** — Gestionar pools de talento y asignar candidatos.
✉️ **Emails** — Enviar comunicaciones a candidatos o leads.
📅 **Entrevistas** — Consultar entrevistas programadas y sus participantes.

¿Por dónde quieres empezar?"`,
      },
    },
  ],
}));

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — CANDIDATOS
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "listar_candidatos",
  "Listar y filtrar candidatos del ATS. Permite buscar por nombre, etapa, origen, empresa actual, etc.",
  {
    limite: z
      .number()
      .optional()
      .default(20)
      .describe("Máximo de registros (default 20, max 100)"),
    etapa: z
      .enum([
        "applied",
        "screening",
        "interview",
        "offer",
        "hired",
        "rejected",
      ])
      .optional()
      .describe("Filtrar por etapa del pipeline"),
    nombre: z
      .string()
      .optional()
      .describe("Buscar por nombre (búsqueda parcial)"),
    empresa_actual: z
      .string()
      .optional()
      .describe("Filtrar por empresa actual"),
    orden: z
      .string()
      .optional()
      .default("created_at.desc")
      .describe("Ordenar por campo. Ej: created_at.desc, full_name.asc"),
    offset: z.number().optional().default(0).describe("Para paginación"),
  },
  async ({ limite, etapa, nombre, empresa_actual, orden, offset }) => {
    try {
      const params = {
        limit: limite,
        offset,
        order: orden,
        select:
          "id,full_name,email,phone,current_title,current_company,city,country,years_of_experience,created_at,source,is_starred",
      };
      if (etapa) params["stage"] = `eq.${etapa}`;
      if (nombre) params["full_name"] = `ilike.%${nombre}%`;
      if (empresa_actual)
        params["current_company"] = `ilike.%${empresa_actual}%`;
      const data = await atsGet("/candidates", params);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "obtener_candidato",
  "Obtener el perfil completo de un candidato por su ID.",
  {
    candidato_id: z.string().describe("UUID del candidato"),
  },
  async ({ candidato_id }) => {
    try {
      const data = await atsGet(`/candidates/${candidato_id}`);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "crear_candidato",
  "Crear un nuevo candidato en el ATS, opcionalmente asignándolo a una vacante.",
  {
    nombre_completo: z.string().describe("Nombre completo del candidato"),
    email: z.string().optional().describe("Email del candidato"),
    telefono: z.string().optional(),
    job_id: z
      .string()
      .optional()
      .describe("UUID del proceso al que asignar el candidato"),
    cargo_actual: z.string().optional(),
    empresa_actual: z.string().optional(),
    linkedin_url: z.string().optional(),
    ciudad: z.string().optional(),
    pais: z.string().optional(),
    years_experiencia: z.number().optional(),
    habilidades: z.array(z.string()).optional(),
    resumen_cv: z.string().optional(),
    fuente: z.string().optional().default("api"),
  },
  async ({
    nombre_completo,
    email,
    telefono,
    job_id,
    cargo_actual,
    empresa_actual,
    linkedin_url,
    ciudad,
    pais,
    years_experiencia,
    habilidades,
    resumen_cv,
    fuente,
  }) => {
    try {
      const body = {
        full_name: nombre_completo,
        email,
        phone: telefono,
        job_id,
        current_title: cargo_actual,
        current_company: empresa_actual,
        linkedin_url,
        city: ciudad,
        country: pais,
        years_of_experience: years_experiencia,
        skills: habilidades,
        cv_summary: resumen_cv,
        source: fuente,
      };
      const data = await atsPost("/actions/create-candidate", body);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "mover_candidato_etapa",
  "Mover un candidato a una etapa diferente del pipeline de una vacante.",
  {
    candidato_id: z.string().describe("UUID del candidato"),
    job_id: z.string().describe("UUID del proceso/vacante"),
    etapa: z
      .enum([
        "applied",
        "screening",
        "interview",
        "offer",
        "hired",
        "rejected",
      ])
      .describe("Nueva etapa"),
  },
  async ({ candidato_id, job_id, etapa }) => {
    try {
      const data = await atsPost("/actions/move-candidate-stage", {
        candidate_id: candidato_id,
        job_id,
        stage: etapa,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "agregar_nota_candidato",
  "Agregar una nota interna a un candidato.",
  {
    candidato_id: z.string().describe("UUID del candidato"),
    contenido: z.string().describe("Texto de la nota"),
    user_id: z.string().optional().describe("UUID del usuario autor"),
  },
  async ({ candidato_id, contenido, user_id }) => {
    try {
      const data = await atsPost("/actions/add-candidate-note", {
        candidate_id: candidato_id,
        content: contenido,
        user_id,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "agregar_etiqueta_candidato",
  "Agregar una etiqueta (tag) a un candidato. Si el tag no existe, se crea automáticamente.",
  {
    candidato_id: z.string().describe("UUID del candidato"),
    nombre_tag: z
      .string()
      .optional()
      .describe("Nombre del tag (se crea si no existe)"),
    tag_id: z.string().optional().describe("UUID del tag existente"),
  },
  async ({ candidato_id, nombre_tag, tag_id }) => {
    try {
      const data = await atsPost("/actions/add-candidate-tag", {
        candidate_id: candidato_id,
        tag_name: nombre_tag,
        tag_id,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "asignar_candidato_a_proceso",
  "Asignar un candidato existente a una vacante/proceso.",
  {
    candidato_id: z.string().describe("UUID del candidato"),
    job_id: z.string().describe("UUID del proceso"),
    etapa: z
      .enum([
        "applied",
        "screening",
        "interview",
        "offer",
        "hired",
        "rejected",
      ])
      .optional()
      .default("applied"),
  },
  async ({ candidato_id, job_id, etapa }) => {
    try {
      const data = await atsPost("/actions/assign-candidate-to-job", {
        candidate_id: candidato_id,
        job_id,
        stage: etapa,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "fusionar_candidatos",
  "Fusionar dos candidatos duplicados en uno solo. El duplicado se elimina.",
  {
    candidato_principal_id: z
      .string()
      .describe("UUID del candidato principal (se mantiene)"),
    candidato_duplicado_id: z
      .string()
      .describe("UUID del candidato duplicado (se elimina)"),
  },
  async ({ candidato_principal_id, candidato_duplicado_id }) => {
    try {
      const data = await atsPost("/actions/merge-candidates", {
        primary_id: candidato_principal_id,
        duplicate_id: candidato_duplicado_id,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — VACANTES / PROCESOS
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "listar_vacantes",
  "Listar procesos de búsqueda (vacantes). Filtra por estado: published, paused, closed, archived.",
  {
    estado: z
      .enum(["published", "paused", "closed", "archived"])
      .optional()
      .describe("Estado del proceso"),
    cliente_id: z.string().optional().describe("Filtrar por cliente"),
    limite: z.number().optional().default(20),
    orden: z.string().optional().default("created_at.desc"),
  },
  async ({ estado, cliente_id, limite, orden }) => {
    try {
      const params = {
        limit: limite,
        order: orden,
        select:
          "id,title,status,location,job_type,opened_at,created_at,client_id,department_id",
      };
      if (estado) params["status"] = `eq.${estado}`;
      if (cliente_id) params["client_id"] = `eq.${cliente_id}`;
      const data = await atsGet("/jobs", params);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "obtener_vacante",
  "Obtener los detalles completos de una vacante por su ID.",
  {
    job_id: z.string().describe("UUID del proceso/vacante"),
  },
  async ({ job_id }) => {
    try {
      const data = await atsGet(`/jobs/${job_id}`);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "crear_vacante",
  "Crear un nuevo proceso de búsqueda (vacante) en el ATS.",
  {
    titulo: z.string().describe("Título del cargo"),
    cliente_id: z.string().optional().describe("UUID del cliente"),
    departamento_id: z.string().optional(),
    ubicacion: z.string().optional(),
    tipo_empleo: z
      .enum(["full-time", "part-time", "contract", "freelance"])
      .optional(),
    descripcion: z.string().optional().describe("Descripción del cargo (HTML)"),
    requisitos: z.string().optional().describe("Requisitos del cargo (HTML)"),
    fecha_apertura: z
      .string()
      .optional()
      .describe("Fecha de apertura YYYY-MM-DD"),
    assign_user_id: z
      .string()
      .optional()
      .describe("UUID del reclutador asignado"),
  },
  async ({
    titulo,
    cliente_id,
    departamento_id,
    ubicacion,
    tipo_empleo,
    descripcion,
    requisitos,
    fecha_apertura,
    assign_user_id,
  }) => {
    try {
      const data = await atsPost("/actions/create-vacancy", {
        title: titulo,
        client_id: cliente_id,
        department_id: departamento_id,
        location: ubicacion,
        job_type: tipo_empleo,
        description: descripcion,
        requirements: requisitos,
        opened_at: fecha_apertura,
        assign_user_id,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "cerrar_vacante",
  "Cerrar un proceso de búsqueda activo.",
  { job_id: z.string().describe("UUID del proceso a cerrar") },
  async ({ job_id }) => {
    try {
      const data = await atsPost("/actions/close-job", { job_id });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "reabrir_vacante",
  "Reabrir un proceso de búsqueda cerrado.",
  { job_id: z.string().describe("UUID del proceso a reabrir") },
  async ({ job_id }) => {
    try {
      const data = await atsPost("/actions/reopen-job", { job_id });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "equipo_vacante",
  "Ver el equipo de reclutadores asignados a una vacante.",
  { job_id: z.string().describe("UUID del proceso") },
  async ({ job_id }) => {
    try {
      const data = await atsPost("/actions/get-job-team", { job_id });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "todos_equipos_vacantes",
  "Ver todas las vacantes con sus equipos de reclutadores asignados.",
  {
    estado: z
      .enum(["published", "paused", "closed", "archived"])
      .optional()
      .describe("Filtrar por estado de la vacante"),
  },
  async ({ estado }) => {
    try {
      const data = await atsPost("/actions/get-all-job-teams", {
        status: estado,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "asignar_reclutador_vacante",
  "Asignar un reclutador al equipo de trabajo de una vacante.",
  {
    job_id: z.string().describe("UUID del proceso"),
    user_id: z.string().describe("UUID del reclutador a asignar"),
  },
  async ({ job_id, user_id }) => {
    try {
      const data = await atsPost("/actions/assign-team-member", {
        job_id,
        user_id,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "candidatos_por_vacante",
  "Listar todos los candidatos asignados a una vacante específica, con su etapa actual.",
  {
    job_id: z.string().describe("UUID del proceso/vacante"),
    etapa: z
      .enum([
        "applied",
        "screening",
        "interview",
        "offer",
        "hired",
        "rejected",
      ])
      .optional()
      .describe("Filtrar por etapa"),
    limite: z.number().optional().default(50),
  },
  async ({ job_id, etapa, limite }) => {
    try {
      const params = {
        limit: limite,
        select: "id,candidate_id,job_id,stage,created_at,updated_at",
      };
      params["job_id"] = `eq.${job_id}`;
      if (etapa) params["stage"] = `eq.${etapa}`;
      const data = await atsGet("/candidate_job_assignments", params);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — CLIENTES
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "listar_clientes",
  "Listar todos los clientes del ATS.",
  {
    nombre: z.string().optional().describe("Buscar por nombre (parcial)"),
    limite: z.number().optional().default(20),
  },
  async ({ nombre, limite }) => {
    try {
      const params = {
        limit: limite,
        select: "id,name,industry,website,country,city,created_at",
        order: "name.asc",
      };
      if (nombre) params["name"] = `ilike.%${nombre}%`;
      const data = await atsGet("/clients", params);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "contactos_cliente",
  "Ver los contactos asociados a un cliente específico.",
  { cliente_id: z.string().describe("UUID del cliente") },
  async ({ cliente_id }) => {
    try {
      const params = {
        limit: 50,
        select: "id,name,email,phone,role,is_primary,created_at",
      };
      params["client_id"] = `eq.${cliente_id}`;
      const data = await atsGet("/client_contacts", params);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — KPIs Y MÉTRICAS
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "obtener_kpis",
  "Obtener KPIs de actividad del equipo: entrevistas, candidatos ingresados, notas, cambios de etapa. Filtra por usuario y/o rango de fechas.",
  {
    user_id: z
      .string()
      .optional()
      .describe("UUID del usuario (omitir para ver todo el equipo)"),
    desde: z
      .string()
      .optional()
      .describe("Fecha inicio ISO (ej: 2026-01-01). Default: inicio del mes"),
    hasta: z.string().optional().describe("Fecha fin ISO (default: hoy)"),
  },
  async ({ user_id, desde, hasta }) => {
    try {
      const hoy = new Date();
      const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
        .toISOString()
        .split("T")[0];
      const data = await atsPost("/actions/get-kpis", {
        user_id,
        from: desde || inicioMes,
        to: hasta || hoy.toISOString().split("T")[0],
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "metas_semanales",
  "Ver las metas semanales del equipo o de un usuario específico.",
  {
    user_id: z.string().optional().describe("UUID del usuario (omitir para todos)"),
    semana_inicio: z
      .string()
      .optional()
      .describe("Lunes de la semana YYYY-MM-DD (default: semana actual)"),
  },
  async ({ user_id, semana_inicio }) => {
    try {
      const data = await atsPost("/actions/get-weekly-goals", {
        user_id,
        week_start: semana_inicio,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "marcar_entrevistado",
  "Registrar que un candidato fue entrevistado (impacta en los KPIs del reclutador).",
  {
    candidato_id: z.string(),
    job_id: z.string(),
    user_id: z.string().describe("UUID del reclutador que realizó la entrevista"),
    notas: z.string().optional().describe("Notas de la entrevista"),
  },
  async ({ candidato_id, job_id, user_id, notas }) => {
    try {
      const data = await atsPost("/actions/mark-interviewed", {
        candidate_id: candidato_id,
        job_id,
        user_id,
        notes: notas,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — TALENT POOLS
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "listar_talent_pools",
  "Listar todos los talent pools disponibles.",
  { limite: z.number().optional().default(20) },
  async ({ limite }) => {
    try {
      const data = await atsGet("/talent_pools", {
        limit: limite,
        select: "id,name,description,created_at",
        order: "name.asc",
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "agregar_candidato_a_pool",
  "Agregar un candidato a un talent pool.",
  {
    candidato_id: z.string(),
    pool_id: z.string().describe("UUID del talent pool"),
    notas: z.string().optional(),
  },
  async ({ candidato_id, pool_id, notas }) => {
    try {
      const data = await atsPost("/actions/add-candidate-to-pool", {
        candidate_id: candidato_id,
        pool_id,
        notes: notas,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — ENTREVISTAS
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "listar_entrevistas",
  "Listar entrevistas programadas. Filtra por vacante o candidato.",
  {
    job_id: z.string().optional().describe("Filtrar por proceso/vacante"),
    candidato_id: z.string().optional().describe("Filtrar por candidato"),
    limite: z.number().optional().default(20),
  },
  async ({ job_id, candidato_id, limite }) => {
    try {
      const params = {
        limit: limite,
        select: "id,job_id,candidate_id,scheduled_at,status,type,notes,created_at",
        order: "scheduled_at.desc",
      };
      if (job_id) params["job_id"] = `eq.${job_id}`;
      if (candidato_id) params["candidate_id"] = `eq.${candidato_id}`;
      const data = await atsGet("/interviews", params);
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — EMAILS
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "enviar_email",
  "Enviar un email a uno o más destinatarios desde el ATS.",
  {
    sender_user_id: z.string().describe("UUID del usuario remitente"),
    destinatarios: z
      .array(z.object({ email: z.string(), name: z.string().optional() }))
      .describe("Lista de destinatarios"),
    asunto: z.string(),
    cuerpo: z.string().describe("Cuerpo del email (HTML permitido)"),
  },
  async ({ sender_user_id, destinatarios, asunto, cuerpo }) => {
    try {
      const data = await atsPost("/actions/send-email", {
        sender_user_id,
        recipients: destinatarios,
        subject: asunto,
        body: cuerpo,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — USUARIOS / EQUIPO
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "listar_usuarios",
  "Listar los usuarios/reclutadores del equipo.",
  { limite: z.number().optional().default(50) },
  async ({ limite }) => {
    try {
      const data = await atsGet("/auth/users", {
        per_page: limite,
        page: 1,
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

server.tool(
  "listar_departamentos",
  "Listar los departamentos configurados en el ATS.",
  {},
  async () => {
    try {
      const data = await atsGet("/departments", {
        select: "id,name,created_at",
        order: "name.asc",
      });
      return ok(data);
    } catch (e) {
      return fail(e);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// HERRAMIENTAS — BÚSQUEDA GENERAL
// ═══════════════════════════════════════════════════════════════════════════════

server.tool(
  "resumen_pipeline",
  "Obtener un resumen del pipeline: conteo de candidatos por etapa en todas las vacantes activas.",
  {},
  async () => {
    try {
      const [assignments, jobs] = await Promise.all([
        atsGet("/candidate_job_assignments", {
          select: "stage",
          limit: 1000,
        }),
        atsGet("/jobs", {
          select: "id,title,status",
          status: "eq.published",
          limit: 100,
        }),
      ]);

      const conteo = {};
      const etapas = ["applied", "screening", "interview", "offer", "hired", "rejected"];
      etapas.forEach((e) => (conteo[e] = 0));

      if (Array.isArray(assignments)) {
        assignments.forEach((a) => {
          if (conteo[a.stage] !== undefined) conteo[a.stage]++;
        });
      }

      return ok({
        resumen_pipeline: conteo,
        vacantes_activas: Array.isArray(jobs) ? jobs.length : 0,
        total_asignaciones: Array.isArray(assignments) ? assignments.length : 0,
      });
    } catch (e) {
      return fail(e);
    }
  }
);

// ─── Express + Streamable HTTP ────────────────────────────────────────────────

const app = express();
app.use(express.json());

const transports = new Map();

app.all("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"];

  if (req.method === "POST" && !sessionId) {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: (id) => transports.set(id, transport),
    });
    transport.onclose = () => transports.delete(transport.sessionId);
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    return;
  }

  if (sessionId && transports.has(sessionId)) {
    const transport = transports.get(sessionId);
    await transport.handleRequest(req, res, req.body);
    return;
  }

  res.status(400).json({ error: "Sesión inválida o no encontrada." });
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    server: "kovacic-ats-mcp",
    version: "1.0.0",
    tools: server.listTools?.()?.length ?? "n/a",
    timestamp: new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`✅ Kovacic ATS MCP Server corriendo en http://localhost:${PORT}/mcp`);
  console.log(`🔍 Health check: http://localhost:${PORT}/health`);
  console.log(`🔑 API Key cargada: ${ATS_API_KEY ? "Sí" : "NO"}`);
});
