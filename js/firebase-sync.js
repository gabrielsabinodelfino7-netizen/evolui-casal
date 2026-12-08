import { addDays, getLocalDateKey } from './utils.js';
import {
  MAX_CUSTOM_FOODS,
  MAX_MEAL_TEMPLATES,
  sanitizeCustomFood,
  sanitizeFoodLibraryList,
  sanitizeMealRecord,
  sanitizeMealTemplate
} from './state.js';

const STORAGE_ROOM_KEY = 'evolui_casal_firebase_room_v2';
const FIREBASE_VERSION = '11.4.0';

/**
 * Public client configuration for Firebase project `evolui-casal-79cb-cb4cc`.
 * Note: In Firebase Web apps, apiKey/appId only identify the project;
 * all privacy and access control are enforced server-side by Anonymous Auth + Firestore Security Rules.
 */
export const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCKM45eVMDOQyp2yBhdE1a3Hq7aJwAs5-Q',
  authDomain: 'evolui-casal-79cb-cb4cc.firebaseapp.com',
  projectId: 'evolui-casal-79cb-cb4cc',
  storageBucket: 'evolui-casal-79cb-cb4cc.firebasestorage.app',
  messagingSenderId: '920212810724',
  appId: '1:920212810724:web:033db066b7f118e490b5f1'
};

export function normalizeCoupleKey(rawKey) {
  return String(rawKey || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

async function sha256Hex(text) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Abra o app em HTTPS (ou localhost) para usar a criptografia de segurança.');
  }
  const data = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Deterministically derives a 128-bit unguessable Firestore document ID from the couple's secret key.
 * The secret key itself is never stored in GitHub, Firestore, or localStorage.
 */
export async function deriveRoomIdFromKey(rawKey) {
  const normalized = normalizeCoupleKey(rawKey);
  if (normalized.length < 12) {
    throw new Error('Digite a Chave do Casal completa (16 caracteres).');
  }
  const hash = await sha256Hex(`evolui-casal-room-v1::${normalized}`);
  return `r_${hash.slice(0, 32)}`;
}

function loadSavedRoom() {
  try {
    const raw = localStorage.getItem(STORAGE_ROOM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.roomId === 'string' &&
      /^r_[a-f0-9]{32}$/.test(parsed.roomId) &&
      (parsed.slot === 'male' || parsed.slot === 'female')
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveRoom(roomId, slot) {
  try {
    localStorage.setItem(STORAGE_ROOM_KEY, JSON.stringify({ roomId, slot }));
  } catch {
    // Ignore storage error
  }
}

export function createFirebaseSync(store) {
  let savedRoom = loadSavedRoom();
  let status = {
    connected: false,
    connecting: false,
    region: 'São Paulo',
    projectId: DEFAULT_FIREBASE_CONFIG.projectId,
    uid: '',
    slot: savedRoom?.slot || '',
    message: savedRoom ? 'Reconectando à nuvem…' : 'Aguardando Chave do Casal'
  };

  let sdk = null;
  let app = null;
  let auth = null;
  let db = null;
  let unsubProfiles = null;
  let unsubDays = null;
  let unsubFoodLibrary = null;
  const statusListeners = new Set();

  function emitStatus(patch) {
    status = { ...status, ...patch };
    for (const fn of statusListeners) {
      fn(status);
    }
  }

  async function ensureFirebase() {
    if (db && auth && sdk) return { sdk, auth, db };
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`)
    ]);
    sdk = { appMod, authMod, fsMod };
    const apps = appMod.getApps();
    app = apps.length > 0 ? apps[0] : appMod.initializeApp(DEFAULT_FIREBASE_CONFIG);
    auth = authMod.getAuth(app);
    db = fsMod.getFirestore(app);
    return { sdk, auth, db };
  }

  function clearListeners() {
    if (unsubProfiles) {
      unsubProfiles();
      unsubProfiles = null;
    }
    if (unsubDays) {
      unsubDays();
      unsubDays = null;
    }
    if (unsubFoodLibrary) {
      unsubFoodLibrary();
      unsubFoodLibrary = null;
    }
  }

  function sanitizeProfileForFirestore(profile, uid) {
    return {
      name: String(profile.name || 'Parceiro').slice(0, 40),
      sex: profile.sex === 'female' ? 'female' : 'male',
      age: Math.min(120, Math.max(12, Number(profile.age) || 28)),
      weightKg: Math.min(350, Math.max(30, Number(profile.weightKg) || 70)),
      heightCm: Math.min(250, Math.max(100, Number(profile.heightCm) || 170)),
      activityFactor: Number(profile.activityFactor) || 1.25,
      recompAdjustmentKcal: Number(profile.recompAdjustmentKcal) || -250,
      manualGoalKcal: Math.max(0, Number(profile.manualGoalKcal) || 0),
      includeWorkoutKcal: profile.includeWorkoutKcal !== false,
      toleranceMode: profile.toleranceMode === 'percent' ? 'percent' : 'kcal',
      toleranceValue: Math.max(0, Number(profile.toleranceValue) || 150),
      freeMealsPerWeek: Math.min(14, Math.max(0, Number(profile.freeMealsPerWeek) || 2)),
      allowYellowInStreak: profile.allowYellowInStreak !== false,
      maxShields: Math.min(10, Math.max(1, Number(profile.maxShields) || 3)),
      updatedAt: sdk.fsMod.serverTimestamp(),
      updatedByUid: uid
    };
  }

  function sanitizeDayForFirestore(slot, dateKey, day, uid) {
    return {
      slot: slot === 'female' ? 'female' : 'male',
      dateKey,
      isRestDay: Boolean(day.isRestDay),
      usedFreeMeal: Boolean(day.usedFreeMeal),
      meals: (day.meals || []).slice(0, 40).map(sanitizeMealRecord),
      workouts: (day.workouts || []).slice(0, 20).map((w) => ({
        id: String(w.id || '').slice(0, 40),
        type: String(w.type || 'strength').slice(0, 30),
        label: String(w.label || 'Treino').slice(0, 60),
        durationMin: Math.max(1, Math.round(Number(w.durationMin) || 30)),
        intensity: ['light', 'moderate', 'high'].includes(w.intensity) ? w.intensity : 'moderate',
        kcal: Math.max(0, Math.round(Number(w.kcal) || 0)),
        time: String(w.time || '').slice(0, 10)
      })),
      updatedAt: sdk.fsMod.serverTimestamp(),
      updatedByUid: uid
    };
  }

  function sanitizeFoodLibraryForFirestore(slot, templates, customFoods, uid) {
    return {
      slot: slot === 'female' ? 'female' : 'male',
      templates: sanitizeFoodLibraryList(templates, sanitizeMealTemplate, MAX_MEAL_TEMPLATES),
      customFoods: sanitizeFoodLibraryList(customFoods, sanitizeCustomFood, MAX_CUSTOM_FOODS),
      updatedAt: sdk.fsMod.serverTimestamp(),
      updatedByUid: uid
    };
  }

  function mapFirestoreError(err, fallbackSlot) {
    const code = err?.code || '';
    if (code === 'permission-denied') {
      return 'Chave do casal inválida ou os 2 aparelhos já estão vinculados.';
    }
    if (code === 'unavailable' || code === 'network-request-failed') {
      return 'Sem conexão com a internet. Verifique o sinal e tente novamente.';
    }
    if (err?.message && !err.message.startsWith('FirebaseError')) {
      return err.message;
    }
    const label = fallbackSlot === 'female' ? 'Fernanda' : 'Gabriel';
    return `Não foi possível vincular o perfil de ${label}. Verifique a chave e tente novamente.`;
  }

  async function claimCoupleSlot(roomId, slot, user) {
    const { doc, runTransaction, serverTimestamp } = sdk.fsMod;
    const coupleRef = doc(db, 'couples', roomId);
    const ownerField = slot === 'female' ? 'femaleUid' : 'maleUid';
    const otherField = slot === 'female' ? 'maleUid' : 'femaleUid';
    const slotName = slot === 'female' ? 'Fernanda' : 'Gabriel';

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(coupleRef);
      if (!snap.exists()) {
        tx.set(coupleRef, {
          coupleName: 'Evolui Casal',
          memberUids: [user.uid],
          maleUid: slot === 'male' ? user.uid : '',
          femaleUid: slot === 'female' ? user.uid : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        return;
      }

      const data = snap.data() || {};
      if (data[ownerField] === user.uid) {
        return; // Already claimed by this device
      }
      if (data[ownerField] && data[ownerField] !== user.uid) {
        throw new Error(`O perfil de ${slotName} já está vinculado a outro aparelho.`);
      }
      if (data[otherField] === user.uid) {
        throw new Error('Este aparelho já está vinculado ao outro perfil do casal.');
      }

      const existingMembers = Array.isArray(data.memberUids) ? data.memberUids : [];
      if (existingMembers.length >= 2) {
        throw new Error('A sala privada do casal já possui 2 aparelhos vinculados.');
      }

      const nextMembers = existingMembers.includes(user.uid)
        ? existingMembers
        : [...existingMembers, user.uid];

      tx.update(coupleRef, {
        [ownerField]: user.uid,
        memberUids: nextMembers,
        updatedAt: serverTimestamp()
      });
    });
  }

  async function ensureOwnProfileExists(roomId, slot, user) {
    const { doc, getDoc, setDoc } = sdk.fsMod;
    const pRef = doc(db, 'couples', roomId, 'profiles', slot);
    const snap = await getDoc(pRef);
    if (!snap.exists()) {
      const { data } = store.getState();
      await setDoc(pRef, sanitizeProfileForFirestore(data.profiles[slot], user.uid));
    }
  }

  function startListeners(roomId, slot, user) {
    clearListeners();
    const { collection, doc, query, where, onSnapshot } = sdk.fsMod;

    const profilesCol = collection(db, 'couples', roomId, 'profiles');
    unsubProfiles = onSnapshot(
      profilesCol,
      (snapshot) => {
        if (store.getState().data.isDemoMode) return;
        snapshot.forEach((docSnap) => {
          const docSlot = docSnap.id;
          if (docSlot === 'male' || docSlot === 'female') {
            store.applyRemoteProfile(docSlot, docSnap.data());
          }
        });
      },
      (err) => {
        emitStatus({ connected: false, message: `Sincronização pausada (${err.code || 'erro'})` });
      }
    );

    const cutoffDate = addDays(getLocalDateKey(), -365);
    const daysCol = collection(db, 'couples', roomId, 'days');
    const daysQuery = query(daysCol, where('dateKey', '>=', cutoffDate));

    unsubDays = onSnapshot(
      daysQuery,
      (snapshot) => {
        if (store.getState().data.isDemoMode) return;
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified') {
            const payload = change.doc.data();
            if ((payload.slot === 'male' || payload.slot === 'female') && payload.dateKey) {
              store.applyRemoteDay(payload.slot, payload.dateKey, payload);
            }
          }
        });
      },
      (err) => {
        emitStatus({ connected: false, message: `Sincronização pausada (${err.code || 'erro'})` });
      }
    );

    const foodLibRef = doc(db, 'couples', roomId, 'foodLibrary', slot);
    unsubFoodLibrary = onSnapshot(
      foodLibRef,
      (docSnap) => {
        if (store.getState().data.isDemoMode) return;
        if (docSnap.exists()) {
          store.applyRemoteFoodLibrary(slot, docSnap.data());
        }
      },
      () => {
        // Non-fatal: keep local meal templates working if rules haven't propagated yet
      }
    );

    emitStatus({
      connected: true,
      connecting: false,
      uid: user.uid,
      slot,
      message: 'Sincronizado em tempo real (São Paulo)'
    });
  }

  async function pushMutation(mutation) {
    const { data, ui } = store.getState();
    if (data.isDemoMode) return; // Never push fake demo data to cloud
    if (!status.connected || !db || !auth?.currentUser || !savedRoom?.roomId) return;

    const mySlot = ui.lockedUser;
    if (!mySlot) return;

    const { doc, setDoc } = sdk.fsMod;
    const roomId = savedRoom.roomId;
    const userUid = auth.currentUser.uid;

    try {
      if (mutation.type === 'profile' && mutation.slot === mySlot) {
        const ref = doc(db, 'couples', roomId, 'profiles', mySlot);
        await setDoc(ref, sanitizeProfileForFirestore(mutation.profile, userUid));
      } else if (mutation.type === 'day' && mutation.slot === mySlot) {
        const ref = doc(db, 'couples', roomId, 'days', `${mySlot}_${mutation.dateKey}`);
        await setDoc(ref, sanitizeDayForFirestore(mySlot, mutation.dateKey, mutation.day, userUid));
      } else if (mutation.type === 'foodLibrary' && mutation.slot === mySlot) {
        const ref = doc(db, 'couples', roomId, 'foodLibrary', mySlot);
        await setDoc(
          ref,
          sanitizeFoodLibraryForFirestore(mySlot, mutation.templates, mutation.customFoods, userUid)
        );
      } else if (mutation.type === 'syncOwnSlot' && mutation.data) {
        const pRef = doc(db, 'couples', roomId, 'profiles', mySlot);
        await setDoc(pRef, sanitizeProfileForFirestore(mutation.data.profiles[mySlot], userUid));
        const entries = Object.entries(mutation.data.days[mySlot] || {});
        for (const [dateKey, day] of entries) {
          const dRef = doc(db, 'couples', roomId, 'days', `${mySlot}_${dateKey}`);
          await setDoc(dRef, sanitizeDayForFirestore(mySlot, dateKey, day, userUid));
        }
        const fRef = doc(db, 'couples', roomId, 'foodLibrary', mySlot);
        await setDoc(
          fRef,
          sanitizeFoodLibraryForFirestore(
            mySlot,
            mutation.data.mealTemplates?.[mySlot] || [],
            mutation.data.customFoods?.[mySlot] || [],
            userUid
          )
        );
      }
    } catch (err) {
      emitStatus({ message: `Erro ao sincronizar: ${err.code || err.message}` });
    }
  }

  store.onLocalMutation((mutation) => {
    pushMutation(mutation);
  });

  function waitForAuthUser(authInstance) {
    return new Promise((resolve) => {
      const unsub = sdk.authMod.onAuthStateChanged(authInstance, (user) => {
        unsub();
        resolve(user);
      });
    });
  }

  return {
    getStatus() {
      return { ...status, hasSavedRoom: Boolean(savedRoom) };
    },

    subscribeStatus(fn) {
      statusListeners.add(fn);
      return () => statusListeners.delete(fn);
    },

    async unlockWithCoupleKey(slot, rawKey) {
      if (slot !== 'male' && slot !== 'female') {
        throw new Error('Escolha Gabriel ou Fernanda.');
      }
      emitStatus({ connecting: true, message: 'Verificando chave secreta…' });
      try {
        const roomId = await deriveRoomIdFromKey(rawKey);
        await ensureFirebase();

        let user = auth.currentUser || (await waitForAuthUser(auth));
        if (!user) {
          const cred = await sdk.authMod.signInAnonymously(auth);
          user = cred.user;
        }

        await claimCoupleSlot(roomId, slot, user);
        saveRoom(roomId, slot);
        savedRoom = { roomId, slot };

        await ensureOwnProfileExists(roomId, slot, user);
        startListeners(roomId, slot, user);
        return { roomId, slot, uid: user.uid };
      } catch (err) {
        const friendly = mapFirestoreError(err, slot);
        emitStatus({ connected: false, connecting: false, message: friendly });
        throw new Error(friendly);
      }
    },

    async autoReconnectIfUnlocked() {
      const { ui } = store.getState();
      if (!ui.lockedUser || !savedRoom?.roomId) {
        emitStatus({
          connected: false,
          connecting: false,
          message: ui.lockedUser ? 'Modo local (sem nuvem vinculada)' : 'Aguardando Chave do Casal'
        });
        return;
      }

      emitStatus({ connecting: true, message: 'Reconectando ao Firebase…' });
      try {
        await ensureFirebase();
        let user = auth.currentUser || (await waitForAuthUser(auth));
        if (!user) {
          emitStatus({
            connected: false,
            connecting: false,
            message: 'Sessão expirada neste aparelho. Abra Nuvem para reconectar.'
          });
          return;
        }

        const { doc, getDoc } = sdk.fsMod;
        const snap = await getDoc(doc(db, 'couples', savedRoom.roomId));
        if (!snap.exists()) {
          emitStatus({ connected: false, connecting: false, message: 'Sala não encontrada na nuvem.' });
          return;
        }
        const members = snap.data()?.memberUids || [];
        if (!members.includes(user.uid)) {
          emitStatus({
            connected: false,
            connecting: false,
            message: 'Aparelho não autorizado nesta sala.'
          });
          return;
        }

        startListeners(savedRoom.roomId, ui.lockedUser, user);
      } catch (err) {
        emitStatus({
          connected: false,
          connecting: false,
          message: mapFirestoreError(err, ui.lockedUser)
        });
      }
    },

    async pushOwnSlotNow() {
      const { data } = store.getState();
      if (data.isDemoMode) {
        throw new Error('Saia do Modo Demonstração antes de enviar dados para a nuvem.');
      }
      await pushMutation({ type: 'syncOwnSlot', data });
    }
  };
}
