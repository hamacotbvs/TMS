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
    if (lower === "tbvs" || lower === "ngành tbvs") return "TBVS";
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

        // 1. Lấy Doanh thu 12 tháng từ TUYENDUONG (Server sum giống BAOCAO-VANCHUYEN)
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

function renderGiaoDienBaoCaoKho(duLieuNam) {
    const { records, doanhThu, nganhChon } = duLieuNam;
    const thangChon = document.getElementById("bcKhoThang")?.value || "ALL";

    const danhMuc = DANH_MUC_KHO.map((dm) => ({
        ...dm,
        thang: Array(12).fill(0)
    }));

    const mapCat = Object.fromEntries(danhMuc.map((c) => [c.key, c]));

    records.forEach((r) => {
        if (r.month < 1 || r.month > 12 || !mapCat[r.nhom]) return;
        mapCat[r.nhom].thang[r.month - 1] += laySoTienTheoNganh(r, nganhChon);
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

    // Cập nhật tiêu đề 4 thẻ KPI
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

    const tbody = document.getElementById("tbodyBcKhoMatrix");
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;

    if (tbody) {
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

        html += `<tr class="bc-row-total"><td>TỔNG CỘNG CHI PHÍ KHO</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangSoBang(tongTheoThang[m])}</td>`;
        }
        html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>100%</td></tr>`;
        tbody.innerHTML = html;
    }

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

window.khoiChayBaoCaoKho = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamKho();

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
