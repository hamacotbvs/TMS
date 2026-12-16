import { collection, getDocs, query, where, getAggregateFromServer, sum } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const db = window.db;
const cacheBaoCaoKho = new Map();
let chartKhoTrendInstance = null;
let chartKhoPieInstance = null;
let chartKhoBar4Instance = null;
let daKhoiTaoSuKienKho = false;
let excelJsLoadingPromise = null;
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
function dinhDangTienTrieu(so) {
    const trieu = (Number(so) || 0) / 1000000;
    return trieu.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " tr";
}
// Đổi sang triệu đồng cho bảng trên app: < 1.000.000đ hiện 1 số lẻ, >= 1.000.000đ làm tròn số nguyên
function dinhDangSoBang(so) {
    const raw = Number(so) || 0;
    if (raw === 0) return "-";
    const trieu = raw / 1000000;
    if (Math.abs(raw) < 1000000) {
        const soLe = Number(trieu.toFixed(1));
        if (soLe === 0) return "-";
        return soLe.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    }
    const nguyen = Math.round(trieu);
    if (nguyen === 0) return "-";
    return nguyen.toLocaleString("vi-VN");
}
function dinhDangTyLeCpDt(chiPhi, doanhThu) {
    const dt = Number(doanhThu) || 0;
    if (dt <= 0) return "0.0%";
    return ((Number(chiPhi) || 0) / dt * 100).toFixed(1) + "%";
}
function veBoGocRect(ctx, x, y, w, h, radius) {
    if (w <= 0 || h <= 0) return;
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
}
// Vẽ cột bo góc trên nhưng chân cột vuông góc với đáy (không bo tròn phần chân)
function veCotChanVuong(ctx, x, y, w, h, radiusTop = 4) {
    if (w <= 0 || h <= 0) return;
    const rTop = Math.min(radiusTop, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + rTop);
    ctx.arcTo(x, y, x + rTop, y, rTop);
    ctx.lineTo(x + w - rTop, y);
    ctx.arcTo(x + w, y, x + w, y + rTop, rTop);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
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
async function taiDuLieuChiPhiKhoNam(namCanLay, batBuocTaiLai = false, nganhEpBuoc = null) {
    const nganhChon = chuanHoaNganhKho(nganhEpBuoc || document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);
    const cacheKey = `${namCanLay}_${nganhChon}`;
    if (!batBuocTaiLai && cacheBaoCaoKho.has(cacheKey)) {
        return cacheBaoCaoKho.get(cacheKey);
    }
    const loadingEl = document.getElementById("loadingBaoCaoKho");
    if (loadingEl) {
        loadingEl.style.display = "block";
        loadingEl.innerHTML = `<i class="fa fa-spinner fa-spin"></i> Đang tính toán dữ liệu trên máy chủ...`;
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
function damBaoCotCpDtTrenBang(tbody) {
    if (!tbody) return;
    const table = tbody.closest("table");
    if (!table) return;
    const headerRow = table.tHead?.rows?.[0] || table.querySelector("thead tr");
    if (headerRow && !headerRow.querySelector('th[data-col="cp-dt"]')) {
        const th = document.createElement("th");
        th.setAttribute("data-col", "cp-dt");
        th.textContent = "CP/DT";
        headerRow.appendChild(th);
    }
}
function renderGiaoDienBaoCaoKho(duLieuNam, duLieuBaNganh = null) {
    const thangChon = document.getElementById("bcKhoThang")?.value || "ALL";
    const {
        danhMuc,
        tongTheoThang,
        bienPhiTheoThang,
        dinhPhiTheoThang,
        doanhThu
    } = tongHopMaTranKho(duLieuNam);
    const dtSonArr = duLieuBaNganh?.son?.doanhThu || doanhThu;
    const dtTbvsArr = duLieuBaNganh?.tbvs?.doanhThu || doanhThu;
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
    const pctBpDt = tongDT > 0 ? ((tongBP / tongDT) * 100).toFixed(1) : "0.0";
    const pctDpDt = tongDT > 0 ? ((tongDP / tongDT) * 100).toFixed(1) : "0.0";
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
    capNhatTieuDeCardKpi(kpiTyLeDTMain, "TỶ LỆ CP / DOANH THU");
    if (kpiTong) kpiTong.textContent = dinhDangTienVND(tongCP);
    if (kpiTongSub) kpiTongSub.textContent = moTaSoSanh;
    if (kpiBienPhi) kpiBienPhi.textContent = dinhDangTienVND(tongBP);
    if (kpiBienPhiSub) kpiBienPhiSub.innerHTML = `<b>Biến phí/∑ phí:</b> ${pctBP}% <b>Biến phí/DT:</b> ${pctBpDt}%`;
    if (kpiDinhPhi) kpiDinhPhi.textContent = dinhDangTienVND(tongDP);
    if (kpiDinhPhiSub) kpiDinhPhiSub.innerHTML = `<b>Định phí/∑ phí:</b> ${pctDP}% <b>Định phí/DT:</b> ${pctDpDt}%`;

    const maTranTongHop = tongHopMaTranKho(duLieuNam);
    const layTongNhomTheoKy = (arr12) => {
        if (!Array.isArray(arr12)) return 0;
        if (thangChon === "ALL") return arr12.reduce((a, b) => a + (Number(b) || 0), 0);
        return Number(arr12[Number(thangChon) - 1] || 0);
    };

    const cpSonKy = layTongNhomTheoKy(maTranTongHop.son?.tongTheoThang);
    const cpTbvsKy = layTongNhomTheoKy(maTranTongHop.tbvs?.tongTheoThang);
    const dtSonKy = layTongNhomTheoKy(dtSonArr);
    const dtTbvsKy = layTongNhomTheoKy(dtTbvsArr);
    const pctCpDtSon = dtSonKy > 0 ? ((cpSonKy / dtSonKy) * 100).toFixed(1) : "0.0";
    const pctCpDtTbvs = dtTbvsKy > 0 ? ((cpTbvsKy / dtTbvsKy) * 100).toFixed(1) : "0.0";

    const subFontSize = kpiTyLeDTSub ? getComputedStyle(kpiTyLeDTSub).fontSize : "12px";
    if (kpiTyLeDTMain) {
        kpiTyLeDTMain.innerHTML = `${tyLeDT}% <span style="font-weight:400;text-transform:none;font-size:${subFontSize};">(${dinhDangTienTrieu(tongDT)})</span>`;
    }
    if (kpiTyLeDTSub) {
        kpiTyLeDTSub.innerHTML = `<b>Sơn:</b> ${pctCpDtSon}% (${dinhDangTienTrieu(dtSonKy)}) <b>TBVS:</b> ${pctCpDtTbvs}% (${dinhDangTienTrieu(dtTbvsKy)})`;
    }
    // Bảng ma trận 12 tháng (Đơn vị: Triệu đồng, thêm cột CP/DT sau Tỷ trọng + 2 dòng Tổng doanh thu & Chi phí / Doanh thu)
    const tbody = document.getElementById("tbodyBcKhoMatrix");
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const tongDoanhThuNam = doanhThu.reduce((a, b) => a + b, 0);
    const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;
    if (tbody) {
        damBaoCotCpDtTrenBang(tbody);
        let html = "";
        danhMuc.forEach((cat) => {
            const sumRow = cat.thang.reduce((a, b) => a + b, 0);
            const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0%";
            const cpDtRow = dinhDangTyLeCpDt(sumRow, tongDoanhThuNam);
            html += `<tr><td>${cat.ten}</td>`;
            for (let m = 0; m < 12; m++) {
                const cls = m === colHighlight ? 'class="bc-col-active"' : "";
                html += `<td ${cls}>${dinhDangSoBang(cat.thang[m])}</td>`;
            }
            html += `<td style="font-weight:700;">${dinhDangSoBang(sumRow)}</td><td>${tyTrong}</td><td>${cpDtRow}</td></tr>`;
        });
        html += `<tr class="bc-row-total"><td>TỔNG CỘNG CHI PHÍ KHO (TR)</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangSoBang(tongTheoThang[m])}</td>`;
        }
        html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>${tongCaNam > 0 ? "100%" : "0%"}</td><td>${dinhDangTyLeCpDt(tongCaNam, tongDoanhThuNam)}</td></tr>`;

        // Dòng 1 dưới bảng: Tổng doanh thu
        html += `<tr class="bc-row-sub"><td>Tổng doanh thu</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangSoBang(doanhThu[m])}</td>`;
        }
        html += `<td style="font-weight:700;">${dinhDangSoBang(tongDoanhThuNam)}</td><td>-</td><td>-</td></tr>`;

        // Dòng 2 dưới bảng: Chi phí / Doanh thu
        html += `<tr class="bc-row-sub"><td>Chi phí / Doanh thu</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangTyLeCpDt(tongTheoThang[m], doanhThu[m])}</td>`;
        }
        html += `<td style="font-weight:700;">${dinhDangTyLeCpDt(tongCaNam, tongDoanhThuNam)}</td><td>-</td><td>-</td></tr>`;

        tbody.innerHTML = html;
    }
    const nganhChon = duLieuNam.nganhChon || chuanHoaNganhKho(nganhKhoHienTai);
    let arrTongAll = Array(12).fill(0);
    let arrTongSon = Array(12).fill(0);
    let arrTongTbvs = Array(12).fill(0);
    if (duLieuBaNganh) {
        arrTongAll = duLieuBaNganh.all?.tongTheoThang || Array(12).fill(0);
        arrTongSon = duLieuBaNganh.son?.tongTheoThang || Array(12).fill(0);
        arrTongTbvs = duLieuBaNganh.tbvs?.tongTheoThang || Array(12).fill(0);
    } else {
        arrTongAll = tongTheoThang;
        arrTongSon = maTranTongHop.son?.tongTheoThang || Array(12).fill(0);
        arrTongTbvs = maTranTongHop.tbvs?.tongTheoThang || Array(12).fill(0);
    }
    let dataSonHienThi = arrTongSon.map((v) => v / 1000000);
    let dataTbvsHienThi = arrTongTbvs.map((v) => v / 1000000);
    let dataAllHienThi = arrTongAll.map((v) => v / 1000000);
    if (nganhChon === "Sơn") {
        dataTbvsHienThi = Array(12).fill(0);
        dataAllHienThi = [...dataSonHienThi];
    } else if (nganhChon === "TBVS") {
        dataSonHienThi = Array(12).fill(0);
        dataAllHienThi = [...dataTbvsHienThi];
    }
    const layByKeyTheoKy = (maTran) => {
        const byKey = {};
        if (maTran && Array.isArray(maTran.danhMuc)) {
            maTran.danhMuc.forEach((c) => {
                byKey[c.key] = layTongNhomTheoKy(c.thang);
            });
        }
        return byKey;
    };
    // =========================================================================
    // 1. BIỂU ĐỒ CỘT LỒNG ĐỘNG THEO TỪNG THÁNG (CHÂN VUÔNG KHÔNG BO)
    // =========================================================================
    const labels12Thang = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
    const catPercent = 0.8;
    const tinhDoRongCotThang = (xScale, i) => {
        let stepW = 40;
        if (xScale.ticks && xScale.ticks.length > 1) {
            stepW = Math.abs(xScale.getPixelForValue(1) - xScale.getPixelForValue(0));
        } else if (xScale.width > 0) {
            stepW = xScale.width / 12;
        }
        const groupW = stepW * catPercent;
        const valSon = Number(dataSonHienThi[i] || 0);
        const valTbvs = Number(dataTbvsHienThi[i] || 0);
        let pctSon = 0.8;
        let pctTbvs = 0.6;
        if (nganhChon === "All") {
            if (valSon > 0 && valTbvs > 0) {
                if (valSon >= valTbvs) {
                    pctSon = 0.8;
                    pctTbvs = 0.6;
                } else {
                    pctTbvs = 0.8;
                    pctSon = 0.6;
                }
            } else if (valSon > 0) {
                pctSon = 0.8;
            } else if (valTbvs > 0) {
                pctTbvs = 0.8;
            }
        } else if (nganhChon === "Sơn") {
            pctSon = 0.8;
        } else if (nganhChon === "TBVS") {
            pctTbvs = 0.8;
        }
        return {
            wSon: groupW * pctSon,
            wTbvs: groupW * pctTbvs,
            pctSon,
            pctTbvs
        };
    };
    const customDatalabelsChiPhiKhoTrend = {
        id: "customDatalabelsChiPhiKhoTrend",
        beforeDatasetsDraw(chart) {
            const { ctx, scales: { x, y } } = chart;
            const bottomY = y.getPixelForValue(0);
            ctx.save();
            for (let i = 0; i < 12; i++) {
                const xPos = x.getPixelForValue(i);
                const valSon = Number(dataSonHienThi[i] || 0);
                const valTbvs = Number(dataTbvsHienThi[i] || 0);
                const { wSon, wTbvs } = tinhDoRongCotThang(x, i);
                const drawBarSon = () => {
                    if (valSon <= 0) return;
                    const yTop = y.getPixelForValue(valSon);
                    const h = bottomY - yTop;
                    ctx.fillStyle = "#3498db";
                    veCotChanVuong(ctx, xPos - wSon / 2, yTop, wSon, h, 4);
                };
                const drawBarTbvs = () => {
                    if (valTbvs <= 0) return;
                    const yTop = y.getPixelForValue(valTbvs);
                    const h = bottomY - yTop;
                    ctx.fillStyle = "#e74c3c";
                    veCotChanVuong(ctx, xPos - wTbvs / 2, yTop, wTbvs, h, 4);
                };
                // Vẽ cột có giá trị lớn hơn trước (nằm dưới), cột nhỏ hơn vẽ sau (nằm trên)
                if (valSon >= valTbvs) {
                    drawBarSon();
                    drawBarTbvs();
                } else {
                    drawBarTbvs();
                    drawBarSon();
                }
            }
            ctx.restore();
        },
        afterDatasetsDraw(chart) {
            const { ctx, scales: { x, y } } = chart;
            ctx.save();
            const bottomY = y.getPixelForValue(0);
            ctx.textAlign = "center";
            for (let i = 0; i < 12; i++) {
                const xPos = x.getPixelForValue(i);
                const valAll = Number(dataAllHienThi[i] || 0);
                const valSon = Number(dataSonHienThi[i] || 0);
                const valTbvs = Number(dataTbvsHienThi[i] || 0);
                const yTop = Math.min(y.getPixelForValue(valAll), y.getPixelForValue(valSon), y.getPixelForValue(valTbvs));
                ctx.textBaseline = "middle";
                ctx.font = "bold 10.5px Roboto, Arial, sans-serif";
                if (nganhChon === "All") {
                    if (valAll > 0) {
                        ctx.fillStyle = "#d4ac0d";
                        ctx.fillText(Math.round(valAll).toLocaleString("vi-VN"), xPos, yTop - 36);
                    }
                    if (valSon > 0) {
                        ctx.fillStyle = "#3498db";
                        ctx.fillText(Math.round(valSon).toLocaleString("vi-VN"), xPos, yTop - 24);
                    }
                    if (valTbvs > 0) {
                        ctx.fillStyle = "#e74c3c";
                        ctx.fillText(Math.round(valTbvs).toLocaleString("vi-VN"), xPos, yTop - 12);
                    }
                } else if (nganhChon === "Sơn") {
                    if (valSon > 0) {
                        ctx.fillStyle = "#3498db";
                        ctx.fillText(Math.round(valSon).toLocaleString("vi-VN"), xPos, y.getPixelForValue(valSon) - 12);
                    }
                } else if (nganhChon === "TBVS") {
                    if (valTbvs > 0) {
                        ctx.fillStyle = "#e74c3c";
                        ctx.fillText(Math.round(valTbvs).toLocaleString("vi-VN"), xPos, y.getPixelForValue(valTbvs) - 12);
                    }
                }
                ctx.fillStyle = "#ffffff";
                ctx.font = "bold 8.5px Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                if (nganhChon === "All") {
                    const pctSon = valAll > 0 ? Math.round((valSon / valAll) * 100) : 0;
                    const pctTbvs = valAll > 0 ? 100 - pctSon : 0;
                    const yTopTbvs = y.getPixelForValue(valTbvs);
                    const heightTbvs = bottomY - yTopTbvs;
                    if (valTbvs > 0 && heightTbvs >= 14) ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + heightTbvs / 2);
                    const yTopSon = y.getPixelForValue(valSon);
                    if (valSon >= valTbvs) {
                        const visibleHeightSon = yTopTbvs - yTopSon;
                        if (valSon > 0 && visibleHeightSon >= 14) ctx.fillText(`${pctSon}%`, xPos, yTopSon + visibleHeightSon / 2);
                    } else if (bottomY - yTopSon >= 14) {
                        ctx.fillText(`${pctSon}%`, xPos, yTopSon + 8);
                    }
                } else if (nganhChon === "Sơn") {
                    const pctSon = arrTongAll[i] > 0 ? Math.round((arrTongSon[i] / arrTongAll[i]) * 100) : 0;
                    const yTopSon = y.getPixelForValue(valSon);
                    const heightSon = bottomY - yTopSon;
                    if (valSon > 0 && heightSon >= 14) ctx.fillText(`${pctSon}%`, xPos, yTopSon + heightSon / 2);
                } else if (nganhChon === "TBVS") {
                    const pctTbvs = arrTongAll[i] > 0 ? Math.round((arrTongTbvs[i] / arrTongAll[i]) * 100) : 0;
                    const yTopTbvs = y.getPixelForValue(valTbvs);
                    const heightTbvs = bottomY - yTopTbvs;
                    if (valTbvs > 0 && heightTbvs >= 14) ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + heightTbvs / 2);
                }
            }
            ctx.restore();
        }
    };
    const ctxTrend = document.getElementById("chartBcKhoTrend")?.getContext("2d");
    if (ctxTrend) {
        if (chartKhoTrendInstance) chartKhoTrendInstance.destroy();
        chartKhoTrendInstance = new Chart(ctxTrend, {
            type: "bar",
            data: {
                labels: labels12Thang,
                datasets: [
                    { type: "line", label: "Tổng", data: dataAllHienThi, borderColor: "#f1c40f", backgroundColor: "#f1c40f", borderWidth: 1.5, tension: 0, pointRadius: 0, pointHoverRadius: 0, fill: false, order: 1 },
                    { type: "bar", label: "Ngành TBVS", data: dataTbvsHienThi, backgroundColor: "transparent", borderWidth: 0, categoryPercentage: catPercent, grouped: false, order: 2 },
                    { type: "bar", label: "Ngành Sơn", data: dataSonHienThi, backgroundColor: "transparent", borderWidth: 0, categoryPercentage: catPercent, grouped: false, order: 3 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { grid: { display: false }, ticks: { color: "#94a3b8", font: { size: 12 } } },
                    y: {
                        beginAtZero: true,
                        grace: "35%",
                        grid: { color: "#f0f2f5" },
                        ticks: { color: "#94a3b8", callback: (val) => Math.round(Number(val) || 0).toLocaleString("vi-VN") + "Tr" }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false },
                    datalabels: { display: false }
                }
            },
            plugins: [customDatalabelsChiPhiKhoTrend]
        });
    }
    const canvasTrendEl = document.getElementById("chartBcKhoTrend");
    if (canvasTrendEl && canvasTrendEl.parentElement) {
        let noteEl = document.getElementById("ghiChuPctChartBcKhoTrend");
        if (!noteEl) {
            noteEl = document.createElement("div");
            noteEl.id = "ghiChuPctChartBcKhoTrend";
            canvasTrendEl.parentElement.insertAdjacentElement("afterend", noteEl);
        }
        let sumTongKy = 0, sumSonKy = 0, sumTbvsKy = 0, textKyNote = "";
        if (thangChon === "ALL") {
            sumTongKy = arrTongAll.reduce((a, b) => a + b, 0);
            sumSonKy = arrTongSon.reduce((a, b) => a + b, 0);
            sumTbvsKy = arrTongTbvs.reduce((a, b) => a + b, 0);
            textKyNote = "Cả năm";
        } else {
            const mIdx = Number(thangChon) - 1;
            sumTongKy = arrTongAll[mIdx] || 0;
            sumSonKy = arrTongSon[mIdx] || 0;
            sumTbvsKy = arrTongTbvs[mIdx] || 0;
            textKyNote = `Tháng ${thangChon}`;
        }
        const pctSonNum = sumTongKy > 0 ? (sumSonKy / sumTongKy) * 100 : 0;
        const pctTbvsNum = sumTongKy > 0 ? Math.max(0, 100 - pctSonNum) : 0;
        const pctSonKy = pctSonNum.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        const pctTbvsKy = pctTbvsNum.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        noteEl.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px; text-align: center;";
        noteEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#f1c40f;border-radius:2px;"></span>Tổng</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span>Sơn (${textKyNote}: ${pctSonKy}%)</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span>TBVS (${textKyNote}: ${pctTbvsKy}%)</span>`;
    }
    // =========================================================================
    // 2. BIỂU ĐỒ TRÒN CƠ CẤU 2 NHÓM KHO (KHO BÃI & NHÂN SỰ)
    // =========================================================================
    const titlePie = document.getElementById("titleChartBcKhoPie");
    if (titlePie) {
        titlePie.textContent = thangChon === "ALL" ? "Cơ cấu 2 nhóm (Cả năm)" : `Cơ cấu 2 nhóm (Tháng ${thangChon})`;
    }
    const layHaiNhomKho = (maTran) => {
        const k = layByKeyTheoKy(maTran);
        const nhomKhoBai = (k.thueMatBang || 0) + (k.phanBoSuaKho || 0) + (k.phanBoPccc || 0) + (k.baoTriKho || 0) + (k.tienIchKho || 0);
        const nhomNhanSu = (k.luongQlKho || 0) + (k.luongXepDo || 0) + (k.luongSanLuong || 0);
        return [nhomKhoBai, nhomNhanSu];
    };
    const pieValues = layHaiNhomKho(maTranTongHop);
    const pieLabels = ["Kho bãi", "Nhân sự"];
    const pieColors = ["#3498db", "#e74c3c"];
    let pieSonValues = [0, 0];
    let pieTbvsValues = [0, 0];
    if (duLieuBaNganh?.son && duLieuBaNganh?.tbvs) {
        pieSonValues = layHaiNhomKho(duLieuBaNganh.son);
        pieTbvsValues = layHaiNhomKho(duLieuBaNganh.tbvs);
    } else if (maTranTongHop.son && maTranTongHop.tbvs) {
        pieSonValues = layHaiNhomKho(maTranTongHop.son);
        pieTbvsValues = layHaiNhomKho(maTranTongHop.tbvs);
    } else if (nganhChon === "Sơn") {
        pieSonValues = [...pieValues];
    } else if (nganhChon === "TBVS") {
        pieTbvsValues = [...pieValues];
    }
    const customDatalabelsPieKho = {
        id: "customDatalabelsPieKho",
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data) return;
            const total = pieValues.reduce((a, b) => a + (Number(b) || 0), 0);
            if (total <= 0) return;
            ctx.save();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            meta.data.forEach((arc, idx) => {
                const val = Number(pieValues[idx] || 0);
                if (val <= 0) return;
                const valTr = Math.round(val / 1000000).toLocaleString("vi-VN") + "Tr";
                const pct = ((val / total) * 100).toFixed(1) + "%";
                const valSon = Number(pieSonValues[idx] || 0);
                const valTbvs = Number(pieTbvsValues[idx] || 0);
                const tongNhomHaiNganh = valSon + valTbvs;
                let pctSon = "0.0", pctTbvs = "0.0";
                if (nganhChon === "Sơn") {
                    pctSon = "100.0";
                } else if (nganhChon === "TBVS") {
                    pctTbvs = "100.0";
                } else if (tongNhomHaiNganh > 0) {
                    const pS = (valSon / tongNhomHaiNganh) * 100;
                    pctSon = pS.toFixed(1);
                    pctTbvs = Math.max(0, 100 - Number(pctSon)).toFixed(1);
                }
                const pos = arc.tooltipPosition();
                ctx.fillStyle = "#ffffff";
                ctx.font = "bold 11px Arial, sans-serif";
                ctx.fillText(valTr, pos.x, pos.y - 18);
                ctx.fillText(pct, pos.x, pos.y - 6);
                ctx.font = "bold 9.5px Arial, sans-serif";
                ctx.fillText(`Sơn: ${pctSon}%`, pos.x, pos.y + 7);
                ctx.fillText(`TBVS: ${pctTbvs}%`, pos.x, pos.y + 18);
            });
            ctx.restore();
        }
    };
    const ctxPie = document.getElementById("chartBcKhoPie")?.getContext("2d");
    if (ctxPie) {
        if (chartKhoPieInstance) chartKhoPieInstance.destroy();
        chartKhoPieInstance = new Chart(ctxPie, {
            type: "pie",
            data: { labels: pieLabels, datasets: [{ data: pieValues, backgroundColor: pieColors, borderColor: "#ffffff", borderWidth: 2 }] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: "bottom", labels: { usePointStyle: true, pointStyle: "rectRounded", boxWidth: 12, font: { size: 11 } } },
                    tooltip: { enabled: false },
                    datalabels: { display: false }
                }
            },
            plugins: [customDatalabelsPieKho]
        });
    }
    // =========================================================================
    // 3. BIỂU ĐỒ THANH / KHUNG 3 NHÓM KHO (ĐỊNH PHÍ, BẢO TRÌ/TIỆN ÍCH, LƯƠNG SL)
    // =========================================================================
    const canvasBar4 = document.getElementById("chartBcKhoBar4");
    const ctxBar4 = canvasBar4?.getContext("2d");
    const titleBar4 = document.getElementById("titleChartBcKhoBar4");
    if (titleBar4) {
        titleBar4.textContent = thangChon === "ALL" ? "Cơ cấu 3 nhóm & Tỷ trọng ngành (Cả năm)" : `Cơ cấu 3 nhóm & Tỷ trọng ngành (Tháng ${thangChon})`;
    }
    const layBaNhomCoCauKho = (maTran) => {
        const k = layByKeyTheoKy(maTran);
        return [
            (k.thueMatBang || 0) + (k.phanBoSuaKho || 0) + (k.phanBoPccc || 0) + (k.luongQlKho || 0) + (k.luongXepDo || 0),
            (k.baoTriKho || 0) + (k.tienIchKho || 0),
            k.luongSanLuong || 0
        ];
    };
    const bar4Labels = ["Định phí", "Bảo trì/Tiện ích", "Lương SL"];
    const bar4TongAll = layBaNhomCoCauKho(maTranTongHop);
    let bar4SonValues = [0, 0, 0];
    let bar4TbvsValues = [0, 0, 0];
    if (duLieuBaNganh?.son && duLieuBaNganh?.tbvs) {
        bar4SonValues = layBaNhomCoCauKho(duLieuBaNganh.son);
        bar4TbvsValues = layBaNhomCoCauKho(duLieuBaNganh.tbvs);
    } else if (maTranTongHop.son && maTranTongHop.tbvs) {
        bar4SonValues = layBaNhomCoCauKho(maTranTongHop.son);
        bar4TbvsValues = layBaNhomCoCauKho(maTranTongHop.tbvs);
    } else if (nganhChon === "Sơn") {
        bar4SonValues = [...bar4TongAll];
    } else if (nganhChon === "TBVS") {
        bar4TbvsValues = [...bar4TongAll];
    }
    if (nganhChon === "Sơn") bar4TbvsValues = [0, 0, 0];
    else if (nganhChon === "TBVS") bar4SonValues = [0, 0, 0];
    const mauSoTongPhi = tongCP > 0 ? tongCP : bar4TongAll.reduce((a, b) => a + b, 0);
    if (ctxBar4 && canvasBar4) {
        if (chartKhoBar4Instance) chartKhoBar4Instance.destroy();
        const boxRegions = [];
        let hoverHitBar4 = null;
        const pluginKhung4NhomKho = {
            id: "pluginKhung4NhomKho",
            afterDraw(chart) {
                const { ctx, chartArea } = chart;
                if (!chartArea) return;
                boxRegions.length = 0;
                const leftLabelW = 148;
                const xStart = chartArea.left + leftLabelW;
                const xEnd = chartArea.right - 8;
                const totalW = Math.max(120, xEnd - xStart);
                const yStart = chartArea.top + 8;
                const yEnd = chartArea.bottom - 8;
                const totalH = Math.max(140, yEnd - yStart);
                const rowGap = 4;
                const nhomPctList = bar4TongAll.map((v) => mauSoTongPhi > 0 ? Math.max(0, Number(v) || 0) / mauSoTongPhi : 0);
                const sumPctNhom = nhomPctList.reduce((a, b) => a + b, 0);
                const usableH = Math.max(80, totalH - rowGap * (bar4Labels.length - 1));
                ctx.save();
                let curY = yStart;
                for (let i = 0; i < bar4Labels.length; i++) {
                    const ratioH = sumPctNhom > 0 ? nhomPctList[i] / sumPctNhom : 1 / bar4Labels.length;
                    const rowH = i === bar4Labels.length - 1 ? Math.max(4, yEnd - curY) : Math.max(4, usableH * ratioH);
                    const valNhom = Math.max(0, Number(bar4TongAll[i] || 0));
                    const valTrStr = Math.round(valNhom / 1000000).toLocaleString("vi-VN") + "tr";
                    const pctNhomStr = (nhomPctList[i] * 100).toFixed(1) + "%";
                    const valSon = Math.max(0, Number(bar4SonValues[i] || 0));
                    const valTbvs = Math.max(0, Number(bar4TbvsValues[i] || 0));
                    const tongHai = valSon + valTbvs;
                    let fracSon = 0.5;
                    if (nganhChon === "Sơn") fracSon = 1;
                    else if (nganhChon === "TBVS") fracSon = 0;
                    else if (tongHai > 0) fracSon = valSon / tongHai;
                    const pctSonStr = (fracSon * 100).toFixed(1) + "%";
                    const pctTbvsStr = ((1 - fracSon) * 100).toFixed(1) + "%";
                    const segGap = fracSon > 0 && fracSon < 1 ? 3 : 0;
                    const wSon = fracSon > 0 ? Math.max(2, (totalW - segGap) * fracSon) : 0;
                    const wTbvs = fracSon < 1 ? Math.max(2, totalW - segGap - wSon) : 0;
                    const anLabelSon = wSon > 0 && !(wSon >= 42 && rowH >= 14);
                    const anLabelTbvs = wTbvs > 0 && !(wTbvs >= 42 && rowH >= 14);
                    ctx.fillStyle = "#1e293b";
                    ctx.font = "bold 11px Roboto, Arial, sans-serif";
                    ctx.textAlign = "right";
                    ctx.textBaseline = "middle";
                    ctx.fillText(`${bar4Labels[i]}: ${valTrStr} (${pctNhomStr})`, xStart - 10, curY + rowH / 2);
                    if (wSon > 0) {
                        ctx.fillStyle = hoverHitBar4?.idx === i ? "#2980b9" : "#3498db";
                        veBoGocRect(ctx, xStart, curY, wSon, rowH, 4);
                        if (!anLabelSon) {
                            ctx.fillStyle = "#ffffff";
                            ctx.font = `bold ${rowH < 22 ? 9.5 : 10.5}px Arial, sans-serif`;
                            ctx.textAlign = "center";
                            ctx.textBaseline = "middle";
                            ctx.fillText(pctSonStr, xStart + wSon / 2, curY + rowH / 2);
                        }
                    }
                    if (wTbvs > 0) {
                        ctx.fillStyle = hoverHitBar4?.idx === i ? "#c0392b" : "#e74c3c";
                        veBoGocRect(ctx, xStart + wSon + segGap, curY, wTbvs, rowH, 4);
                        if (!anLabelTbvs) {
                            ctx.fillStyle = "#ffffff";
                            ctx.font = `bold ${rowH < 22 ? 9.5 : 10.5}px Arial, sans-serif`;
                            ctx.textAlign = "center";
                            ctx.textBaseline = "middle";
                            ctx.fillText(pctTbvsStr, xStart + wSon + segGap + wTbvs / 2, curY + rowH / 2);
                        }
                    }
                    boxRegions.push({ idx: i, x: xStart, y: curY, w: totalW, h: rowH, coLabelAn: anLabelSon || anLabelTbvs, pctSonStr, pctTbvsStr });
                    curY += rowH + rowGap;
                }
                if (hoverHitBar4 && hoverHitBar4.coLabelAn) {
                    const hit = hoverHitBar4;
                    const showSon = hit.pctSonStr !== "0.0%";
                    const showTbvs = hit.pctTbvsStr !== "0.0%";
                    ctx.font = "bold 11px Roboto, Arial, sans-serif";
                    const padX = 8, gapPill = 6, pillH = 22;
                    const pillSonW = showSon ? ctx.measureText(hit.pctSonStr).width + padX * 2 : 0;
                    const pillTbvsW = showTbvs ? ctx.measureText(hit.pctTbvsStr).width + padX * 2 : 0;
                    const totalGroupW = (showSon ? pillSonW : 0) + (showSon && showTbvs ? gapPill : 0) + (showTbvs ? pillTbvsW : 0);
                    let gx = hit.mx + 12;
                    let gy = hit.my - pillH / 2;
                    if (gx + totalGroupW > chart.width - 4) gx = hit.mx - totalGroupW - 12;
                    if (gx < 4) gx = 4;
                    if (gy < 4) gy = 4;
                    if (gy + pillH > chart.height - 4) gy = chart.height - pillH - 4;
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    let curX = gx;
                    if (showSon) {
                        ctx.fillStyle = "#3498db";
                        veBoGocRect(ctx, curX, gy, pillSonW, pillH, 4);
                        ctx.fillStyle = "#ffffff";
                        ctx.fillText(hit.pctSonStr, curX + pillSonW / 2, gy + pillH / 2);
                        curX += pillSonW + gapPill;
                    }
                    if (showTbvs) {
                        ctx.fillStyle = "#e74c3c";
                        veBoGocRect(ctx, curX, gy, pillTbvsW, pillH, 4);
                        ctx.fillStyle = "#ffffff";
                        ctx.fillText(hit.pctTbvsStr, curX + pillTbvsW / 2, gy + pillH / 2);
                    }
                }
                ctx.restore();
            }
        };
        canvasBar4.onmousemove = (ev) => {
            const rect = canvasBar4.getBoundingClientRect();
            const mx = ev.clientX - rect.left;
            const my = ev.clientY - rect.top;
            const hit = boxRegions.find((r) => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
            if (hit) {
                hoverHitBar4 = { ...hit, mx, my };
                canvasBar4.style.cursor = "pointer";
            } else {
                hoverHitBar4 = null;
                canvasBar4.style.cursor = "default";
            }
            chartKhoBar4Instance?.draw();
        };
        canvasBar4.onmouseleave = () => {
            hoverHitBar4 = null;
            canvasBar4.style.cursor = "default";
            chartKhoBar4Instance?.draw();
        };
        chartKhoBar4Instance = new Chart(ctxBar4, {
            type: "bar",
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                plugins: { legend: { display: false }, datalabels: { display: false }, tooltip: { enabled: false } }
            },
            plugins: [pluginKhung4NhomKho]
        });
        requestAnimationFrame(() => {
            if (chartKhoBar4Instance) {
                chartKhoBar4Instance.resize();
                chartKhoBar4Instance.draw();
            }
        });
        if (canvasBar4.parentElement) {
            let noteBar4El = document.getElementById("ghiChuChartBcKhoBar4");
            if (!noteBar4El) {
                noteBar4El = document.createElement("div");
                noteBar4El.id = "ghiChuChartBcKhoBar4";
                canvasBar4.parentElement.insertAdjacentElement("afterend", noteBar4El);
            }
            noteBar4El.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; justify-content: center; align-items: center; gap: 16px;";
            noteBar4El.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span>Sơn</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span>TBVS</span>`;
        }
    }
}
// =========================================================================
// NÚT XUẤT PDF & XUẤT XLSX (3 KHỐI BẢNG TRONG 1 SHEET)
// =========================================================================
function ganNutXuatPdfBaoCaoKho() {
    const btnTai = document.getElementById("btnTaiBaoCaoKho");
    if (!btnTai || !btnTai.parentNode) return;
    if (!document.getElementById("btnXuatPdfBaoCaoKho")) {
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
    const anchorBtn = document.getElementById("btnXuatPdfBaoCaoKho") || btnTai;
    if (!document.getElementById("btnXuatExcelBaoCaoKho")) {
        const btnXlsx = document.createElement("button");
        btnXlsx.id = "btnXuatExcelBaoCaoKho";
        btnXlsx.type = "button";
        btnXlsx.title = "Xuất Excel (.xlsx) 3 Bảng Chi Phí Kho trong 1 Sheet";
        btnXlsx.innerHTML = '<i class="fa-solid fa-file-excel"></i> XLSX';
        btnXlsx.style.cssText =
            "padding: 8px 12px; border: none; border-radius: 8px; background: #15803d; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;";
        btnXlsx.addEventListener("click", () => window.xuatExcelBaoCaoKho());
        anchorBtn.parentNode.insertBefore(btnXlsx, anchorBtn.nextSibling);
    }
}
function taiThuVienExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (excelJsLoadingPromise) return excelJsLoadingPromise;
    excelJsLoadingPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
        script.onload = () => {
            if (window.ExcelJS) resolve(window.ExcelJS);
            else reject(new Error("Không khởi tạo được ExcelJS."));
        };
        script.onerror = () => reject(new Error("Không tải được thư viện ExcelJS từ CDN."));
        document.head.appendChild(script);
    });
    return excelJsLoadingPromise;
}
function ghiKhoiBangVaoSheetExcel(ws, startRow, tieuDeKhoi, maTran, colHighlight, labelTongCong) {
    const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang } = maTran;
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const tongBienPhiNam = bienPhiTheoThang.reduce((a, b) => a + b, 0);
    const tongDinhPhiNam = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
    const thinBorder = {
        top: { style: "thin", color: { argb: "FF000000" } },
        left: { style: "thin", color: { argb: "FF000000" } },
        bottom: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } }
    };
    const fillHeader = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBFBFBF" } };
    const fillSubTotal = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    const fillTotal = { type: "pattern", pattern: "solid", fgColor: { argb: "FFA6A6A6" } };
    const fillActiveCol = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
    const numFmtSo = '#,##0;-#,##0;"-"';
    const numFmtPct = "0.0%";
    ws.mergeCells(startRow, 1, startRow, 15);
    const titleCell = ws.getCell(startRow, 1);
    titleCell.value = tieuDeKhoi;
    titleCell.font = { name: "Times New Roman", size: 13, bold: true, color: { argb: "FF000000" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(startRow).height = 24;
    const noteRowIdx = startRow + 1;
    ws.mergeCells(noteRowIdx, 1, noteRowIdx, 15);
    const noteCell = ws.getCell(noteRowIdx, 1);
    noteCell.value = "Đơn vị tính: Đồng (VNĐ)";
    noteCell.font = { name: "Times New Roman", size: 10.5, italic: true, color: { argb: "FF000000" } };
    noteCell.alignment = { horizontal: "right", vertical: "middle" };
    ws.getRow(noteRowIdx).height = 18;
    const headerRowIdx = startRow + 2;
    const headers = [
        "HẠNG MỤC CHI PHÍ",
        "T1", "T2", "T3", "T4", "T5", "T6",
        "T7", "T8", "T9", "T10", "T11", "T12",
        "TỔNG CỘNG",
        "TỶ TRỌNG"
    ];
    const headerRow = ws.getRow(headerRowIdx);
    headerRow.height = 22;
    headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: "Times New Roman", size: 10, bold: true, color: { argb: "FF000000" } };
        cell.fill = fillHeader;
        cell.border = thinBorder;
        cell.alignment = {
            horizontal: idx === 0 ? "left" : "center",
            vertical: "middle",
            wrapText: true
        };
    });
    let curRowIdx = headerRowIdx + 1;
    danhMuc.forEach((cat) => {
        const sumRow = cat.thang.reduce((a, b) => a + b, 0);
        const tyTrong = tongCaNam > 0 ? sumRow / tongCaNam : 0;
        const row = ws.getRow(curRowIdx);
        row.height = 19;
        const cTen = row.getCell(1);
        cTen.value = cat.ten;
        cTen.font = { name: "Times New Roman", size: 10, color: { argb: "FF000000" } };
        cTen.border = thinBorder;
        cTen.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
        for (let m = 0; m < 12; m++) {
            const c = row.getCell(m + 2);
            c.value = Math.round(Number(cat.thang[m]) || 0);
            c.numFmt = numFmtSo;
            c.font = { name: "Times New Roman", size: 10, color: { argb: "FF000000" } };
            c.border = thinBorder;
            c.alignment = { horizontal: "right", vertical: "middle" };
            if (m === colHighlight) c.fill = fillActiveCol;
        }
        const cSum = row.getCell(14);
        cSum.value = Math.round(Number(sumRow) || 0);
        cSum.numFmt = numFmtSo;
        cSum.font = { name: "Times New Roman", size: 10, bold: true, color: { argb: "FF000000" } };
        cSum.border = thinBorder;
        cSum.alignment = { horizontal: "right", vertical: "middle" };
        const cPct = row.getCell(15);
        cPct.value = tyTrong;
        cPct.numFmt = numFmtPct;
        cPct.font = { name: "Times New Roman", size: 10, color: { argb: "FF000000" } };
        cPct.border = thinBorder;
        cPct.alignment = { horizontal: "right", vertical: "middle" };
        curRowIdx++;
    });
    const ghiDongTong = (rowIdx, nhan, arrThang, tongNam, pctNam, fillStyle, fontSize = 10) => {
        const row = ws.getRow(rowIdx);
        row.height = 20;
        const cNhan = row.getCell(1);
        cNhan.value = nhan;
        cNhan.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
        cNhan.fill = fillStyle;
        cNhan.border = thinBorder;
        cNhan.alignment = { horizontal: "left", vertical: "middle" };
        for (let m = 0; m < 12; m++) {
            const c = row.getCell(m + 2);
            c.value = Math.round(Number(arrThang[m]) || 0);
            c.numFmt = numFmtSo;
            c.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
            c.fill = m === colHighlight ? fillActiveCol : fillStyle;
            c.border = thinBorder;
            c.alignment = { horizontal: "right", vertical: "middle" };
        }
        const cTong = row.getCell(14);
        cTong.value = Math.round(Number(tongNam) || 0);
        cTong.numFmt = numFmtSo;
        cTong.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
        cTong.fill = fillStyle;
        cTong.border = thinBorder;
        cTong.alignment = { horizontal: "right", vertical: "middle" };
        const cTyTrong = row.getCell(15);
        cTyTrong.value = pctNam;
        cTyTrong.numFmt = numFmtPct;
        cTyTrong.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
        cTyTrong.fill = fillStyle;
        cTyTrong.border = thinBorder;
        cTyTrong.alignment = { horizontal: "right", vertical: "middle" };
    };
    ghiDongTong(curRowIdx, "CỘNG ĐỊNH PHÍ", dinhPhiTheoThang, tongDinhPhiNam, tongCaNam > 0 ? tongDinhPhiNam / tongCaNam : 0, fillSubTotal, 10);
    curRowIdx++;
    ghiDongTong(curRowIdx, "CỘNG BIẾN PHÍ", bienPhiTheoThang, tongBienPhiNam, tongCaNam > 0 ? tongBienPhiNam / tongCaNam : 0, fillSubTotal, 10);
    curRowIdx++;
    ghiDongTong(curRowIdx, labelTongCong, tongTheoThang, tongCaNam, tongCaNam > 0 ? 1 : 0, fillTotal, 10.5);
    return curRowIdx + 1;
}
export async function xuatExcelBaoCaoKho() {
    const btnXlsx = document.getElementById("btnXuatExcelBaoCaoKho");
    const oldHtml = btnXlsx ? btnXlsx.innerHTML : "";
    if (btnXlsx) {
        btnXlsx.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btnXlsx.disabled = true;
    }
    try {
        khoiTaoBoLocNamKho();
        const ExcelJS = await taiThuVienExcelJS();
        const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
        const thangChon = document.getElementById("bcKhoThang")?.value || "ALL";
        const nganhChon = chuanHoaNganhKho(document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);
        const duLieuNam = await taiDuLieuChiPhiKhoNam(nam, false, nganhChon);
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
        const wb = new ExcelJS.Workbook();
        wb.creator = "HAMACO";
        const ws = wb.addWorksheet("BaoCaoChiPhiKho", {
            pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
        });
        ws.columns = [
            { width: 38 },
            { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 },
            { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 },
            { width: 17 },
            { width: 11 }
        ];
        const cHeader = ws.getCell(1, 1);
        cHeader.value = "CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG - BỘ PHẬN KHO VẬN & LOGISTICS";
        cHeader.font = { name: "Times New Roman", size: 11, bold: true, color: { argb: "FF000000" } };
        ws.getRow(1).height = 20;
        let nextRow = 3;
        nextRow = ghiKhoiBangVaoSheetExcel(ws, nextRow, `BÁO CÁO TỔNG HỢP CHI PHÍ KHO ${labelKy} — ${labelNganh}`, tongHop, colHighlight, "TỔNG CỘNG CHI PHÍ KHO");
        nextRow += 1;
        nextRow = ghiKhoiBangVaoSheetExcel(ws, nextRow, `BÁO CÁO CHI PHÍ KHO ${labelKy} — NGÀNH SƠN`, tongHop.son, colHighlight, "TỔNG CỘNG KHO — NGÀNH SƠN");
        nextRow += 1;
        ghiKhoiBangVaoSheetExcel(ws, nextRow, `BÁO CÁO CHI PHÍ KHO ${labelKy} — NGÀNH THIẾT BỊ VỆ SINH (TBVS)`, tongHop.tbvs, colHighlight, "TỔNG CỘNG KHO — NGÀNH TBVS");
        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const kySlug = thangChon === "ALL" ? `Nam_${nam}` : `Thang_${String(thangChon).padStart(2, "0")}_${nam}`;
        const nganhSlug = nganhChon === "All" ? "TatCa" : nganhChon === "Sơn" ? "Son" : "TBVS";
        a.href = url;
        a.download = `Bao_Cao_Chi_Phi_Kho_${kySlug}_${nganhSlug}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
        console.error("Lỗi xuất XLSX báo cáo kho:", err);
        alert("Lỗi khi xuất Excel báo cáo kho: " + err.message);
    } finally {
        if (btnXlsx) {
            btnXlsx.innerHTML = oldHtml;
            btnXlsx.disabled = false;
        }
    }
}
function dinhDangSoPdf(so) {
    const val = Math.round(Number(so) || 0);
    return val === 0 ? "-" : val.toLocaleString("vi-VN");
}
function taoHtmlBangPdfKho(tieuDeBang, maTran, colHighlight, labelTongCong, pageBreakBefore = false) {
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
                cols += `<td class="${cls}">${dinhDangSoPdf(cat.thang[m])}</td>`;
            }
            return `
                <tr>
                    <td class="txt-left">${cat.ten}</td>
                    ${cols}
                    <td class="txt-right num-cell" style="font-weight:bold;">${dinhDangSoPdf(sumRow)}</td>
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
        colsDinhPhi += `<td class="txt-right num-cell${activeCls}">${dinhDangSoPdf(dinhPhiTheoThang[m])}</td>`;
        colsBienPhi += `<td class="txt-right num-cell${activeCls}">${dinhDangSoPdf(bienPhiTheoThang[m])}</td>`;
        colsTong += `<td class="txt-right num-cell${activeCls}">${dinhDangSoPdf(tongTheoThang[m])}</td>`;
    }
    return `
        <div class="${pageBreakBefore ? "page-break" : ""}">
            <div class="table-section-title">${tieuDeBang}</div>
            <div class="unit-note">Đơn vị tính: Đồng (VNĐ)</div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 22.0%;">HẠNG MỤC CHI PHÍ</th>
                        <th style="width: 5.6%;">T1</th><th style="width: 5.6%;">T2</th><th style="width: 5.6%;">T3</th>
                        <th style="width: 5.6%;">T4</th><th style="width: 5.6%;">T5</th><th style="width: 5.6%;">T6</th>
                        <th style="width: 5.6%;">T7</th><th style="width: 5.6%;">T8</th><th style="width: 5.6%;">T9</th>
                        <th style="width: 5.6%;">T10</th><th style="width: 5.6%;">T11</th><th style="width: 5.6%;">T12</th>
                        <th style="width: 6.8%;">TỔNG CỘNG</th>
                        <th style="width: 4.2%;">TỶ TRỌNG</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                    <tr class="row-sub-total"><td class="txt-left">CỘNG ĐỊNH PHÍ</td>${colsDinhPhi}<td class="txt-right num-cell">${dinhDangSoPdf(tongDinhPhiNam)}</td><td class="txt-right num-cell">${pctDinhPhiNam}</td></tr>
                    <tr class="row-sub-total"><td class="txt-left">CỘNG BIẾN PHÍ</td>${colsBienPhi}<td class="txt-right num-cell">${dinhDangSoPdf(tongBienPhiNam)}</td><td class="txt-right num-cell">${pctBienPhiNam}</td></tr>
                    <tr class="row-total"><td class="txt-left">${labelTongCong}</td>${colsTong}<td class="txt-right num-cell">${dinhDangSoPdf(tongCaNam)}</td><td class="txt-right num-cell">${tongCaNam > 0 ? "100%" : "0.0%"}</td></tr>
                </tbody>
            </table>
        </div>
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
        const duLieuNam = await taiDuLieuChiPhiKhoNam(nam, false, nganhChon);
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
        const bangChinhHtml = taoHtmlBangPdfKho(`BÁO CÁO TỔNG HỢP CHI PHÍ KHO ${labelKy} — ${labelNganh}`, tongHop, colHighlight, "TỔNG CỘNG CHI PHÍ KHO", false);
        const bangSonHtml = taoHtmlBangPdfKho(`BÁO CÁO CHI PHÍ KHO ${labelKy} — NGÀNH SƠN`, tongHop.son, colHighlight, "TỔNG CỘNG KHO — NGÀNH SƠN", true);
        const bangTbvsHtml = taoHtmlBangPdfKho(`BÁO CÁO CHI PHÍ KHO ${labelKy} — NGÀNH THIẾT BỊ VỆ SINH (TBVS)`, tongHop.tbvs, colHighlight, "TỔNG CỘNG KHO — NGÀNH TBVS", true);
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
                    @page { size: A4 landscape; margin: 9mm 8mm 9mm 8mm; }
                    body { font-family: "Times New Roman", Times, serif; font-size: 11.5px; color: #000; margin: 0; padding: 0; }
                    .company-header { font-weight: bold; font-size: 11.5px; line-height: 1.3; text-align: left; margin-bottom: 6px; }
                    .table-section-title { text-align: center; font-weight: bold; font-size: 15px; margin: 4px 0 6px 0; text-transform: uppercase; }
                    .unit-note { text-align: right; font-style: italic; font-size: 10.5px; margin-bottom: 4px; }
                    .page-break { page-break-before: always; break-before: page; }
                    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
                    th, td { border: 1px solid #000; padding: 3.5px 3px; font-size: 9.8px; line-height: 1.2; word-wrap: break-word; }
                    th { background-color: #bfbfbf !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; text-align: center; }
                    .txt-left { text-align: left; }
                    .txt-right { text-align: right; }
                    .txt-center { text-align: center; }
                    .col-active { background-color: #fef3c7 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    .row-sub-total td { background-color: #e5e7eb !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; }
                    .row-total td { background-color: #a6a6a6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; font-size: 10.2px; }
                    @media print { .no-print { display: none !important; } }
                </style>
            </head>
            <body>
                <div class="no-print" style="background:#f1f5f9; padding:6px 12px; margin-bottom:10px; border-bottom:1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-family:Arial,sans-serif;">
                    <span style="font-size:12px; color:#334155;">Báo cáo chi phí kho <b>${labelKy}</b> — <b>${labelNganh}</b> (3 bảng)</span>
                    <div style="display:flex; gap:8px;">
                        <button onclick="window.print()" style="background:#dc2626; color:#fff; border:none; padding:5px 12px; border-radius:4px; font-size:12px; font-weight:bold; cursor:pointer;">In / Lưu PDF</button>
                        <button onclick="window.close()" style="background:#334155; color:#fff; border:none; padding:5px 12px; border-radius:4px; font-size:12px; cursor:pointer;">Đóng</button>
                    </div>
                </div>
                <div class="company-header">CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG<br>BỘ PHẬN KHO VẬN & LOGISTICS</div>
                ${bangChinhHtml}
                ${bangSonHtml}
                ${bangTbvsHtml}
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
async function xuLyDoiNamHoacNganhKho(batBuocTaiLai = false) {
    const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
    const nganhChon = chuanHoaNganhKho(document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);
    const [duLieuAll, duLieuSon, duLieuTbvs] = await Promise.all([
        taiDuLieuChiPhiKhoNam(nam, batBuocTaiLai, "All"),
        taiDuLieuChiPhiKhoNam(nam, batBuocTaiLai, "Sơn"),
        taiDuLieuChiPhiKhoNam(nam, batBuocTaiLai, "TBVS")
    ]);
    const duLieuBaNganh = {
        all: tongHopMaTranKho(duLieuAll),
        son: tongHopMaTranKho(duLieuSon),
        tbvs: tongHopMaTranKho(duLieuTbvs)
    };
    const duLieuHienTai = nganhChon === "Sơn" ? duLieuSon : nganhChon === "TBVS" ? duLieuTbvs : duLieuAll;
    renderGiaoDienBaoCaoKho(duLieuHienTai, duLieuBaNganh);
}
window.khoiChayBaoCaoKho = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamKho();
    ganNutXuatPdfBaoCaoKho();
    if (!daKhoiTaoSuKienKho) {
        document.getElementById("bcKhoNam")?.addEventListener("change", () => xuLyDoiNamHoacNganhKho(false));
        document.getElementById("bcKhoThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
            const nganhChon = chuanHoaNganhKho(document.getElementById("bcKhoNganh")?.value || nganhKhoHienTai);
            const dlAll = cacheBaoCaoKho.get(`${nam}_All`);
            const dlSon = cacheBaoCaoKho.get(`${nam}_Sơn`);
            const dlTbvs = cacheBaoCaoKho.get(`${nam}_TBVS`);
            if (dlAll && dlSon && dlTbvs) {
                const duLieuBaNganh = {
                    all: tongHopMaTranKho(dlAll),
                    son: tongHopMaTranKho(dlSon),
                    tbvs: tongHopMaTranKho(dlTbvs)
                };
                const duLieuHienTai = nganhChon === "Sơn" ? dlSon : nganhChon === "TBVS" ? dlTbvs : dlAll;
                renderGiaoDienBaoCaoKho(duLieuHienTai, duLieuBaNganh);
            } else {
                xuLyDoiNamHoacNganhKho(false);
            }
        });
        const xuLyDoiNganhKho = (e) => {
            nganhKhoHienTai = chuanHoaNganhKho(e.target.value);
            window.nganhHienTai = nganhKhoHienTai;
            const selKhoNganh = document.getElementById("bcKhoNganh");
            if (selKhoNganh && chuanHoaNganhKho(selKhoNganh.value) !== nganhKhoHienTai) {
                selKhoNganh.value = nganhKhoHienTai;
            }
            xuLyDoiNamHoacNganhKho(false);
        };
        document.getElementById("boLocNganh")?.addEventListener("change", xuLyDoiNganhKho);
        document.getElementById("bcKhoNganh")?.addEventListener("change", xuLyDoiNganhKho);
        document.getElementById("btnTaiBaoCaoKho")?.addEventListener("click", () => {
            cacheBaoCaoKho.clear();
            window.khoiChayBaoCaoKho(true);
        });
        daKhoiTaoSuKienKho = true;
    }
    await xuLyDoiNamHoacNganhKho(batBuocTaiLai);
};
window.xuatPdfBaoCaoKho = xuatPdfBaoCaoKho;
window.xuatExcelBaoCaoKho = xuatExcelBaoCaoKho;
