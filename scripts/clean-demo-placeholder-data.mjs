import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { existsSync, readFileSync } from 'node:fs';

/**
 * Reemplaza emails "@example.com" y teléfonos vacíos en el staff del club
 * demo (La Trinidad) por datos ficticios pero con forma realista — para que
 * un prospecto que navegue el club demo no vea placeholders obviamente
 * sintéticos (ver auditoría de Fluxion Sport, diciembre 2026).
 *
 * No toca el nombre, el DNI ni nada más del documento: solo `email` (si
 * termina en @example.com) y `phone` (si está vacío).
 *
 * SEGURO POR DEFECTO: sin --apply solo imprime lo que haría (dry-run).
 * Para escribir de verdad hace falta además --confirm-club-id=<id> que
 * coincida con DEMO_CLUB_ID, para evitar tocar el club equivocado por error.
 *
 * Uso:
 *   node scripts/clean-demo-placeholder-data.mjs
 *   node scripts/clean-demo-placeholder-data.mjs --apply --confirm-club-id=cmwkpywbq0001io3caahji8id
 *
 * Requiere las mismas variables que scripts/seed-staging.mjs para conectar
 * con Firestore:
 *   FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID, FIREBASE_ADMIN_CREDENTIALS_PATH
 */

const DEMO_CLUB_ID = 'cmwkpywbq0001io3caahji8id';
const FAKE_PHONE_DOMAIN_PREFIX = '11'; // característica de CABA/GBA, coherente con un club de Buenos Aires

function parseArguments(args) {
  return {
    apply: args.includes('--apply'),
    confirmClubId: args.find((v) => v.startsWith('--confirm-club-id='))?.slice('--confirm-club-id='.length),
  };
}

function requireServiceAccount() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID;
  const credentialPath = process.env.FIREBASE_ADMIN_CREDENTIALS_PATH;
  if (!projectId || !firestoreDatabaseId || !credentialPath) {
    throw new Error('FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID y FIREBASE_ADMIN_CREDENTIALS_PATH son obligatorias.');
  }
  const content = existsSync(credentialPath) ? readFileSync(credentialPath, 'utf8') : credentialPath;
  const serviceAccount = JSON.parse(content);
  if (serviceAccount.project_id !== projectId) {
    throw new Error('El project_id de la service account no coincide con FIREBASE_PROJECT_ID.');
  }
  return { serviceAccount, projectId, firestoreDatabaseId };
}

// Genera un teléfono con forma de celular argentino, determinístico a partir
// del id del documento (para que correr el script dos veces dé el mismo
// resultado y no esté "barajando" números cada vez).
function fakePhoneFor(docId) {
  let hash = 0;
  for (const ch of docId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const suffix = String(1000000 + (hash % 9000000));
  return `+54 9 ${FAKE_PHONE_DOMAIN_PREFIX} ${suffix.slice(0, 4)}-${suffix.slice(4)}`;
}

function fakeEmailFor(name, docId) {
  const slug = (name || docId)
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // saca acentos
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return `${slug || docId}@clublatrinidad-demo.com`;
}

async function run() {
  const options = parseArguments(process.argv.slice(2));

  if (!options.apply) {
    console.log('Dry-run (no se escribe nada). Agregá --apply --confirm-club-id=' + DEMO_CLUB_ID + ' para aplicar.');
  }
  if (options.apply && options.confirmClubId !== DEMO_CLUB_ID) {
    throw new Error(`--confirm-club-id debe ser exactamente "${DEMO_CLUB_ID}" para aplicar los cambios.`);
  }

  const { serviceAccount, projectId, firestoreDatabaseId } = requireServiceAccount();
  const app = initializeApp({ credential: cert(serviceAccount), projectId }, `clean-demo-${Date.now()}`);
  const firestore = getFirestore(app, firestoreDatabaseId);

  const snapshot = await firestore.collection('users').where('clubId', '==', DEMO_CLUB_ID).get();

  const plan = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    const updates = {};
    if (typeof data.email === 'string' && data.email.endsWith('@example.com')) {
      updates.email = fakeEmailFor(data.name, docSnap.id);
    }
    if (!data.phone) {
      updates.phone = fakePhoneFor(docSnap.id);
    }
    if (Object.keys(updates).length > 0) {
      plan.push({ id: docSnap.id, name: data.name, before: { email: data.email, phone: data.phone }, after: updates });
    }
  });

  console.log(JSON.stringify({ clubId: DEMO_CLUB_ID, matched: snapshot.size, toUpdate: plan.length, plan }, null, 2));

  if (!options.apply) return;

  for (const item of plan) {
    await firestore.doc(`users/${item.id}`).set(item.after, { merge: true });
  }
  console.log(`Listo: ${plan.length} documentos actualizados.`);
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
