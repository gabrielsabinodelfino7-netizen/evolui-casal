import { addDays, getLocalDateKey } from './utils.js';

const STORAGE_FB_KEY = 'evolui_casal_firebase_v1';
const FIREBASE_VERSION = '11.4.0';

/**
 * Parses either raw JSON or a JS snippet copied directly from Firebase Console
 * (`const firebaseConfig = { apiKey: "...", ... };`).
 */
export function parseFirebaseConfigInput(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('Cole o objeto firebaseConfig do Firebase Console.');
  }

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Formato inválido. Cole o bloco { apiKey: "...", projectId: "..." }.');
  }

  let body = trimmed.slice(start, end + 1);
  // Remove line comments and trailing commas before converting JS object keys to JSON
  body = body
    .replace(/\/\/.*$/gm, '')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
    .replace(/'([^'\\]*(\\.[^'\\]*)*)'/g, '"$1"');

  const config = JSON.parse(body);
  if (!config.apiKey || !config.projectId) {
    throw new Error('O firebaseConfig precisa conter ao menos apiKey e projectId.');
  }
  return config;
}

export function sanitizeCoupleId(rawId) {
  const clean = String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  if (clean.length < 4) {
    throw new Error('O Código do Casal precisa ter pelo menos 4 caracteres (letras, números ou hífen).');
  }
  return clean;
}

export function createFirebaseSync(store) {
  let savedSettings = loadSettings();
  let status = {
    mode: savedSettings.config ? 'configured' : 'local',
    connected: false,
    user: null,
    coupleId: savedSettings.coupleId || '',
    message: savedSettings.config ? 'Pronto para autenticar' : 'Modo local ativo (sem nuvem configurada)'
  };

  let sdk = null;
  let app = null;
  let auth = null;
  let db = null;
  let unsubAuth = null;
  let unsubProfiles = null;
  let unsubDays = null;
  const statusListeners = new Set();

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_FB_KEY);
      return raw ? JSON.parse(raw) : { config: null, coupleId: '' };
    } catch {
      return { config: null, coupleId: '' };
    }
  }

  function saveSettings(next) {
    savedSettings = next;
    try {
      localStorage.setItem(STORAGE_FB_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }

  function emitStatus(patch) {
    status = { ...status, ...patch };
    for (const fn of statusListeners) {
      fn(status);
    }
  }

  async function ensureSdk() {
    if (sdk) return sdk;
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`)
    ]);
    sdk = { appMod, authMod, fsMod };
    return sdk;
  }

  function clearFirestoreListeners() {
    if (unsubProfiles) {
      unsubProfiles();
      unsubProfiles = null;
    }
    if (unsubDays) {
      unsubDays();
      unsubDays = null;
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
      meals: (day.meals || []).slice(0, 40).map((m) => ({
        id: String(m.id || '').slice(0, 40),
        name: String(m.name || 'Refeição').slice(0, 80),
        kcal: Math.max(0, Math.round(Number(m.kcal) || 0)),
        time: String(m.time || '').slice(0, 10)
      })),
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

  async function joinOrCreateCoupleRoom(coupleId, user) {
    const { doc, getDoc, setDoc, updateDoc, arrayUnion, serverTimestamp } = sdk.fsMod;
    const coupleRef = doc(db, 'couples', coupleId);
    const snap = await getDoc(coupleRef);

    if (!snap.exists()) {
      await setDoc(coupleRef, {
        coupleName: 'Evolui Casal',
        memberUids: [user.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      const existing = snap.data()?.memberUids || [];
      if (!existing.includes(user.uid)) {
        if (existing.length >= 2) {
          throw new Error('Esta sala do casal já possui 2 contas vinculadas.');
        }
        await updateDoc(coupleRef, {
          memberUids: arrayUnion(user.uid),
          updatedAt: serverTimestamp()
        });
      }
    }
  }

  async function subscribeCoupleRoom(coupleId, user) {
    clearFirestoreListeners();
    const { collection, query, where, onSnapshot } = sdk.fsMod;

    await joinOrCreateCoupleRoom(coupleId, user);

    const profilesCol = collection(db, 'couples', coupleId, 'profiles');
    unsubProfiles = onSnapshot(
      profilesCol,
      (snapshot) => {
        snapshot.forEach((docSnap) => {
          const slot = docSnap.id;
          if (slot === 'male' || slot === 'female') {
            store.applyRemoteProfile(slot, docSnap.data());
          }
        });
      },
      (err) => emitStatus({ connected: false, message: `Erro perfis: ${err.message}` })
    );

    const cutoffDate = addDays(getLocalDateKey(), -365);
    const daysCol = collection(db, 'couples', coupleId, 'days');
    const daysQuery = query(daysCol, where('dateKey', '>=', cutoffDate));

    unsubDays = onSnapshot(
      daysQuery,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified') {
            const payload = change.doc.data();
            if ((payload.slot === 'male' || payload.slot === 'female') && payload.dateKey) {
              store.applyRemoteDay(payload.slot, payload.dateKey, payload);
            }
          }
        });
      },
      (err) => emitStatus({ connected: false, message: `Erro dias: ${err.message}` })
    );

    emitStatus({
      mode: 'cloud',
      connected: true,
      coupleId,
      user: { uid: user.uid, email: user.email || '', isAnonymous: user.isAnonymous },
      message: `Nuvem sincronizada (${coupleId})`
    });
  }

  async function initFirebase(config, coupleId) {
    await ensureSdk();
    const { getApps, initializeApp, deleteApp } = sdk.appMod;
    const { getAuth, onAuthStateChanged } = sdk.authMod;
    const { getFirestore } = sdk.fsMod;

    if (unsubAuth) {
      unsubAuth();
      unsubAuth = null;
    }
    clearFirestoreListeners();

    const existingApps = getApps();
    for (const oldApp of existingApps) {
      await deleteApp(oldApp);
    }

    app = initializeApp(config);
    auth = getAuth(app);
    db = getFirestore(app);

    unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        clearFirestoreListeners();
        emitStatus({
          mode: 'configured',
          connected: false,
          user: null,
          coupleId,
          message: 'Faça login para sincronizar com o parceiro'
        });
        return;
      }

      try {
        await subscribeCoupleRoom(coupleId, user);
      } catch (err) {
        emitStatus({
          mode: 'configured',
          connected: false,
          user: { uid: user.uid, email: user.email || '', isAnonymous: user.isAnonymous },
          coupleId,
          message: err.message || 'Não foi possível entrar na sala do casal.'
        });
      }
    });
  }

  async function pushMutation(mutation) {
    if (!status.connected || !db || !auth?.currentUser || !savedSettings.coupleId) return;
    const { doc, setDoc } = sdk.fsMod;
    const coupleId = savedSettings.coupleId;
    const userUid = auth.currentUser.uid;

    try {
      if (mutation.type === 'profile') {
        const ref = doc(db, 'couples', coupleId, 'profiles', mutation.slot);
        await setDoc(ref, sanitizeProfileForFirestore(mutation.profile, userUid), { merge: true });
      } else if (mutation.type === 'day') {
        const docId = `${mutation.slot}_${mutation.dateKey}`;
        const ref = doc(db, 'couples', coupleId, 'days', docId);
        await setDoc(ref, sanitizeDayForFirestore(mutation.slot, mutation.dateKey, mutation.day, userUid));
      } else if (mutation.type === 'fullSync' && mutation.data) {
        for (const slot of ['male', 'female']) {
          const pRef = doc(db, 'couples', coupleId, 'profiles', slot);
          await setDoc(pRef, sanitizeProfileForFirestore(mutation.data.profiles[slot], userUid), { merge: true });
          const entries = Object.entries(mutation.data.days[slot] || {});
          for (const [dateKey, day] of entries) {
            const dRef = doc(db, 'couples', coupleId, 'days', `${slot}_${dateKey}`);
            await setDoc(dRef, sanitizeDayForFirestore(slot, dateKey, day, userUid));
          }
        }
      }
    } catch (err) {
      emitStatus({ message: `Falha ao enviar para nuvem: ${err.message}` });
    }
  }

  store.onLocalMutation((mutation) => {
    pushMutation(mutation);
  });

  return {
    getStatus() {
      return { ...status, savedSettings };
    },

    subscribeStatus(fn) {
      statusListeners.add(fn);
      return () => statusListeners.delete(fn);
    },

    async autoInitIfConfigured() {
      if (savedSettings.config && savedSettings.coupleId) {
        try {
          await initFirebase(savedSettings.config, savedSettings.coupleId);
        } catch (err) {
          emitStatus({ connected: false, message: `Configuração Firebase: ${err.message}` });
        }
      }
    },

    async saveConfigAndConnect(rawConfigText, rawCoupleId) {
      const config = parseFirebaseConfigInput(rawConfigText);
      const coupleId = sanitizeCoupleId(rawCoupleId);
      saveSettings({ config, coupleId });
      await initFirebase(config, coupleId);
      return { config, coupleId };
    },

    async signInAnonymous() {
      if (!auth) throw new Error('Salve a configuração do Firebase primeiro.');
      await sdk.authMod.signInAnonymously(auth);
    },

    async signInGoogle() {
      if (!auth) throw new Error('Salve a configuração do Firebase primeiro.');
      const provider = new sdk.authMod.GoogleAuthProvider();
      await sdk.authMod.signInWithPopup(auth, provider);
    },

    async signInEmail(email, password, createAccount = false) {
      if (!auth) throw new Error('Salve a configuração do Firebase primeiro.');
      if (createAccount) {
        await sdk.authMod.createUserWithEmailAndPassword(auth, email, password);
      } else {
        await sdk.authMod.signInWithEmailAndPassword(auth, email, password);
      }
    },

    async pushLocalStateNow() {
      const { data } = store.getState();
      await pushMutation({ type: 'fullSync', data });
    },

    async signOutCloud() {
      if (auth) {
        await sdk.authMod.signOut(auth);
      }
      clearFirestoreListeners();
    },

    async clearCloudConfig() {
      await this.signOutCloud();
      saveSettings({ config: null, coupleId: '' });
      emitStatus({
        mode: 'local',
        connected: false,
        user: null,
        coupleId: '',
        message: 'Modo local ativo (sem nuvem configurada)'
      });
    }
  };
}
