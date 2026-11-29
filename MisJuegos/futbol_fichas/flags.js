// ============================================================================
// FÚTBOL FICHAS - BANDERAS VECTORIALES, FOTOS RECORTADAS Y CACHÉ DE FICHAS
// ============================================================================
(function (global) {
    'use strict';

    function drawStar(ctx, cx, cy, outerR, innerR, points, rot) {
        const step = Math.PI / points;
        const start = rot !== undefined ? rot : -Math.PI / 2;
        ctx.beginPath();
        for (let i = 0; i < points * 2; i++) {
            const r = i % 2 === 0 ? outerR : innerR;
            const a = start + i * step;
            const x = cx + Math.cos(a) * r;
            const y = cy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
    }

    function drawHStripes(ctx, s, colors) {
        const h = s / colors.length;
        for (let i = 0; i < colors.length; i++) {
            ctx.fillStyle = colors[i];
            ctx.fillRect(0, i * h, s, h + 0.5);
        }
    }

    function drawVStripes(ctx, s, colors) {
        const w = s / colors.length;
        for (let i = 0; i < colors.length; i++) {
            ctx.fillStyle = colors[i];
            ctx.fillRect(i * w, 0, w + 0.5, s);
        }
    }

    const COUNTRIES = [
        {
            id: 'AR', name: 'Argentina', short: 'ARG', color: '#38bdf8', secondary: '#ffffff',
            draw(ctx, s) {
                drawHStripes(ctx, s, ['#55b5e8', '#ffffff', '#55b5e8']);
                ctx.fillStyle = '#f5b700';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.5, s * 0.115, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#c27803';
                ctx.lineWidth = Math.max(1, s * 0.02);
                ctx.stroke();
            }
        },
        {
            id: 'BR', name: 'Brasil', short: 'BRA', color: '#22c55e', secondary: '#facc15',
            draw(ctx, s) {
                ctx.fillStyle = '#009c3b';
                ctx.fillRect(0, 0, s, s);
                ctx.fillStyle = '#ffdf00';
                ctx.beginPath();
                ctx.moveTo(s * 0.5, s * 0.14);
                ctx.lineTo(s * 0.88, s * 0.5);
                ctx.lineTo(s * 0.5, s * 0.86);
                ctx.lineTo(s * 0.12, s * 0.5);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#002776';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.5, s * 0.18, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = Math.max(1.5, s * 0.04);
                ctx.beginPath();
                ctx.arc(s * 0.48, s * 0.62, s * 0.22, -Math.PI * 0.72, -Math.PI * 0.22);
                ctx.stroke();
            }
        },
        {
            id: 'CL', name: 'Chile', short: 'CHI', color: '#ef4444', secondary: '#1d4ed8',
            draw(ctx, s) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, s, s * 0.5);
                ctx.fillStyle = '#d52b1e';
                ctx.fillRect(0, s * 0.5, s, s * 0.5);
                ctx.fillStyle = '#0039a6';
                ctx.fillRect(0, 0, s * 0.46, s * 0.52);
                ctx.fillStyle = '#ffffff';
                drawStar(ctx, s * 0.24, s * 0.26, s * 0.12, s * 0.048, 5);
            }
        },
        {
            id: 'ES', name: 'España', short: 'ESP', color: '#dc2626', secondary: '#facc15',
            draw(ctx, s) {
                ctx.fillStyle = '#aa151b';
                ctx.fillRect(0, 0, s, s * 0.26);
                ctx.fillRect(0, s * 0.74, s, s * 0.26);
                ctx.fillStyle = '#f1bf00';
                ctx.fillRect(0, s * 0.26, s, s * 0.48);
                // Escudo estilizado
                ctx.fillStyle = '#b91c1c';
                ctx.fillRect(s * 0.24, s * 0.36, s * 0.18, s * 0.24);
                ctx.fillStyle = '#f59e0b';
                ctx.fillRect(s * 0.26, s * 0.31, s * 0.14, s * 0.05);
            }
        },
        {
            id: 'MX', name: 'México', short: 'MEX', color: '#16a34a', secondary: '#dc2626',
            draw(ctx, s) {
                drawVStripes(ctx, s, ['#006847', '#ffffff', '#ce1126']);
                ctx.fillStyle = '#8b5a2b';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.5, s * 0.105, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#15803d';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.54, s * 0.06, 0, Math.PI);
                ctx.fill();
            }
        },
        {
            id: 'CO', name: 'Colombia', short: 'COL', color: '#eab308', secondary: '#1d4ed8',
            draw(ctx, s) {
                ctx.fillStyle = '#fcd116';
                ctx.fillRect(0, 0, s, s * 0.5);
                ctx.fillStyle = '#003893';
                ctx.fillRect(0, s * 0.5, s, s * 0.25);
                ctx.fillStyle = '#ce1126';
                ctx.fillRect(0, s * 0.75, s, s * 0.25);
            }
        },
        {
            id: 'UY', name: 'Uruguay', short: 'URU', color: '#38bdf8', secondary: '#ffffff',
            draw(ctx, s) {
                const stripes = ['#ffffff', '#0038a8', '#ffffff', '#0038a8', '#ffffff', '#0038a8', '#ffffff'];
                drawHStripes(ctx, s, stripes);
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, s * 0.48, s * 0.48);
                ctx.fillStyle = '#fcd116';
                ctx.beginPath();
                ctx.arc(s * 0.24, s * 0.24, s * 0.11, 0, Math.PI * 2);
                ctx.fill();
            }
        },
        {
            id: 'PE', name: 'Perú', short: 'PER', color: '#ef4444', secondary: '#ffffff',
            draw(ctx, s) {
                drawVStripes(ctx, s, ['#d91023', '#ffffff', '#d91023']);
            }
        },
        {
            id: 'FR', name: 'Francia', short: 'FRA', color: '#2563eb', secondary: '#ef4444',
            draw(ctx, s) {
                drawVStripes(ctx, s, ['#0055a4', '#ffffff', '#ef4135']);
            }
        },
        {
            id: 'DE', name: 'Alemania', short: 'GER', color: '#f59e0b', secondary: '#111827',
            draw(ctx, s) {
                drawHStripes(ctx, s, ['#111827', '#dd0000', '#ffce00']);
            }
        },
        {
            id: 'IT', name: 'Italia', short: 'ITA', color: '#16a34a', secondary: '#ffffff',
            draw(ctx, s) {
                drawVStripes(ctx, s, ['#009246', '#ffffff', '#ce2b37']);
            }
        },
        {
            id: 'PT', name: 'Portugal', short: 'POR', color: '#dc2626', secondary: '#16a34a',
            draw(ctx, s) {
                ctx.fillStyle = '#006600';
                ctx.fillRect(0, 0, s * 0.4, s);
                ctx.fillStyle = '#ff0000';
                ctx.fillRect(s * 0.4, 0, s * 0.6, s);
                ctx.fillStyle = '#facc15';
                ctx.beginPath();
                ctx.arc(s * 0.4, s * 0.5, s * 0.14, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#dc2626';
                ctx.fillRect(s * 0.34, s * 0.43, s * 0.12, s * 0.14);
            }
        },
        {
            id: 'EN', name: 'Inglaterra', short: 'ENG', color: '#f87171', secondary: '#ffffff',
            draw(ctx, s) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, s, s);
                ctx.fillStyle = '#ce1124';
                ctx.fillRect(s * 0.41, 0, s * 0.18, s);
                ctx.fillRect(0, s * 0.41, s, s * 0.18);
            }
        },
        {
            id: 'US', name: 'EE.UU.', short: 'USA', color: '#3b82f6', secondary: '#ef4444',
            draw(ctx, s) {
                for (let i = 0; i < 7; i++) {
                    ctx.fillStyle = i % 2 === 0 ? '#b22234' : '#ffffff';
                    ctx.fillRect(0, (i * s) / 7, s, s / 7 + 0.5);
                }
                ctx.fillStyle = '#3c3b6e';
                ctx.fillRect(0, 0, s * 0.5, s * 0.54);
                ctx.fillStyle = '#ffffff';
                for (let r = 0; r < 3; r++) {
                    for (let c = 0; c < 3; c++) {
                        ctx.beginPath();
                        ctx.arc(s * (0.1 + c * 0.15), s * (0.11 + r * 0.15), s * 0.032, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
        },
        {
            id: 'NL', name: 'Países Bajos', short: 'NED', color: '#f97316', secondary: '#2563eb',
            draw(ctx, s) {
                drawHStripes(ctx, s, ['#ae1c28', '#ffffff', '#21468b']);
            }
        },
        {
            id: 'JP', name: 'Japón', short: 'JPN', color: '#ef4444', secondary: '#ffffff',
            draw(ctx, s) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, s, s);
                ctx.fillStyle = '#bc002d';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.5, s * 0.24, 0, Math.PI * 2);
                ctx.fill();
            }
        },
        {
            id: 'KR', name: 'Corea del Sur', short: 'KOR', color: '#3b82f6', secondary: '#ef4444',
            draw(ctx, s) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, s, s);
                ctx.fillStyle = '#cd2e3a';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.5, s * 0.22, Math.PI, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#0047a0';
                ctx.beginPath();
                ctx.arc(s * 0.5, s * 0.5, s * 0.22, 0, Math.PI);
                ctx.fill();
                ctx.fillStyle = '#111827';
                ctx.fillRect(s * 0.14, s * 0.2, s * 0.14, s * 0.045);
                ctx.fillRect(s * 0.72, s * 0.2, s * 0.14, s * 0.045);
                ctx.fillRect(s * 0.14, s * 0.75, s * 0.14, s * 0.045);
                ctx.fillRect(s * 0.72, s * 0.75, s * 0.14, s * 0.045);
            }
        },
        {
            id: 'HR', name: 'Croacia', short: 'CRO', color: '#ef4444', secondary: '#2563eb',
            draw(ctx, s) {
                drawHStripes(ctx, s, ['#ff0000', '#ffffff', '#171796']);
                const cell = s * 0.09;
                const ox = s * 0.365;
                const oy = s * 0.34;
                for (let r = 0; r < 3; r++) {
                    for (let c = 0; c < 3; c++) {
                        ctx.fillStyle = (r + c) % 2 === 0 ? '#ef4444' : '#ffffff';
                        ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
                    }
                }
            }
        },
        {
            id: 'MA', name: 'Marruecos', short: 'MAR', color: '#dc2626', secondary: '#16a34a',
            draw(ctx, s) {
                ctx.fillStyle = '#c1272d';
                ctx.fillRect(0, 0, s, s);
                ctx.strokeStyle = '#006233';
                ctx.lineWidth = Math.max(2, s * 0.045);
                ctx.beginPath();
                const cx = s * 0.5, cy = s * 0.52, r = s * 0.2;
                for (let i = 0; i < 5; i++) {
                    const a = -Math.PI / 2 + i * ((Math.PI * 4) / 5);
                    const x = cx + Math.cos(a) * r;
                    const y = cy + Math.sin(a) * r;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.closePath();
                ctx.stroke();
            }
        },
        {
            id: 'BE', name: 'Bélgica', short: 'BEL', color: '#facc15', secondary: '#dc2626',
            draw(ctx, s) {
                drawVStripes(ctx, s, ['#111827', '#fae042', '#ed2939']);
            }
        }
    ];

    const COUNTRY_MAP = {};
    COUNTRIES.forEach(c => { COUNTRY_MAP[c.id] = c; });

    function getCountryById(id) {
        return COUNTRY_MAP[id] || COUNTRIES[0];
    }

    // Caché de emblemas circulares ya recortados (128x128)
    const emblemCache = new Map();
    const SPRITE_SIZE = 128;

    function createCircleCanvas() {
        const c = document.createElement('canvas');
        c.width = SPRITE_SIZE;
        c.height = SPRITE_SIZE;
        return c;
    }

    function drawCountryToCircleCanvas(country) {
        const c = createCircleCanvas();
        const cx = c.getContext('2d');
        cx.save();
        cx.beginPath();
        cx.arc(SPRITE_SIZE / 2, SPRITE_SIZE / 2, SPRITE_SIZE / 2, 0, Math.PI * 2);
        cx.clip();
        country.draw(cx, SPRITE_SIZE);
        cx.restore();
        return c;
    }

    function getEmblemCanvas(style, onReady) {
        if (!style || style.type !== 'photo' || !style.dataUrl) {
            const code = (style && style.code) ? style.code : 'AR';
            const key = 'C:' + code;
            if (!emblemCache.has(key)) {
                emblemCache.set(key, drawCountryToCircleCanvas(getCountryById(code)));
            }
            return emblemCache.get(key);
        }

        const key = 'P:' + style.dataUrl;
        const existing = emblemCache.get(key);
        if (existing && existing.__loaded) {
            return existing;
        }
        if (existing) {
            if (typeof onReady === 'function') existing.__callbacks.push(onReady);
            return existing;
        }

        const c = createCircleCanvas();
        const cx = c.getContext('2d');
        // Placeholder inicial mientras carga el dataUrl
        cx.fillStyle = style.color || '#334155';
        cx.beginPath();
        cx.arc(SPRITE_SIZE / 2, SPRITE_SIZE / 2, SPRITE_SIZE / 2, 0, Math.PI * 2);
        cx.fill();

        c.__loaded = false;
        c.__callbacks = typeof onReady === 'function' ? [onReady] : [];
        emblemCache.set(key, c);

        const img = new Image();
        img.onload = function () {
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) * 0.5;
            const sy = (img.height - side) * 0.5;
            cx.clearRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
            cx.save();
            cx.beginPath();
            cx.arc(SPRITE_SIZE / 2, SPRITE_SIZE / 2, SPRITE_SIZE / 2, 0, Math.PI * 2);
            cx.clip();
            cx.drawImage(img, sx, sy, side, side, 0, 0, SPRITE_SIZE, SPRITE_SIZE);
            cx.restore();
            c.__loaded = true;
            const cbs = c.__callbacks.slice();
            c.__callbacks.length = 0;
            cbs.forEach(fn => { try { fn(); } catch (e) { } });
        };
        img.src = style.dataUrl;
        return c;
    }

    function compressPhotoFile(file, callback) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (ev) {
            const img = new Image();
            img.onload = function () {
                const side = Math.min(img.width, img.height);
                const sx = (img.width - side) * 0.5;
                const sy = (img.height - side) * 0.5;

                const out = document.createElement('canvas');
                out.width = 128;
                out.height = 128;
                const ox = out.getContext('2d');
                ox.fillStyle = '#0f172a';
                ox.fillRect(0, 0, 128, 128);
                ox.drawImage(img, sx, sy, side, side, 0, 0, 128, 128);

                const dataUrl = out.toDataURL('image/jpeg', 0.76);
                if (typeof callback === 'function') callback(dataUrl);
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }

    function shadeHex(hex, amount) {
        if (!hex || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return '#1e293b';
        let full = hex;
        if (hex.length === 4) {
            full = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
        }
        let r = parseInt(full.slice(1, 3), 16);
        let g = parseInt(full.slice(3, 5), 16);
        let b = parseInt(full.slice(5, 7), 16);
        r = Math.max(0, Math.min(255, Math.round(r + amount)));
        g = Math.max(0, Math.min(255, Math.round(g + amount)));
        b = Math.max(0, Math.min(255, Math.round(b + amount)));
        return '#' + r.toString(16).padStart(2, '0') + g.toString(16).padStart(2, '0') + b.toString(16).padStart(2, '0');
    }

    /**
     * Dibuja la ficha 3D tipo chapa centrada en (0, 0) en el contexto dado.
     */
    function drawTokenEmblem(ctx, style, radius, onReady) {
        const ringColor = (style && style.color) ? style.color : '#38bdf8';
        const innerR = radius * 0.76;

        // 1. Base biselada / aro exterior de chapa
        const rimGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
        rimGrad.addColorStop(0, shadeHex(ringColor, 38));
        rimGrad.addColorStop(0.5, ringColor);
        rimGrad.addColorStop(1, shadeHex(ringColor, -55));

        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();

        // Muescas sutiles tipo tapa/chapa en el borde exterior
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = Math.max(1.5, radius * 0.05);
        ctx.beginPath();
        ctx.arc(0, 0, radius - ctx.lineWidth * 0.5, -Math.PI * 0.88, -Math.PI * 0.12);
        ctx.stroke();

        // Borde exterior oscuro fino para contraste sobre el césped
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.lineWidth = Math.max(1.5, radius * 0.055);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();

        // 2. Bandera o foto recortada en círculo
        const sprite = getEmblemCanvas(style, onReady);
        ctx.drawImage(sprite, -innerR, -innerR, innerR * 2, innerR * 2);

        // 3. Anillo blanco fino separador
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(1.4, radius * 0.05);
        ctx.beginPath();
        ctx.arc(0, 0, innerR, 0, Math.PI * 2);
        ctx.stroke();

        // 4. Brillo de cúpula acristalada (acabado 3D alta calidad)
        const gloss = ctx.createRadialGradient(
            -radius * 0.3, -radius * 0.32, radius * 0.05,
            0, 0, radius * 0.95
        );
        gloss.addColorStop(0, 'rgba(255, 255, 255, 0.38)');
        gloss.addColorStop(0.42, 'rgba(255, 255, 255, 0.08)');
        gloss.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
        ctx.fillStyle = gloss;
        ctx.beginPath();
        ctx.arc(0, 0, innerR, 0, Math.PI * 2);
        ctx.fill();
    }

    global.FutbolFlags = {
        COUNTRIES,
        getCountryById,
        getEmblemCanvas,
        compressPhotoFile,
        drawTokenEmblem,
        shadeHex
    };
})(window);
