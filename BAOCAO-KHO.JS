import { collection, getDocs, query, where, getAggregateFromServer, sum } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
const cacheBaoCaoKho = new Map();
let chartKhoTrendInstance = null;
let chartKhoPieInstance = null;
let daKhoiTaoSuKienKho = false;

let nganhKhoHienTai = chuanHoaNganhKho(window.nganhHienTai || "All");

// Chuẩn hóa giá trị ngành đồng bộ giữa bộ lọc ("All", "Sơn", "TBVS") và Firestore
function chuanHoaNganhKho(val) {
    const raw = String(val || "All").trim();
    const lower = raw.toLowerCase();
    if (lower === "all" || lower === "tất cả" || lower === "tất cả ngành") return "All";
    if (lower === "sơn" || lower === "ngành sơn" || lower === "son") return "Sơn";
    if (lower === "tbvs" || lower === "ngành tbvs" || lower === "thiết bị vệ sinh") return "TBVS";
    return raw;
}

const DANH_MUC_KHO = [
    {
        key: "thueMatBang",
        ten: "1. Thuê mặt bằng",
        loai: "DINH_PHI",
        hangMucList: ["Thuê mặt bằng"]
    },
    {
        key: "phanBoSuaKho",
        ten: "2. Phân bổ phí sửa kho",
        loai: "DINH_PHI",
        hangMucList: ["Phân bổ phí sửa kho"]
    },
    {
        key: "phanBoPccc",
        ten: "3. Phân bổ phí PCCC",
        loai: "DINH_PHI",
        hangMucList: [
            "Phân bổ phí PCCC",
            "Phân bổ phí PCCC (bảo trì)",
            "Bảo hiểm cháy nổ"
        ]
    },
    {
        key: "baoTriKho",
        ten: "4. Bảo trì kho",
        loai: "BIEN_PHI",
        hangMucList: ["Bảo trì kho"]
    },
    {
        key: "tienIchKho",
        ten: "5. Tiện ích kho",
        loai: "BIEN_PHI",
        hangMucList: ["Tiện ích kho"]
    },
    {
        key: "luongQlKho",
        ten: "6. Lương vị trí, phụ cấp, BHXH vận hành",
        loai: "DINH_PHI",
        hangMucList: [
            "Lương vị trí, phụ cấp QL, TK, BV",
            "Trích BH, CĐ: QL, TK, BV",
            "Lương ngoài giờ"
        ]
    },
    {
        key: "luongXepDo",
        ten: "7. Lương vị trí, phụ cấp, BHXH xếp dỡ",
        loai: "DINH_PHI",
        hangMucList: [
            "Lương vị trí, phụ cấp GN, BX",
            "Trích BH, CĐ: GN, BX"
        ]
    },
    {
        key: "luongSanLuong",
        ten: "8. Lương sản lượng thủ kho, xếp dỡ",
        loai: "BIEN_PHI",
        hangMucList: [
            "Lương sản lượng thủ kho",
            "Lương sản lượng bốc xếp"
        ]
    }
];

const MAP_HANG_MUC_KHO = new Map();
DANH_MUC_KHO.forEach((dm) => {
    dm.hangMucList.forEach((hm) => {
        MAP_HANG_MUC_KHO.set(hm.trim().toLowerCase(), dm.key);
    });
});

function laySoTienTheoNganh(docData, nganhChon) {
    const nganh = chuanHoaNganhKho(nganhChon);
    if (nganh === "Sơn") return Number(docData.tienSon ?? 0);
    if (nganh === "TBVS") return Number(docData.tienTBVS ?? 0);
    return Number(docData.chiPhiGoc ?? 0);
}

function dinhDangTienVND(so) {
    return Math.round(Number(so) || 0).toLocaleString("vi-VN") + " đ";
}

function dinhDangSoBang(so) {
    const val = Math.round(Number(so) || 0);
    return val === 0 ? "-" : val.toLocaleString("vi-VN");
}

function capNhatTieuDeCardKpi(valEl, tieuDeMoi) {
    if (!valEl) return;
    const card = valEl.closest(".kpi-card, .bc-kpi-card, .stat-card, .card") || valEl.parentElement;
    if (!card) return;
    const titleEl = card.querySelector(".kpi-title, .bc-kpi-title, .stat-title, .card-title, h4, h5, label, small, span, div");
    if (titleEl && titleEl !== valEl && !titleEl.contains(valEl)) {
        titleEl.textContent = tieuDeMoi;
    }
}

function khoiTaoBoLocNamKho() {
    const selNam = document.getElementById("bcKhoNam");
    if (!selNam || selNam.options.length > 0) return;
    const namHienTai = new Date().getFullYear();
    for (let y = namHienTai + 1; y >= namHienTai - 3; y--) {
        const opt = document.createElement("option");
        opt.value = String(y);
        opt.textContent = `Năm ${y}`;
        if (y === namHienTai) opt.selected = true;
        selNam.appendChild(opt);
    }
}

// Đảm bảo có 2 bảng riêng cho Ngành Sơn và Ngành TBVS nếu HTML chưa khai báo sẵn
function damBaoHaiBangNganhKho() {
    let tbodySon = document.getElementById("tbodyBcKhoMatrixSon");
    let tbodyTbvs = document.getElementById("tbodyBcKhoMatrixTbvs");
    if (tbodySon && tbodyTbvs) return { tbodySon, tbodyTbvs };

    const mainTbody = document.getElementById("tbodyBcKhoMatrix");
    const mainTable = mainTbody?.closest("table");
    const anchor = mainTable?.parentElement || mainTable;
    if (!anchor || !anchor.parentNode) return { tbodySon: null, tbodyTbvs: null };

    const wrap = document.createElement("div");
    wrap.id = "wrapBangNganhKho";
    wrap.style.cssText = "margin-top: 16px; display: flex; flex-direction: column; gap: 16px;";

    const taoKhungBang = (idTbody, tieuDe) => `
        <div class="bc-table-card" style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
            <div style="font-weight:700; font-size:13.5px; color:#0f172a; margin-bottom:8px;">${tieuDe}</div>
            <div style="overflow-x:auto;">
                <table class="bc-matrix-table" style="width:100%; border-collapse:collapse; font-size:12px;">
                    <thead>
                        <tr>
                            <th style="text-align:left; padding:6px 8px; border-bottom:1px solid #cbd5e1;">Hạng mục chi phí</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T1</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T2</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T3</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T4</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T5</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T6</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T7</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T8</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T9</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T10</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T11</th>
                            <th style="padding:6px; border-bottom:1px solid #cbd5e1;">T12</th>
                            <th style="padding:6px 8px; border-bottom:1px solid #cbd5e1;">Tổng cộng</th>
                            <th style="padding:6px 8px; border-bottom:1px solid #cbd5e1;">Tỷ trọng</th>
                        </tr>
                    </thead>
                    <tbody id="${idTbody}"></tbody>
                </table>
            </div>
        </div>
    `;

    wrap.innerHTML =
        taoKhungBang("tbodyBcKhoMatrixSon", "Bảng Chi Phí Kho — Ngành Sơn (tienSon)") +
        taoKhungBang("tbodyBcKhoMatrixTbvs", "Bảng Chi Phí Kho — Ngành Thiết Bị Vệ Sinh (tienTBVS)");

    anchor.parentNode.insertBefore(wrap, anchor.nextSibling);

    return {
        tbodySon: document.getElementById("tbodyBcKhoMatrixSon"),
        tbodyTbvs: document.getElementById("tbodyBcKhoMatrixTbvs")
    };
}

function renderRowsMaTranKho(tbody, danhMuc, tongTheoThang, thangChon, nhanTongCong) {
    if (!tbody) return;
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;

    let html = "";
    danhMuc.forEach((cat) => {
        const sumRow = cat.thang.reduce((a, b) => a + b, 0);
        const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0%";
        html += `<tr><td>${cat.ten}</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangSoBang(cat.thang[m])}</td>`;
        }
        html += `<td style="font-weight:700;">${dinhDangSoBang(sumRow)}</td><td>${tyTrong}</td></tr>`;
    });

    html += `<tr class="bc-row-total"><td>${nhanTongCong}</td>`;
    for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? 'class="bc-col-active"' : "";
        html += `<td ${cls}>${dinhDangSoBang(tongTheoThang[m])}</td>`;
    }
    html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>100%</td></tr>`;
    tbody.innerHTML = html;
}

async function taiDuLieuChiPhiKhoNam(namCanLay, batBuocTaiLai = false) {
    const nganhChon = chuanHoaNganhKho(document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);
    const cacheKey = `${namCanLay}_${nganhChon}`;

    if (!batBuocTaiLai && cacheBaoCaoKho.has(cacheKey)) {
        return cacheBaoCaoKho.get(cacheKey);
    }

    const loadingEl = document.getElementById("loadingBaoCaoKho");
    if (loadingEl) {
        loadingEl.style.display = "block";
        loadingEl.innerHTML = `<i class="fa fa-spinner fa-spin"></i> Đang tải dữ liệu chi phí kho năm ${namCanLay}...`;
    }

    const doanhThu = Array(12).fill(0);
    const records = [];

    try {
        const promList = [];

        // 1. Lấy Doanh thu 12 tháng từ TUYENDUONG
        for (let thang = 1; thang <= 12; thang++) {
            const condsTuyen = [
                where("nam", "==", Number(namCanLay)),
                where("thang", "==", thang)
            ];
            if (nganhChon && nganhChon !== "All") {
                condsTuyen.push(where("nganh", "==", nganhChon));
            }

            const qTuyen = query(collection(db, "TUYENDUONG"), ...condsTuyen);
            promList.push(
                getAggregateFromServer(qTuyen, { tongDT: sum("thanhTien") }).then((s) => {
                    doanhThu[thang - 1] += s.data().tongDT || 0;
                })
            );
        }

        // 2. Lấy dữ liệu CHIPHI của năm đã chọn
        const qChiPhi = query(collection(db, "CHIPHI"), where("nam", "==", Number(namCanLay)));
        promList.push(
            getDocs(qChiPhi).then((snapChiPhi) => {
                snapChiPhi.forEach((docSnap) => {
                    const d = docSnap.data();

                    const loaiChiPhi = String(d.loaiChiPhi || "").trim().toLowerCase();
                    if (loaiChiPhi !== "kho") return;

                    const rawThang = Number(d.thang);
                    if (!rawThang || rawThang < 1 || rawThang > 12) return;

                    const nhom = MAP_HANG_MUC_KHO.get(String(d.hangMuc || "").trim().toLowerCase());
                    if (!nhom) return;

                    records.push({
                        month: rawThang,
                        nhom,
                        chiPhiGoc: Number(d.chiPhiGoc ?? 0),
                        tienSon: Number(d.tienSon ?? 0),
                        tienTBVS: Number(d.tienTBVS ?? 0)
                    });
                });
            })
        );

        await Promise.all(promList);

        const ketQua = { records, doanhThu, nganhChon };
        cacheBaoCaoKho.set(cacheKey, ketQua);
        return ketQua;
    } catch (e) {
        console.error("Lỗi tải báo cáo kho:", e);
        if (loadingEl) {
            loadingEl.style.display = "block";
            if (e.message && e.message.includes("https://console.firebase.google.com")) {
                const link = e.message.match(/https:\/\/console\.firebase\.google\.com[^\s]*/)?.[0] || "";
                loadingEl.innerHTML = `<span style="color:#b91c1c;"><b>Thiếu Composite Index:</b> Vui lòng <a href="${link}" target="_blank" style="text-decoration:underline;font-weight:bold;color:#b91c1c;">nhấp vào đây để tạo Index tự động</a> trên Firebase Console.</span>`;
            } else {
                loadingEl.innerHTML = `<span style="color:#b91c1c;">Lỗi: ${e.message}</span>`;
            }
        }
        throw e;
    } finally {
        if (loadingEl && (!loadingEl.innerHTML || !loadingEl.innerHTML.includes("<span"))) {
            loadingEl.style.display = "none";
        }
    }
}

function tongHopMaTranTheoMode(records, modeNganh) {
    const danhMuc = DANH_MUC_KHO.map((dm) => ({
        ...dm,
        thang: Array(12).fill(0)
    }));
    const mapCat = Object.fromEntries(danhMuc.map((c) => [c.key, c]));

    records.forEach((r) => {
        if (r.month < 1 || r.month > 12 || !mapCat[r.nhom]) return;
        mapCat[r.nhom].thang[r.month - 1] += laySoTienTheoNganh(r, modeNganh);
    });

    const tongTheoThang = Array(12).fill(0);
    const bienPhiTheoThang = Array(12).fill(0);
    const dinhPhiTheoThang = Array(12).fill(0);

    danhMuc.forEach((c) => {
        for (let i = 0; i < 12; i++) {
            tongTheoThang[i] += c.thang[i];
            if (c.loai === "BIEN_PHI") bienPhiTheoThang[i] += c.thang[i];
            else dinhPhiTheoThang[i] += c.thang[i];
        }
    });

    return { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang };
}

function tongHopMaTranKho(duLieuNam) {
    const { records, doanhThu, nganhChon } = duLieuNam;
    const chinh = tongHopMaTranTheoMode(records, nganhChon);
    const son = tongHopMaTranTheoMode(records, "Sơn");
    const tbvs = tongHopMaTranTheoMode(records, "TBVS");

    return {
        ...chinh,
        son,
        tbvs,
        doanhThu,
        nganhChon
    };
}

function renderGiaoDienBaoCaoKho(duLieuNam) {
    const thangChon = document.getElementById("bcKhoThang")?.value || "ALL";
    const {
        danhMuc,
        tongTheoThang,
        bienPhiTheoThang,
        dinhPhiTheoThang,
        son,
        tbvs,
        doanhThu
    } = tongHopMaTranKho(duLieuNam);

    let tongCP = 0, tongBP = 0, tongDP = 0, tongDT = 0;
    let moTaSoSanh = "Tổng hợp 12 tháng trong năm";

    if (thangChon === "ALL") {
        tongCP = tongTheoThang.reduce((a, b) => a + b, 0);
        tongBP = bienPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDP = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDT = doanhThu.reduce((a, b) => a + b, 0);
    } else {
        const idx = Number(thangChon) - 1;
        tongCP = tongTheoThang[idx];
        tongBP = bienPhiTheoThang[idx];
        tongDP = dinhPhiTheoThang[idx];
        tongDT = doanhThu[idx];

        if (idx > 0 && tongTheoThang[idx - 1] > 0) {
            const pct = (((tongCP - tongTheoThang[idx - 1]) / tongTheoThang[idx - 1]) * 100).toFixed(1);
            moTaSoSanh = `So với Tháng ${idx}: ${Number(pct) > 0 ? "+" : ""}${pct}%`;
        } else {
            moTaSoSanh = `Chi tiết riêng Tháng ${thangChon}`;
        }
    }

    const pctBP = tongCP > 0 ? ((tongBP / tongCP) * 100).toFixed(1) : "0.0";
    const pctDP = tongCP > 0 ? ((tongDP / tongCP) * 100).toFixed(1) : "0.0";
    const tyLeDT = tongDT > 0 ? ((tongCP / tongDT) * 100).toFixed(1) : "0.0";

    const kpiTong = document.getElementById("bcKhoKpiTong");
    const kpiTongSub = document.getElementById("bcKhoKpiTongSub");
    const kpiBienPhi = document.getElementById("bcKhoKpiBienPhi") || document.getElementById("bcKhoKpiNhanSu");
    const kpiBienPhiSub = document.getElementById("bcKhoKpiBienPhiSub") || document.getElementById("bcKhoKpiNhanSuSub");
    const kpiDinhPhi = document.getElementById("bcKhoKpiDinhPhi") || document.getElementById("bcKhoKpiVanHanh");
    const kpiDinhPhiSub = document.getElementById("bcKhoKpiDinhPhiSub") || document.getElementById("bcKhoKpiVanHanhSub");
    const kpiTyLeDTMain = document.getElementById("bcKhoKpiTyLeDTMain") || document.getElementById("bcKhoKpiDonGia");
    const kpiTyLeDTSub = document.getElementById("bcKhoKpiTyLeDT") || document.getElementById("bcKhoKpiSanLuong");

    capNhatTieuDeCardKpi(kpiBienPhi, "Tổng Biến phí");
    capNhatTieuDeCardKpi(kpiDinhPhi, "Tổng Định phí");
    capNhatTieuDeCardKpi(kpiTyLeDTMain, "Tỷ lệ CP Kho / Doanh thu");

    if (kpiTong) kpiTong.textContent = dinhDangTienVND(tongCP);
    if (kpiTongSub) kpiTongSub.textContent = moTaSoSanh;

    if (kpiBienPhi) kpiBienPhi.textContent = dinhDangTienVND(tongBP);
    if (kpiBienPhiSub) kpiBienPhiSub.textContent = `Chiếm ${pctBP}% tổng chi phí`;

    if (kpiDinhPhi) kpiDinhPhi.textContent = dinhDangTienVND(tongDP);
    if (kpiDinhPhiSub) kpiDinhPhiSub.textContent = `Chiếm ${pctDP}% tổng chi phí`;

    if (kpiTyLeDTMain) kpiTyLeDTMain.textContent = `${tyLeDT}%`;
    if (kpiTyLeDTSub) {
        kpiTyLeDTSub.textContent = `Chiếm ${tyLeDT}% doanh thu (${dinhDangTienVND(tongDT)})`;
    }

    // 1. Bảng chính (theo bộ lọc hiện tại)
    renderRowsMaTranKho(
        document.getElementById("tbodyBcKhoMatrix"),
        danhMuc,
        tongTheoThang,
        thangChon,
        "TỔNG CỘNG CHI PHÍ KHO"
    );

    // 2. Bảng riêng Ngành Sơn và Ngành Thiết bị vệ sinh (TBVS)
    const { tbodySon, tbodyTbvs } = damBaoHaiBangNganhKho();
    renderRowsMaTranKho(
        tbodySon,
        son.danhMuc,
        son.tongTheoThang,
        thangChon,
        "TỔNG CỘNG KHO — NGÀNH SƠN"
    );
    renderRowsMaTranKho(
        tbodyTbvs,
        tbvs.danhMuc,
        tbvs.tongTheoThang,
        thangChon,
        "TỔNG CỘNG KHO — NGÀNH TBVS"
    );

    const labels12Thang = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];
    const bangMau = [
        "#0082C8", "#0ea5e9", "#f59e0b", "#10b981",
        "#8b5cf6", "#ec4899", "#14b8a6", "#64748b"
    ];

    const ctxTrend = document.getElementById("chartBcKhoTrend")?.getContext("2d");
    if (ctxTrend) {
        if (chartKhoTrendInstance) chartKhoTrendInstance.destroy();
        chartKhoTrendInstance = new Chart(ctxTrend, {
            type: "bar",
            data: {
                labels: labels12Thang,
                datasets: danhMuc.map((c, idx) => ({
                    label: c.ten.replace(/^\d+\.\s*/, ""),
                    data: c.thang.map((v) => Math.round((v / 1000000) * 100) / 100),
                    backgroundColor: bangMau[idx % bangMau.length]
                }))
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { stacked: true },
                    y: {
                        stacked: true,
                        title: { display: true, text: "Triệu đồng" }
                    }
                },
                plugins: {
                    legend: { position: "bottom", labels: { boxWidth: 11, font: { size: 11 } } },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString("vi-VN")} tr.đ`
                        }
                    }
                }
            }
        });
    }

    const titlePie = document.getElementById("titleChartBcKhoPie");
    if (titlePie) {
        titlePie.textContent =
            thangChon === "ALL"
                ? "Cơ cấu Chi phí Kho (Cả năm)"
                : `Cơ cấu Chi phí Kho (Tháng ${thangChon})`;
    }

    const pieValues = danhMuc.map((c) =>
        thangChon === "ALL" ? c.thang.reduce((a, b) => a + b, 0) : c.thang[Number(thangChon) - 1]
    );

    const ctxPie = document.getElementById("chartBcKhoPie")?.getContext("2d");
    if (ctxPie) {
        if (chartKhoPieInstance) chartKhoPieInstance.destroy();
        chartKhoPieInstance = new Chart(ctxPie, {
            type: "doughnut",
            data: {
                labels: danhMuc.map((c) => c.ten.replace(/^\d+\.\s*/, "")),
                datasets: [{ data: pieValues, backgroundColor: bangMau }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: "bottom", labels: { boxWidth: 11, font: { size: 11 } } },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `${ctx.label}: ${dinhDangTienVND(ctx.parsed)}`
                        }
                    }
                }
            }
        });
    }
}

// =========================================================================
// XUẤT / IN PDF BẢNG CHI PHÍ KHO (CHỈ LẤY BẢNG DỮ LIỆU, KHÔNG LẤY BIỂU ĐỒ)
// =========================================================================
function ganNutXuatPdfBaoCaoKho() {
    const btnTai = document.getElementById("btnTaiBaoCaoKho");
    if (!btnTai || !btnTai.parentNode || document.getElementById("btnXuatPdfBaoCaoKho")) return;

    const btnPdf = document.createElement("button");
    btnPdf.id = "btnXuatPdfBaoCaoKho";
    btnPdf.type = "button";
    btnPdf.title = "In / Xuất PDF Bảng Chi Phí Kho";
    btnPdf.innerHTML = '<i class="fa-solid fa-file-pdf"></i> PDF';
    btnPdf.style.cssText =
        "padding: 8px 12px; border: none; border-radius: 8px; background: #dc2626; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;";
    btnPdf.addEventListener("click", () => window.xuatPdfBaoCaoKho());

    btnTai.parentNode.insertBefore(btnPdf, btnTai.nextSibling);
}

function taoHtmlBangPdfKho(tieuDeBang, maTran, colHighlight, labelTongCong) {
    const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang } = maTran;
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const tongBienPhiNam = bienPhiTheoThang.reduce((a, b) => a + b, 0);
    const tongDinhPhiNam = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
    const pctDinhPhiNam = tongCaNam > 0 ? ((tongDinhPhiNam / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";
    const pctBienPhiNam = tongCaNam > 0 ? ((tongBienPhiNam / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";

    const rowsHtml = danhMuc
        .map((cat) => {
            const sumRow = cat.thang.reduce((a, b) => a + b, 0);
            const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";

            let cols = "";
            for (let m = 0; m < 12; m++) {
                const cls = m === colHighlight ? "txt-right num-cell col-active" : "txt-right num-cell";
                cols += `<td class="${cls}">${dinhDangSoBang(cat.thang[m])}</td>`;
            }

            return `
                <tr>
                    <td class="txt-left">${cat.ten}</td>
                    ${cols}
                    <td class="txt-right num-cell" style="font-weight:bold;">${dinhDangSoBang(sumRow)}</td>
                    <td class="txt-right num-cell">${tyTrong}</td>
                </tr>
            `;
        })
        .join("");

    let colsDinhPhi = "";
    let colsBienPhi = "";
    let colsTong = "";

    for (let m = 0; m < 12; m++) {
        const activeCls = m === colHighlight ? " col-active" : "";
        colsDinhPhi += `<td class="txt-right num-cell${activeCls}">${dinhDangSoBang(dinhPhiTheoThang[m])}</td>`;
        colsBienPhi += `<td class="txt-right num-cell${activeCls}">${dinhDangSoBang(bienPhiTheoThang[m])}</td>`;
        colsTong += `<td class="txt-right num-cell${activeCls}">${dinhDangSoBang(tongTheoThang[m])}</td>`;
    }

    return `
        <div class="table-section-title">${tieuDeBang}</div>
        <table>
            <thead>
                <tr>
                    <th style="width: 22.0%;">HẠNG MỤC CHI PHÍ</th>
                    <th style="width: 5.6%;">T1</th>
                    <th style="width: 5.6%;">T2</th>
                    <th style="width: 5.6%;">T3</th>
                    <th style="width: 5.6%;">T4</th>
                    <th style="width: 5.6%;">T5</th>
                    <th style="width: 5.6%;">T6</th>
                    <th style="width: 5.6%;">T7</th>
                    <th style="width: 5.6%;">T8</th>
                    <th style="width: 5.6%;">T9</th>
                    <th style="width: 5.6%;">T10</th>
                    <th style="width: 5.6%;">T11</th>
                    <th style="width: 5.6%;">T12</th>
                    <th style="width: 6.8%;">TỔNG CỘNG</th>
                    <th style="width: 4.2%;">TỶ TRỌNG</th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml}
                <tr class="row-sub-total">
                    <td class="txt-left">CỘNG ĐỊNH PHÍ</td>
                    ${colsDinhPhi}
                    <td class="txt-right num-cell">${dinhDangSoBang(tongDinhPhiNam)}</td>
                    <td class="txt-right num-cell">${pctDinhPhiNam}</td>
                </tr>
                <tr class="row-sub-total">
                    <td class="txt-left">CỘNG BIẾN PHÍ</td>
                    ${colsBienPhi}
                    <td class="txt-right num-cell">${dinhDangSoBang(tongBienPhiNam)}</td>
                    <td class="txt-right num-cell">${pctBienPhiNam}</td>
                </tr>
                <tr class="row-total">
                    <td class="txt-left">${labelTongCong}</td>
                    ${colsTong}
                    <td class="txt-right num-cell">${dinhDangSoBang(tongCaNam)}</td>
                    <td class="txt-right num-cell">100%</td>
                </tr>
            </tbody>
        </table>
    `;
}

export async function xuatPdfBaoCaoKho() {
    const btnPdf = document.getElementById("btnXuatPdfBaoCaoKho");
    const oldHtml = btnPdf ? btnPdf.innerHTML : "";
    if (btnPdf) {
        btnPdf.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btnPdf.disabled = true;
    }

    try {
        khoiTaoBoLocNamKho();
        const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
        const thangChon = document.getElementById("bcKhoThang")?.value || "ALL";
        const nganhChon = chuanHoaNganhKho(document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);

        const duLieuNam = await taiDuLieuChiPhiKhoNam(nam, false);
        const tongHop = tongHopMaTranKho(duLieuNam);

        const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;

        const labelNganh =
            nganhChon === "Sơn"
                ? "NGÀNH SƠN"
                : nganhChon === "TBVS"
                  ? "NGÀNH THIẾT BỊ VỆ SINH (TBVS)"
                  : "TẤT CẢ NGÀNH (SƠN + TBVS)";

        const labelKy =
            thangChon === "ALL"
                ? `NĂM ${nam}`
                : `THÁNG ${String(thangChon).padStart(2, "0")}/${nam}`;

        const bangChinhHtml = taoHtmlBangPdfKho(
            `I. BẢNG TỔNG HỢP CHI PHÍ KHO (${labelNganh})`,
            tongHop,
            colHighlight,
            "TỔNG CỘNG CHI PHÍ KHO"
        );
        const bangSonHtml = taoHtmlBangPdfKho(
            "II. BẢNG CHI PHÍ KHO — NGÀNH SƠN",
            tongHop.son,
            colHighlight,
            "TỔNG CỘNG KHO — NGÀNH SƠN"
        );
        const bangTbvsHtml = taoHtmlBangPdfKho(
            "III. BẢNG CHI PHÍ KHO — NGÀNH THIẾT BỊ VỆ SINH (TBVS)",
            tongHop.tbvs,
            colHighlight,
            "TỔNG CỘNG KHO — NGÀNH TBVS"
        );

        const printWindow = window.open("", "_blank", "width=1280,height=860");
        if (!printWindow) {
            alert("Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép mở Pop-up để xuất PDF!");
            return;
        }

        printWindow.document.write(`
            <!DOCTYPE html>
            <html lang="vi">
            <head>
                <meta charset="UTF-8">
                <title>Báo Cáo Chi Phí Kho ${labelKy} - ${labelNganh}</title>
                <style>
                    @page {
                        size: A4 landscape;
                        margin: 9mm 8mm 9mm 8mm;
                    }
                    body {
                        font-family: "Times New Roman", Times, serif;
                        font-size: 11.5px;
                        color: #000;
                        margin: 0;
                        padding: 0;
                    }
                    .company-header {
                        font-weight: bold;
                        font-size: 11.5px;
                        line-height: 1.3;
                        text-align: left;
                    }
                    .doc-title {
                        text-align: center;
                        font-weight: bold;
                        font-size: 16px;
                        margin: 6px 0 3px 0;
                        text-transform: uppercase;
                    }
                    .doc-subtitle {
                        text-align: center;
                        font-size: 12px;
                        font-weight: bold;
                        margin-bottom: 8px;
                    }
                    .unit-note {
                        text-align: right;
                        font-style: italic;
                        font-size: 10.5px;
                        margin-bottom: 3px;
                    }
                    .table-section-title {
                        font-weight: bold;
                        font-size: 11px;
                        margin: 10px 0 4px 0;
                        text-transform: uppercase;
                    }
                    table {
                        width: 100%;
                        border-collapse: collapse;
                        table-layout: fixed;
                    }
                    th, td {
                        border: 1px solid #000;
                        padding: 3px 3px;
                        font-size: 9.6px;
                        line-height: 1.18;
                        word-wrap: break-word;
                    }
                    th {
                        background-color: #bfbfbf !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                        text-align: center;
                    }
                    .txt-left { text-align: left; }
                    .txt-right { text-align: right; }
                    .txt-center { text-align: center; }
                    .col-active {
                        background-color: #fef3c7 !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                    .row-sub-total td {
                        background-color: #e5e7eb !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                    }
                    .row-total td {
                        background-color: #a6a6a6 !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                        font-size: 10px;
                    }
                    .footer-sign {
                        margin-top: 16px;
                        width: 100%;
                    }
                    .sign-cols {
                        display: flex;
                        justify-content: space-around;
                        text-align: center;
                        font-weight: bold;
                        font-size: 11.5px;
                    }
                    @media print {
                        .no-print { display: none !important; }
                    }
                </style>
            </head>
            <body>
                <div class="no-print" style="background:#f1f5f9; padding:6px 12px; margin-bottom:10px; border-bottom:1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-family:Arial,sans-serif;">
                    <span style="font-size:12px; color:#334155;">Báo cáo chi phí kho <b>${labelKy}</b> — <b>${labelNganh}</b></span>
                    <div style="display:flex; gap:8px;">
                        <button onclick="window.print()" style="background:#dc2626; color:#fff; border:none; padding:5px 12px; border-radius:4px; font-size:12px; font-weight:bold; cursor:pointer;">In / Lưu PDF</button>
                        <button onclick="window.close()" style="background:#334155; color:#fff; border:none; padding:5px 12px; border-radius:4px; font-size:12px; cursor:pointer;">Đóng</button>
                    </div>
                </div>

                <div class="company-header">
                    CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG<br>
                    BỘ PHẬN KHO VẬN & LOGISTICS
                </div>

                <div class="doc-title">BÁO CÁO TỔNG HỢP CHI PHÍ KHO ${labelKy}</div>
                <div class="doc-subtitle">Phạm vi: ${labelNganh}</div>
                <div class="unit-note">Đơn vị tính: Đồng (VNĐ)</div>

                ${bangChinhHtml}
                ${bangSonHtml}
                ${bangTbvsHtml}

                <div class="footer-sign">
                    <div class="sign-cols">
                        <div style="width: 33%;">BAN GIÁM ĐỐC</div>
                        <div style="width: 33%;">KẾ TOÁN TRƯỞNG</div>
                        <div style="width: 33%;">NGƯỜI LẬP BIỂU</div>
                    </div>
                </div>
            </body>
            </html>
        `);
        printWindow.document.close();
    } catch (err) {
        console.error("Lỗi xuất PDF báo cáo kho:", err);
        alert("Lỗi khi xuất PDF báo cáo kho: " + err.message);
    } finally {
        if (btnPdf) {
            btnPdf.innerHTML = oldHtml;
            btnPdf.disabled = false;
        }
    }
}

window.khoiChayBaoCaoKho = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamKho();
    ganNutXuatPdfBaoCaoKho();

    if (!daKhoiTaoSuKienKho) {
        document.getElementById("bcKhoNam")?.addEventListener("change", () => window.khoiChayBaoCaoKho(false));
        document.getElementById("bcKhoThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
            const nganhChon = chuanHoaNganhKho(document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);
            const cacheKey = `${nam}_${nganhChon}`;
            if (cacheBaoCaoKho.has(cacheKey)) renderGiaoDienBaoCaoKho(cacheBaoCaoKho.get(cacheKey));
        });

        const xuLyDoiNganhKho = (e) => {
            nganhKhoHienTai = chuanHoaNganhKho(e.target.value);
            window.nganhHienTai = nganhKhoHienTai;
            const selKhoNganh = document.getElementById("bcKhoNganh");
            if (selKhoNganh && chuanHoaNganhKho(selKhoNganh.value) !== nganhKhoHienTai) {
                selKhoNganh.value = nganhKhoHienTai;
            }
            window.khoiChayBaoCaoKho(false);
        };

        document.getElementById("boLocNganh")?.addEventListener("change", xuLyDoiNganhKho);
        document.getElementById("bcKhoNganh")?.addEventListener("change", xuLyDoiNganhKho);
        document.getElementById("btnTaiBaoCaoKho")?.addEventListener("click", () => {
            cacheBaoCaoKho.clear();
            window.khoiChayBaoCaoKho(true);
        });
        daKhoiTaoSuKienKho = true;
    }

    const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
    const duLieu = await taiDuLieuChiPhiKhoNam(nam, batBuocTaiLai);
    renderGiaoDienBaoCaoKho(duLieu);
};

window.xuatPdfBaoCaoKho = xuatPdfBaoCaoKho;
