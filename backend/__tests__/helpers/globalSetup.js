// Antes de toda la suite: deja listos los usuarios demo en la BD.
// Si no hay BD (ej: solo tests unitarios), avisa y sigue.
module.exports = async () => {
  if (process.env.SKIP_DB_SETUP === '1') return;
  const { seed } = require('../../prisma/seed');
  const prisma = require('../../lib/prisma');
  try {
    await seed();
  } catch (err) {
    console.warn('\n[globalSetup] No se pudieron crear los usuarios demo (¿hay conexión a la BD?):', err.message);
  } finally {
    await prisma.$disconnect();
  }
};
