// Калькулятор ремонта: из размеров комнаты и списка работ — какие материалы m.mix нужны и сколько упаковок.
// Только расчёт, без страницы: этот же модуль работает в браузере и проверяется тестами на сервере.
// Считаем строго по данным производителя (расход и допустимая толщина из каталога). Где данных нет —
// количество не придумываем, а говорим об этом. Подходит ли товар, решаем по свойствам из каталога:
// «нет данных» — это не «подходит».
import { ceilUp, cheapestPack, largestPack } from './calc-packs.js';

/** Готовые наборы работ */
export const PRESETS = {
  bath: { wet: true, heated: false, tile: { floor: true, walls: true }, primer: { on: true, floor: true, walls: true }, waterproof: { on: true }, tape: { on: true, vertical: true }, plaster: { on: false }, base: { on: false }, finish: { on: false }, grout: { on: true } },
  floor: { wet: false, heated: false, tile: { floor: true, walls: false }, primer: { on: true, floor: true, walls: false }, waterproof: { on: false }, tape: { on: false }, plaster: { on: false }, base: { on: false }, finish: { on: false }, grout: { on: true } },
  walls: { wet: false, heated: false, tile: { floor: false, walls: false }, primer: { on: true, floor: false, walls: true }, waterproof: { on: false }, tape: { on: false }, plaster: { on: false }, base: { on: true }, finish: { on: true }, grout: { on: false } },
};

// Порядок строк в списке — как идут работы на объекте
export const ROLES = /** @type {const} */ (['plaster', 'base', 'finish', 'primer', 'waterproof', 'tape', 'adhesive', 'grout']);

/** Какую работу закрывает товар — по назначению из каталога @param {any} p @returns {string|null} */
export function roleOf(p) {
  const pur = p.attrs?.purpose?.yes || [];
  if (pur.includes('tile')) return 'adhesive';
  if (pur.includes('plaster')) return 'plaster';
  if (pur.includes('base_level')) return 'base';
  if (pur.includes('finish')) return 'finish';
  if (pur.includes('priming')) return 'primer';
  if (pur.includes('grout')) return 'grout';
  if (pur.includes('seal')) return 'tape';
  if (pur.includes('waterproof')) return 'waterproof';
  return null;
}

/**
 * Подходит ли товар под одно условие: yes / no / unknown (в каталоге не сказано).
 * over_wp — клей поверх гидроизоляции: по словам заказчика (02.12.2026) только C2 TE, C2 TE S1, C2 TE S2.
 * @param {any} p @param {'tile'|'wet'|'heated'|'interior'|'over_wp'} cond @param {any} input
 */
export function fitOne(p, cond, input) {
  const a = p.attrs || {};
  if (cond === 'tile') return a.max_tile == null ? 'unknown' : a.max_tile >= input.tile.size ? 'yes' : 'no';
  if (cond === 'wet') return a.wet_rooms === true ? 'yes' : a.wet_rooms === false ? 'no' : 'unknown';
  if (cond === 'heated') return a.heated_floor === true ? 'yes' : a.heated_floor === false ? 'no' : 'unknown';
  if (cond === 'over_wp') return a.waterproofing_top === true ? 'yes' : a.waterproofing_top === false ? 'no' : 'unknown';
  if (cond === 'interior') return (a.work_area?.no || []).includes('interior') ? 'no' : (a.work_area?.yes || []).includes('interior') ? 'yes' : 'unknown';
  return 'unknown';
}

/**
 * Какие условия проверять для работы. surface — для клея, когда пол и стены считаются отдельно (тёплый пол).
 * @param {string} role @param {any} input @param {'floor'|'walls'|null} [surface]
 */
export function conditionsFor(role, input, surface = null) {
  /** @type {('tile'|'wet'|'heated'|'interior'|'over_wp')[]} */
  const list = ['interior'];
  if (role === 'adhesive') list.push('tile');
  if (input.wet && role !== 'primer' && role !== 'tape') list.push('wet');
  // Тёплый пол — условие только для клея на пол: на стены клей для тёплого пола не нужен (заказчик 02.12.2026)
  if (role === 'adhesive' && input.heated && input.tile.floor && surface !== 'walls') list.push('heated');
  // Поверх гидроизоляции — только клеи, которые для этого подходят (C0 и C1 TE — нет)
  if (role === 'adhesive' && input.waterproof?.on) list.push('over_wp');
  return list;
}

/** Клей на пол и на стены — отдельно, когда пол с подогревом, а плитка и на полу, и на стенах @param {any} input */
export const splitAdhesive = (input) => !!(input.heated && input.tile?.floor && input.tile?.walls);

/** Можно ли посчитать количество по данным каталога @param {any} p @param {string} role */
export const computable = (p, role) => !!p.calc && (role !== 'grout' || p.calc.type === 'coverage');

/**
 * Кандидаты на работу: товар, итог проверки и проверка по каждому условию.
 * @param {any[]} products @param {string} role @param {any} input @param {'floor'|'walls'|null} [surface]
 */
export function candidates(products, role, input, surface = null) {
  return products.filter((p) => roleOf(p) === role).map((p) => {
    const checks = conditionsFor(role, input, surface).map((c) => ({ cond: c, fit: fitOne(p, c, input) }));
    const fit = checks.some((c) => c.fit === 'no') ? 'no' : checks.some((c) => c.fit === 'unknown') ? 'unknown' : 'yes';
    return { p, fit, checks, computable: computable(p, role) };
  });
}

/** Площади комнаты @param {any} room */
export function areas(room) {
  const L = room.length, W = room.width, H = room.height || 0;
  const floor = L * W;
  const perimeter = 2 * (L + W);
  const walls = Math.max(0, perimeter * H - (room.openings || 0));
  return { floor, perimeter, walls };
}

const ceil = ceilUp;
const clamp = (/** @type {number} */ x, /** @type {number} */ a, /** @type {number} */ b) => Math.min(b, Math.max(a, x));
const okNum = (/** @type {any} */ x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Проверка размеров. Возвращает список полей с ошибкой.
 * @param {any} input
 */
export function validate(input) {
  const bad = [];
  const r = input.room || {};
  if (!okNum(r.length) || r.length <= 0 || r.length > 100) bad.push('length');
  if (!okNum(r.width) || r.width <= 0 || r.width > 100) bad.push('width');
  if (!okNum(r.height) || r.height < 0 || r.height > 10) bad.push('height');
  if (!okNum(r.openings) || r.openings < 0 || r.openings > 200) bad.push('openings');
  return bad;
}

/**
 * Полный расчёт.
 * @param {any} input — размеры, условия, работы (см. PRESETS и страницу калькулятора)
 * @param {any[]} products — товары с attrs, calc и вариантами { id, amount, packUnit, … }
 */
export function plan(input, products) {
  const errors = validate(input);
  if (errors.length) return { errors, lines: [], notes: [], areas: null };
  const A = areas(input.room);
  const k = 1 + clamp(Number(input.reserve) || 0, 0, 30) / 100;
  const overlap = clamp(Number(input.waterproof?.overlapCm) || 0, 0, 300) / 100;
  /** @type {any[]} */
  const lines = [];
  /** @type {any[]} */
  const notes = [];

  // Площадь под каждую работу
  /** @type {Record<string, number>} */
  const area = {
    plaster: input.plaster?.on ? A.walls : 0,
    base: input.base?.on ? A.walls : 0,
    finish: input.finish?.on ? A.walls : 0,
    // Перед штукатуркой стены грунтуют — грунтовки для стен вдвое больше (заказчик 02.12.2026)
    primer: (input.primer?.on ? (input.primer.floor ? A.floor : 0) + (input.primer.walls ? A.walls : 0) : 0) + (input.plaster?.on ? A.walls : 0),
    waterproof: input.waterproof?.on ? A.floor + A.perimeter * overlap + clamp(Number(input.waterproof.showerM2) || 0, 0, 200) : 0,
    tape: input.waterproof?.on && input.tape?.on ? 1 : 0,
    adhesive: (input.tile?.floor ? A.floor : 0) + (input.tile?.walls ? A.walls : 0),
    grout: input.grout?.on && (input.tile?.floor || input.tile?.walls) ? 1 : 0,
  };
  if (input.tape?.on && !input.waterproof?.on) notes.push({ role: 'tape', code: 'needs_waterproof' });
  if (input.plaster?.on) notes.push({ role: 'primer', code: 'primer_plaster' });
  if (input.grout?.on && !(input.tile?.floor || input.tile?.walls)) notes.push({ role: 'grout', code: 'needs_tile' });

  // Клей при тёплом поле — две строки: на пол (клей для тёплого пола) и на стены (заказчик 02.12.2026)
  const units = ROLES.flatMap((role) => (role === 'adhesive' && splitAdhesive(input)
    ? [{ role, surface: /** @type {'floor'|'walls'} */ ('floor'), area: A.floor }, { role, surface: /** @type {'floor'|'walls'} */ ('walls'), area: A.walls }]
    : [{ role, surface: null, area: area[role] }]));
  for (const { role, surface, area: unitArea } of units) {
    if (!(unitArea > 0)) continue;
    const opts = input[role === 'adhesive' ? 'tile' : role] || {};
    const cands = candidates(products, role, input, surface);
    const usable = cands.filter((c) => c.fit !== 'no' && c.computable);
    // Затирку выбирают цветом: товар — тот, у которого есть выбранный цвет (матовая или глянцевая)
    const byVariant = role === 'grout' ? usable.find((c) => c.p.variants.some((/** @type {any} */ v) => v.id === Number(opts.variantId))) : null;
    const wanted = Number(surface === 'walls' ? opts.wallProductId : opts.productId);
    const chosen = byVariant || usable.find((c) => c.p.id === wanted) || usable.find((c) => c.fit === 'yes');
    // Подходящие по условиям, но без данных расхода (например, C0) — упоминаем, но не считаем
    const noCalc = cands.filter((c) => c.fit === 'yes' && !c.computable).map((c) => c.p.id);
    if (!chosen) {
      notes.push({ role, surface, code: usable.length ? 'no_confirmed' : 'no_product', unknown: usable.map((c) => c.p.id) });
      continue;
    }
    const p = chosen.p;
    const variant = (role === 'grout' && p.variants.find((/** @type {any} */ v) => v.id === Number(opts.variantId))) || largestPack(p.variants);
    /** @type {any} */
    const line = { role, surface, productId: p.id, variantId: variant.id, fit: chosen.fit, checks: chosen.checks, options: usable.map((c) => ({ id: c.p.id, fit: c.fit })), noCalc, qty: null, formula: null, error: null };
    const calc = p.calc;

    if (role === 'grout') {
      // Затирка — по таблице производителя: сколько м² плитки закрывает 1 туба при таком размере плитки и ширине шва
      const row = calc.rows?.[Number(opts.tile) || 0], perTube = row?.area?.[Number(opts.joint) || 0];
      if (!(perTube > 0)) line.error = { code: 'no_calc' };
      else {
        const a = area.adhesive;
        const need = a * k / perTube;
        line.qty = ceil(need);
        line.formula = { kind: 'coverage', area: a, k, perTube, tile: row.tile, joint: calc.widths[Number(opts.joint) || 0], need, unit: 'м²', pack: 1 };
      }
    } else if (role === 'tape') {
      // Лента — по стыку пола и стен и в 4 вертикальных угла: на всю высоту стен (просьба заказчика, 22.11.2026)
      // или только на высоту захода гидроизоляции
      const corner = input.tape?.vertical === false ? overlap : (Number(input.room.height) || 0);
      const len = A.perimeter + 4 * corner;
      if (variant.packUnit !== 'м') line.error = { code: 'pack_unit' };
      else {
        const need = len * k;
        line.qty = ceil(need / variant.amount);
        line.formula = { kind: 'length', len, perimeter: A.perimeter, corner, k, need, unit: 'м', pack: variant.amount };
      }
    } else if (calc?.type === 'area_layers') {
      const layers = Math.round(Number(opts.layers) || calc.layers?.min || 1);
      if (calc.layers && (layers < calc.layers.min || layers > calc.layers.max)) line.error = { code: 'layers', min: calc.layers.min, max: calc.layers.max };
      else if (variant.packUnit !== 'л') line.error = { code: 'pack_unit' };
      else {
        const a = unitArea;
        const min = a * layers * calc.rateMin / 1000 * k, max = a * layers * calc.rateMax / 1000 * k;
        line.qtyMin = ceil(min / variant.amount);
        line.qty = ceil(max / variant.amount);
        line.formula = { kind: 'layers', area: a, layers, rateMin: calc.rateMin, rateMax: calc.rateMax, k, min, max, unit: 'л', pack: variant.amount };
      }
    } else if (calc?.type === 'area_thickness') {
      const layers = role === 'waterproof' ? Math.round(Number(opts.layers) || 1) : 1;
      const mm = Number(role === 'waterproof' ? opts.layerMm : opts.mm);
      const t = calc.thickness || {};
      if (!(mm > 0) || (t.min != null && mm < t.min) || (t.max != null && mm > t.max)) line.error = { code: 'thickness', min: t.min ?? null, max: t.max ?? null };
      else if (role === 'waterproof' && (layers < 1 || layers > 5)) line.error = { code: 'layers', min: 1, max: 5 };
      else if (variant.packUnit !== 'кг') line.error = { code: 'pack_unit' };
      else {
        const a = unitArea;
        const need = a * mm * calc.rate * layers * k;
        // Несколько фасовок (гидроизоляция 5 и 10 кг): на нужное количество берём самую выгодную
        const pack = cheapestPack(p.variants, need);
        line.variantId = pack.id;
        line.qty = ceil(need / pack.amount);
        line.formula = { kind: 'thickness', area: a, mm, rate: calc.rate, layers, k, need, unit: 'кг', pack: pack.amount };
      }
    } else {
      line.error = { code: 'no_calc' };
    }
    lines.push(line);
  }
  return { errors, lines, notes, areas: A, k };
}

/**
 * Итог по ценам: сумма строк с ценой; строки без цены считаются отдельно.
 * @param {any[]} lines @param {any[]} products
 */
export function totals(lines, products) {
  let sum = 0, unpriced = 0, unconfirmed = false, items = 0;
  for (const l of lines) {
    if (!(l.qty > 0)) continue;
    const v = products.find((p) => p.id === l.productId)?.variants.find((/** @type {any} */ x) => x.id === l.variantId);
    items++;
    if (v?.price_minor == null) { unpriced++; continue; }
    sum += v.price_minor * l.qty;
    if (!v.price_confirmed) unconfirmed = true;
  }
  return { sum, unpriced, unconfirmed, items };
}
