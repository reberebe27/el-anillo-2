const jwt = require('jsonwebtoken');

/**
 * Middleware de autenticación (SCRUM-13).
 * Lee el JWT desde la cookie HttpOnly "token" (seteada en /api/login).
 * - Sin token o token inválido/expirado -> 401.
 * - Token válido -> decodifica el payload y lo inyecta en req.user, luego next().
 */
function authenticate(req, res, next) {
  const token = req.cookies?.token;

  if (!token) {
    return res.status(401).json({ error: 'No autenticado' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido' });
  }
}

module.exports = { authenticate };
