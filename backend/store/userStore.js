const bcrypt = require('bcryptjs');

/**
 * Store de usuarios en memoria (temporal, mientras se resuelve la conexión a
 * Supabase). Misma forma de datos que el modelo Prisma `User` (email, name,
 * role, authProvider, providerId) para que migrar a la BD real después sea
 * solo cambiar estas funciones, sin tocar las rutas que las usan.
 */
let nextId = 3; // 1 y 2 los usan los usuarios demo de abajo

const users = [
  {
    id: 1,
    email: 'test@example.com',
    name: 'Usuario Demo',
    passwordHash: bcrypt.hashSync('password123', 8),
    role: 'USER',
    authProvider: 'LOCAL',
    providerId: null,
  },
  {
    id: 2,
    email: 'admin@example.com',
    name: 'Admin Demo',
    passwordHash: bcrypt.hashSync('adminpass123', 8),
    role: 'ADMIN',
    authProvider: 'LOCAL',
    providerId: null,
  },
];

function findByEmail(email) {
  return users.find((u) => u.email === email);
}

/**
 * Busca un usuario por email; si existe lo vincula al proveedor OAuth (solo
 * si aún no estaba vinculado a otro proveedor), y si no existe lo crea con
 * rol USER por defecto. Así un mismo email puede entrar por login local o
 * por SSO y es la misma cuenta.
 */
function findOrCreateOAuthUser({ email, name, provider, providerId }) {
  let user = findByEmail(email);

  if (user) {
    if (user.authProvider === 'LOCAL' && !user.providerId) {
      user.authProvider = provider;
      user.providerId = providerId;
    }
    return user;
  }

  user = {
    id: nextId++,
    email,
    name: name || email,
    passwordHash: null,
    role: 'USER',
    authProvider: provider,
    providerId,
  };
  users.push(user);
  return user;
}

module.exports = { users, findByEmail, findOrCreateOAuthUser };
