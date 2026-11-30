const { str, arr, bool, withIds, ruleItem } = require('../util');

const PRIORITIES = ['MUST', 'SHOULD', 'COULD', 'WONT'];

// Categorías de casos borde por las que el sistema SIEMPRE pregunta (DoD Sprint 5)
// (las 6 situaciones que nombra el enunciado del curso)
const EDGE_CATEGORIES = {
  MISSING_DATA: 'falta de información obligatoria',
  INVALID_DATA: 'datos inválidos o con formato incorrecto',
  ACTION_NOT_POSSIBLE: 'una acción que no se puede completar (conflicto, cupo agotado, estado que no lo permite)',
  INSUFFICIENT_PERMISSIONS: 'permisos insuficientes',
  MISSING_RESOURCE: 'recursos inexistentes',
  DEPENDENCY_DOWN: 'dependencias o servicios externos caídos',
};

/**
 * Etapa 2 — MVP, recorrido principal, requisitos y casos borde
 * (EPIC 3, Sprints 4-5).
 */
module.exports = {
  key: 'MVP',
  title: 'MVP y requisitos',
  description: 'Qué entra al MVP, el recorrido principal, requisitos, reglas de negocio y casos borde.',
  greeting:
    'Ahora definamos el MVP. Puedo proponerte uno a partir del problema aprobado (botón "Generar propuesta"), o lo conversamos: si tuvieras que lanzar algo útil en pocas semanas, ¿qué es lo mínimo que tu usuario necesita poder hacer?',
  generatable: true,
  goal:
    'Acotar el MVP (funcionalidades dentro/fuera con prioridad MoSCoW), definir el recorrido principal paso a paso vinculado a esas funcionalidades, registrar requisitos funcionales, reglas de negocio e integraciones, y preguntar ACTIVAMENTE por casos borde: falta de información, datos inválidos, acciones que no se pueden completar, permisos insuficientes, recursos inexistentes y dependencias caídas.',
  schema: `{
  "features": [{ "id": "string", "name": "string", "description": "string", "inScope": true, "priority": "MUST|SHOULD|COULD|WONT" }],
  "mainFlow": [{ "id": "string", "actor": "tipo de usuario", "action": "qué hace en este paso", "featureId": "id de una feature DENTRO del MVP" }],
  "requirements": {
    "functional": [{ "id": "string", "description": "string", "featureId": "id de feature o null" }],
    "businessRules": [{ "id": "string", "description": "string" }],
    "integrations": [{ "id": "string", "name": "servicio externo", "purpose": "para qué se usa" }]
  },
  "edgeCases": [{ "id": "string", "category": "MISSING_DATA|INVALID_DATA|ACTION_NOT_POSSIBLE|INSUFFICIENT_PERMISSIONS|MISSING_RESOURCE|DEPENDENCY_DOWN|OTHER", "scenario": "qué pasa", "expectedBehavior": "cómo debe responder el sistema" }]
}`,
  EDGE_CATEGORIES,

  empty() {
    return {
      features: [],
      mainFlow: [],
      requirements: { functional: [], businessRules: [], integrations: [] },
      edgeCases: [],
    };
  },

  normalize(d = {}) {
    const req = d.requirements || {};
    const features = withIds(
      arr(d.features)
        .map((f) => {
          const priority = PRIORITIES.includes(String(f.priority).toUpperCase()) ? String(f.priority).toUpperCase() : 'SHOULD';
          return {
            id: f.id,
            name: str(f.name, 150),
            description: str(f.description),
            // WONT = explícitamente fuera del MVP
            inScope: priority === 'WONT' ? false : f.inScope === undefined ? true : bool(f.inScope),
            priority,
          };
        })
        .filter((f) => f.name),
      'feat'
    );
    return {
      features,
      mainFlow: withIds(
        arr(d.mainFlow)
          .map((s) => ({ id: s.id, actor: str(s.actor, 120), action: str(s.action, 500), featureId: str(s.featureId, 60) || null }))
          .filter((s) => s.action),
        'step'
      ),
      requirements: {
        functional: withIds(
          arr(req.functional)
            .map((r) => ({ id: r.id, description: str(r.description), featureId: str(r.featureId, 60) || null }))
            .filter((r) => r.description),
          'rf'
        ),
        businessRules: withIds(
          arr(req.businessRules).map((r) => ({ id: r.id, description: str(r.description) })).filter((r) => r.description),
          'rn'
        ),
        integrations: withIds(
          arr(req.integrations).map((r) => ({ id: r.id, name: str(r.name, 150), purpose: str(r.purpose) })).filter((r) => r.name),
          'int'
        ),
      },
      edgeCases: withIds(
        arr(d.edgeCases)
          .map((e) => ({
            id: e.id,
            category: EDGE_CATEGORIES[String(e.category).toUpperCase()] ? String(e.category).toUpperCase() : 'OTHER',
            scenario: str(e.scenario),
            expectedBehavior: str(e.expectedBehavior),
          }))
          .filter((e) => e.scenario),
        'cb'
      ),
    };
  },

  validate(d) {
    const errors = [];
    const ids = new Set(d.features.map((f) => f.id));
    d.mainFlow.forEach((s, i) => {
      if (s.featureId && !ids.has(s.featureId)) errors.push(`El paso ${i + 1} del recorrido apunta a una funcionalidad que no existe`);
    });
    return errors;
  },

  rules(d) {
    const items = [];
    const inScope = d.features.filter((f) => f.inScope);
    const byId = Object.fromEntries(d.features.map((f) => [f.id, f]));

    if (!inScope.length) items.push(ruleItem('mvp.scope', 'Definir el alcance del MVP: al menos una funcionalidad dentro'));
    if (d.features.length && d.features.every((f) => f.inScope)) {
      items.push(ruleItem('mvp.outOfScope', 'Explicitar qué queda FUERA del MVP', 'open'));
    }

    if (!d.mainFlow.length) items.push(ruleItem('mvp.flow', 'Definir el recorrido principal del usuario (paso a paso)'));
    d.mainFlow.forEach((s, i) => {
      if (!s.featureId) {
        items.push(ruleItem(`mvp.flow.${s.id}.link`, `Vincular el paso ${i + 1} del recorrido a una funcionalidad del MVP`, 'open'));
      } else if (byId[s.featureId] && !byId[s.featureId].inScope) {
        items.push(
          ruleItem(`mvp.flow.${s.id}.scope`, `El paso ${i + 1} del recorrido usa "${byId[s.featureId].name}", que está fuera del MVP`)
        );
      }
    });

    if (!d.requirements.functional.length) items.push(ruleItem('mvp.rf', 'Registrar los requisitos funcionales'));
    inScope.forEach((f) => {
      if (!d.requirements.functional.some((r) => r.featureId === f.id)) {
        items.push(ruleItem(`mvp.rf.${f.id}`, `Detallar requisitos funcionales de "${f.name}"`, 'open'));
      }
    });
    if (!d.requirements.businessRules.length) {
      items.push(ruleItem('mvp.rn', 'Identificar reglas de negocio (o confirmar que no hay)', 'open'));
    }

    Object.entries(EDGE_CATEGORIES).forEach(([cat, label]) => {
      if (!d.edgeCases.some((e) => e.category === cat)) {
        items.push(ruleItem(`mvp.edge.${cat}`, `Definir qué pasa ante ${label} (caso borde)`));
      }
    });
    d.edgeCases.forEach((e) => {
      if (!e.expectedBehavior) {
        items.push(ruleItem(`mvp.edge.${e.id}.behavior`, `Definir el comportamiento esperado para: "${e.scenario.slice(0, 60)}"`, 'open'));
      }
    });
    return items;
  },
};
