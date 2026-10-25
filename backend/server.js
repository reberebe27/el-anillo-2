require('dotenv').config({ quiet: true });
const express = require('express');
const cookieParser = require('cookie-parser');
const { authenticate } = require('./middleware/auth');
const { requireRole } = require('./middleware/authorize');
const { requireProjectRole } = require('./middleware/projectAuthorize');
const { wrap } = require('./lib/asyncRouter');
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const ideatorRoutes = require('./routes/ideator');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => res.json({ ok: true }));

// EPIC 1 — Autenticación. Las rutas de sesión responden en /api/* (como
// siempre: /api/login, /api/me) y también en /api/auth/* (/api/auth/login…).
app.use('/api', authRoutes.session);
app.use('/api/auth', authRoutes.session);
app.use('/api/auth', authRoutes.google);

// Ruta de ejemplo protegida por rol (anti-bypass, SCRUM-19): solo ADMIN.
app.get('/api/admin/ping', authenticate, requireRole('ADMIN'), (req, res) => {
  return res.json({ message: 'pong', role: req.user.role });
});

/**
 * SCRUM-25 — Rutas de ejemplo para autorización por proyecto (las usan los
 * tests de bypass). Las rutas reales de proyectos usan el mismo middleware.
 */
app.get(
  '/api/projects/:projectId/ping',
  authenticate,
  wrap(requireProjectRole('OWNER', 'EDITOR', 'VIEWER')),
  (req, res) => res.json({ message: 'pong', role: req.projectMembership.role })
);
app.delete('/api/projects/:projectId/ping', authenticate, wrap(requireProjectRole('OWNER')), (req, res) =>
  res.json({ message: 'acción de solo-OWNER ejecutada (simulada)' })
);

// EPIC 2 (proyectos/colaboración) e Ideator (etapas + IA, EPICs 3-8)
app.use('/api', projectRoutes);
app.use('/api', ideatorRoutes);

// Manejador central de errores: cualquier excepción no controlada en una
// ruta termina acá en vez de dejar la request colgada.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El contenido es demasiado grande' });
  console.error('[error]', req.method, req.originalUrl, err);
  return res.status(500).json({ error: 'Error interno del servidor' });
});

// Start server si se ejecuta directamente
if (require.main === module) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
}

module.exports = app;
