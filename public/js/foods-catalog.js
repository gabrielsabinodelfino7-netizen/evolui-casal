/**
 * Offline Brazilian food catalog (reference values based on TACO / IBGE / standard labels),
 * meal categories, smart time-of-day ordering, and ingredient calorie math.
 *
 * Units:
 *  - unitMode: 'g' (solids) or 'ml' (liquids)
 *  - unitLabel / unitGrams: optional natural household measure (un, fatia, col., scoop, pote, xíc.)
 *  - defaultQty / defaultUnit: pre-filled mobile quantity when adding a food
 */

export const MEAL_CATEGORIES = [
  { id: 'breakfast', label: 'Café', short: 'Café', startHour: 5, endHour: 11 },
  { id: 'lunch', label: 'Almoço', short: 'Almoço', startHour: 11, endHour: 15 },
  { id: 'snack', label: 'Lanche', short: 'Lanche', startHour: 15, endHour: 18.5 },
  { id: 'dinner', label: 'Jantar', short: 'Jantar', startHour: 18.5, endHour: 29 },
  { id: 'other', label: 'Outro', short: 'Outro', startHour: -1, endHour: -1 }
];

export const MEAL_CATEGORY_MAP = Object.fromEntries(MEAL_CATEGORIES.map((c) => [c.id, c]));

export function normalizeMealCategory(raw) {
  return MEAL_CATEGORY_MAP[raw] ? raw : 'other';
}

export function getMealCategoryLabel(catId) {
  return MEAL_CATEGORY_MAP[catId]?.label || 'Outro';
}

/**
 * Infers the active meal category from local device time.
 *  05:00–10:59 -> breakfast
 *  11:00–14:59 -> lunch
 *  15:00–18:29 -> snack
 *  18:30–04:59 -> dinner
 */
export function getCurrentMealCategory(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5 && h < 11) return 'breakfast';
  if (h >= 11 && h < 15) return 'lunch';
  if (h >= 15 && h < 18.5) return 'snack';
  return 'dinner';
}

/**
 * Returns categories ordered so the current meal window appears first,
 * followed by upcoming windows in chronological cycle, with 'other' last.
 */
export function getCategorySortOrder(activeCategory = getCurrentMealCategory()) {
  const cycle = ['breakfast', 'lunch', 'snack', 'dinner'];
  const idx = cycle.indexOf(activeCategory);
  if (idx === -1) return [...cycle, 'other'];
  return [...cycle.slice(idx), ...cycle.slice(0, idx), 'other'];
}

/**
 * Sorts saved meal templates intelligently for the current time of day:
 * 1) Active time-of-day category first, then upcoming slots
 * 2) Higher usage count (most frequent meals surface higher)
 * 3) Most recently used / updated
 * 4) Alphabetical (pt-BR)
 */
export function sortTemplatesSmart(templates, date = new Date()) {
  const activeCat = getCurrentMealCategory(date);
  const order = getCategorySortOrder(activeCat);
  const rankMap = Object.fromEntries(order.map((cat, i) => [cat, i]));

  return [...(templates || [])].sort((a, b) => {
    const ra = rankMap[normalizeMealCategory(a.category)] ?? 99;
    const rb = rankMap[normalizeMealCategory(b.category)] ?? 99;
    if (ra !== rb) return ra - rb;

    const ua = Number(a.useCount) || 0;
    const ub = Number(b.useCount) || 0;
    if (ua !== ub) return ub - ua;

    const ta = Number(a.lastUsedAt || a.updatedAt) || 0;
    const tb = Number(b.lastUsedAt || b.updatedAt) || 0;
    if (ta !== tb) return tb - ta;

    return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
  });
}

/**
 * Accent-insensitive lowercase search key for fast Portuguese matching (e.g. "pao" -> "pão").
 */
export function normalizeSearch(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Computes exact rounded calories for an ingredient entry.
 * Supports base units ('g', 'ml') and natural household unit ('unit').
 */
export function computeIngredientKcal(item) {
  const qty = Math.max(0, Number(item?.qty) || 0);
  const kcalPer100 = Math.max(0, Number(item?.kcalPer100) || 0);
  if (item?.unit === 'unit') {
    const unitGrams = Math.max(0, Number(item?.unitGrams) || 0);
    if (unitGrams > 0) {
      return Math.round((kcalPer100 * unitGrams * qty) / 100);
    }
    return Math.round(kcalPer100 * qty);
  }
  return Math.round((kcalPer100 * qty) / 100);
}

export function computeIngredientsTotalKcal(items) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return items.reduce((sum, item) => sum + computeIngredientKcal(item), 0);
}

export function formatQty(value) {
  const n = Number(value) || 0;
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

export function formatIngredientUnit(item) {
  if (item?.unit === 'unit') {
    return item.unitLabel || 'un';
  }
  return item?.unitMode === 'ml' || item?.unit === 'ml' ? 'ml' : 'g';
}

export function buildIngredientFromFood(food, qtyOverride = null, unitOverride = null) {
  const baseMode = food.unitMode === 'ml' ? 'ml' : 'g';
  const hasUnit = Boolean(food.unitLabel && Number(food.unitGrams) > 0);
  const unit =
    unitOverride === 'unit' && hasUnit
      ? 'unit'
      : unitOverride === 'g' || unitOverride === 'ml'
        ? baseMode
        : food.defaultUnit === 'unit' && hasUnit
          ? 'unit'
          : baseMode;

  const qty =
    qtyOverride !== null && Number(qtyOverride) > 0
      ? Number(qtyOverride)
      : Number(food.defaultQty) > 0
        ? Number(food.defaultQty)
        : unit === 'unit'
          ? 1
          : 100;

  const item = {
    id: `ing_${Math.random().toString(36).slice(2, 8)}`,
    foodId: String(food.id || '').slice(0, 48),
    name: String(food.name || 'Alimento').slice(0, 70),
    qty: Math.round(qty * 100) / 100,
    unit,
    unitMode: baseMode,
    kcalPer100: Math.round(Math.max(0, Number(food.kcalPer100) || 0) * 10) / 10,
    unitLabel: hasUnit ? String(food.unitLabel).slice(0, 16) : '',
    unitGrams: hasUnit ? Math.round(Number(food.unitGrams) * 10) / 10 : 0,
    kcal: 0
  };
  item.kcal = computeIngredientKcal(item);
  return item;
}

/**
 * Compact tuple format expanded at module load to keep bundle small and fast:
 * [id, name, kcalPer100, unitMode, unitLabel, unitGrams, defaultQty, defaultUnit]
 */
const RAW_TACO_FOODS = [
  // Ovos, laticínios e café da manhã
  ['ovo_coz', 'Ovo cozido / mexido (sem óleo)', 146, 'g', 'un', 50, 2, 'unit'],
  ['ovo_fri', 'Ovo frito (pouco azeite)', 196, 'g', 'un', 50, 2, 'unit'],
  ['clara_ovo', 'Clara de ovo cozida', 52, 'g', 'un', 33, 3, 'unit'],
  ['pao_fran', 'Pão francês', 300, 'g', 'un', 50, 1, 'unit'],
  ['pao_int', 'Pão de forma integral', 253, 'g', 'fatia', 25, 2, 'unit'],
  ['pao_bra', 'Pão de forma tradicional', 269, 'g', 'fatia', 25, 2, 'unit'],
  ['pao_quei', 'Pão de queijo assado', 363, 'g', 'un', 35, 2, 'unit'],
  ['tapioca', 'Goma de tapioca hidratada', 240, 'g', 'col.', 20, 60, 'g'],
  ['crepioca', 'Crepioca (1 ovo + 2 col. tapioca)', 185, 'g', 'un', 90, 1, 'unit'],
  ['torrada', 'Torrada integral', 376, 'g', 'un', 10, 4, 'unit'],
  ['bisc_arr', 'Biscoito de arroz integral', 387, 'g', 'un', 8, 4, 'unit'],
  ['rap10', 'Tortilha integral (tipo Rap10)', 282, 'g', 'un', 33, 1, 'unit'],
  ['aveia', 'Aveia em flocos', 394, 'g', 'col.', 15, 30, 'g'],
  ['granola', 'Granola tradicional', 421, 'g', 'col.', 20, 30, 'g'],
  ['gran_zero', 'Granola sem açúcar', 385, 'g', 'col.', 20, 30, 'g'],
  ['cafe_pre', 'Café preto sem açúcar', 2, 'ml', 'xíc.', 100, 150, 'ml'],
  ['leite_int', 'Leite integral', 61, 'ml', 'copo', 200, 200, 'ml'],
  ['leite_sem', 'Leite semidesnatado', 47, 'ml', 'copo', 200, 200, 'ml'],
  ['leite_des', 'Leite desnatado', 35, 'ml', 'copo', 200, 200, 'ml'],
  ['leite_po', 'Leite em pó integral', 497, 'g', 'col.', 15, 20, 'g'],
  ['leite_veg', 'Bebida vegetal de amêndoas', 19, 'ml', 'copo', 200, 200, 'ml'],
  ['iog_nat', 'Iogurte natural integral', 61, 'g', 'pote', 170, 1, 'unit'],
  ['iog_des', 'Iogurte natural desnatado', 41, 'g', 'pote', 170, 1, 'unit'],
  ['iog_greg', 'Iogurte grego tradicional', 112, 'g', 'pote', 100, 1, 'unit'],
  ['iog_prot', 'Iogurte proteico (tipo YoPRO)', 62, 'g', 'un', 250, 1, 'unit'],
  ['quei_min', 'Queijo minas frescal', 264, 'g', 'fatia', 30, 1, 'unit'],
  ['quei_mlt', 'Queijo minas frescal light', 160, 'g', 'fatia', 30, 1, 'unit'],
  ['quei_muc', 'Queijo muçarela', 330, 'g', 'fatia', 20, 2, 'unit'],
  ['quei_pra', 'Queijo prato', 360, 'g', 'fatia', 20, 2, 'unit'],
  ['quei_par', 'Queijo parmesão ralado', 453, 'g', 'col.', 10, 10, 'g'],
  ['ricota', 'Ricota fresca', 140, 'g', 'fatia', 30, 50, 'g'],
  ['cottage', 'Queijo cottage', 98, 'g', 'col.', 25, 50, 'g'],
  ['req_trad', 'Requeijão cremoso tradicional', 257, 'g', 'col.', 30, 20, 'g'],
  ['req_light', 'Requeijão cremoso light', 180, 'g', 'col.', 30, 20, 'g'],
  ['cream_ch', 'Cream cheese light', 190, 'g', 'col.', 25, 25, 'g'],
  ['peito_per', 'Peito de peru fatiado', 104, 'g', 'fatia', 15, 2, 'unit'],
  ['presunto', 'Presunto cozido magro', 120, 'g', 'fatia', 15, 2, 'unit'],
  ['mel', 'Mel de abelha', 309, 'g', 'col.', 18, 1, 'unit'],
  ['geleia', 'Geleia de frutas tradicional', 250, 'g', 'col.', 20, 1, 'unit'],
  ['gel_zero', 'Geleia de frutas zero açúcar', 80, 'g', 'col.', 20, 1, 'unit'],
  ['acucar', 'Açúcar refinado / cristal', 387, 'g', 'col.', 10, 1, 'unit'],
  ['achoc', 'Achocolatado em pó', 392, 'g', 'col.', 15, 1, 'unit'],
  ['cacau', 'Cacau em pó 100%', 355, 'g', 'col.', 10, 1, 'unit'],
  ['doce_lei', 'Doce de leite', 306, 'g', 'col.', 20, 1, 'unit'],

  // Suplementos e lanches proteicos
  ['whey_con', 'Whey protein concentrado', 400, 'g', 'scoop', 30, 1, 'unit'],
  ['whey_iso', 'Whey protein isolado', 367, 'g', 'scoop', 30, 1, 'unit'],
  ['albumina', 'Albumina em pó', 360, 'g', 'col.', 15, 30, 'g'],
  ['prot_veg', 'Proteína vegetal (ervilha/arroz)', 380, 'g', 'scoop', 30, 1, 'unit'],
  ['bar_prot', 'Barra de proteína média', 360, 'g', 'un', 45, 1, 'unit'],
  ['bar_cer', 'Barra de cereal tradicional', 390, 'g', 'un', 22, 1, 'unit'],
  ['hipercal', 'Hipercalórico em pó', 385, 'g', 'dose', 100, 1, 'unit'],

  // Carnes, aves, peixes e proteínas
  ['fran_pei', 'Peito de frango grelhado', 159, 'g', 'filé', 120, 150, 'g'],
  ['fran_des', 'Frango desfiado cozido', 163, 'g', 'col.', 25, 120, 'g'],
  ['fran_cox', 'Sobrecoxa de frango assada (s/ pele)', 215, 'g', 'un', 90, 130, 'g'],
  ['fran_cru', 'Peito de frango cru', 119, 'g', 'filé', 150, 150, 'g'],
  ['patinho', 'Patinho moído / grelhado', 219, 'g', 'col.', 25, 150, 'g'],
  ['pat_cru', 'Patinho bovino cru', 133, 'g', '', 0, 150, 'g'],
  ['alcatra', 'Alcatra grelhada (s/ gordura)', 241, 'g', 'bife', 120, 150, 'g'],
  ['cox_mole', 'Coxão mole cozido / grelhado', 219, 'g', 'bife', 120, 150, 'g'],
  ['file_mig', 'Filé mignon grelhado', 220, 'g', 'bife', 120, 150, 'g'],
  ['acem', 'Acém moído cozido', 212, 'g', 'col.', 25, 150, 'g'],
  ['contra_f', 'Contrafilé grelhado (s/ gordura)', 194, 'g', 'bife', 120, 150, 'g'],
  ['picanha', 'Picanha grelhada (c/ gordura)', 289, 'g', 'fatia', 100, 150, 'g'],
  ['maminha', 'Maminha assada', 153, 'g', 'fatia', 100, 150, 'g'],
  ['hamb_bov', 'Hambúrguer caseiro de patinho', 215, 'g', 'un', 120, 1, 'unit'],
  ['lombo', 'Lombo suíno assado', 210, 'g', 'fatia', 90, 130, 'g'],
  ['file_sui', 'Filé mignon suíno grelhado', 162, 'g', 'medalhão', 100, 140, 'g'],
  ['bisteca', 'Bisteca suína grelhada', 280, 'g', 'un', 110, 1, 'unit'],
  ['linguica', 'Linguiça toscana assada', 296, 'g', 'un', 60, 1, 'unit'],
  ['bacon', 'Bacon frito crocante', 540, 'g', 'fatia', 10, 2, 'unit'],
  ['tilapia', 'Filé de tilápia grelhado', 128, 'g', 'filé', 120, 150, 'g'],
  ['salmao', 'Salmão grelhado', 243, 'g', 'posta', 120, 150, 'g'],
  ['merluza', 'Filé de merluza assado', 122, 'g', 'filé', 120, 150, 'g'],
  ['atum_agu', 'Atum sólido em água (escorrido)', 116, 'g', 'lata', 120, 1, 'unit'],
  ['atum_ole', 'Atum em óleo (escorrido)', 166, 'g', 'lata', 120, 1, 'unit'],
  ['sardinha', 'Sardinha assada / em molho', 164, 'g', 'un', 45, 100, 'g'],
  ['camarao', 'Camarão cozido', 90, 'g', '', 0, 120, 'g'],
  ['tofu', 'Tofu firme', 64, 'g', 'fatia', 40, 100, 'g'],
  ['pts', 'Proteína de soja texturizada (cozida)', 115, 'g', 'col.', 25, 100, 'g'],

  // Arroz, feijão, massas e tubérculos
  ['arr_bra', 'Arroz branco cozido', 128, 'g', 'col.', 25, 150, 'g'],
  ['arr_int', 'Arroz integral cozido', 124, 'g', 'col.', 25, 150, 'g'],
  ['arr_par', 'Arroz parboilizado cozido', 123, 'g', 'col.', 25, 150, 'g'],
  ['feij_car', 'Feijão carioca cozido (c/ caldo)', 76, 'g', 'concha', 86, 100, 'g'],
  ['feij_pre', 'Feijão preto cozido (c/ caldo)', 77, 'g', 'concha', 86, 100, 'g'],
  ['lentilha', 'Lentilha cozida', 93, 'g', 'concha', 85, 100, 'g'],
  ['grao_bic', 'Grão-de-bico cozido', 164, 'g', 'col.', 25, 100, 'g'],
  ['ervilha', 'Ervilha cozida / enlatada', 74, 'g', 'col.', 20, 60, 'g'],
  ['mac_coz', 'Macarrão cozido (sem molho)', 158, 'g', 'pegador', 80, 150, 'g'],
  ['mac_int', 'Macarrão integral cozido', 124, 'g', 'pegador', 80, 150, 'g'],
  ['mol_tom', 'Molho de tomate tradicional', 38, 'g', 'col.', 20, 60, 'g'],
  ['bat_ing', 'Batata inglesa cozida', 52, 'g', 'un', 100, 150, 'g'],
  ['bat_air', 'Batata inglesa na airfryer', 95, 'g', '', 0, 150, 'g'],
  ['bat_fri', 'Batata frita', 267, 'g', 'porção', 100, 100, 'g'],
  ['pure_bat', 'Purê de batata', 104, 'g', 'col.', 35, 120, 'g'],
  ['bat_doc', 'Batata-doce cozida', 77, 'g', 'fatia', 50, 150, 'g'],
  ['bat_bar', 'Batata baroa / mandioquinha cozida', 80, 'g', '', 0, 150, 'g'],
  ['mandioca', 'Mandioca / aipim cozido', 125, 'g', 'pedaço', 80, 120, 'g'],
  ['inhame', 'Inhame cozido', 97, 'g', '', 0, 120, 'g'],
  ['abob_cab', 'Abóbora cabotiá cozida', 48, 'g', 'col.', 30, 120, 'g'],
  ['cuscuz', 'Cuscuz de milho cozido', 113, 'g', 'pedaço', 100, 150, 'g'],
  ['polenta', 'Polenta cozida', 86, 'g', 'col.', 35, 120, 'g'],
  ['farofa', 'Farofa de mandioca pronta', 406, 'g', 'col.', 15, 2, 'unit'],
  ['milho', 'Milho verde cozido / enlatado', 98, 'g', 'col.', 20, 60, 'g'],
  ['quinoa', 'Quinoa cozida', 120, 'g', 'col.', 25, 100, 'g'],
  ['pipoca', 'Pipoca estourada (pouco óleo)', 448, 'g', 'xíc.', 12, 40, 'g'],
  ['strog_fr', 'Strogonoff de frango', 173, 'g', 'col.', 35, 150, 'g'],
  ['bat_pal', 'Batata palha', 540, 'g', 'col.', 12, 20, 'g'],

  // Frutas
  ['ban_pra', 'Banana prata', 98, 'g', 'un', 70, 1, 'unit'],
  ['ban_nan', 'Banana nanica', 92, 'g', 'un', 86, 1, 'unit'],
  ['maca', 'Maçã fuji / gala', 56, 'g', 'un', 130, 1, 'unit'],
  ['mamao', 'Mamão papaia / formosa', 40, 'g', 'fatia', 100, 150, 'g'],
  ['melancia', 'Melancia', 33, 'g', 'fatia', 180, 200, 'g'],
  ['melao', 'Melão', 29, 'g', 'fatia', 115, 150, 'g'],
  ['morango', 'Morango', 30, 'g', 'un', 12, 100, 'g'],
  ['uva', 'Uva roxa / verde', 53, 'g', 'cacho', 100, 100, 'g'],
  ['abacaxi', 'Abacaxi', 48, 'g', 'fatia', 75, 100, 'g'],
  ['manga', 'Manga palmer / tommy', 60, 'g', 'un', 140, 120, 'g'],
  ['laranja', 'Laranja pera', 37, 'g', 'un', 140, 1, 'unit'],
  ['tanger', 'Mexerica / tangerina', 38, 'g', 'un', 110, 1, 'unit'],
  ['abacate', 'Abacate', 96, 'g', 'col.', 30, 80, 'g'],
  ['kiwi', 'Kiwi', 51, 'g', 'un', 70, 1, 'unit'],
  ['pera', 'Pera', 53, 'g', 'un', 130, 1, 'unit'],
  ['goiaba', 'Goiaba vermelha', 54, 'g', 'un', 140, 1, 'unit'],
  ['acai_pur', 'Polpa de açaí pura (sem açúcar)', 58, 'g', '', 0, 100, 'g'],
  ['acai_gua', 'Açaí com xarope de guaraná', 110, 'g', 'tigela', 250, 200, 'g'],

  // Verduras e legumes
  ['alface', 'Alface (crespa / americana)', 11, 'g', 'folha', 10, 40, 'g'],
  ['rucula', 'Rúcula', 13, 'g', '', 0, 40, 'g'],
  ['tomate', 'Tomate', 15, 'g', 'un', 80, 80, 'g'],
  ['pepino', 'Pepino', 10, 'g', 'fatia', 15, 80, 'g'],
  ['cenoura', 'Cenoura crua / cozida', 34, 'g', 'col.', 20, 60, 'g'],
  ['brocolis', 'Brócolis cozido', 25, 'g', 'ramo', 25, 100, 'g'],
  ['couve_fl', 'Couve-flor cozida', 19, 'g', 'ramo', 25, 100, 'g'],
  ['couve_rf', 'Couve manteiga refogada', 90, 'g', 'col.', 25, 50, 'g'],
  ['abobrin', 'Abobrinha cozida / grelhada', 15, 'g', 'col.', 25, 100, 'g'],
  ['berinj', 'Berinjela cozida / grelhada', 19, 'g', 'col.', 25, 100, 'g'],
  ['chuchu', 'Chuchu cozido', 19, 'g', 'col.', 25, 100, 'g'],
  ['vagem', 'Vagem cozida', 25, 'g', 'col.', 20, 80, 'g'],
  ['beterrab', 'Beterraba cozida', 32, 'g', 'fatia', 20, 80, 'g'],
  ['cebola', 'Cebola crua / refogada', 39, 'g', 'col.', 15, 30, 'g'],
  ['salada', 'Salada verde mista (sem molho)', 16, 'g', 'prato', 100, 1, 'unit'],

  // Gorduras boas, oleaginosas e doces
  ['azeite', 'Azeite de oliva extra virgem', 884, 'g', 'col. sopa', 13, 1, 'unit'],
  ['azeite_c', 'Azeite (colher de chá)', 884, 'g', 'col. chá', 4, 1, 'unit'],
  ['manteiga', 'Manteiga', 726, 'g', 'ponta/col.', 10, 1, 'unit'],
  ['pasta_am', 'Pasta de amendoim integral', 588, 'g', 'col.', 15, 1, 'unit'],
  ['amendoim', 'Amendoim torrado sem casca', 544, 'g', 'col.', 15, 20, 'g'],
  ['cast_par', 'Castanha-do-pará', 643, 'g', 'un', 4, 2, 'unit'],
  ['cast_caj', 'Castanha de caju torrada', 570, 'g', 'un', 3, 20, 'g'],
  ['nozes', 'Nozes', 620, 'g', 'un', 5, 20, 'g'],
  ['chia', 'Semente de chia', 486, 'g', 'col.', 12, 1, 'unit'],
  ['linhaca', 'Farinha de linhaça', 495, 'g', 'col.', 12, 1, 'unit'],
  ['choc_70', 'Chocolate amargo 70%', 598, 'g', 'quadrado', 6, 20, 'g'],
  ['choc_lei', 'Chocolate ao leite', 540, 'g', 'quadrado', 6, 25, 'g'],
  ['nutella', 'Creme de avelã (tipo Nutella)', 539, 'g', 'col.', 20, 1, 'unit'],
  ['maionese', 'Maionese tradicional', 302, 'g', 'col.', 15, 1, 'unit'],

  // Bebidas
  ['suco_lar', 'Suco de laranja integral', 45, 'ml', 'copo', 200, 200, 'ml'],
  ['suco_uva', 'Suco de uva integral', 61, 'ml', 'copo', 200, 200, 'ml'],
  ['agua_coc', 'Água de coco', 22, 'ml', 'copo', 200, 200, 'ml'],
  ['refri', 'Refrigerante tradicional', 42, 'ml', 'lata', 350, 1, 'unit'],
  ['refri_0', 'Refrigerante zero açúcar', 0, 'ml', 'lata', 350, 1, 'unit'],
  ['cerveja', 'Cerveja pilsen', 43, 'ml', 'lata', 350, 1, 'unit'],
  ['vinho', 'Vinho tinto seco', 85, 'ml', 'taça', 150, 1, 'unit']
];

export const BUILTIN_FOODS = RAW_TACO_FOODS.map(
  ([id, name, kcalPer100, unitMode, unitLabel, unitGrams, defaultQty, defaultUnit]) => ({
    id: `taco_${id}`,
    name,
    barcode: '',
    kcalPer100,
    unitMode,
    unitLabel,
    unitGrams,
    defaultQty,
    defaultUnit,
    source: 'taco',
    searchKey: normalizeSearch(name)
  })
);

/**
 * Searches merged custom foods (user-saved / scanned barcodes) + offline TACO catalog.
 * Prioritizes exact prefix matches and user's own foods.
 */
export function searchFoodsCatalog(query, customFoods = [], limit = 24) {
  const q = normalizeSearch(query);
  const customList = (customFoods || []).map((f) => ({
    ...f,
    source: f.barcode ? 'barcode' : 'custom',
    searchKey: normalizeSearch(`${f.name} ${f.barcode || ''}`)
  }));

  if (!q) {
    // Show user's custom/scanned foods first, then popular everyday staples
    const popularIds = [
      'taco_ovo_coz',
      'taco_pao_int',
      'taco_pao_fran',
      'taco_tapioca',
      'taco_fran_pei',
      'taco_patinho',
      'taco_arr_bra',
      'taco_feij_car',
      'taco_bat_doc',
      'taco_whey_con',
      'taco_iog_nat',
      'taco_ban_pra',
      'taco_aveia',
      'taco_azeite',
      'taco_pasta_am',
      'taco_req_light'
    ];
    const popular = popularIds
      .map((id) => BUILTIN_FOODS.find((f) => f.id === id))
      .filter(Boolean);
    return [...customList.slice(0, 10), ...popular].slice(0, limit);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = [];
  const all = [...customList, ...BUILTIN_FOODS];

  for (const food of all) {
    const key = food.searchKey;
    let matchesAll = true;
    for (const t of tokens) {
      if (!key.includes(t)) {
        matchesAll = false;
        break;
      }
    }
    if (!matchesAll) continue;

    let score = food.source !== 'taco' ? 20 : 0;
    if (food.barcode && food.barcode === q.replace(/\D/g, '')) score += 100;
    if (key.startsWith(q)) score += 50;
    else if (key.startsWith(tokens[0])) score += 30;
    scored.push({ food, score });
  }

  scored.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'pt-BR'));
  return scored.slice(0, limit).map((s) => s.food);
}

/**
 * Starter demo templates showcasing both ingredient-based and simple templates.
 */
export function createDemoMealTemplates(slot) {
  const byId = (id) => BUILTIN_FOODS.find((f) => f.id === id);
  const now = Date.now();

  if (slot === 'female') {
    const cafeIngs = [
      buildIngredientFromFood(byId('taco_iog_des'), 1, 'unit'),
      buildIngredientFromFood(byId('taco_ban_pra'), 1, 'unit'),
      buildIngredientFromFood(byId('taco_aveia'), 30, 'g'),
      buildIngredientFromFood(byId('taco_mel'), 1, 'unit')
    ];
    const almocoIngs = [
      buildIngredientFromFood(byId('taco_fran_pei'), 120, 'g'),
      buildIngredientFromFood(byId('taco_arr_bra'), 110, 'g'),
      buildIngredientFromFood(byId('taco_feij_car'), 80, 'g'),
      buildIngredientFromFood(byId('taco_salada'), 1, 'unit'),
      buildIngredientFromFood(byId('taco_azeite_c'), 1, 'unit')
    ];
    const jantaIngs = [
      buildIngredientFromFood(byId('taco_crepioca'), 1, 'unit'),
      buildIngredientFromFood(byId('taco_fran_des'), 80, 'g'),
      buildIngredientFromFood(byId('taco_req_light'), 20, 'g')
    ];
    return [
      {
        id: 'tpl_demo_f_cafe',
        name: 'Iogurte + banana + aveia',
        category: 'breakfast',
        ingredients: cafeIngs,
        kcal: computeIngredientsTotalKcal(cafeIngs),
        useCount: 14,
        lastUsedAt: now - 3600_000,
        updatedAt: now - 86400_000
      },
      {
        id: 'tpl_demo_f_almoco',
        name: 'Almoço padrão (frango)',
        category: 'lunch',
        ingredients: almocoIngs,
        kcal: computeIngredientsTotalKcal(almocoIngs),
        useCount: 18,
        lastUsedAt: now - 7200_000,
        updatedAt: now - 86400_000
      },
      {
        id: 'tpl_demo_f_lanche',
        name: 'Whey + morangos',
        category: 'snack',
        ingredients: [],
        kcal: 195,
        useCount: 9,
        lastUsedAt: now - 14400_000,
        updatedAt: now - 86400_000
      },
      {
        id: 'tpl_demo_f_janta',
        name: 'Crepioca de frango',
        category: 'dinner',
        ingredients: jantaIngs,
        kcal: computeIngredientsTotalKcal(jantaIngs),
        useCount: 11,
        lastUsedAt: now - 28800_000,
        updatedAt: now - 86400_000
      }
    ];
  }

  const cafeIngs = [
    buildIngredientFromFood(byId('taco_ovo_coz'), 3, 'unit'),
    buildIngredientFromFood(byId('taco_pao_int'), 2, 'unit'),
    buildIngredientFromFood(byId('taco_req_light'), 20, 'g'),
    buildIngredientFromFood(byId('taco_ban_pra'), 1, 'unit')
  ];
  const almocoIngs = [
    buildIngredientFromFood(byId('taco_fran_pei'), 180, 'g'),
    buildIngredientFromFood(byId('taco_arr_bra'), 200, 'g'),
    buildIngredientFromFood(byId('taco_feij_car'), 120, 'g'),
    buildIngredientFromFood(byId('taco_brocolis'), 100, 'g'),
    buildIngredientFromFood(byId('taco_azeite'), 1, 'unit')
  ];
  const lancheIngs = [
    buildIngredientFromFood(byId('taco_whey_con'), 1, 'unit'),
    buildIngredientFromFood(byId('taco_aveia'), 30, 'g'),
    buildIngredientFromFood(byId('taco_ban_pra'), 1, 'unit')
  ];
  const jantaIngs = [
    buildIngredientFromFood(byId('taco_patinho'), 160, 'g'),
    buildIngredientFromFood(byId('taco_bat_doc'), 200, 'g'),
    buildIngredientFromFood(byId('taco_salada'), 1, 'unit')
  ];
  return [
    {
      id: 'tpl_demo_m_cafe',
      name: 'Café proteico padrão',
      category: 'breakfast',
      ingredients: cafeIngs,
      kcal: computeIngredientsTotalKcal(cafeIngs),
      useCount: 24,
      lastUsedAt: now - 3600_000,
      updatedAt: now - 86400_000
    },
    {
      id: 'tpl_demo_m_almoco',
      name: 'Almoço frango + arroz',
      category: 'lunch',
      ingredients: almocoIngs,
      kcal: computeIngredientsTotalKcal(almocoIngs),
      useCount: 21,
      lastUsedAt: now - 7200_000,
      updatedAt: now - 86400_000
    },
    {
      id: 'tpl_demo_m_lanche',
      name: 'Shake pós-treino',
      category: 'snack',
      ingredients: lancheIngs,
      kcal: computeIngredientsTotalKcal(lancheIngs),
      useCount: 15,
      lastUsedAt: now - 10800_000,
      updatedAt: now - 86400_000
    },
    {
      id: 'tpl_demo_m_janta',
      name: 'Patinho + batata-doce',
      category: 'dinner',
      ingredients: jantaIngs,
      kcal: computeIngredientsTotalKcal(jantaIngs),
      useCount: 12,
      lastUsedAt: now - 28800_000,
      updatedAt: now - 86400_000
    },
    {
      id: 'tpl_demo_m_cafe_rap',
      name: 'Café rápido (pão + queijo)',
      category: 'breakfast',
      ingredients: [],
      kcal: 310,
      useCount: 6,
      lastUsedAt: now - 86400_000,
      updatedAt: now - 86400_000
    }
  ];
}
