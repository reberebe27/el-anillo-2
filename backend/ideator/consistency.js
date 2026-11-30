/**
 * Validación de consistencia entre etapas (EPIC 8, Sprint 10).
 *
 * Dos capas:
 *  1. Reglas determinísticas (este archivo): vuelve a correr las reglas de
 *     cada etapa contra las versiones APROBADAS vigentes de las anteriores
 *     (por si una etapa previa se reabrió y cambió) + chequeos cruzados.
 *  2. Revisión de la IA (ruta /review/consistency): busca contradicciones
 *     semánticas que las reglas no ven.
 */
const { STAGES } = require('./stages');
const { pendingBlocking } = require('./engine');
const { str, arr } = require('./util');

const norm = (s) =>
  str(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/s$/, '');

/**
 * @param {Array} overview  resultado de service.overview()
 * @param {Object} approved resultado de service.approvedData() (por etapa)
 * @param {Object} states   { STAGE: stageState } estados vigentes
 * @returns {Array<{severity:'error'|'warning', kind:string, stages:string[], message:string}>}
 *
 * kind:
 *  - not_approved: la etapa no está aprobada
 *  - outdated:     una etapa anterior cambió después de aprobarla
 *  - needs_review: está aprobada, pero su versión aprobada hoy tiene
 *                  bloqueantes (se aprobó antes de un cambio en las reglas o
 *                  en una etapa anterior) → hay que reabrirla y completarla
 *  - pending:      bloqueante sin resolver en una etapa en curso
 *  - role:         sugerencia sobre roles entre etapas (no bloquea)
 */
function deterministicIssues(overview, approved, states) {
  const issues = [];
  const seen = new Set();
  const add = (issue) => {
    const key = `${issue.stages.join(',')}|${issue.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push(issue);
  };

  // Bloqueantes de las versiones APROBADAS vigentes (reglas actuales, con el
  // contexto de las demás versiones aprobadas)
  const ctx = {};
  const approvedBlocking = {};
  STAGES.forEach((stage) => {
    const a = approved[stage.key];
    if (a) {
      approvedBlocking[stage.key] = stage.rules(a.data, ctx).filter((i) => i.type === 'blocking');
      ctx[stage.key] = a.data;
    }
  });

  overview.forEach((s) => {
    if (s.status !== 'APPROVED') {
      add({ severity: 'error', kind: 'not_approved', stages: [s.key], message: `"${s.title}" no está aprobada` });
      // Si está en curso, sus bloqueantes se ven en "Estado por etapa"
      const st = states[s.key];
      if (st) pendingBlocking(st.checklist).forEach((i) => add({ severity: 'error', kind: 'pending', stages: [s.key], message: i.label }));
      return;
    }
    if (s.outdated) {
      add({ severity: 'error', kind: 'outdated', stages: [s.key], message: `"${s.title}" quedó desactualizada: una etapa anterior cambió después de aprobarla` });
    }
    (approvedBlocking[s.key] || []).forEach((i) => add({ severity: 'error', kind: 'needs_review', stages: [s.key], message: i.label }));
  });

  // Roles: los tipos de usuario definidos deben verse reflejados en pantallas/API
  const users = arr(ctx.PROBLEM?.targetUsers).map((u) => u.name);
  const userSet = new Set(users.map(norm));
  if (ctx.FRONTEND && users.length) {
    const feRoles = new Set(ctx.FRONTEND.screens.flatMap((s) => [...s.roles, ...s.roleVariants.map((v) => v.role)]).map(norm));
    users.forEach((u) => {
      if (feRoles.size && !feRoles.has(norm(u))) {
        add({ severity: 'warning', kind: 'role', stages: ['PROBLEM', 'FRONTEND'], message: `El usuario "${u}" no aparece en ninguna pantalla` });
      }
    });
    [...feRoles].forEach((r) => {
      if (r && !userSet.has(r) && !/admin|todos|all|invitado|visitante|public/.test(r)) {
        add({ severity: 'warning', kind: 'role', stages: ['PROBLEM', 'FRONTEND'], message: `Las pantallas usan el rol "${r}", que no es un usuario objetivo definido` });
      }
    });
  }
  if (ctx.API && users.length) {
    ctx.API.endpoints.forEach((e) =>
      e.roles.forEach((r) => {
        if (!userSet.has(norm(r)) && !/admin|owner|dueno|miembro|member|editor|viewer/.test(norm(r))) {
          add({ severity: 'warning', kind: 'role', stages: ['PROBLEM', 'API'], message: `"${e.method} ${e.path}" exige el rol "${r}", que no es un usuario objetivo definido` });
        }
      })
    );
  }

  return issues;
}

/** Clave que identifica el conjunto de versiones aprobadas (para saber si una revisión de IA sigue vigente). */
function versionsKey(approved) {
  return STAGES.map((s) => `${s.key}:${approved[s.key]?.number || 0}`).join('|');
}

function buildConsistencyMessages(project, approved) {
  const data = STAGES.filter((s) => approved[s.key]).map((s) => `### ${s.title}\n${JSON.stringify(approved[s.key].data)}`).join('\n\n');
  return [
    {
      role: 'system',
      content: `Eres un revisor técnico. Compara las decisiones de todas las etapas de un proyecto y detecta CONTRADICCIONES explícitas entre ellas (ej: un rol definido en el problema que no existe en la BD/API/pantallas, una pantalla para una funcionalidad fuera del MVP, una entidad sin uso, una arquitectura que no soporta lo definido, reglas de negocio que no se reflejan en los datos). Responde SOLO un JSON: {"issues":[{"severity":"error|warning","stages":["PROBLEM|MVP|DATABASE|API|FRONTEND|ARCHITECTURE"],"message":"en español, concreto y accionable"}]}. "error" solo para contradicciones reales que harían que el producto no se pueda construir como está definido. Si no hay problemas, {"issues":[]}.`,
    },
    { role: 'user', content: `Proyecto "${project.name}"\n\n${data}` },
  ];
}

module.exports = { deterministicIssues, versionsKey, buildConsistencyMessages };
