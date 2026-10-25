/**
 * Documentos Markdown finales (EPIC 8, Sprint 10):
 *  - SPECIFICATION: especificación del producto (problema, usuarios, MVP,
 *    reglas de negocio, datos, servicios, interfaz).
 *  - ARCHITECTURE: arquitectura definitiva (tecnologías, BD, backend,
 *    frontend, auth/autorización, despliegue, operación).
 *
 * La IA redacta el cuerpo y el sistema agrega anexos DETERMINÍSTICOS
 * (SQL, endpoints, pantallas, variables de entorno) para que cada documento
 * sea autocontenido: una IA externa sin contexto debería poder implementarlo.
 */
const { erDiagram, navigationMap, sqlSchema } = require('./diagrams');
const { SCENARIOS } = require('./architectureScenarios');

const TITLES = { SPECIFICATION: 'Especificación del producto', ARCHITECTURE: 'Arquitectura definitiva' };

function endpointsTable(api) {
  const rows = api.endpoints.map((e) => {
    const auth = e.requiresAuth ? 'Sí' : 'No';
    const authz = [e.roles.length ? `roles: ${e.roles.join(', ')}` : '', e.requiresMembership ? 'membresía' : '', e.authorization]
      .filter(Boolean)
      .join('; ');
    const codes = e.responses.map((r) => r.status).join(', ');
    return `| ${e.method} | \`${api.baseUrl}${e.path}\` | ${e.summary.replace(/\|/g, '/')} | ${auth} | ${authz.replace(/\|/g, '/') || '—'} | ${codes} |`;
  });
  return ['| Método | Ruta | Operación | Auth | Autorización | Códigos |', '|---|---|---|---|---|---|', ...rows].join('\n');
}

function endpointDetails(api) {
  return api.endpoints
    .map((e) => {
      const p = (list, title) =>
        list.length
          ? `**${title}:**\n${list.map((x) => `- \`${x.name}\` (${x.type}${x.required ? ', obligatorio' : ''})${x.description ? ` — ${x.description}` : ''}${x.validation ? ` · Validación: ${x.validation}` : ''}`).join('\n')}`
          : '';
      return [
        `#### ${e.method} ${api.baseUrl}${e.path}`,
        e.summary,
        p(e.params.path, 'Parámetros de ruta'),
        p(e.params.query, 'Query'),
        p(e.params.headers, 'Headers'),
        p(e.params.body, 'Body'),
        `**Respuestas:**\n${e.responses.map((r) => `- \`${r.status}\` ${r.description}`).join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    })
    .join('\n\n');
}

function screensAppendix(fe) {
  return fe.screens
    .map(
      (s) =>
        `#### ${s.name}\n${s.purpose}\n\n- Roles: ${s.roles.join(', ') || 'todos'}\n- Endpoints: ${s.endpoints.join(', ') || '—'}\n- Mockup (de arriba a abajo): ${s.components.map((c) => `[${c.type}] ${c.label}`).join(' → ')}${s.roleVariants.length ? `\n- Diferencias por rol: ${s.roleVariants.map((v) => `${v.role}: ${v.differences}`).join('; ')}` : ''}`
    )
    .join('\n\n');
}

function appendix(kind, approved) {
  const db = approved.DATABASE?.data;
  const api = approved.API?.data;
  const fe = approved.FRONTEND?.data;
  const arch = approved.ARCHITECTURE?.data;

  if (kind === 'SPECIFICATION') {
    return [
      '## Anexo A — Esquema SQL (PostgreSQL)',
      db ? '```sql\n' + sqlSchema(db) + '\n```' : '_Sin modelo aprobado._',
      '## Anexo B — Diagrama entidad-relación',
      db ? '```mermaid\n' + erDiagram(db) + '\n```' : '',
      '## Anexo C — Endpoints',
      api ? `${endpointsTable(api)}\n\n${endpointDetails(api)}` : '_Sin API aprobada._',
      '## Anexo D — Pantallas y navegación',
      fe ? `${screensAppendix(fe)}\n\n\`\`\`mermaid\n${navigationMap(fe)}\n\`\`\`` : '_Sin frontend aprobado._',
    ].join('\n\n');
  }

  const sc = SCENARIOS.find((s) => s.id === arch?.selectedId);
  return [
    '## Anexo A — Stack seleccionado',
    sc
      ? `| Capa | Tecnología |\n|---|---|\n| Base de datos | ${sc.database} |\n| Backend | ${sc.backend} |\n| Frontend | ${sc.frontend} |\n| Comunicación | ${sc.communication} |`
      : '_Sin escenario seleccionado._',
    '## Anexo B — Variables de entorno',
    arch?.operations.envVars.length
      ? `| Variable | Descripción |\n|---|---|\n${arch.operations.envVars.map((v) => `| \`${v.name}\` | ${v.description} |`).join('\n')}`
      : '_No definidas._',
    '## Anexo C — Modelo de datos (DDL)',
    db ? '```sql\n' + sqlSchema(db) + '\n```' : '',
    '## Anexo D — Endpoints',
    api ? endpointsTable(api) : '',
  ].join('\n\n');
}

function buildDocumentMessages(kind, project, approved) {
  const data = Object.entries(approved)
    .map(([k, v]) => `### ${k}\n${JSON.stringify(v.data)}`)
    .join('\n\n');
  const sc = SCENARIOS.find((s) => s.id === approved.ARCHITECTURE?.data.selectedId);

  const structure =
    kind === 'SPECIFICATION'
      ? `# ${project.name} — ${TITLES.SPECIFICATION}
## 1. Resumen
## 2. Problema, contexto y necesidad
## 3. Usuarios objetivo (características y expectativas)
## 4. Resultados esperados y métricas de éxito
## 5. Alcance del MVP (dentro / fuera, con prioridad)
## 6. Recorrido principal
## 7. Requisitos funcionales
## 8. Reglas de negocio
## 9. Integraciones
## 10. Casos borde y comportamiento esperado
## 11. Modelo de datos (explicación de cada entidad y relación)
## 12. Servicios / API (explicación de recursos, autenticación vs autorización)
## 13. Interfaz (pantallas, roles y navegación)
## 14. Criterios de aceptación del MVP`
      : `# ${project.name} — ${TITLES.ARCHITECTURE}
## 1. Resumen de la arquitectura elegida y por qué (vs. las otras 4 evaluadas)
## 2. Componentes y comunicación (incluye diagrama \`mermaid\` flowchart)
## 3. Base de datos
## 4. Backend
## 5. Frontend
## 6. Autenticación, sesión/token, SSO y autorización
## 7. Docker y despliegue
## 8. Ambientes y variables de entorno
## 9. Observabilidad (logs, métricas, alertas)
## 10. Seguridad
## 11. Riesgos técnicos y decisiones abiertas
## 12. Pasos para levantar el proyecto desde cero`;

  return [
    {
      role: 'system',
      content: `Eres un arquitecto de software que redacta documentación técnica en español. Escribe un documento Markdown AUTOCONTENIDO: quien lo lea (incluida una IA sin acceso a conversaciones previas) debe poder implementar el producto solo con este documento. Usa exclusivamente las decisiones aprobadas que se entregan; no inventes funcionalidades. Sé concreto (nombres de tablas, rutas, roles reales).${sc ? `\nArquitectura seleccionada: ${sc.name} — BD: ${sc.database}; Backend: ${sc.backend}; Frontend: ${sc.frontend}; Comunicación: ${sc.communication}.` : ''}
Devuelve SOLO el Markdown con esta estructura (los anexos con SQL y tablas completas los agrega el sistema después, no los repitas):
${structure}`,
    },
    { role: 'user', content: `Decisiones aprobadas del proyecto "${project.name}":\n\n${data}` },
  ];
}

function assemble(kind, body, approved) {
  return `${body.trim()}\n\n---\n\n${appendix(kind, approved)}\n`;
}

module.exports = { TITLES, buildDocumentMessages, assemble, endpointsTable };
