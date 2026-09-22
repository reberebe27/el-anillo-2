require('dotenv').config({ quiet: true });
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const { authenticate } = require('./middleware/auth');
const { requireRole } = require('./middleware/authorize');
const { requireProjectRole } = require('./middleware/projectAuthorize');
const { findByEmail, findOrCreateOAuthUser } = require('./store/userStore');

const app = express();
app.use(express.json());
app.use(cookieParser());

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';

// Emite la cookie HttpOnly con nuestro propio JWT (usada tanto por login local como SSO)
function issueAuthCookie(res, user) {
  const token = jwt.sign({ sub: user.id, username: user.email, role: user.role }, JWT_SECRET, {
    expiresIn: '1h',
  });
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 1000, // 1 hora en ms
  });
}

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Faltan credenciales' });

  const user = findByEmail(username);
  if (!user || !user.passwordHash) return res.status(401).json({ error: 'Credenciales inválidas' });

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) return res.status(401).json({ error: 'Credenciales inválidas' });

  issueAuthCookie(res, user);
  return res.json({ message: 'Autenticado' });
});

// Ruta protegida (SCRUM-13): requiere JWT válido en la cookie "token".
app.get('/api/me', authenticate, (req, res) => {
  return res.json({ user: req.user });
});

/**
 * SCRUM-16 — Integración SSO con Google.
 * 1) GET /api/auth/google redirige al consentimiento de Google.
 * 2) GET /api/auth/google/callback intercambia el code por tokens, obtiene
 *    el perfil, crea o vincula el usuario local y emite nuestra propia
 *    cookie JWT (igual que /api/login).
 */
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_CALLBACK_URL =
  process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3001/api/auth/google/callback';

app.get('/api/auth/google', (req, res) => {
  if (!GOOGLE_CLIENT_ID) {
    return res.status(500).json({ error: 'SSO de Google no está configurado (falta GOOGLE_CLIENT_ID)' });
  }

  // "state" evita CSRF: se guarda en una cookie de corta duración y se
  // compara contra el que Google devuelve en el callback.
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie('oauth_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 5 * 60 * 1000, // 5 min, solo dura el flujo de login
  });

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_CALLBACK_URL,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

app.get('/api/auth/google/callback', async (req, res) => {
  const { code, state, error: googleError } = req.query;

  // Google reporta el error directamente (ej: el usuario canceló el login)
  if (googleError) {
    return res.status(401).json({ error: `SSO cancelado o rechazado por Google: ${googleError}` });
  }

  if (!code) {
    return res.status(400).json({ error: 'Falta el parámetro "code" en el callback de Google' });
  }

  // Validar "state" contra la cookie para prevenir CSRF
  const expectedState = req.cookies?.oauth_state;
  res.clearCookie('oauth_state');
  if (!expectedState || state !== expectedState) {
    return res.status(400).json({ error: 'Estado de SSO inválido o expirado' });
  }

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(500).json({ error: 'SSO de Google no está configurado en el servidor' });
  }

  try {
    // 1) Intercambiar el code por un access_token
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        code,
        redirect_uri: GOOGLE_CALLBACK_URL,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return res.status(401).json({ error: 'No se pudo validar el code con Google' });
    }
    const tokenData = await tokenRes.json();

    // 2) Obtener el perfil del usuario con el access_token
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!profileRes.ok) {
      return res.status(401).json({ error: 'No se pudo obtener el perfil de Google' });
    }
    const profile = await profileRes.json();

    if (!profile.email || profile.email_verified === false) {
      return res.status(401).json({ error: 'El email de la cuenta de Google no está verificado' });
    }

    // 3) Crear o vincular el usuario local
    const user = findOrCreateOAuthUser({
      email: profile.email,
      name: profile.name,
      provider: 'GOOGLE',
      providerId: profile.sub,
    });

    // 4) Emitir nuestro propio JWT (igual que en /api/login)
    issueAuthCookie(res, user);

    return res.json({
      message: 'Autenticado vía Google',
      user: { id: user.id, email: user.email, name: user.name, authProvider: user.authProvider },
    });
  } catch (err) {
    return res.status(502).json({ error: 'Error de comunicación con Google' });
  }
});

// Ruta de ejemplo protegida por rol (anti-bypass): solo ADMIN.
// Patrón reutilizable para cuando existan Proyectos (Sprint 3) y haya que
// validar membresía/rol dentro de un proyecto específico.
app.get('/api/admin/ping', authenticate, requireRole('ADMIN'), (req, res) => {
  return res.json({ message: 'pong', role: req.user.role });
});

/**
 * SCRUM-25 — Rutas de ejemplo para autorización por proyecto.
 * Los endpoints reales de Proyecto (crear/listar/ver) son otra tarjeta;
 * estas rutas existen solo para poder probar requireProjectRole contra la
 * base real hasta que esos endpoints lleguen (mismo patrón que se usó con
 * /api/admin/ping para requireRole en SCRUM-19). Cuando existan los
 * endpoints reales, van a usar el mismo middleware.
 */
app.get(
  '/api/projects/:projectId/ping',
  authenticate,
  requireProjectRole('OWNER', 'EDITOR', 'VIEWER'),
  (req, res) => {
    return res.json({ message: 'pong', role: req.projectMembership.role });
  }
);

// Acción de ejemplo restringida a OWNER (ej: sería borrar el proyecto).
app.delete(
  '/api/projects/:projectId/ping',
  authenticate,
  requireProjectRole('OWNER'),
  (req, res) => {
    return res.json({ message: 'acción de solo-OWNER ejecutada (simulada)' });
  }
);

// Start server si se ejecuta directamente
if (require.main === module) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
}

module.exports = app;
