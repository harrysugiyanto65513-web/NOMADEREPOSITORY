// Intentionally disabled: never seed a predictable default administrator password.
// Create the first admin interactively with: node prisma/create-admin.mjs
throw new Error('Automatic admin seed is disabled. Run: node prisma/create-admin.mjs');
