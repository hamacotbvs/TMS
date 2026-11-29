const THEME_STORAGE_KEY = "HAMACO_THEME_CONFIG_V1";
const DEFAULT_THEME = {
    bgMain: "#f8fafc",
    menuBg: "#ffffff",
    menuText: "#334155",
    cardBg: "#ffffff",
    textColor: "#0f172a",
    accentColor: "#0082C8"
};

function layCauHinhGiaoDien() {
    try {
        const raw = localStorage.getItem(THEME_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_THEME };
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_THEME, ...(parsed || {}) };
    } catch {
        return { ...DEFAULT_THEME };
    }
}

function luuCauHinhGiaoDien(cfg) {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(cfg));
    } catch (err) {
        console.warn("Không lưu được cấu hình giao diện:", err);
    }
}

function timMucHomeTrenMenu() {
    const homeItem = document.querySelector('.MENU-DUOI .MENU-item[data-tab="home"]');
    if (homeItem) return homeItem;

    const candidates = Array.from(document.querySelectorAll(".MENU-DUOI .MENU-item, nav a, nav button, nav div"));
    for (const el of candidates) {
        if (!el || el.id === "hamacoThemeFab" || el.id === "hamacoThemePanel") continue;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toUpperCase();
        if (txt === "HOME") return el;
    }
    return null;
}

export function apDungGiaoDien(cfg = layCauHinhGiaoDien()) {
    const c = { ...DEFAULT_THEME, ...(cfg || {}) };

    let styleTag = document.getElementById("hamacoDynamicThemeStyle");
    if (!styleTag) {
        styleTag = document.createElement("style");
        styleTag.id = "hamacoDynamicThemeStyle";
        document.head.appendChild(styleTag);
    }

    styleTag.textContent = `
        :root {
            --hamaco-bg-main: ${c.bgMain};
            --hamaco-menu-bg: ${c.menuBg};
            --hamaco-menu-text: ${c.menuText};
            --hamaco-card-bg: ${c.cardBg};
            --hamaco-text-color: ${c.textColor};
            --hamaco-accent: ${c.accentColor};
        }

        body.hamaco-custom-theme,
        body.hamaco-custom-theme .KHUNG-CAC-TAB,
        body.hamaco-custom-theme .trang-content,
        body.hamaco-custom-theme .KHUNG-TAO-KHOANG-CACH-VIEN-DT {
            background-color: var(--hamaco-bg-main) !important;
            color: var(--hamaco-text-color) !important;
        }

        body.hamaco-custom-theme .MENU-DUOI,
        body.hamaco-custom-theme .thanh-tab-menu-tren {
            background-color: var(--hamaco-menu-bg) !important;
            color: var(--hamaco-menu-text) !important;
        }

        body.hamaco-custom-theme .MENU-DUOI .MENU-item,
        body.hamaco-custom-theme .thanh-tab-menu-tren .nut-tab-tren {
            color: var(--hamaco-menu-text) !important;
        }

        body.hamaco-custom-theme .MENU-DUOI .MENU-item.active,
        body.hamaco-custom-theme .thanh-tab-menu-tren .nut-tab-tren.active {
            color: var(--hamaco-accent) !important;
            border-bottom-color: var(--hamaco-accent) !important;
        }

        body.hamaco-custom-theme .KHUNG-CON-TRONG-TAB,
        body.hamaco-custom-theme .the-phi-tinh-item,
        body.hamaco-custom-theme .modal-content {
            background-color: var(--hamaco-card-bg) !important;
        }

        #hamacoThemeFab {
            position: static !important;
            top: auto !important;
            right: auto !important;
            bottom: auto !important;
            left: auto !important;
            transform: none !important;
            width: auto !important;
            height: auto !important;
            min-width: 0 !important;
            min-height: 0 !important;
            margin: 4px 0 0 0 !important;
            padding: 2px 7px !important;
            background: var(--hamaco-accent, #0082C8) !important;
            color: #ffffff !important;
            border: none !important;
            border-radius: 999px !important;
            font-size: 9.5px !important;
            font-weight: 700 !important;
            font-family: "Roboto", Arial, sans-serif !important;
            box-shadow: none !important;
            cursor: pointer !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 3px !important;
            white-space: nowrap !important;
            line-height: 1.2 !important;
            z-index: 2 !important;
        }
        #hamacoThemeFab.hamaco-fab-floating {
            position: fixed !important;
            left: 10px !important;
            bottom: 64px !important;
            padding: 5px 10px !important;
            font-size: 10.5px !important;
            box-shadow: 0 2px 8px rgba(15, 23, 42, 0.22) !important;
            z-index: 99998 !important;
        }
        #hamacoThemeFab:hover {
            filter: brightness(0.95);
        }

        #hamacoThemePanel {
            position: fixed;
            left: 12px;
            bottom: 74px;
            z-index: 99999;
            width: 278px;
            background: #ffffff;
            color: #0f172a;
            border: 1px solid #cbd5e1;
            border-radius: 10px;
            box-shadow: 0 12px 28px rgba(15, 23, 42, 0.22);
            padding: 12px;
            font-family: "Roboto", Arial, sans-serif;
            font-size: 12px;
            display: none;
        }
        #hamacoThemePanel.open {
            display: block;
        }
        .hamaco-theme-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 8px;
            gap: 8px;
        }
        .hamaco-theme-row label {
            font-weight: 600;
            color: #1e293b;
            flex: 1;
        }
        .hamaco-theme-row input[type="color"] {
            width: 42px;
            height: 26px;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            padding: 0;
            background: transparent;
            cursor: pointer;
        }
        .hamaco-theme-actions {
            display: flex;
            gap: 6px;
            margin-top: 10px;
        }
        .hamaco-theme-actions button {
            flex: 1;
            padding: 6px 8px;
            border-radius: 6px;
            font-size: 11.5px;
            font-weight: 700;
            cursor: pointer;
            border: 1px solid #cbd5e1;
        }
        @media print {
            #hamacoThemeFab,
            #hamacoThemePanel {
                display: none !important;
            }
        }
    `;

    document.body.classList.add("hamaco-custom-theme");
}

function datNutVaoMenuHome(fab, panel) {
    const homeEl = timMucHomeTrenMenu();
    if (homeEl) {
        fab.classList.remove("hamaco-fab-floating");
        if (fab.parentElement !== homeEl) {
            homeEl.appendChild(fab);
        }

        const menuNav = document.querySelector(".MENU-DUOI");
        const navHeight = menuNav ? menuNav.getBoundingClientRect().height : 56;
        if (panel) {
            panel.style.left = "12px";
            panel.style.bottom = `${Math.round(navHeight + 12)}px`;
        }
    } else {
        fab.classList.add("hamaco-fab-floating");
        if (fab.parentElement !== document.body) {
            document.body.appendChild(fab);
        }
        if (panel) {
            panel.style.left = "12px";
            panel.style.bottom = "108px";
        }
    }
}

export function khoiTaoBoDoiGiaoDien() {
    const cauHinhHienTai = layCauHinhGiaoDien();
    apDungGiaoDien(cauHinhHienTai);

    if (document.getElementById("hamacoThemeFab")) {
        datNutVaoMenuHome(
            document.getElementById("hamacoThemeFab"),
            document.getElementById("hamacoThemePanel")
        );
        return;
    }

    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "hamacoThemeFab";
    fab.innerHTML = `🎨 Giao diện`;

    const panel = document.createElement("div");
    panel.id = "hamacoThemePanel";
    panel.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:6px; border-bottom:1px solid #e2e8f0;">
            <strong style="font-size:13px;">Tùy chỉnh giao diện</strong>
            <button type="button" id="hamacoCloseThemePanel" style="background:none; border:none; font-size:15px; cursor:pointer; color:#64748b; line-height:1;">✕</button>
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgBgMain">Màu nền trang</label>
            <input type="color" id="cfgBgMain" value="${cauHinhHienTai.bgMain}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgMenuBg">Màu menu</label>
            <input type="color" id="cfgMenuBg" value="${cauHinhHienTai.menuBg}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgMenuText">Màu chữ menu</label>
            <input type="color" id="cfgMenuText" value="${cauHinhHienTai.menuText}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgCardBg">Màu nền khung</label>
            <input type="color" id="cfgCardBg" value="${cauHinhHienTai.cardBg}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgTextColor">Màu chữ chính</label>
            <input type="color" id="cfgTextColor" value="${cauHinhHienTai.textColor}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgAccentColor">Màu nút / điểm nhấn</label>
            <input type="color" id="cfgAccentColor" value="${cauHinhHienTai.accentColor}">
        </div>

        <div class="hamaco-theme-actions">
            <button type="button" id="hamacoResetThemeBtn" style="background:#f1f5f9; color:#334155;">Mặc định</button>
            <button type="button" id="hamacoSaveThemeBtn" style="background:#0082C8; color:#ffffff; border-color:#0082C8;">Lưu màu</button>
        </div>
    `;

    document.body.appendChild(panel);
    document.body.appendChild(fab);
    datNutVaoMenuHome(fab, panel);

    setTimeout(() => datNutVaoMenuHome(fab, panel), 300);
    window.addEventListener("resize", () => datNutVaoMenuHome(fab, panel));

    const layGiaTriTuPanel = () => ({
        bgMain: document.getElementById("cfgBgMain")?.value || DEFAULT_THEME.bgMain,
        menuBg: document.getElementById("cfgMenuBg")?.value || DEFAULT_THEME.menuBg,
        menuText: document.getElementById("cfgMenuText")?.value || DEFAULT_THEME.menuText,
        cardBg: document.getElementById("cfgCardBg")?.value || DEFAULT_THEME.cardBg,
        textColor: document.getElementById("cfgTextColor")?.value || DEFAULT_THEME.textColor,
        accentColor: document.getElementById("cfgAccentColor")?.value || DEFAULT_THEME.accentColor
    });

    fab.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        datNutVaoMenuHome(fab, panel);
        panel.classList.toggle("open");
    });

    document.getElementById("hamacoCloseThemePanel")?.addEventListener("click", () => {
        panel.classList.remove("open");
    });

    ["cfgBgMain", "cfgMenuBg", "cfgMenuText", "cfgCardBg", "cfgTextColor", "cfgAccentColor"].forEach((id) => {
        document.getElementById(id)?.addEventListener("input", () => {
            apDungGiaoDien(layGiaTriTuPanel());
        });
    });

    document.getElementById("hamacoSaveThemeBtn")?.addEventListener("click", () => {
        const moi = layGiaTriTuPanel();
        luuCauHinhGiaoDien(moi);
        apDungGiaoDien(moi);
        panel.classList.remove("open");
    });

    document.getElementById("hamacoResetThemeBtn")?.addEventListener("click", () => {
        luuCauHinhGiaoDien(DEFAULT_THEME);
        apDungGiaoDien(DEFAULT_THEME);
        const mapInputs = {
            cfgBgMain: DEFAULT_THEME.bgMain,
            cfgMenuBg: DEFAULT_THEME.menuBg,
            cfgMenuText: DEFAULT_THEME.menuText,
            cfgCardBg: DEFAULT_THEME.cardBg,
            cfgTextColor: DEFAULT_THEME.textColor,
            cfgAccentColor: DEFAULT_THEME.accentColor
        };
        Object.entries(mapInputs).forEach(([id, val]) => {
            const el = document.getElementById(id);
            if (el) el.value = val;
        });
    });
}

window.apDungGiaoDien = apDungGiaoDien;
window.khoiTaoBoDoiGiaoDien = khoiTaoBoDoiGiaoDien;

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", khoiTaoBoDoiGiaoDien, { once: true });
} else {
    khoiTaoBoDoiGiaoDien();
}
