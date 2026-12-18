(function (root, factory) {
  const api = factory(root.__CSD__ || {});
  if (typeof module === 'object' && module.exports) {
    const constants = require('./constants.js');
    const nodeApi = factory(constants);
    module.exports = nodeApi;
  } else {
    root.__CSD__ = Object.assign(root.__CSD__ || {}, api);
  }
})(typeof globalThis !== 'undefined' ? globalThis : self, function (deps) {
  const THEME_PRESETS = deps.THEME_PRESETS || {};

  // Complete standard CSS named color lookup (RGB hex)
  const NAMED_COLORS = {
    aliceblue: '#f0f8ff', antiquewhite: '#faebd7', aqua: '#00ffff', aquamarine: '#7fffd4',
    azure: '#f0ffff', beige: '#f5f5dc', bisque: '#ffe4c4', black: '#000000',
    blanchedalmond: '#ffebcd', blue: '#0000ff', blueviolet: '#8a2be2', brown: '#a52a2a',
    burlywood: '#deb887', cadetblue: '#5f9ea0', chartreuse: '#7fff00', chocolate: '#d2691e',
    coral: '#ff7f50', cornflowerblue: '#6495ed', cornsilk: '#fff8dc', crimson: '#dc143c',
    cyan: '#00ffff', darkblue: '#00008b', darkcyan: '#008b8b', darkgoldenrod: '#b8860b',
    darkgray: '#a9a9a9', darkgreen: '#006400', darkgrey: '#a9a9a9', darkkhaki: '#bdb76b',
    darkmagenta: '#8b008b', darkolivegreen: '#556b2f', darkorange: '#ff8c00', darkorchid: '#9932cc',
    darkred: '#8b0000', darksalmon: '#e9967a', darkseagreen: '#8fbc8f', darkslateblue: '#483d8b',
    darkslategray: '#2f4f4f', darkslategrey: '#2f4f4f', darkturquoise: '#00ced1', darkviolet: '#9400d3',
    deeppink: '#ff1493', deepskyblue: '#00bfff', dimgray: '#696969', dimgrey: '#696969',
    dodgerblue: '#1e90ff', firebrick: '#b22222', floralwhite: '#fffaf0', forestgreen: '#228b22',
    fuchsia: '#ff00ff', gainsboro: '#dcdcdc', ghostwhite: '#f8f8ff', gold: '#ffd700',
    goldenrod: '#daa520', gray: '#808080', green: '#008000', greenyellow: '#adff2f',
    grey: '#808080', honeydew: '#f0fff0', hotpink: '#ff69b4', indianred: '#cd5c5c',
    indigo: '#4b0082', ivory: '#fffff0', khaki: '#f0e68c', lavender: '#e6e6fa',
    lavenderblush: '#fff0f5', lawngreen: '#7cfc00', lemonchiffon: '#fffacd', lightblue: '#add8e6',
    lightcoral: '#f08080', lightcyan: '#e0ffff', lightgoldenrodyellow: '#fafad2', lightgray: '#d3d3d3',
    lightgreen: '#90ee90', lightgrey: '#d3d3d3', lightpink: '#ffb6c1', lightsalmon: '#ffa07a',
    lightseagreen: '#20b2aa', lightskyblue: '#87cefa', lightslategray: '#778899', lightslategrey: '#778899',
    lightsteelblue: '#b0c4de', lightyellow: '#ffffe0', lime: '#00ff00', limegreen: '#32cd32',
    linen: '#faf0e6', magenta: '#ff00ff', maroon: '#800000', mediumaquamarine: '#66cdaa',
    mediumblue: '#0000cd', mediumorchid: '#ba55d3', mediumpurple: '#9370db', mediumseagreen: '#3cb371',
    mediumslateblue: '#7b68ee', mediumspringgreen: '#00fa9a', mediumturquoise: '#48d1cc', mediumvioletred: '#c71585',
    midnightblue: '#191970', mintcream: '#f5fffa', mistyrose: '#ffe4e1', moccasin: '#ffe4b5',
    navajowhite: '#ffdead', navy: '#000080', oldlace: '#fdf5e6', olive: '#808000',
    olivedrab: '#6b8e23', orange: '#ffa500', orangered: '#ff4500', orchid: '#da70d6',
    palegoldenrod: '#eee8aa', palegreen: '#98fb98', paleturquoise: '#afeeee', palevioletred: '#db7093',
    papayawhip: '#ffefd5', peachpuff: '#ffdab9', peru: '#cd853f', pink: '#ffc0cb',
    plum: '#dda0dd', powderblue: '#b0e0e6', purple: '#800080', rebeccapurple: '#663399',
    red: '#ff0000', rosybrown: '#bc8f8f', royalblue: '#4169e1', saddlebrown: '#8b4513',
    salmon: '#fa8072', sandybrown: '#f4a460', seagreen: '#2e8b57', seashell: '#fff5ee',
    sienna: '#a0522d', silver: '#c0c0c0', skyblue: '#87ceeb', slateblue: '#6a5acd',
    slategray: '#708090', slategrey: '#708090', snow: '#fffafa', springgreen: '#00ff7f',
    steelblue: '#4682b4', tan: '#d2b48c', teal: '#008080', thistle: '#d8bfd8',
    tomato: '#ff6347', turquoise: '#40e0d0', violet: '#ee82ee', wheat: '#f5deb3',
    white: '#ffffff', whitesmoke: '#f5f5f5', yellow: '#ffff00', yellowgreen: '#9acd32',
    // CSS system color defaults (light-mode assumptions when unstyled)
    canvas: '#ffffff', canvastext: '#000000', field: '#ffffff', fieldtext: '#000000',
    buttonface: '#f0f0f0', buttontext: '#000000', window: '#ffffff', windowtext: '#000000'
  };

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function clampByte(val) {
    return Math.round(clamp(val, 0, 255));
  }

  function parseAlpha(str) {
    if (str == null) return 1;
    const s = String(str).trim();
    if (s.endsWith('%')) {
      return clamp(parseFloat(s) / 100, 0, 1);
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? clamp(n, 0, 1) : 1;
  }

  function parseAngleDeg(str) {
    const s = String(str).trim().toLowerCase();
    const num = parseFloat(s);
    if (!Number.isFinite(num)) return 0;
    if (s.endsWith('rad')) return (num * 180) / Math.PI;
    if (s.endsWith('grad')) return num * 0.9;
    if (s.endsWith('turn')) return num * 360;
    return num;
  }

  function parseHexColor(hex) {
    const clean = hex.slice(1);
    if (clean.length === 3 || clean.length === 4) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      const a = clean.length === 4 ? parseInt(clean[3] + clean[3], 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    if (clean.length === 6 || clean.length === 8) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    return null;
  }

  function hslToRgb(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const sat = clamp(s, 0, 1);
    const light = clamp(l, 0, 1);
    if (sat === 0) {
      const v = clampByte(light * 255);
      return { r: v, g: v, b: v };
    }
    const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
    const p = 2 * light - q;
    const hk = hue / 360;
    const hue2rgb = (t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    return {
      r: clampByte(hue2rgb(hk + 1 / 3) * 255),
      g: clampByte(hue2rgb(hk) * 255),
      b: clampByte(hue2rgb(hk - 1 / 3) * 255)
    };
  }

  function rgbToHsl(r, g, b) {
    const rn = clamp(r, 0, 255) / 255;
    const gn = clamp(g, 0, 255) / 255;
    const bn = clamp(b, 0, 255) / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) {
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
      } else if (max === gn) {
        h = (bn - rn) / d + 2;
      } else {
        h = (rn - gn) / d + 4;
      }
      h *= 60;
    }
    return { h, s, l };
  }

  function linearToSrgbByte(c) {
    const clamped = clamp(c, 0, 1);
    const srgb =
      clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return clampByte(srgb * 255);
  }

  function oklabToRgb(L, a, b) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    return {
      r: linearToSrgbByte(rLin),
      g: linearToSrgbByte(gLin),
      b: linearToSrgbByte(bLin)
    };
  }

  function splitFunctionalArgs(body) {
    const parts = body.split('/');
    const mainPart = parts[0].trim();
    const alphaPart = parts.length > 1 ? parts[1].trim() : null;
    const tokens = mainPart.includes(',')
      ? mainPart.split(',').map((t) => t.trim())
      : mainPart.split(/\s+/).filter(Boolean);
    return { tokens, alphaPart };
  }

  function parseColor(str) {
    if (!str || typeof str !== 'string') return null;
    const raw = str.trim().toLowerCase();
    if (!raw) return null;

    if (raw === 'transparent') {
      return { r: 0, g: 0, b: 0, a: 0 };
    }
    if (
      raw === 'currentcolor' ||
      raw === 'inherit' ||
      raw === 'initial' ||
      raw === 'unset' ||
      raw === 'revert' ||
      raw === 'none'
    ) {
      return null;
    }

    if (NAMED_COLORS[raw]) {
      return parseHexColor(NAMED_COLORS[raw]);
    }

    if (raw.startsWith('#')) {
      return parseHexColor(raw);
    }

    const fnMatch = raw.match(/^([a-z-]+)\((.+)\)$/);
    if (!fnMatch) return null;

    const fn = fnMatch[1];
    const body = fnMatch[2];
    if (body.includes('var(')) return null;

    const { tokens, alphaPart } = splitFunctionalArgs(body);

    if (fn === 'rgb' || fn === 'rgba') {
      if (tokens.length < 3) return null;
      const parseChannel = (t) => {
        if (t.endsWith('%')) return clampByte((parseFloat(t) / 100) * 255);
        return clampByte(parseFloat(t));
      };
      const r = parseChannel(tokens[0]);
      const g = parseChannel(tokens[1]);
      const b = parseChannel(tokens[2]);
      if ([r, g, b].some(Number.isNaN)) return null;
      const a = alphaPart !== null ? parseAlpha(alphaPart) : tokens.length >= 4 ? parseAlpha(tokens[3]) : 1;
      return { r, g, b, a };
    }

    if (fn === 'hsl' || fn === 'hsla') {
      if (tokens.length < 3) return null;
      const h = parseAngleDeg(tokens[0]);
      const s = clamp(parseFloat(tokens[1]) / 100, 0, 1);
      const l = clamp(parseFloat(tokens[2]) / 100, 0, 1);
      if ([h, s, l].some(Number.isNaN)) return null;
      const rgb = hslToRgb(h, s, l);
      const a = alphaPart !== null ? parseAlpha(alphaPart) : tokens.length >= 4 ? parseAlpha(tokens[3]) : 1;
      return { r: rgb.r, g: rgb.g, b: rgb.b, a };
    }

    if (fn === 'oklab') {
      if (tokens.length < 3) return null;
      const L = tokens[0].endsWith('%') ? parseFloat(tokens[0]) / 100 : parseFloat(tokens[0]);
      const aCh = tokens[1].endsWith('%') ? (parseFloat(tokens[1]) / 100) * 0.4 : parseFloat(tokens[1]);
      const bCh = tokens[2].endsWith('%') ? (parseFloat(tokens[2]) / 100) * 0.4 : parseFloat(tokens[2]);
      if ([L, aCh, bCh].some(Number.isNaN)) return null;
      const rgb = oklabToRgb(L, aCh, bCh);
      const a = alphaPart !== null ? parseAlpha(alphaPart) : 1;
      return { r: rgb.r, g: rgb.g, b: rgb.b, a };
    }

    if (fn === 'oklch') {
      if (tokens.length < 3) return null;
      const L = tokens[0].endsWith('%') ? parseFloat(tokens[0]) / 100 : parseFloat(tokens[0]);
      const C = tokens[1].endsWith('%') ? (parseFloat(tokens[1]) / 100) * 0.4 : parseFloat(tokens[1]);
      const H = tokens[2] === 'none' ? 0 : parseAngleDeg(tokens[2]);
      if ([L, C, H].some(Number.isNaN)) return null;
      const rad = (H * Math.PI) / 180;
      const rgb = oklabToRgb(L, C * Math.cos(rad), C * Math.sin(rad));
      const a = alphaPart !== null ? parseAlpha(alphaPart) : 1;
      return { r: rgb.r, g: rgb.g, b: rgb.b, a };
    }

    return null;
  }

  function relativeLuminance(r, g, b) {
    const toLinear = (c) => {
      const s = clamp(c, 0, 255) / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  }

  function contrastRatio(rgb1, rgb2) {
    const l1 = relativeLuminance(rgb1.r, rgb1.g, rgb1.b);
    const l2 = relativeLuminance(rgb2.r, rgb2.g, rgb2.b);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function formatColor(rgb) {
    if (!rgb) return '';
    const r = clampByte(rgb.r);
    const g = clampByte(rgb.g);
    const b = clampByte(rgb.b);
    const a = rgb.a == null ? 1 : clamp(rgb.a, 0, 1);
    if (a >= 0.999) {
      const toHex = (n) => n.toString(16).padStart(2, '0');
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }
    const alphaRounded = Math.round(a * 1000) / 1000;
    return `rgba(${r}, ${g}, ${b}, ${alphaRounded})`;
  }

  function applyGlobalAdjustments(rgb, options) {
    const brightness = ((options && options.brightness) || 100) / 100;
    const contrast = ((options && options.contrast) || 100) / 100;
    const warmth = clamp(((options && options.warmth) || 0) / 100, 0, 0.5);

    let r = rgb.r;
    let g = rgb.g;
    let b = rgb.b;

    if (contrast !== 1) {
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
    }

    if (brightness !== 1) {
      r *= brightness;
      g *= brightness;
      b *= brightness;
    }

    if (warmth > 0) {
      // Gentle warm amber shift reducing blue light
      r = r * (1 + warmth * 0.06);
      g = g * (1 - warmth * 0.03);
      b = b * (1 - warmth * 0.24);
    }

    return {
      r: clampByte(r),
      g: clampByte(g),
      b: clampByte(b),
      a: rgb.a
    };
  }

  function getPreset(options) {
    const id = (options && options.preset) || 'obsidian';
    return THEME_PRESETS[id] || THEME_PRESETS.obsidian || {
      baseBg: '#14161a',
      surfaceBg: '#1c1f26',
      textPrimary: '#e6e9ef',
      textMuted: '#9aa4b2',
      borderColor: '#2d333d',
      tintHue: 220,
      tintSat: 0.14,
      baseLightness: 0.088
    };
  }

  function transformRgb(rgb, role, options) {
    if (!rgb) return null;
    if (rgb.a === 0) return { ...rgb };

    const preset = getPreset(options);
    const baseL = preset.baseLightness ?? 0.088;
    const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);

    let out = { ...rgb };

    if (role === 'bg') {
      if (lum > 0.58 && s < 0.22) {
        // Light neutral surface (#fff, #f8f9fa, #e5e7eb): map into dark preset range,
        // subtly distinguishing off-white cards from pure-white base canvas.
        const targetL = clamp(baseL + (1 - l) * 0.22, baseL, 0.20);
        const targetH = s < 0.06 ? preset.tintHue : h;
        const targetS = s < 0.06 ? preset.tintSat : Math.min(s * 0.65, 0.28);
        const mapped = hslToRgb(targetH, targetS, targetL);
        out = { ...mapped, a: rgb.a };
      } else if (lum > 0.42) {
        // Pastel / colored light backgrounds (warning yellow, info blue, etc.)
        const targetL = clamp(baseL + 0.06 + (1 - l) * 0.12, 0.12, 0.25);
        const targetS = clamp(s * 0.72, 0.12, 0.56);
        const mapped = hslToRgb(h, targetS, targetL);
        out = { ...mapped, a: rgb.a };
      } else if (lum > 0.16) {
        // Mid-tone surfaces & buttons: preserve vibrant accents, darken neutral grays
        if (s >= 0.32) {
          const targetL = clamp(l * 0.85, 0.24, 0.42);
          const mapped = hslToRgb(h, clamp(s * 0.92, 0.30, 0.85), targetL);
          out = { ...mapped, a: rgb.a };
        } else {
          const targetL = clamp(baseL + 0.08, 0.12, 0.22);
          const mapped = hslToRgb(h || preset.tintHue, Math.max(s * 0.6, preset.tintSat * 0.7), targetL);
          out = { ...mapped, a: rgb.a };
        }
      }
      // Already dark backgrounds (lum <= 0.16) remain dark!
    } else if (role === 'fg' || role === 'svg') {
      if (lum < 0.35) {
        if (s < 0.22) {
          // Dark neutral text (#000 -> ~0.90L, #6b7280 -> ~0.68L)
          const targetL = clamp(0.91 - l * 0.48, 0.64, 0.92);
          const mapped = hslToRgb(preset.tintHue, Math.min(preset.tintSat * 0.5, 0.08), targetL);
          out = { ...mapped, a: rgb.a };
        } else {
          // Colored dark links/text (e.g., #0969da, #b91c1c): boost lightness for AA contrast
          const targetL = clamp(Math.max(l + 0.32, 0.64), 0.62, 0.80);
          const mapped = hslToRgb(h, clamp(s * 0.95, 0.45, 0.92), targetL);
          out = { ...mapped, a: rgb.a };
        }
      } else if (lum < 0.52) {
        // Medium muted text (#777, #888) -> raise to readable secondary gray
        const targetL = clamp(Math.max(l + 0.18, 0.65), 0.62, 0.76);
        const mapped = hslToRgb(s < 0.15 ? preset.tintHue : h, s < 0.15 ? 0.06 : s, targetL);
        out = { ...mapped, a: rgb.a };
      }
      // Already light text (lum >= 0.52) stays light!
    } else if (role === 'border') {
      if (lum > 0.45) {
        const targetL = clamp(0.18 + (1 - l) * 0.18, 0.18, 0.32);
        const targetH = s < 0.08 ? preset.tintHue : h;
        const targetS = s < 0.08 ? preset.tintSat : Math.min(s * 0.6, 0.35);
        const mapped = hslToRgb(targetH, targetS, targetL);
        out = { ...mapped, a: rgb.a };
      } else if (lum < 0.05) {
        // Very black border (#000) lifted subtly so borders stay visible on dark surfaces
        const mapped = hslToRgb(preset.tintHue, preset.tintSat, 0.22);
        out = { ...mapped, a: rgb.a };
      }
    } else if (role === 'shadow') {
      if (lum > 0.35) {
        out = { r: 0, g: 0, b: 0, a: clamp(rgb.a * 0.55, 0.15, 0.65) };
      }
    }

    return applyGlobalAdjustments(out, options);
  }

  function transformColor(colorStr, role, options) {
    const parsed = parseColor(colorStr);
    if (!parsed) return null;
    if (parsed.a === 0) return 'transparent';
    const transformed = transformRgb(parsed, role, options);
    return formatColor(transformed);
  }

  function ensureTextContrast(fgRgb, bgRgb, minRatio) {
    const targetRatio = minRatio || 4.5;
    if (!fgRgb || !bgRgb) return fgRgb;
    if (contrastRatio(fgRgb, bgRgb) >= targetRatio) return fgRgb;

    const bgLum = relativeLuminance(bgRgb.r, bgRgb.g, bgRgb.b);
    const { h, s } = rgbToHsl(fgRgb.r, fgRgb.g, fgRgb.b);

    // On dark background, lighten text iteratively until WCAG target met
    if (bgLum < 0.35) {
      let low = 0.55;
      let high = 0.96;
      let best = hslToRgb(h, s, 0.92);
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) / 2;
        const candidate = hslToRgb(h, s, mid);
        if (contrastRatio(candidate, bgRgb) >= targetRatio) {
          best = candidate;
          high = mid;
        } else {
          low = mid;
        }
      }
      return { ...best, a: fgRgb.a };
    }

    // On light background (e.g. preserved light badge/button), darken text
    let low = 0.04;
    let high = 0.45;
    let best = hslToRgb(h, s, 0.08);
    for (let i = 0; i < 8; i++) {
      const mid = (low + high) / 2;
      const candidate = hslToRgb(h, s, mid);
      if (contrastRatio(candidate, bgRgb) >= targetRatio) {
        best = candidate;
        low = mid;
      } else {
        high = mid;
      }
    }
    return { ...best, a: fgRgb.a };
  }

  // Safely transforms color tokens in CSS property values while skipping url(...) and quotes.
  function transformColorsInCssValue(valueStr, role, options) {
    if (!valueStr || typeof valueStr !== 'string') return { changed: false, value: valueStr };

    const protectedSpans = [];
    // Protect url(...) and quoted strings from accidental color replacement
    const masked = valueStr.replace(/url\((?:[^)(]+|\((?:[^)(]+|\([^)(]*\))*\))*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gi, (match) => {
      const token = `__CSD_SPAN_${protectedSpans.length}__`;
      protectedSpans.push(match);
      return token;
    });

    let changed = false;

    // 1. Replace functional colors: rgb(), rgba(), hsl(), hsla(), oklch(), oklab()
    let updated = masked.replace(
      /\b(?:rgba?|hsla?|oklch|oklab)\([^()]*\)/gi,
      (match) => {
        const res = transformColor(match, role, options);
        if (res && res !== match) {
          changed = true;
          return res;
        }
        return match;
      }
    );

    // 2. Replace hex colors: #rgb, #rgba, #rrggbb, #rrggbbaa
    updated = updated.replace(
      /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g,
      (match) => {
        const res = transformColor(match, role, options);
        if (res && res.toLowerCase() !== match.toLowerCase()) {
          changed = true;
          return res;
        }
        return match;
      }
    );

    // 3. Replace standalone CSS named colors (boundary-safe, not hyphenated CSS identifiers)
    updated = updated.replace(
      /(?<![a-zA-Z0-9_-])([a-zA-Z]+)(?![a-zA-Z0-9_-])/g,
      (match) => {
        const lower = match.toLowerCase();
        if (!NAMED_COLORS[lower]) return match;
        const res = transformColor(lower, role, options);
        if (res) {
          changed = true;
          return res;
        }
        return match;
      }
    );

    if (!changed) {
      return { changed: false, value: valueStr };
    }

    const restored = updated.replace(/__CSD_SPAN_(\d+)__/g, (_, idx) => protectedSpans[Number(idx)]);
    return { changed: true, value: restored };
  }

  return {
    NAMED_COLORS,
    parseColor,
    rgbToHsl,
    hslToRgb,
    relativeLuminance,
    contrastRatio,
    formatColor,
    transformRgb,
    transformColor,
    ensureTextContrast,
    transformColorsInCssValue
  };
});
