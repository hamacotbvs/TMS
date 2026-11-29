const THEME_STORAGE_KEY = "HAMACO_THEME_CONFIG_V1";
const DEFAULT_THEME = {
    enabled: false,
    bgMain: "",
    menuBg: "",
    menuText: "",
    cardBg: "",
    textColor: "",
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

function timMucVanChuyenTrenMenu() {
    const vcItem = document.querySelector('.MENU-DUOI .MENU-item[data-tab="van-chuyen"]');
    if (vcItem) return vcItem;

    const candidates = Array.from(document.querySelectorAll(".MENU-DUOI .MENU-item, nav a, nav button, nav div"));
    for (const el of candidates) {
        if (!el || el.id === "hamacoThemeFab" || el.id === "hamacoThemePanel") continue;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toUpperCase();
        if (txt.includes("VẬN CHUYỂN") || txt.includes("VAN CHUYEN")) return el;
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

    const customRules = c.enabled ? `
        :root {
            --hamaco-bg-main: ${c.bgMain || "transparent"};
            --hamaco-menu-bg: ${c.menuBg || "transparent"};
            --hamaco-menu-text: ${c.menuText || "inherit"};
            --hamaco-card-bg: ${c.cardBg || "transparent"};
            --hamaco-text-color: ${c.textColor || "inherit"};
            --hamaco-accent: ${c.accentColor || "#0082C8"};
        }

        ${c.bgMain ? `
        body.hamaco-custom-theme,
        body.hamaco-custom-theme .KHUNG-CAC-TAB,
        body.hamaco-custom-theme .trang-content,
        body.hamaco-custom-theme .KHUNG-TAO-KHOANG-CACH-VIEN-DT {
            background-color: var(--hamaco-bg-main) !important;
        }` : ""}

        ${c.textColor ? `
        body.hamaco-custom-theme,
        body.hamaco-custom-theme .KHUNG-CAC-TAB,
        body.hamaco-custom-theme .trang-content,
        body.hamaco-custom-theme .KHUNG-TAO-KHOANG-CACH-VIEN-DT {
            color: var(--hamaco-text-color) !important;
        }` : ""}

        ${c.menuBg ? `
        body.hamaco-custom-theme .MENU-DUOI,
        body.hamaco-custom-theme .thanh-tab-menu-tren {
            background-color: var(--hamaco-menu-bg) !important;
        }` : ""}

        ${c.menuText ? `
        body.hamaco-custom-theme .MENU-DUOI .MENU-item,
        body.hamaco-custom-theme .thanh-tab-menu-tren .nut-tab-tren {
            color: var(--hamaco-menu-text) !important;
        }` : ""}

        ${c.cardBg ? `
        body.hamaco-custom-theme .KHUNG-CON-TRONG-TAB,
        body.hamaco-custom-theme .the-phi-tinh-item,
        body.hamaco-custom-theme .modal-content {
            background-color: var(--hamaco-card-bg) !important;
        }` : ""}
    ` : "";

    styleTag.textContent = `
        ${customRules}

        .MENU-DUOI .MENU-item[data-tab="van-chuyen"] {
            position: relative !important;
        }

        #hamacoThemeFab {
            position: absolute !important;
            top: -3px !important;
            right: 8px !important;
            bottom: auto !important;
            left: auto !important;
            transform: none !important;
            width: 17px !important;
            height: 17px !important;
            min-width: 17px !important;
            min-height: 17px !important;
            padding: 0 !important;
            margin: 0 !important;
            background: rgba(255, 255, 255, 0.92) !important;
            border: 1px solid #cbd5e1 !important;
            border-radius: 50% !important;
            font-size: 9.5px !important;
            line-height: 1 !important;
            box-shadow: 0 1px 3px rgba(15, 23, 42, 0.18) !important;
            cursor: pointer !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            opacity: 0.92;
            z-index: 20 !important;
        }
        #hamacoThemeFab:hover {
            opacity: 1;
            transform: scale(1.1) !important;
        }
        #hamacoThemeFab.hamaco-fab-floating {
            position: fixed !important;
            right: 12px !important;
            bottom: 64px !important;
            top: auto !important;
            left: auto !important;
            width: 22px !important;
            height: 22px !important;
            z-index: 99998 !important;
        }

        #hamacoThemePanel {
            position: fixed;
            right: 12px;
            bottom: 72px;
            z-index: 99999;
            width: 274px;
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
            width: 40px;
            height: 24px;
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

    document.body.classList.toggle("hamaco-custom-theme", Boolean(c.enabled));
}

function datNutTrenMenuVanChuyen(fab, panel) {
    const vcEl = timMucVanChuyenTrenMenu();
    if (vcEl) {
        fab.classList.remove("hamaco-fab-floating");
        if (fab.parentElement !== vcEl) {
            vcEl.appendChild(fab);
        }

        const menuNav = document.querySelector(".MENU-DUOI");
        const navHeight = menuNav ? menuNav.getBoundingClientRect().height : 56;
        if (panel) {
            panel.style.left = "auto";
            panel.style.right = "12px";
            panel.style.bottom = `${Math.round(navHeight + 12)}px`;
        }
    } else {
        fab.classList.add("hamaco-fab-floating");
        if (fab.parentElement !== document.body) {
            document.body.appendChild(fab);
        }
        if (panel) {
            panel.style.left = "auto";
            panel.style.right = "12px";
            panel.style.bottom = "104px";
        }
    }
}

export function khoiTaoBoDoiGiaoDien() {
    const cauHinhHienTai = layCauHinhGiaoDien();
    apDungGiaoDien(cauHinhHienTai);

    if (document.getElementById("hamacoThemeFab")) {
        datNutTrenMenuVanChuyen(
            document.getElementById("hamacoThemeFab"),
            document.getElementById("hamacoThemePanel")
        );
        return;
    }

    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "hamacoThemeFab";
    fab.title = "Tùy chỉnh giao diện";
    fab.setAttribute("aria-label", "Tùy chỉnh giao diện");
    fab.textContent = "🎨";

    const panel = document.createElement("div");
    panel.id = "hamacoThemePanel";
    panel.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:6px; border-bottom:1px solid #e2e8f0;">
            <strong style="font-size:13px;">Tùy chỉnh giao diện</strong>
            <button type="button" id="hamacoCloseThemePanel" style="background:none; border:none; font-size:15px; cursor:pointer; color:#64748b; line-height:1;">✕</button>
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgBgMain">Màu nền trang</label>
            <input type="color" id="cfgBgMain" value="${cauHinhHienTai.bgMain || "#f8fafc"}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgMenuBg">Màu menu</label>
            <input type="color" id="cfgMenuBg" value="${cauHinhHienTai.menuBg || "#ffffff"}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgMenuText">Màu chữ menu</label>
            <input type="color" id="cfgMenuText" value="${cauHinhHienTai.menuText || "#334155"}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgCardBg">Màu nền khung</label>
            <input type="color" id="cfgCardBg" value="${cauHinhHienTai.cardBg || "#ffffff"}">
        </div>

        <div class="hamaco-theme-row">
            <label for="cfgTextColor">Màu chữ chính</label>
            <input type="color" id="cfgTextColor" value="${cauHinhHienTai.textColor || "#0f172a"}">
        </div>

        <div class="hamaco-theme-actions">
            <button type="button" id="hamacoResetThemeBtn" style="background:#f1f5f9; color:#334155;">Mặc định</button>
            <button type="button" id="hamacoSaveThemeBtn" style="background:#0082C8; color:#ffffff; border-color:#0082C8;">Lưu màu</button>
        </div>
    `;

    document.body.appendChild(panel);
    document.body.appendChild(fab);
    datNutTrenMenuVanChuyen(fab, panel);

    setTimeout(() => datNutTrenMenuVanChuyen(fab, panel), 300);
    window.addEventListener("resize", () => datNutTrenMenuVanChuyen(fab, panel));

    const layGiaTriTuPanel = () => ({
        enabled: true,
        bgMain: document.getElementById("cfgBgMain")?.value || "#f8fafc",
        menuBg: document.getElementById("cfgMenuBg")?.value || "#ffffff",
        menuText: document.getElementById("cfgMenuText")?.value || "#334155",
        cardBg: document.getElementById("cfgCardBg")?.value || "#ffffff",
        textColor: document.getElementById("cfgTextColor")?.value || "#0f172a",
        accentColor: "#0082C8"
    });

    fab.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        datNutTrenMenuVanChuyen(fab, panel);
        panel.classList.toggle("open");
    });

    document.getElementById("hamacoCloseThemePanel")?.addEventListener("click", () => {
        panel.classList.remove("open");
    });

    ["cfgBgMain", "cfgMenuBg", "cfgMenuText", "cfgCardBg", "cfgTextColor"].forEach((id) => {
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
        panel.classList.remove("open");
    });
}

window.apDungGiaoDien = apDungGiaoDien;
window.khoiTaoBoDoiGiaoDien = khoiTaoBoDoiGiaoDien;

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", khoiTaoBoDoiGiaoDien, { once: true });
} else {
    khoiTaoBoDoiGiaoDien();
}
