const fs = require('fs');
const path = require('path');
const postcss = require('postcss');
const lightningcss = require('lightningcss');

const OLD_ANDROID_TARGETS = {
  chrome: 60 << 16,
  android: 60 << 16,
};

const COMPAT_TRANSFORM_VALUE =
  'translate(var(--tw-translate-x, 0), var(--tw-translate-y, 0)) scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1)) rotate(var(--tw-compat-rotate, 0deg))';

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseRgbColor(raw, varMap) {
  if (!raw) return null;
  let str = raw.trim();
  const varMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\)$/.exec(str);
  if (varMatch) {
    const resolved = varMap.get(varMatch[1]) || varMatch[2];
    if (!resolved) return null;
    str = resolved.trim();
  }

  if (str.toLowerCase() === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (str.toLowerCase() === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (str.toLowerCase() === 'black') return { r: 0, g: 0, b: 0, a: 1 };

  if (str.startsWith('#')) {
    const hex = str.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
  }

  const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.%]+))?\s*\)$/i.exec(str);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
    }
    return { r, g, b, a };
  }

  return null;
}

function splitTopLevelCommas(str) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(str.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(str.slice(start).trim());
  return parts;
}

function splitColorAndPercent(token) {
  const trimmed = token.trim();
  const pctMatch = /^(.*?)\s+([\d.]+%)\s*$/.exec(trimmed);
  if (pctMatch) {
    return { color: pctMatch[1].trim(), pct: parseFloat(pctMatch[2]) / 100 };
  }
  return { color: trimmed, pct: null };
}

function formatRgba(r, g, b, a) {
  const alpha = Math.max(0, Math.min(1, Number(a.toFixed(3))));
  if (alpha >= 0.999) {
    return `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
  }
  return `rgba(${clampByte(r)},${clampByte(g)},${clampByte(b)},${alpha})`;
}

function evalColorMix(innerArgs, varMap) {
  const parts = splitTopLevelCommas(innerArgs);
  if (parts.length < 3) return null;

  const c1 = splitColorAndPercent(parts[1]);
  const c2 = splitColorAndPercent(parts[2]);

  if (/currentcolor/i.test(c1.color) && c2.color.toLowerCase() === 'transparent') {
    const alpha = c1.pct ?? (c2.pct !== null ? 1 - c2.pct : 0.5);
    return `rgba(161,161,170,${Number(alpha.toFixed(3))})`;
  }

  const rgb1 = parseRgbColor(c1.color, varMap);
  const rgb2 = parseRgbColor(c2.color, varMap);
  if (!rgb1 || !rgb2) return null;

  let w1 = c1.pct;
  let w2 = c2.pct;
  if (w1 === null && w2 === null) {
    w1 = 0.5;
    w2 = 0.5;
  } else if (w1 === null) {
    w1 = 1 - w2;
  } else if (w2 === null) {
    w2 = 1 - w1;
  }

  const totalW = w1 + w2;
  if (totalW <= 0) return 'transparent';
  const alphaMult = Math.min(1, totalW);
  const nw1 = w1 / totalW;
  const nw2 = w2 / totalW;

  const outA = (rgb1.a * nw1 + rgb2.a * nw2) * alphaMult;
  if (outA <= 0.001) return 'transparent';

  const r = (rgb1.r * rgb1.a * nw1 + rgb2.r * rgb2.a * nw2) / (rgb1.a * nw1 + rgb2.a * nw2 || 1);
  const g = (rgb1.g * rgb1.a * nw1 + rgb2.g * rgb2.a * nw2) / (rgb1.a * nw1 + rgb2.a * nw2 || 1);
  const b = (rgb1.b * rgb1.a * nw1 + rgb2.b * rgb2.a * nw2) / (rgb1.a * nw1 + rgb2.a * nw2 || 1);

  return formatRgba(r, g, b, outA);
}

function replaceColorMixInValue(value, varMap) {
  let out = value;
  let guard = 0;
  while (out.includes('color-mix(') && guard++ < 20) {
    const idx = out.indexOf('color-mix(');
    let depth = 0;
    let end = -1;
    for (let i = idx + 'color-mix'.length; i < out.length; i++) {
      if (out[i] === '(') depth++;
      else if (out[i] === ')') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end === -1) break;
    const inner = out.slice(idx + 'color-mix('.length, end);
    const replacement = evalColorMix(inner, varMap);
    if (!replacement) break;
    out = out.slice(0, idx) + replacement + out.slice(end + 1);
  }
  return out;
}

function unwrapPseudoFn(selector, fnName) {
  let out = selector;
  const token = `${fnName}(`;
  let guard = 0;
  while (out.includes(token) && guard++ < 15) {
    const idx = out.indexOf(token);
    let depth = 0;
    let end = -1;
    for (let i = idx + fnName.length; i < out.length; i++) {
      if (out[i] === '(') depth++;
      else if (out[i] === ')') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end === -1) break;
    const inner = out.slice(idx + token.length, end);
    // Do not unwrap :is(a, b) with top-level comma in complex compound selectors if unsafe, only single args or :where
    if (fnName === ':is' && splitTopLevelCommas(inner).length > 1) {
      // keep single-pass skip by temporarily replacing? Wait: skip complex :is multi-arg? Not needed for Chrome 65 unless in selector list, wait Chrome 65 doesn't support :is, so use :-webkit-any or split
      out = out.slice(0, idx) + splitTopLevelCommas(inner)[0] + out.slice(end + 1);
    } else {
      out = out.slice(0, idx) + inner + out.slice(end + 1);
    }
  }
  return out;
}

function unwrapPseudoSelectors(selector) {
  let s = selector;
  s = unwrapPseudoFn(s, ':where');
  s = unwrapPseudoFn(s, ':is');
  // Remove redundant :-webkit-any prefix-only rules with broken comma args? Keep selector valid
  return s;
}

function hexAlphaToRgba(value) {
  // Replace 8-digit hex (#rrggbbaa) and 4-digit hex (#rgba) with rgba(r,g,b,a)
  return value
    .replace(/#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})\b/g, (_, r, g, b, a) => {
      const alpha = Number((parseInt(a, 16) / 255).toFixed(3));
      if (alpha >= 0.999) return `#${r}${g}${b}`;
      return `rgba(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)},${alpha})`;
    })
    .replace(/#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])\b/g, (_, r, g, b, a) => {
      const alpha = Number((parseInt(a + a, 16) / 255).toFixed(3));
      if (alpha >= 0.999) return `#${r}${r}${g}${g}${b}${b}`;
      return `rgba(${parseInt(r + r, 16)},${parseInt(g + g, 16)},${parseInt(b + b, 16)},${alpha})`;
    });
}

function transpileCssForOldAndroid(inputCss) {
  // Pass 1: LightningCSS resolves oklch() -> hex/rgb, nesting, prefixes, inset shorthand
  const firstPass = lightningcss.transform({
    filename: 'styles.css',
    code: Buffer.from(inputCss, 'utf8'),
    targets: OLD_ANDROID_TARGETS,
    minify: true,
  });

  const root = postcss.parse(firstPass.code.toString('utf8'));

  // 1. Collect :root / :host CSS custom properties
  const varMap = new Map();
  root.walkRules((rule) => {
    if (/:root\b|:host\b/.test(rule.selector)) {
      rule.walkDecls((decl) => {
        if (decl.prop.startsWith('--')) {
          varMap.set(decl.prop, decl.value);
        }
      });
    }
  });

  // 2. Unwrap @layer; remove @property; handle @supports blocks properly
  let changed = true;
  let iter = 0;
  while (changed && iter++ < 6) {
    changed = false;
    root.walkAtRules((atRule) => {
      if (atRule.name === 'layer') {
        if (atRule.nodes && atRule.nodes.length > 0) {
          atRule.replaceWith(atRule.nodes);
        } else {
          atRule.remove();
        }
        changed = true;
      } else if (atRule.name === 'property') {
        atRule.remove();
        changed = true;
      } else if (atRule.name === 'supports') {
        const params = atRule.params || '';
        // Tailwind v4 already places static hex/rgb fallback rules right BEFORE
        // @supports (color: color-mix(...)) and @supports (color: lab(...)).
        // Removing these two progressive-enhancement blocks drops duplicate color-mix/lab rules cleanly!
        if (/color-mix\(|lab\(/.test(params)) {
          atRule.remove();
        } else if (atRule.nodes && atRule.nodes.length > 0) {
          // Unwrap @property defaults fallback block (-webkit-hyphens / margin-trim) and ::placeholder
          atRule.replaceWith(atRule.nodes);
        } else {
          atRule.remove();
        }
        changed = true;
      }
    });
  }

  // 3. Ensure default CSS transform variable --tw-compat-rotate exists on the base reset rule
  let injectedCompatRotate = false;
  root.walkRules((rule) => {
    if (!injectedCompatRotate) {
      let hasTwTranslate = false;
      rule.walkDecls((d) => {
        if (d.prop === '--tw-translate-x') hasTwTranslate = true;
      });
      if (hasTwTranslate) {
        rule.append({ prop: '--tw-compat-rotate', value: '0deg' });
        injectedCompatRotate = true;
      }
    }
  });
  if (!injectedCompatRotate) {
    root.prepend(
      postcss.rule({
        selector: '*, *::before, *::after',
        nodes: [
          postcss.decl({ prop: '--tw-translate-x', value: '0' }),
          postcss.decl({ prop: '--tw-translate-y', value: '0' }),
          postcss.decl({ prop: '--tw-scale-x', value: '1' }),
          postcss.decl({ prop: '--tw-scale-y', value: '1' }),
          postcss.decl({ prop: '--tw-compat-rotate', value: '0deg' }),
        ],
      })
    );
  }

  // 4. Transform selectors, color-mix(), #RRGGBBAA, dvh fallbacks, logical props, and translate/scale/rotate
  root.walkRules((rule) => {
    if (rule.selector.includes(':where(') || rule.selector.includes(':is(')) {
      rule.selector = unwrapPseudoSelectors(rule.selector);
    }

    const declsToProcess = [...rule.nodes].filter((n) => n.type === 'decl');
    let needsCompatTransform = false;

    for (const decl of declsToProcess) {
      if (decl.value.includes('color-mix(')) {
        const replaced = replaceColorMixInValue(decl.value, varMap);
        if (replaced !== decl.value) {
          decl.value = replaced;
        }
      }

      if (/#[0-9a-fA-F]{4}(?:[0-9a-fA-F]{4})?\b/.test(decl.value)) {
        decl.value = hexAlphaToRgba(decl.value);
      }

      // Add vh fallback before any dvh value
      if (/\d+dvh\b/.test(decl.value)) {
        const vhFallback = decl.value.replace(/(\d+(?:\.\d+)?)dvh\b/g, '$1vh');
        decl.cloneBefore({ value: vhFallback });
      }

      // Logical box properties -> physical properties
      if (decl.prop === 'inset-inline') {
        const parts = postcss.list.space(decl.value);
        decl.cloneBefore({ prop: 'left', value: parts[0] });
        decl.cloneBefore({ prop: 'right', value: parts[1] || parts[0] });
        decl.remove();
        continue;
      }
      if (decl.prop === 'inset-block') {
        const parts = postcss.list.space(decl.value);
        decl.cloneBefore({ prop: 'top', value: parts[0] });
        decl.cloneBefore({ prop: 'bottom', value: parts[1] || parts[0] });
        decl.remove();
        continue;
      }
      if (decl.prop === 'margin-inline') {
        const parts = postcss.list.space(decl.value);
        decl.cloneBefore({ prop: 'margin-left', value: parts[0] });
        decl.cloneBefore({ prop: 'margin-right', value: parts[1] || parts[0] });
        decl.remove();
        continue;
      }
      if (decl.prop === 'padding-inline') {
        const parts = postcss.list.space(decl.value);
        decl.cloneBefore({ prop: 'padding-left', value: parts[0] });
        decl.cloneBefore({ prop: 'padding-right', value: parts[1] || parts[0] });
        decl.remove();
        continue;
      }
      if (decl.prop === 'margin-block') {
        const parts = postcss.list.space(decl.value);
        decl.cloneBefore({ prop: 'margin-top', value: parts[0] });
        decl.cloneBefore({ prop: 'margin-bottom', value: parts[1] || parts[0] });
        decl.remove();
        continue;
      }
      if (decl.prop === 'padding-block') {
        const parts = postcss.list.space(decl.value);
        decl.cloneBefore({ prop: 'padding-top', value: parts[0] });
        decl.cloneBefore({ prop: 'padding-bottom', value: parts[1] || parts[0] });
        decl.remove();
        continue;
      }

      if (
        (decl.prop === '--tw-scale-x' || decl.prop === '--tw-scale-y' || decl.prop === '--tw-scale-z') &&
        /%$/.test(decl.value.trim())
      ) {
        const num = parseFloat(decl.value.trim()) / 100;
        if (Number.isFinite(num)) {
          decl.value = String(num);
        }
      }

      // Individual CSS transform properties -> classic transform: translate(...) scale(...) rotate(...)
      if (decl.prop === 'translate') {
        if (!decl.value.includes('--tw-translate-x')) {
          const parts = postcss.list.space(decl.value);
          decl.cloneBefore({ prop: '--tw-translate-x', value: parts[0] || '0' });
          decl.cloneBefore({ prop: '--tw-translate-y', value: parts[1] || '0' });
        }
        needsCompatTransform = true;
        decl.remove();
        continue;
      }
      if (decl.prop === 'scale') {
        if (!decl.value.includes('--tw-scale-x')) {
          const parts = postcss.list.space(decl.value);
          const toScaleNum = (v) => (/%$/.test(v) ? String(parseFloat(v) / 100) : v);
          decl.cloneBefore({ prop: '--tw-scale-x', value: toScaleNum(parts[0] || '1') });
          decl.cloneBefore({ prop: '--tw-scale-y', value: toScaleNum(parts[1] || parts[0] || '1') });
        }
        needsCompatTransform = true;
        decl.remove();
        continue;
      }
      if (decl.prop === 'rotate') {
        decl.cloneBefore({ prop: '--tw-compat-rotate', value: decl.value.trim() });
        needsCompatTransform = true;
        decl.remove();
        continue;
      }
    }

    if (needsCompatTransform) {
      let hasTransform = false;
      rule.walkDecls('transform', () => {
        hasTransform = true;
      });
      if (!hasTransform) {
        rule.append({ prop: 'transform', value: COMPAT_TRANSFORM_VALUE });
      }
    }
  });

  // Output compacted CSS without re-introducing modern @supports / #rrggbbaa
  return root.toString();
}

function processDistCss(distDir) {
  const assetsDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) return 0;

  let count = 0;
  for (const entry of fs.readdirSync(assetsDir)) {
    if (!entry.toLowerCase().endsWith('.css')) continue;
    const cssPath = path.join(assetsDir, entry);
    const before = fs.readFileSync(cssPath, 'utf8');
    const after = transpileCssForOldAndroid(before);
    fs.writeFileSync(cssPath, after, 'utf8');
    count++;
    console.log(
      `  [CSS-COMPAT] ${entry}: ${(before.length / 1024).toFixed(1)} KB -> ${(after.length / 1024).toFixed(1)} KB (Android 6.0 WebView pronto)`
    );
  }
  return count;
}

if (require.main === module) {
  const targetDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(__dirname, '..', 'dist');
  const updated = processDistCss(targetDir);
  console.log(`CSS Compat concluído: ${updated} arquivo(s) processado(s) em ${targetDir}.`);
}

module.exports = {
  transpileCssForOldAndroid,
  processDistCss,
};
